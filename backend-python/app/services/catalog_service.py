"""
Manual catalog import (B2B Implementation Plan, task P2-06; sections 3.3, 3.7,
3.8 and the import row of 4.4) and feed sync (Phase 5, P5-01). Used by
admin_api/routes/brands.py, admin_api/routes/b2b_cron.py and the portal and
server routes.

Feed sync (``start_sync`` then ``run_sync``) downloads the brand's stored
``feed_url`` (CSV, JSON or Google Shopping XML) with ``app.core.feed_fetch``,
parses it in a worker thread, then upserts it under the per-brand advisory
lock exactly like an import (tags are not read from feeds; the tagger fills
them). Unlike an import it is a full sync: in-stock products whose SKU is not
in the feed are marked out of stock. A feed that cannot be downloaded or
parsed, or has no valid product row, fails the run and changes nothing. A
changed ``content_hash`` sends a 'tagged' or 'failed' product back to
'pending'; 'manual' tags are kept. The sync row's ``error`` never holds the
feed URL: fetch failures store a short fixed reason code.

A JSON or CSV file of products is upserted by (brand_id, sku). Products not
in the file are left alone: this is not a full sync, so nothing is marked out
of stock or deleted. Each run writes one brand_catalog_syncs row with
trigger='manual_import' and its counts. The server push (POST
/catalog/products) is the same upsert, recorded with trigger='server_api'.

Tags (with ``with_tags``) go through the vocabulary normalisers, so shop
wording ("Sneakers", "Ladies", "FW25", "polyester") is accepted. An
unrecognised tag value drops only that field and leaves the row
tag_status='pending' for the tagger; a row whose supplied tags are all valid
becomes 'manual'. Error text names row numbers only, never values, because
the file is brand data and the text is stored and returned.

``tryon_bulky`` (FASHN ``segmentation_free`` for a garment, section 3.3) is
read from every source, imports, feeds and the server push alike, whether or
not tags are read: ``true``/``false`` (also yes/no, 1/0) set it, ``auto``
clears it so try-on derives it from the category again. A row without the
column leaves the stored value (for example an admin PATCH) alone. It is not a
tag: it never changes ``tag_status``. An unrecognised value leaves the stored
value unchanged and the row number is reported in ``error``.

Sizes (size advice plan, S1-01): rows of one garment in several sizes are
merged into one product by ``feed_parser.collapse_variant_rows`` (Google feeds
by ``g:item_group_id`` and image; CSV and JSON rows by ``item_group_id``,
image and ``size``), and each size is kept in brand_product_sizes with its
variant SKU and stock. A JSON row (and the server push) may instead list them
in ``sizes``. Size data replaces the product's stored sizes as a set; a row
without it leaves them alone, like ``tryon_bulky``. Bad size data leaves the
stored sizes unchanged and the row number is reported in ``error``.

Every query on brand_products filters by brand_id. The import holds the same
per-brand advisory lock as the catalog sync (section 3.7) for its
transaction, so an import and a sync never interleave.
"""

import csv
import hashlib
import io
import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import (
    Any,
    Callable,
    Dict,
    Iterable,
    List,
    Literal,
    Mapping,
    Optional,
    Set,
)
from urllib.parse import urlsplit

import anyio
from pydantic import ValidationError
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import selectinload

from app.b2b.tryon_image import select_tryon_image
from app.b2b.vocabulary import (
    SUB_TYPE_CATEGORY,
    TRYON_CATEGORIES,
    SyncTrigger,
    colour_family,
    normalize_audience,
    normalize_category,
    normalize_collection,
    normalize_fit,
    normalize_formality,
    normalize_material,
    normalize_occasion,
    normalize_pattern,
    normalize_pattern_scale,
    normalize_season,
    normalize_sub_type,
    seasons_for_collection,
    tryon_category_for,
)
from app.core.b2b_errors import B2BError
from app.core.feed_fetch import FeedFetchFailed, fetch_feed
from app.models.brand import Brand
from app.models.brand_catalog_sync import BrandCatalogSync
from app.models.brand_product import BrandProduct
from app.models.brand_product_size import BrandProductSize
from app.schemas.b2b import (
    MAX_IMPORT_FILE_BYTES,
    MAX_PRODUCT_SIZES,
    AdminCatalogImportRow,
    AdminSyncOut,
    ProductSizeRow,
)
from app.services.feed_parser import collapse_variant_rows, parse_google_xml
from app.services.b2b_retention_service import STALE_SYNC_AFTER

logger = logging.getLogger(__name__)

ImportSource = Literal["json", "csv"]
FeedTrigger = Literal["admin", "server_api", "cron"]

