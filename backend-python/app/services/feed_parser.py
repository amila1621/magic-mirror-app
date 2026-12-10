"""
Google Shopping (Merchant Center) XML feed parsing for the catalog sync
(B2B Implementation Plan, Phase 5, P5-01). Pure functions: bytes in, import
rows out. CSV and JSON feeds reuse the import-file parsers in catalog_service.

Both Merchant Center XML shapes are read: RSS 2.0 (``<rss><channel><item>``)
and Atom 1.0 (``<feed><entry>``). Attributes may carry the ``g:`` namespace
(``http://base.google.com/ns/1.0``) or not; elements are matched on their local
name, so ``<g:title>`` and ``<title>`` are the same field (the ``g:`` one wins).
An Atom ``<link href="..."/>`` gives the product URL.

Mapping to the import row (``AdminCatalogImportRow``):

    g:id                      -> sku
    title                     -> name
    description               -> description
    link                      -> url
    g:image_link              -> image_url (and first of image_urls)
    g:additional_image_link   -> image_urls (repeated, or comma-separated)
    g:price "29.90 EUR"       -> price 29.90, currency EUR
    g:availability            -> in_stock (in_stock, preorder, backorder -> true;
                                 out_of_stock -> false; spaces are accepted)
    tryon_bulky               -> tryon_bulky (not a Google attribute; a shop
                                 may add <tryon_bulky>true|false|auto</tryon_bulky>,
                                 with or without the g: prefix)

Size variants (user decision, 2026-12-03): items that share ``g:item_group_id``
AND the same ``g:image_link`` are one garment in several sizes, so they become
one product. Its sku is the group's smallest ``g:id`` (by length, then text,
so "99" sorts before "100"), which is a real variant id the shop's cart knows
and stays the same across syncs while that variant exists. It is in stock if
any size is. Items of one group with different images (colours) stay
separate products.

Sizes (size advice plan, S1-01): every item with a ``g:size`` adds one entry
to the product's ``sizes`` list: ``{variant_sku, size_label, size_system,
in_stock}`` in feed order (``g:size_system`` gives the system). A single item
with a ``g:size`` gets a one-entry list. ``collapse_variant_rows`` works on
import rows, so CSV and JSON rows with ``item_group_id`` and ``size`` are
merged the same way (catalog_service); there a row without ``size`` is never
merged, so files that only carry ``item_group_id`` keep their old meaning.

XML is parsed with ``defusedxml`` and DTDs are refused outright, so entity
expansion and external entities (XXE) are impossible.
"""

from collections import OrderedDict
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring

from app.core.b2b_errors import B2BError
from app.schemas.b2b import MAX_GALLERY_IMAGES

GOOGLE_NS = "http://base.google.com/ns/1.0"
_ITEM_TAGS = ("item", "entry")
_IN_STOCK = {"in_stock", "preorder", "backorder", "available_for_order"}
_OUT_OF_STOCK = {"out_of_stock", "discontinued", "sold_out"}
# Import-row keys that only drive the merge; they are not product fields.
VARIANT_KEYS = ("item_group_id", "size", "size_system")
_TRUE = {"true", "yes", "y", "1"}
_FALSE = {"false", "no", "n", "0"}


def _feed_error(message: str) -> B2BError:
    return B2BError(422, "validation_error", message)


def _local(tag: Any) -> Tuple[str, bool]:
    """(local name, is in the g: namespace) of an element tag."""
    if not isinstance(tag, str):
        return "", False
    if tag.startswith("{"):
        ns, _, name = tag[1:].partition("}")
        return name, ns == GOOGLE_NS
    return tag, False


def _text(element) -> Optional[str]:
    value = (element.text or "").strip()
    return value or None


