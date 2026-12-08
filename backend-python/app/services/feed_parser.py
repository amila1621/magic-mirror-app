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

XML is parsed with ``defusedxml`` and DTDs are refused outright, so entity
expansion and external entities (XXE) are impossible.
"""

from collections import OrderedDict
from typing import Any, Dict, List, Optional, Tuple

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring

from app.core.b2b_errors import B2BError
from app.schemas.b2b import MAX_GALLERY_IMAGES

GOOGLE_NS = "http://base.google.com/ns/1.0"
_ITEM_TAGS = ("item", "entry")
_IN_STOCK = {"in_stock", "preorder", "backorder", "available_for_order"}
_OUT_OF_STOCK = {"out_of_stock", "discontinued", "sold_out"}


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


def collapse_size_variants(
    items: List[Dict[str, Any]],
) -> List[Tuple[Dict[str, Any], Dict[str, Any], List[str]]]:
    """Group items by (item_group_id, image_link). Returns, in feed order of
    each group's first item, (row, raw fields of the chosen item, every sku
    in the group). Items without a group id or image stay on their own."""
    groups: "OrderedDict[Any, List[Dict[str, Any]]]" = OrderedDict()
    for index, fields in enumerate(items):
        group_id, image = fields.get("item_group_id"), fields.get("image_link")
        key = ("g", group_id, image) if group_id and image else ("i", index)
        groups.setdefault(key, []).append(fields)
    out = []
    for members in groups.values():
        chosen = min(members, key=lambda f: _sku_order(f.get("id")))
        row = _to_row(chosen)
        if len(members) > 1:
            stock = [_in_stock(m.get("availability")) for m in members]
            if all(isinstance(s, bool) for s in stock):
                row["in_stock"] = any(stock)
            gallery = list(row.get("image_urls") or [row.get("image_url")])
            seen = set(gallery)
            for member in members:
                for url in member.get("additional_image_link", []):
                    if len(gallery) >= MAX_GALLERY_IMAGES:
                        break
                    if url and url not in seen:
                        seen.add(url)
                        gallery.append(url)
            gallery = [u for u in gallery if u]
            if len(gallery) > 1:
                row["image_urls"] = gallery
        skus = [str(m["id"]) for m in members if m.get("id")]
        out.append((row, chosen, skus))
    return out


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


__all__ = ["GOOGLE_NS", "collapse_size_variants", "parse_google_xml"]