MAX_IMPORT_ROWS = 5000
# A feed is bounded by B2B_FEED_MAX_BYTES (20 MB) and then by this many
# products (after size variants are collapsed).
FEED_MAX_ROWS = 20000
# A running sync older than STALE_SYNC_AFTER is treated as dead (a restart
# killed it); b2b_retention_service marks it failed with the same threshold.
# Waiting for an import to release the brand lock before the apply phase.
SYNC_LOCK_TIMEOUT = "60s"
_SKU_CHUNK = 5000  # keeps "sku IN (...)" far below asyncpg's parameter limit
LIST_SEPARATOR = "|"
MAX_STYLE_TAGS = 8
MAX_STYLE_TAG_LENGTH = 32
_MAX_LISTED_ROWS = 50  # row numbers named in the error text before "and N more"

_PRODUCT_FIELDS = tuple(AdminCatalogImportRow.model_fields)
_JSON_TYPES = ("application/json", "text/json")
_CSV_TYPES = ("text/csv", "application/csv", "application/vnd.ms-excel")

# Tag key -> (normaliser for one value, is a list field). sub_type and
# style_tags are handled on their own: sub_type depends on the category and
# style tags are free text.
_SCALAR_TAGS: Mapping[str, Callable[[object], Optional[Any]]] = {
    "category": normalize_category,
    "main_colour": colour_family,
    "pattern": normalize_pattern,
    "pattern_scale": normalize_pattern_scale,
    "formality": normalize_formality,
    "collection": normalize_collection,
    "fabric": normalize_material,
    "audience": normalize_audience,
    "fit": normalize_fit,
}
_LIST_TAGS: Mapping[str, Callable[[object], Optional[str]]] = {
    "colour_families": colour_family,
    "seasons": normalize_season,
    "occasions": normalize_occasion,
}
# "material" is accepted as a synonym of the stored column name "fabric".
_TAG_ALIASES = {"material": "fabric"}
TAG_FIELDS = (
    *_SCALAR_TAGS,
    "sub_type",
    *_LIST_TAGS,
    "style_tags",
    "tryon_category",
)


def _validation_error(message: str) -> B2BError:
    return B2BError(422, "validation_error", message)


# --- File parsing -------------------------------------------------------------


def detect_source(filename: Optional[str], content_type: Optional[str]) -> str:
    """'json' or 'csv' from the file extension, else the content type; 415 otherwise."""
    name = (filename or "").lower()
    if name.endswith(".json"):
        return "json"
    if name.endswith(".csv"):
        return "csv"
    media = (content_type or "").split(";", 1)[0].strip().lower()
    if media in _JSON_TYPES:
        return "json"
    if media in _CSV_TYPES:
        return "csv"
    raise B2BError(415, "unsupported_media_type", "Upload a .json or .csv catalog file")


def parse_import_file(data: bytes, source: str) -> List[Any]:
    """Decode an import file into rows. JSON is a list of objects or
    ``{"products": [...]}``; CSV has a header line. Both are UTF-8 (a BOM is
    allowed). Over MAX_IMPORT_FILE_BYTES or MAX_IMPORT_ROWS is a 413."""
    if len(data) > MAX_IMPORT_FILE_BYTES:
        raise B2BError(413, "too_many_products", "The import file is larger than 5 MB")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise _validation_error("The import file is not UTF-8 text") from None
    rows = _parse_json(text) if source == "json" else _parse_csv(text)
    if not rows:
        raise _validation_error("The import file has no product rows")
    if len(rows) > MAX_IMPORT_ROWS:
        raise B2BError(
            413,
            "too_many_products",
            f"The import file has more than {MAX_IMPORT_ROWS} rows",
        )
    return rows


def _parse_json(text: str) -> List[Any]:
    try:
        document = json.loads(text)
    except (ValueError, RecursionError):  # RecursionError: very deep nesting
        raise _validation_error("The import file is not valid JSON") from None
    if isinstance(document, dict) and isinstance(document.get("products"), list):
        return document["products"]
    if isinstance(document, list):
        return document
    raise _validation_error('JSON must be a list of products or {"products": [...]}')


def _parse_csv(text: str) -> List[Any]:
    try:
        reader = csv.DictReader(io.StringIO(text, newline=""))
        if not reader.fieldnames:
            raise _validation_error("The CSV file has no header line")
        # Cells beyond the header land under the None key; they are dropped.
        return [{k: v for k, v in row.items() if k is not None} for row in reader]
    except csv.Error:
        raise _validation_error("The import file is not valid CSV") from None


# --- Row normalisation --------------------------------------------------------


def _clean_key(key: Any) -> str:
    return str(key).strip().lower().replace(" ", "_").replace("-", "_")