def _item_fields(item) -> Dict[str, Any]:
    """Child elements of one item as {local name: text}; g: values win over
    plain ones, additional_image_link collects every occurrence."""
    fields: Dict[str, Any] = {}
    google: set = set()
    extra_images: List[str] = []
    for child in item:
        name, is_google = _local(child.tag)
        if not name:
            continue
        if name == "additional_image_link":
            value = _text(child)
            if value and len(extra_images) < MAX_GALLERY_IMAGES:
                extra_images.extend(v.strip() for v in value.split(",") if v.strip())
                del extra_images[MAX_GALLERY_IMAGES:]
            continue
        value = _text(child)
        if name == "link" and value is None:
            value = (child.get("href") or "").strip() or None  # Atom
        if value is None:
            continue
        if name in fields and (name in google or not is_google):
            continue  # keep the first g: value, or the first plain one until a g: one
        fields[name] = value
        if is_google:
            google.add(name)
    if extra_images:
        fields["additional_image_link"] = extra_images
    return fields


def _price(value: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """'29.90 EUR' -> ('29.90', 'EUR'). Anything else -> the raw value, so row
    validation rejects it and reports the row number."""
    if not value:
        return None, None
    parts = value.split()
    if len(parts) == 2 and len(parts[1]) == 3 and parts[1].isalpha():
        return parts[0], parts[1].upper()
    return value, None


def _in_stock(value: Optional[str]) -> Any:
    if value is None:
        return True
    key = value.strip().lower().replace(" ", "_")
    if key in _IN_STOCK:
        return True
    if key in _OUT_OF_STOCK:
        return False
    return value  # unknown wording: validation rejects the row


def _to_row(fields: Dict[str, Any]) -> Dict[str, Any]:
    price, currency = _price(fields.get("price"))
    image = fields.get("image_link")
    row: Dict[str, Any] = {
        "sku": fields.get("id"),
        "name": fields.get("title"),
        "url": fields.get("link"),
        "image_url": image,
        "price": price,
        "currency": currency,
        "in_stock": _in_stock(fields.get("availability")),
        "description": fields.get("description"),
        "tryon_bulky": fields.get("tryon_bulky"),
        "item_group_id": fields.get("item_group_id"),
        "size": fields.get("size"),
        "size_system": fields.get("size_system"),
    }
    gallery = ([image] if image else []) + [
        u for u in fields.get("additional_image_link", []) if u != image
    ]
    gallery = list(dict.fromkeys(gallery))[:MAX_GALLERY_IMAGES]
    if len(gallery) > 1:
        row["image_urls"] = gallery
    return {k: v for k, v in row.items() if v is not None}


def _sku_order(sku: Any) -> Tuple[int, str]:
    text = str(sku or "")
    return (len(text), text)


def _stock(value: Any) -> Optional[bool]:
    """in_stock of an import row as a bool; None when it is not readable (row
    validation then reports it)."""
    if value is None:
        return True
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        key = value.strip().lower()
        if key in _TRUE:
            return True
        if key in _FALSE:
            return False
    return None


def _url_list(value: Any) -> List[str]:
    """image_urls of an import row: a list, or a CSV cell split on '|'."""
    if isinstance(value, str):
        return [part.strip() for part in value.split("|") if part.strip()]
    if isinstance(value, list):
        return [v for v in value if isinstance(v, str) and v]
    return []


def _variant_sizes(members: Sequence[Mapping[str, Any]]) -> List[Dict[str, Any]]:
    """One size entry per member with a size and a sku, first sku wins."""
    sizes: List[Dict[str, Any]] = []
    seen = set()
    for member in members:
        label, sku = member.get("size"), member.get("sku")
        if label is None or sku is None or isinstance(label, (bool, dict, list)):
            continue
        sku = str(sku).strip()
        if not sku or sku in seen:
            continue
        seen.add(sku)
        stock = _stock(member.get("in_stock"))
        sizes.append(
            {
                "variant_sku": sku,
                "size_label": str(label),
                "size_system": member.get("size_system"),
                # An unreadable value is passed on, so size validation reports it.
                "in_stock": member.get("in_stock") if stock is None else stock,
            }
        )
    return sizes


def collapse_variant_rows(
    rows: Sequence[Any], *, require_size: bool = False
) -> List[Tuple[Any, int, List[str], int]]:
    """Merge import rows that share ``item_group_id`` and ``image_url`` (with
    ``require_size``, only rows that also have a ``size``). Returns, in order
    of each group's first row, (merged row, index of the chosen row, every
    sku in the group, index of the group's first row). The merged row is the chosen (smallest sku) row
    without VARIANT_KEYS, in stock if any member is, with the members'
    galleries joined and ``sizes`` built from the members' sizes (a row's
    own ``sizes`` list is kept when no member has a ``size``)."""
    groups: "OrderedDict[Any, List[int]]" = OrderedDict()
    for index, row in enumerate(rows):
        key: Any = ("i", index)
        if isinstance(row, Mapping):
            group_id, image = row.get("item_group_id"), row.get("image_url")
            if (
                isinstance(group_id, str)
                and group_id
                and isinstance(image, str)
                and image
                and (not require_size or row.get("size") is not None)
            ):
                key = ("g", group_id, image)
        groups.setdefault(key, []).append(index)
    out: List[Tuple[Any, int, List[str], int]] = []
    for indexes in groups.values():
        first = rows[indexes[0]]
        if not isinstance(first, Mapping):
            out.append((first, indexes[0], [], indexes[0]))
            continue
        members = [rows[i] for i in indexes]
        chosen = min(indexes, key=lambda i: _sku_order(rows[i].get("sku")))
        row = {k: v for k, v in rows[chosen].items() if k not in VARIANT_KEYS}
        if len(members) > 1:
            stock = [_stock(m.get("in_stock")) for m in members]
            if all(s is not None for s in stock):
                row["in_stock"] = any(stock)
            gallery = _url_list(row.get("image_urls")) or [row.get("image_url")]
            seen = set(gallery)
            for member in members:
                for url in _url_list(member.get("image_urls")):
                    if len(gallery) >= MAX_GALLERY_IMAGES:
                        break
                    if url not in seen:
                        seen.add(url)
                        gallery.append(url)
            gallery = [u for u in gallery if u]
            if len(gallery) > 1:
                row["image_urls"] = gallery
        sizes = _variant_sizes(members)
        if sizes:
            row["sizes"] = sizes
        skus = [str(m["sku"]) for m in members if m.get("sku") is not None]
        out.append((row, chosen, skus, indexes[0]))
    return out


def collapse_size_variants(
    items: List[Dict[str, Any]],
) -> List[Tuple[Dict[str, Any], Dict[str, Any], List[str]]]:
    """Google feed items (raw fields) to import rows, merged by
    (item_group_id, image_link). Returns, in feed order of each group's first
    item, (row, raw fields of the chosen item, every sku in the group). Items
    without a group id or image stay on their own."""
    merged = collapse_variant_rows([_to_row(fields) for fields in items])
    return [(row, items[chosen], skus) for row, chosen, skus, _first in merged]


def parse_google_xml(data: bytes) -> List[Tuple[Dict[str, Any], Dict[str, Any], List[str]]]:
    """Parse a Merchant Center RSS or Atom feed; see collapse_size_variants
    for the return shape. A malformed or DTD-bearing document is a 422."""
    try:
        root = fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except (ParseError, DefusedXmlException, ValueError):
        raise _feed_error("The feed is not valid Google Shopping XML") from None
    items = [
        _item_fields(element)
        for element in root.iter()
        if _local(element.tag)[0] in _ITEM_TAGS
    ]
    if not items:
        raise _feed_error("The feed has no <item> or <entry> elements")
    return collapse_size_variants(items)


__all__ = [
    "GOOGLE_NS",
    "VARIANT_KEYS",
    "collapse_size_variants",
    "collapse_variant_rows",
    "parse_google_xml",
]
