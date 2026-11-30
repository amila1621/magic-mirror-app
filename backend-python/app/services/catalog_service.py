"""
Manual catalog import (B2B Implementation Plan, task P2-06; sections 3.3, 3.7,
3.8 and the import row of 4.4). Used by admin_api/routes/brands.py.

A JSON or CSV file of products is upserted by (brand_id, sku). Products not
in the file are left alone: this is not a full sync, so nothing is marked out
of stock or deleted. Each run writes one brand_catalog_syncs row with
trigger='manual_import' and its counts.

Tags (with ``with_tags``) go through the vocabulary normalisers, so shop
wording ("Sneakers", "Ladies", "FW25", "polyester") is accepted. An
unrecognised tag value drops only that field and leaves the row
tag_status='pending' for the tagger; a row whose supplied tags are all valid
becomes 'manual'. Error text names row numbers only, never values, because
the file is brand data and the text is stored and returned.

Every query on brand_products filters by brand_id. The import holds the same
per-brand advisory lock as the catalog sync (section 3.7) for its
transaction, so an import and a sync never interleave.
"""

import csv
import hashlib
import io
import json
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

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.b2b.tryon_image import select_tryon_image
from app.b2b.vocabulary import (
    SUB_TYPE_CATEGORY,
    TRYON_CATEGORIES,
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
from app.models.brand import Brand
from app.models.brand_catalog_sync import BrandCatalogSync
from app.models.brand_product import BrandProduct
from app.schemas.b2b import MAX_IMPORT_FILE_BYTES, AdminCatalogImportRow, AdminSyncOut

ImportSource = Literal["json", "csv"]

MAX_IMPORT_ROWS = 5000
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


def _resolve_gallery(brand: Brand, item: AdminCatalogImportRow) -> List[str]:
    """The product's try-on gallery: the primary image_url first (kept even if
    its host is unlisted, like the existing single-image behaviour), then any
    extra image_urls whose host the brand allows — safe_fetch refuses the rest
    at try-on. Feed order is preserved and duplicates dropped."""
    gallery = [item.image_url]
    for url in item.image_urls or []:
        if url not in gallery and _image_host_listed(brand, url):
            gallery.append(url)
    return gallery


def _product_values(
    brand: Brand,
    item: AdminCatalogImportRow,
    raw: Any,
    tags: Optional[TagResult],
    existing: Optional[BrandProduct],
) -> Dict[str, Any]:
    """Column values to write for one row (tags only when supplied)."""
    values = item.model_dump(exclude={"sku", "image_urls"})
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
    return values


def _is_unchanged(product: BrandProduct, values: Mapping[str, Any]) -> bool:
    return all(getattr(product, name) == value for name, value in values.items())


async def _existing_products(
    db: AsyncSession, brand: Brand, skus: Iterable[str]
) -> Dict[str, BrandProduct]:
    wanted = sorted(set(skus))
    if not wanted:
        return {}
    rows = await db.execute(
        select(BrandProduct).where(
            BrandProduct.brand_id == brand.id, BrandProduct.sku.in_(wanted)
        )
    )
    return {p.sku: p for p in rows.scalars()}


async def _acquire_import_lock(db: AsyncSession, brand: Brand) -> None:
    """The catalog sync lock (section 3.7), held until this transaction ends."""
    locked = (
        await db.execute(
            select(func.pg_try_advisory_xact_lock(func.hashtext("b2b_sync"), brand.id))
        )
    ).scalar_one()
    if not locked:
        raise B2BError(
            409, "sync_running", "A catalog sync or import is running for this brand"
        )


def _apply_row(
    db: AsyncSession,
    brand: Brand,
    sync: BrandCatalogSync,
    run: _Run,
    item: AdminCatalogImportRow,
    raw: Any,
    tags: Optional[TagResult],
    existing: Optional[BrandProduct],
) -> BrandProduct:
    values = _product_values(brand, item, raw, tags, existing)
    if existing is not None and _is_unchanged(existing, values):
        run.counts["unchanged"] += 1
        return existing
    product = existing or BrandProduct(brand_id=brand.id, sku=item.sku)
    for name, value in values.items():
        setattr(product, name, value)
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
) -> BrandCatalogSync:
    """Upsert ``rows`` into the brand's catalog and record the run.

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
        trigger="manual_import",
        status="running",
        started_at=datetime.now(timezone.utc),
    )
    db.add(sync)
    await db.flush()

    run = _Run()
    cleaned = [_clean_row(r) if isinstance(r, Mapping) else r for r in rows]
    items = [_validated(r) for r in cleaned]
    existing = await _existing_products(db, brand, (i.sku for i in items if i))
    seen: Set[str] = set()
    for number, (row, original, item) in enumerate(zip(cleaned, rows, items), 1):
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
        product = _apply_row(
            db, brand, sync, run, item, original, tags, existing.get(item.sku)
        )
        _count_status(run, product, tags)

    run.counts["skipped"] = len(run.invalid_rows) + len(run.duplicate_rows)
    sync.counts = run.counts
    sync.error = _error_text(run)
    sync.status = "succeeded"
    sync.finished_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(sync)
    return sync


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