def _clean_row(row: Mapping[str, Any]) -> Dict[str, Any]:
    """Lower-case snake keys; blank strings and nulls count as absent."""
    cleaned: Dict[str, Any] = {}
    for key, value in row.items():
        if isinstance(value, str):
            value = value.strip()
        if value is None or value == "" or value == []:
            continue
        cleaned.setdefault(_clean_key(key), value)
    return cleaned


def _as_list(value: Any) -> List[Any]:
    """A JSON list, or a CSV cell with values separated by '|'."""
    if isinstance(value, str):
        return [part.strip() for part in value.split(LIST_SEPARATOR) if part.strip()]
    if isinstance(value, (list, tuple)):
        return [v.strip() if isinstance(v, str) else v for v in value if v != ""]
    return [value]


@dataclass
class TagResult:
    """Normalised tags of one row. ``supplied`` holds the valid ones;
    ``invalid`` names fields that had a value the vocabulary does not know."""

    supplied: Dict[str, Any] = field(default_factory=dict)
    invalid: Set[str] = field(default_factory=set)

    @property
    def present(self) -> bool:
        return bool(self.supplied or self.invalid)


def _normalise_list(values: List[Any], normalise) -> Optional[List[str]]:
    """All values must be known; one unknown value drops the whole field."""
    found: List[str] = []
    for value in values:
        item = normalise(value)
        if item is None:
            return None
        if item not in found:
            found.append(item)
    return found


def _normalise_style_tags(values: List[Any]) -> Optional[List[str]]:
    tags: List[str] = []
    for value in values:
        if not isinstance(value, str) or len(value.strip()) > MAX_STYLE_TAG_LENGTH:
            return None
        tag = value.strip().lower()
        if tag and tag not in tags:
            tags.append(tag)
    return tags[:MAX_STYLE_TAGS]


def _normalise_tryon(value: Any) -> Optional[str]:
    if not isinstance(value, str):
        return None
    key = value.strip().lower().replace("_", "-").replace(" ", "-")
    if key in TRYON_CATEGORIES:
        return key
    return key + "s" if key + "s" in TRYON_CATEGORIES else None


_BULKY_TRUE = {"true", "yes", "y", "1"}
_BULKY_FALSE = {"false", "no", "n", "0"}
_BULKY_AUTO = {"auto", "default", "derived", "derive"}
# Returned by parse_tryon_bulky for a value it does not recognise.
BULKY_INVALID = object()


def parse_tryon_bulky(value: Any) -> Any:
    """A row's tryon_bulky cell: True or False, None for "auto" (derive it
    from the category again), or BULKY_INVALID."""
    if isinstance(value, bool):
        return value
    if isinstance(value, int) and value in (0, 1):
        return bool(value)
    if isinstance(value, str):
        key = value.strip().lower()
        if key in _BULKY_TRUE:
            return True
        if key in _BULKY_FALSE:
            return False
        if key in _BULKY_AUTO:
            return None
    return BULKY_INVALID


def normalise_tags(row: Mapping[str, Any]) -> TagResult:
    """Run every tag column of a cleaned row through its normaliser."""
    raw = dict(row)
    for alias, name in _TAG_ALIASES.items():
        if alias in raw:
            raw.setdefault(name, raw[alias])
    result = TagResult()

    def put(name: str, value: Any) -> None:
        if value is None:
            result.invalid.add(name)
        else:
            result.supplied[name] = value

    for name, normalise in _SCALAR_TAGS.items():
        if name in raw:
            put(name, normalise(raw[name]))
    for name, normalise in _LIST_TAGS.items():
        if name in raw:
            put(name, _normalise_list(_as_list(raw[name]), normalise))
    if "style_tags" in raw:
        put("style_tags", _normalise_style_tags(_as_list(raw["style_tags"])))
    if "tryon_category" in raw:
        put("tryon_category", _normalise_tryon(raw["tryon_category"]))
    if "sub_type" in raw:
        # A sub-type from another category than the row's own is invalid.
        put(
            "sub_type",
            normalize_sub_type(raw["sub_type"], result.supplied.get("category")),
        )
    return result


def _derive_tags(
    supplied: Dict[str, Any], existing: Optional[BrandProduct]
) -> Dict[str, Any]:
    """Supplied tags plus the derived ones, merged over the stored product
    (same rules as b2b_brand_service.patch_product): a sub-type implies its
    category; a category the stored sub-type does not belong to clears it;
    tryon_category is derived unless supplied; an empty season list is filled
    from the collection."""
    values = dict(supplied)

    def current(name: str) -> Any:
        if name in values:
            return values[name]
        return getattr(existing, name) if existing is not None else None

    if "category" in values or "sub_type" in values:
        category, sub_type = current("category"), current("sub_type")
        if values.get("sub_type") and "category" not in values:
            category = SUB_TYPE_CATEGORY[sub_type]
        elif sub_type and SUB_TYPE_CATEGORY.get(sub_type) != category:
            sub_type = None  # the stored sub-type no longer fits
        values["category"], values["sub_type"] = category, sub_type
        if "tryon_category" not in values:
            values["tryon_category"] = tryon_category_for(category, sub_type)
    collection = current("collection")
    if not current("seasons") and collection:
        implied = seasons_for_collection(collection)
        if implied:
            values["seasons"] = implied
    return values


# --- Import -------------------------------------------------------------------


def content_hash(name: str, description: Optional[str], image_urls: List[str]) -> str:
    """sha256 of name|description|gallery (section 3.3). A one-image gallery
    hashes the same as the old name|description|image_url, so rows imported
    before the gallery existed keep their hash and stay 'unchanged'. Including
    the whole gallery means a reordered or extended gallery is detected even
    when the previously chosen image_url is unchanged."""
    joined = f"{name}|{description or ''}|{'|'.join(image_urls)}"
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()


@dataclass
class _Run:
    """Counters and row numbers of one import run."""

    counts: Dict[str, int] = field(
        default_factory=lambda: dict.fromkeys(
            (
                "added",
                "updated",
                "unchanged",
                "out_of_stock",
                "tag_pending",
                "tagged",
                "tag_failed",
                "skipped",
                "image_host_unlisted",
            ),
            0,
        )
    )
    invalid_rows: List[int] = field(default_factory=list)
    duplicate_rows: List[int] = field(default_factory=list)
    tag_rows: List[int] = field(default_factory=list)
    bulky_rows: List[int] = field(default_factory=list)
    size_rows: List[int] = field(default_factory=list)


def _row_list(numbers: List[int]) -> str:
    shown = ", ".join(str(n) for n in numbers[:_MAX_LISTED_ROWS])
    extra = len(numbers) - _MAX_LISTED_ROWS
    return f"{shown} and {extra} more" if extra > 0 else shown


def _error_text(run: _Run) -> Optional[str]:
    """Row numbers only (1-based data rows; a CSV header is not counted)."""
    parts = []
    if run.invalid_rows:
        parts.append(
            "Skipped rows with a missing or invalid sku, name, url, image_url, "
            f"price, currency, in_stock or description: {_row_list(run.invalid_rows)}"
        )
    if run.duplicate_rows:
        parts.append(
            f"Skipped rows repeating an earlier sku: {_row_list(run.duplicate_rows)}"
        )
    if run.tag_rows:
        parts.append(
            "Rows with an unrecognised tag value, left pending: "
            f"{_row_list(run.tag_rows)}"
        )
    if run.bulky_rows:
        parts.append(
            "Rows with an unrecognised tryon_bulky value (use true, false or "
            f"auto), left unchanged: {_row_list(run.bulky_rows)}"
        )
    if run.size_rows:
        parts.append(
            "Rows with invalid size data (sizes left unchanged): "
            f"{_row_list(run.size_rows)}"
        )
    return ". ".join(parts) or None


def _has_nul(value: Any) -> bool:
    """True if a NUL character is anywhere in the row: Postgres text and JSONB
    cannot store it (it used to fail the whole import with a 500)."""
    if isinstance(value, str):
        return "\x00" in value
    if isinstance(value, Mapping):
        return any(_has_nul(k) or _has_nul(v) for k, v in value.items())
    if isinstance(value, (list, tuple)):
        return any(_has_nul(v) for v in value)
    return False


def _validated(row: Any) -> Optional[AdminCatalogImportRow]:
    if not isinstance(row, Mapping) or _has_nul(row):
        return None
    product_fields = {k: row[k] for k in _PRODUCT_FIELDS if k in row}
    try:
        return AdminCatalogImportRow.model_validate(product_fields)
    except ValidationError:
        return None


def _validated_sizes(value: Any) -> Optional[List[ProductSizeRow]]:
    """A row's ``sizes`` list, or None if any entry is invalid, a variant
    SKU repeats or there are more than MAX_PRODUCT_SIZES."""
    if not isinstance(value, list) or not value or len(value) > MAX_PRODUCT_SIZES:
        return None
    sizes: List[ProductSizeRow] = []
    seen: Set[str] = set()
    for entry in value:
        if not isinstance(entry, Mapping) or _has_nul(entry):
            return None
        try:
            size = ProductSizeRow.model_validate(entry)
        except ValidationError:
            return None
        if size.variant_sku in seen:
            return None
        seen.add(size.variant_sku)
        sizes.append(size)
    return sizes


def _size_key(size: Any) -> tuple:
    return (size.variant_sku, size.size_label, size.size_system, size.in_stock)


def _sizes_changed(product: Optional[BrandProduct], sizes: List[ProductSizeRow]) -> bool:
    if product is None:
        return True
    return [_size_key(s) for s in product.sizes] != [_size_key(s) for s in sizes]


def _set_sizes(brand: Brand, product: BrandProduct, sizes: List[ProductSizeRow]) -> None:
    """Replace the product's sizes. Rows are updated in place by variant SKU,
    so a re-sent size never hits the (product_id, variant_sku) constraint."""
    current = {s.variant_sku: s for s in product.sizes}
    rows = []
    for order, size in enumerate(sizes):
        row = current.get(size.variant_sku) or BrandProductSize(
            brand_id=brand.id, variant_sku=size.variant_sku
        )
        row.size_label = size.size_label
        row.size_system = size.size_system
        row.in_stock = size.in_stock
        row.sort_order = order
        rows.append(row)
    product.sizes = rows


def _resolve_gallery(brand: Brand, item: AdminCatalogImportRow) -> List[str]:
    """The product's try-on gallery: the primary image_url first (kept even if
    its host is unlisted, like the existing single-image behaviour), then any
    extra image_urls whose host the brand allows — safe_fetch refuses the rest
    at try-on. Feed order is preserved and duplicates dropped."""
    gallery = [item.image_url]
    seen = {item.image_url}
    for url in item.image_urls or []:
        if url not in seen and _image_host_listed(brand, url):
            seen.add(url)
            gallery.append(url)
    return gallery


def _product_values(
    brand: Brand,
    item: AdminCatalogImportRow,
    raw: Any,
    tags: Optional[TagResult],
    existing: Optional[BrandProduct],
    extra: Optional[Mapping[str, Any]] = None,
) -> Dict[str, Any]:
    """Column values to write for one row (tags only when supplied). ``extra``
    holds non-tag columns the row set, such as tryon_bulky."""
    values = item.model_dump(exclude={"sku", "image_urls"})
    values.update(extra or {})
    gallery = _resolve_gallery(brand, item)
    values["image_urls"] = gallery
    # A manual pick is kept across re-imports; otherwise choose the front image.
    if existing is not None and existing.tryon_image_locked:
        values["image_url"] = existing.image_url
    else:
        values["image_url"] = select_tryon_image(gallery)[0]
    values["content_hash"] = content_hash(item.name, item.description, gallery)
    values["raw"] = raw
    if tags is not None and tags.present:
        values.update(_derive_tags(tags.supplied, existing))
        values["tag_status"] = "pending" if tags.invalid else "manual"
    elif existing is None:
        values["tag_status"] = "pending"
    elif (
        existing.tag_status in ("tagged", "failed")
        and existing.content_hash != values["content_hash"]
    ):
        # The AI tags describe the old name, text or images: tag again.
        # Manual tags are the brand's own and are kept.
        values["tag_status"] = "pending"
    return values


def _is_unchanged(product: BrandProduct, values: Mapping[str, Any]) -> bool:
    return all(getattr(product, name) == value for name, value in values.items())


async def _existing_products(
    db: AsyncSession, brand: Brand, skus: Iterable[str]
) -> Dict[str, BrandProduct]:
    wanted = sorted(set(skus))
    found: Dict[str, BrandProduct] = {}
    for start in range(0, len(wanted), _SKU_CHUNK):
        rows = await db.execute(
            select(BrandProduct)
            .options(selectinload(BrandProduct.sizes))
            .where(
                BrandProduct.brand_id == brand.id,
                BrandProduct.sku.in_(wanted[start : start + _SKU_CHUNK]),
            )
        )
        found.update((p.sku, p) for p in rows.scalars())
    return found


async def _acquire_import_lock(db: AsyncSession, brand: Brand) -> None:
    """The catalog sync lock (section 3.7), held until this transaction ends."""
    locked = (
        await db.execute(
            select(func.pg_try_advisory_xact_lock(func.hashtext("b2b_sync"), brand.id))
        )
    ).scalar_one()
    if not locked or await _running_sync_id(db, brand) is not None:
        raise B2BError(
            409, "sync_running", "A catalog sync or import is running for this brand"
        )


async def _running_sync_id(db: AsyncSession, brand: Brand) -> Optional[int]:
    """Id of a feed sync of this brand still running (and not stale)."""
    cutoff = datetime.now(timezone.utc) - STALE_SYNC_AFTER
    return (
        await db.execute(
            select(BrandCatalogSync.id)
            .where(
                BrandCatalogSync.brand_id == brand.id,
                BrandCatalogSync.status == "running",
                BrandCatalogSync.started_at > cutoff,
            )
            .limit(1)
        )
    ).scalar_one_or_none()


def _apply_row(
    db: AsyncSession,
    brand: Brand,
    sync: BrandCatalogSync,
    run: _Run,
    item: AdminCatalogImportRow,
    raw: Any,
    tags: Optional[TagResult],
    existing: Optional[BrandProduct],
    extra: Optional[Mapping[str, Any]] = None,
    sizes: Optional[List[ProductSizeRow]] = None,
) -> BrandProduct:
    """``sizes`` None keeps the stored sizes; a list replaces them."""
    values = _product_values(brand, item, raw, tags, existing, extra)
    sizes_changed = sizes is not None and _sizes_changed(existing, sizes)
    if existing is not None and _is_unchanged(existing, values) and not sizes_changed:
        run.counts["unchanged"] += 1
        return existing
    product = existing or BrandProduct(brand_id=brand.id, sku=item.sku)
    for name, value in values.items():
        setattr(product, name, value)
    if sizes_changed:
        _set_sizes(brand, product, sizes)
    product.synced_at = sync.started_at
    product.last_sync_id = sync.id
    if existing is None:
        db.add(product)
        run.counts["added"] += 1
    else:
        run.counts["updated"] += 1
    return product


def _image_host_listed(brand: Brand, image_url: str) -> bool:
    """True if the image URL's host is one of the brand's image_hosts (the
    hosts the widget is configured to load product images from)."""
    try:
        host = (urlsplit(image_url).hostname or "").lower()
    except ValueError:
        return False
    return host in {h.lower() for h in (brand.image_hosts or [])}


def _count_status(run: _Run, product: BrandProduct, tags: Optional[TagResult]) -> None:
    if not product.in_stock:
        run.counts["out_of_stock"] += 1
    if product.tag_status == "pending":
        run.counts["tag_pending"] += 1
    elif product.tag_status == "manual" and tags is not None and tags.present:
        run.counts["tagged"] += 1


async def import_products(
    db: AsyncSession,
    brand: Brand,
    rows: List[Any],
    source: ImportSource,
    with_tags: bool,
    trigger: SyncTrigger = "manual_import",
) -> BrandCatalogSync:
    """Upsert ``rows`` into the brand's catalog and record the run under
    ``trigger`` ('manual_import' for file imports, 'server_api' for the
    POST /catalog/products push).

    Counts: added, updated, unchanged, out_of_stock (rows imported as out of
    stock), tag_pending (imported rows left pending), tagged (rows whose
    supplied tags set tag_status=manual), tag_failed (always 0 here),
    skipped (rows not imported; their numbers are in ``error``) and
    image_host_unlisted (a warning: imported rows whose image_url host is not
    in ``brand.image_hosts``; stored in the sync row's counts JSON only)."""
    if source not in ("json", "csv"):
        raise ValueError("source must be 'json' or 'csv'")
    if len(rows) > MAX_IMPORT_ROWS:
        raise B2BError(
            413,
            "too_many_products",
            f"The import has more than {MAX_IMPORT_ROWS} rows",
        )
    await _acquire_import_lock(db, brand)
    sync = BrandCatalogSync(
        brand_id=brand.id,
        trigger=trigger,
        status="running",
        started_at=datetime.now(timezone.utc),
    )
    db.add(sync)
    await db.flush()

    run = _Run()
    await _apply_prepared(db, brand, sync, run, _prepare(rows, rows), with_tags)
    _finish(sync, run)
    await db.commit()
    await db.refresh(sync)
    return sync


@dataclass
class _Prepared:
    """Rows cleaned and validated (in a worker thread for feeds)."""

    cleaned: List[Any]
    originals: List[Any]
    items: List[Optional[AdminCatalogImportRow]]
    # Every SKU named in the source, valid row or not, plus the collapsed
    # size variants: products with these SKUs are never swept out of stock.
    named_skus: Set[str] = field(default_factory=set)
    # Source row number (1-based) of each prepared row, for ``error``: merged
    # size variants are reported under their group's first row.
    numbers: Optional[List[int]] = None


def _prepare(rows: List[Any], originals: List[Any]) -> _Prepared:
    """Clean the rows, merge CSV/JSON size variants (rows with
    ``item_group_id``, ``image_url`` and ``size``), then validate."""
    cleaned = [_clean_row(r) if isinstance(r, Mapping) else r for r in rows]
    named = {
        str(row["sku"]).strip()
        for row in cleaned
        if isinstance(row, Mapping) and row.get("sku") is not None
    }
    merged = collapse_variant_rows(cleaned, require_size=True)
    rows_out = [row for row, _chosen, _skus, _first in merged]
    return _Prepared(
        rows_out,
        [originals[chosen] for _row, chosen, _skus, _first in merged],
        [_validated(r) for r in rows_out],
        named,
        [first + 1 for _row, _chosen, _skus, first in merged],
    )


async def _apply_prepared(
    db: AsyncSession,
    brand: Brand,
    sync: BrandCatalogSync,
    run: _Run,
    prepared: _Prepared,
    with_tags: bool,
) -> None:
    items = prepared.items
    existing = await _existing_products(db, brand, (i.sku for i in items if i))
    seen: Set[str] = set()
    numbers = prepared.numbers or range(1, len(items) + 1)
    rows = zip(numbers, prepared.cleaned, prepared.originals, items)
    for number, row, original, item in rows:
        if item is None:
            run.invalid_rows.append(number)
            continue
        if item.sku in seen:
            run.duplicate_rows.append(number)
            continue
        seen.add(item.sku)
        if not _image_host_listed(brand, item.image_url):
            # A warning, not a skip: the row is imported and counted.
            run.counts["image_host_unlisted"] += 1
        tags = normalise_tags(row) if with_tags else None
        if tags is not None and tags.invalid:
            run.tag_rows.append(number)
        extra: Dict[str, Any] = {}
        if isinstance(row, Mapping) and "tryon_bulky" in row:
            bulky = parse_tryon_bulky(row["tryon_bulky"])
            if bulky is BULKY_INVALID:
                run.bulky_rows.append(number)
            else:
                extra["tryon_bulky"] = bulky
        sizes = None
        if isinstance(row, Mapping) and "sizes" in row:
            sizes = _validated_sizes(row["sizes"])
            if sizes is None:
                run.size_rows.append(number)
        product = _apply_row(
            db, brand, sync, run, item, original, tags, existing.get(item.sku), extra, sizes
        )
        _count_status(run, product, tags)


def _finish(sync: BrandCatalogSync, run: _Run) -> None:
    run.counts["skipped"] = len(run.invalid_rows) + len(run.duplicate_rows)
    sync.counts = run.counts
    sync.error = _error_text(run)
    sync.status = "succeeded"
    sync.finished_at = datetime.now(timezone.utc)


def sync_out(sync: BrandCatalogSync) -> AdminSyncOut:
    """AdminSyncOut for a brand_catalog_syncs row."""
    return AdminSyncOut(
        sync_id=sync.id,
        status=sync.status,
        trigger=sync.trigger,
        started_at=sync.started_at,
        finished_at=sync.finished_at,
        counts=sync.counts or {},
        error=sync.error,
    )


# --- Feed sync (Phase 5, P5-01) ---------------------------------------------

SessionFactory = async_sessionmaker


class SyncFailed(Exception):
    """A feed sync failed; ``message`` is safe to store and show (no URL)."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def parse_feed(data: bytes, feed_format: str) -> _Prepared:
    """Decode and validate a downloaded feed (CPU work: run it in a thread).
    Raises B2BError with a message that never quotes feed content."""
    if not data:
        raise B2BError(422, "validation_error", "The feed is empty")
    if feed_format == "google_xml":
        parsed = parse_google_xml(data)
        rows = [row for row, _raw, _skus in parsed]
        originals = [raw for _row, raw, _skus in parsed]
        variant_skus = {sku for _row, _raw, skus in parsed for sku in skus}
    elif feed_format in ("csv", "json"):
        try:
            text_value = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise _validation_error("The feed is not UTF-8 text") from None
        rows = _parse_json(text_value) if feed_format == "json" else _parse_csv(text_value)
        originals, variant_skus = rows, set()
    else:
        raise _validation_error("The brand's feed format is not csv, json or google_xml")
    if len(rows) > FEED_MAX_ROWS:
        raise B2BError(
            413, "too_many_products", f"The feed has more than {FEED_MAX_ROWS} products"
        )
    prepared = _prepare(rows, originals)
    prepared.named_skus |= variant_skus
    if not any(prepared.items):
        raise _validation_error("The feed has no valid product rows; nothing was changed")
    return prepared


async def start_sync(
    db: AsyncSession, brand: Brand, trigger: FeedTrigger
) -> BrandCatalogSync:
    """Record a running sync for ``brand`` and commit it. 412
    feed_not_configured without a feed; 409 sync_running while an import
    holds the brand lock or another (non-stale) sync is running. The lock is
    taken in this transaction, so two callers cannot both start one."""
    if not brand.feed_url or not brand.feed_format:
        raise B2BError(
            412, "feed_not_configured", "Set a feed URL and format before syncing"
        )
    await _acquire_import_lock(db, brand)
    sync = BrandCatalogSync(
        brand_id=brand.id,
        trigger=trigger,
        status="running",
        started_at=datetime.now(timezone.utc),
    )
    db.add(sync)
    await db.commit()
    await db.refresh(sync)
    return sync


async def _mark_missing_out_of_stock(
    db: AsyncSession, brand: Brand, sync: BrandCatalogSync, keep: Set[str]
) -> int:
    """In-stock products of the brand whose SKU the feed did not name."""
    rows = await db.execute(
        select(BrandProduct.id, BrandProduct.sku).where(
            BrandProduct.brand_id == brand.id, BrandProduct.in_stock.is_(True)
        )
    )
    missing = [pid for pid, sku in rows.all() if sku not in keep]
    for start in range(0, len(missing), _SKU_CHUNK):
        await db.execute(
            update(BrandProduct)
            .where(
                BrandProduct.brand_id == brand.id,
                BrandProduct.id.in_(missing[start : start + _SKU_CHUNK]),
            )
            .values(in_stock=False, synced_at=sync.started_at, last_sync_id=sync.id)
            .execution_options(synchronize_session=False)
        )
    return len(missing)


async def _apply_feed(
    factory: SessionFactory, brand_id: int, sync_id: int, prepared: _Prepared
) -> None:
    async with factory() as db:
        await db.execute(text(f"SET LOCAL lock_timeout = '{SYNC_LOCK_TIMEOUT}'"))
        await db.execute(
            select(func.pg_advisory_xact_lock(func.hashtext("b2b_sync"), brand_id))
        )
        brand = await db.get(Brand, brand_id)
        sync = await db.get(BrandCatalogSync, sync_id)
        if brand is None or sync is None:
            raise SyncFailed("The brand was deleted during the sync")
        if sync.status != "running":
            # The cleanup cron already failed it as stale; do not resurrect it.
            raise SyncFailed("The sync was stopped before it finished")
        run = _Run()
        await _apply_prepared(db, brand, sync, run, prepared, with_tags=False)
        missing = await _mark_missing_out_of_stock(db, brand, sync, prepared.named_skus)
        run.counts["missing"] = missing
        run.counts["out_of_stock"] += missing
        _finish(sync, run)
        await db.commit()


async def mark_sync_failed(factory: SessionFactory, sync_id: int, message: str) -> None:
    async with factory() as db:
        sync = await db.get(BrandCatalogSync, sync_id)
        if sync is not None and sync.status == "running":
            sync.status = "failed"
            sync.error = message
            sync.finished_at = datetime.now(timezone.utc)
            await db.commit()


def _lock_timed_out(exc: Exception) -> bool:
    orig = getattr(exc, "orig", None)
    return "LockNotAvailable" in type(orig).__name__ or "lock timeout" in str(
        orig or ""
    ).lower()


async def run_sync(
    factory: SessionFactory,
    brand_id: int,
    sync_id: int,
    *,
    fetch: Optional[Callable[[str], Any]] = None,
) -> BrandCatalogSync:
    """Fetch, parse and apply the feed for a sync started by ``start_sync``.
    Never raises for a feed problem: the row ends ``succeeded`` or ``failed``
    and is returned. ``factory`` opens sessions (the background task outlives
    the request's session); ``fetch`` is injectable for tests."""
    message: Optional[str] = None
    try:
        async with factory() as db:
            brand = await db.get(Brand, brand_id)
            feed_url = brand.feed_url if brand else None
            feed_format = brand.feed_format if brand else None
        if not feed_url or not feed_format:
            raise SyncFailed("No catalog feed is configured")
        data = await (fetch or fetch_feed)(feed_url)
        prepared = await anyio.to_thread.run_sync(parse_feed, data, feed_format)
        del data
        await _apply_feed(factory, brand_id, sync_id, prepared)
    except FeedFetchFailed as exc:
        message = f"The feed could not be downloaded ({exc.reason})"
    except (B2BError, SyncFailed) as exc:
        message = exc.message
    except Exception as exc:  # noqa: BLE001 - the row must not stay running
        if _lock_timed_out(exc):
            message = "A catalog import was running; try the sync again"
        else:
            # Only the class name: exception text may quote the feed URL.
            logger.error("B2B catalog sync %s failed: %s", sync_id, type(exc).__name__)
            message = "The sync failed with an internal error"
    if message is not None:
        await mark_sync_failed(factory, sync_id, message)
    async with factory() as db:
        return await db.get(BrandCatalogSync, sync_id)


async def get_sync(
    db: AsyncSession, brand: Brand, sync_id: int
) -> BrandCatalogSync:
    """One sync row of this brand; 404 for an unknown id or another brand's."""
    sync = (
        await db.execute(
            select(BrandCatalogSync).where(
                BrandCatalogSync.id == sync_id, BrandCatalogSync.brand_id == brand.id
            )
        )
    ).scalar_one_or_none()
    if sync is None:
        raise B2BError(404, "not_found", "No such catalog sync")
    return sync
