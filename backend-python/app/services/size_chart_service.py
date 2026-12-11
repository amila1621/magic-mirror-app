"""
Brand size charts (size advice plan, S1-02): CSV import, approval, default
charts and chart lookup per product. Routes and the portal page come in
S1-03; extraction from images and PDFs also writes through ``save_chart``.

CSV template (``CHART_CSV_TEMPLATE``): one line per size, a ``size`` column,
then one column per measurement in centimetres. A cell is one value ("90"),
a range ("88-92", an en dash works too) or empty; a decimal comma is
accepted ("88,5"). Column names may end in ``_cm`` and common words are
mapped (bust -> chest, hips -> hip, inside leg -> inseam). The chart's name,
category, audience, size system and kind are not in the file: the caller
passes them.

A chart is identified by (brand, name). Importing the same file again
changes nothing; with ``replace=False`` (the routes' default) an upload under
a name in use is a 409 chart_name_taken instead of replacing that chart. A changed chart goes back to ``pending``: only approved
charts are used, and a wrong chart gives wrong sizes. Any bad cell rejects
the whole file (422 with row numbers only, never values).

Extraction (S1-03, ``extract_chart``): an image (JPEG, PNG, WebP; decoded
and re-encoded by b2b_image) or a PDF goes to Claude
(``Settings.b2b_size_chart_model``) with the ``record_size_chart`` tool. Cells
come back as printed and are parsed here with ``parse_cell``; inches are
converted to centimetres. Cells that do not parse are dropped (the brand
reviews the table anyway); no usable cell is a 422. The file is never stored
or logged.

``chart_for_product``: the product's own chart if approved, else the brand's
approved default chart for the product's category and audience, else the
approved default for that category and audience ``all``, else None.

Every query filters by brand_id.
"""

import base64
import csv
import io
import logging
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.b2b.vocabulary import normalize_audience, normalize_category
from app.core.b2b_errors import B2BError
from app.core.config import get_settings
from app.core.limiter import take_size_chart_read
from app.models.brand import Brand
from app.models.brand_product import BrandProduct
from app.models.brand_size_chart import (
    CHART_KINDS,
    CHART_SOURCES,
    MEASUREMENTS,
    SIZED_CATEGORIES,
    BrandSizeChart,
    BrandSizeChartRow,
)
from app.prompts.b2b import size_chart_extract as extract_prompt
from app.schemas.b2b import strip_invisible
from app.services import b2b_image

logger = logging.getLogger(__name__)

MAX_CHART_FILE_BYTES = 256 * 1024  # CSV
MAX_CHART_UPLOAD_BYTES = 5 * 1024 * 1024  # image or PDF
MAX_CHART_IMAGE_PIXELS = 25_000_000
CHART_IMAGE_SIDE = 1568  # long side sent to Claude: small print stays legible
EXTRACT_MAX_TOKENS = 4000
EXTRACT_TIMEOUT_SECONDS = 90.0  # under nginx's 120 s for upload routes
INCH = Decimal("2.54")
MAX_CHART_SIZES = 60
MAX_CHART_NAME = 100
MAX_SIZE_LABEL = 32
_MAX_LISTED_ROWS = 20

CHART_CSV_TEMPLATE = (
    "size,chest,waist,hip\n"
    "XS,80-84,62-66,86-90\n"
    "S,84-88,66-70,90-94\n"
    "M,88-92,70-74,94-98\n"
)

_COLUMN_ALIASES = {
    "bust": "chest",
    "hips": "hip",
    "shoulders": "shoulder",
    "inside_leg": "inseam",
    "inner_leg": "inseam",
    "leg": "inseam",
    "sleeve_length": "sleeve",
    "arm": "sleeve",
    "body_length": "length",
}
_SIZE_COLUMNS = ("size", "size_label")
_RANGE = re.compile(r"^\s*(\d{1,3}(?:[.,]\d)?)\s*(?:[-–—]\s*(\d{1,3}(?:[.,]\d)?)\s*)?$")


@dataclass(frozen=True)
class ChartCell:
    size_label: str
    measurement: str
    min_cm: Decimal
    max_cm: Decimal
    sort_order: int


@dataclass(frozen=True)
class ChartMeta:
    name: str
    category: str
    audience: str
    size_system: Optional[str]
    kind: str


def _invalid(message: str) -> B2BError:
    return B2BError(422, "validation_error", message)


def _row_list(numbers: List[int]) -> str:
    shown = ", ".join(str(n) for n in numbers[:_MAX_LISTED_ROWS])
    extra = len(numbers) - _MAX_LISTED_ROWS
    return f"{shown} and {extra} more" if extra > 0 else shown


# --- CSV ----------------------------------------------------------------------


def _column(header: object) -> Optional[str]:
    """'Chest (cm)' -> 'chest'; 'size' -> 'size'; unknown -> None."""
    key = re.sub(
        r"[^a-z_]", "", str(header or "").strip().lower().replace(" ", "_").replace("-", "_")
    )
    key = key.removesuffix("_cm").removesuffix("cm").strip("_")
    key = _COLUMN_ALIASES.get(key, key)
    if key in _SIZE_COLUMNS:
        return "size"
    return key if key in MEASUREMENTS else None


def parse_cell(value: str) -> Optional[Tuple[Decimal, Decimal]]:
    """'88-92' -> (88, 92); '90' -> (90, 90); anything else -> None."""
    match = _RANGE.match(value)
    if not match:
        return None
    try:
        low = Decimal(match.group(1).replace(",", "."))
        high = Decimal((match.group(2) or match.group(1)).replace(",", "."))
    except InvalidOperation:
        return None
    if not (0 < low <= high < 300):
        return None
    return low, high


def parse_chart_csv(data: bytes) -> List[ChartCell]:
    """Decode a size chart CSV into cells; 413 over the size or row cap,
    422 for anything malformed (all-or-nothing)."""
    if len(data) > MAX_CHART_FILE_BYTES:
        raise B2BError(413, "chart_too_large", "The size chart file is larger than 256 KB")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise _invalid("The size chart is not UTF-8 text") from None
    try:
        reader = csv.reader(io.StringIO(text, newline=""))
        header = next(reader, None)
        lines = [line for line in reader if any(cell.strip() for cell in line)]
    except csv.Error:
        raise _invalid("The size chart is not valid CSV") from None
    if not header:
        raise _invalid("The size chart has no header line")
    columns = [_column(h) for h in header]
    unknown = [i + 1 for i, (h, c) in enumerate(zip(header, columns)) if c is None and h.strip()]
    if unknown:
        raise _invalid(
            f"Unknown size chart columns (number {_row_list(unknown)}): use size and "
            + ", ".join(MEASUREMENTS)
        )
    if columns.count("size") != 1:
        raise _invalid("The size chart needs exactly one size column")
    measured = [c for c in columns if c not in (None, "size")]
    if len(measured) != len(set(measured)):
        raise _invalid("A measurement appears in two columns")
    if not lines:
        raise _invalid("The size chart has no size rows")
    if len(lines) > MAX_CHART_SIZES:
        raise B2BError(
            413, "chart_too_large", f"The size chart has more than {MAX_CHART_SIZES} sizes"
        )

    cells: List[ChartCell] = []
    bad: List[int] = []
    seen: set = set()
    for number, line in enumerate(lines, 1):
        values = dict(zip(columns, line))
        label = strip_invisible(values.get("size") or "", keep_newlines=False).strip()
        if not label or len(label) > MAX_SIZE_LABEL or label.casefold() in seen:
            bad.append(number)
            continue
        seen.add(label.casefold())
        row_cells = []
        for measurement in measured:
            raw = (values.get(measurement) or "").strip()
            if not raw:
                continue
            parsed = parse_cell(raw)
            if parsed is None:
                break
            row_cells.append(ChartCell(label, measurement, parsed[0], parsed[1], number - 1))
        else:
            if row_cells:
                cells.extend(row_cells)
                continue
        bad.append(number)
    if bad:
        raise _invalid(
            "Size chart rows with a missing or repeated size, no measurement, or a "
            f"value that is not centimetres (like 90 or 88-92): {_row_list(bad)}"
        )
    return cells


# --- Charts -------------------------------------------------------------------


def chart_meta(
    *,
    name: object,
    category: object,
    audience: object = None,
    size_system: object = None,
    kind: object = "body",
) -> ChartMeta:
    """Validate and normalise a chart's descriptive fields (422 otherwise)."""
    clean_name = strip_invisible(name, keep_newlines=False)
    if not isinstance(clean_name, str) or not clean_name.strip():
        raise _invalid("A size chart needs a name")
    clean_name = clean_name.strip()
    if len(clean_name) > MAX_CHART_NAME:
        raise _invalid(f"A size chart name is at most {MAX_CHART_NAME} characters")
    clean_category = normalize_category(category)
    if clean_category not in SIZED_CATEGORIES:
        raise _invalid("Size charts are for " + ", ".join(SIZED_CATEGORIES))
    if audience is None or (isinstance(audience, str) and audience.strip().lower() in ("", "all")):
        clean_audience = "all"
    else:
        clean_audience = normalize_audience(audience)
        if clean_audience is None:
            raise _invalid("Audience must be women, men, unisex, kids or all")
    clean_system = None
    if size_system is not None and str(size_system).strip():
        clean_system = str(size_system).strip().upper()
        if not (2 <= len(clean_system) <= 3 and clean_system.isascii() and clean_system.isalpha()):
            raise _invalid("Size system must be a code like EU, UK or US")
    if kind not in CHART_KINDS:
        raise _invalid("Chart kind must be body or garment")
    return ChartMeta(clean_name, clean_category, clean_audience, clean_system, kind)


def _cell_key(cell) -> tuple:
    return (
        cell.size_label,
        cell.measurement,
        Decimal(cell.min_cm),
        Decimal(cell.max_cm),
        cell.sort_order,
    )


def _same(chart: BrandSizeChart, meta: ChartMeta, source: str, cells: Sequence[ChartCell]) -> bool:
    return (chart.category, chart.audience, chart.size_system, chart.kind, chart.source) == (
        meta.category,
        meta.audience,
        meta.size_system,
        meta.kind,
        source,
    ) and sorted(_cell_key(r) for r in chart.rows) == sorted(_cell_key(c) for c in cells)


def _set_rows(chart: BrandSizeChart, cells: Sequence[ChartCell]) -> None:
    """Replace the rows, updating in place by (size, measurement) so a re-sent
    cell never hits the unique constraint."""
    current: Dict[tuple, BrandSizeChartRow] = {(r.size_label, r.measurement): r for r in chart.rows}
    rows = []
    for cell in cells:
        row = current.get((cell.size_label, cell.measurement)) or BrandSizeChartRow(
            size_label=cell.size_label, measurement=cell.measurement
        )
        row.min_cm = cell.min_cm
        row.max_cm = cell.max_cm
        row.sort_order = cell.sort_order
        rows.append(row)
    chart.rows = rows


async def _chart_by_name(db: AsyncSession, brand: Brand, name: str) -> Optional[BrandSizeChart]:
    return (
        await db.execute(
            select(BrandSizeChart)
            .options(selectinload(BrandSizeChart.rows))
            .where(BrandSizeChart.brand_id == brand.id, BrandSizeChart.name == name)
        )
    ).scalar_one_or_none()


async def save_chart(
    db: AsyncSession,
    brand: Brand,
    meta: ChartMeta,
    cells: Sequence[ChartCell],
    *,
    source: str,
    replace: bool = True,
) -> Tuple[BrandSizeChart, bool]:
    """Create or replace the brand's chart named ``meta.name``. Returns
    (chart, changed). Unchanged: nothing is written. Changed: the chart is
    ``pending`` again, and loses its default flag if its category or
    audience moved. ``replace=False``: a chart with that name is a 409.
    Commits."""
    if source not in CHART_SOURCES:
        raise ValueError("unknown chart source")
    if not cells:
        raise _invalid("A size chart needs at least one measurement")
    chart = await _chart_by_name(db, brand, meta.name)
    if chart is not None and not replace:
        raise _name_taken()
    if chart is not None and _same(chart, meta, source, cells):
        return chart, False
    if chart is None:
        chart = BrandSizeChart(brand_id=brand.id, name=meta.name, rows=[])
        db.add(chart)
    elif (chart.category, chart.audience) != (meta.category, meta.audience):
        chart.is_default = False
    _apply(chart, meta, source, cells)
    await db.commit()
    return await get_chart(db, brand, chart.id), True


def _name_taken() -> B2BError:
    return B2BError(409, "chart_name_taken", "A size chart with this name already exists")


def _apply(chart: BrandSizeChart, meta: ChartMeta, source: str, cells: Sequence[ChartCell]) -> None:
    chart.category = meta.category
    chart.audience = meta.audience
    chart.size_system = meta.size_system
    chart.kind = meta.kind
    chart.source = source
    chart.status = "pending"
    _set_rows(chart, cells)


async def import_chart_csv(
    db: AsyncSession, brand: Brand, data: bytes, meta: ChartMeta, *, replace: bool = True
) -> Tuple[BrandSizeChart, bool]:
    """Parse a CSV in the template and save it as an ``upload`` chart."""
    return await save_chart(
        db, brand, meta, parse_chart_csv(data), source="upload", replace=replace
    )


async def list_charts(db: AsyncSession, brand: Brand) -> List[BrandSizeChart]:
    """Every chart of the brand with its rows, by category, audience, name."""
    result = await db.execute(
        select(BrandSizeChart)
        .options(selectinload(BrandSizeChart.rows))
        .where(BrandSizeChart.brand_id == brand.id)
        .order_by(BrandSizeChart.category, BrandSizeChart.audience, BrandSizeChart.name)
    )
    return list(result.scalars())


async def update_chart(
    db: AsyncSession,
    brand: Brand,
    chart_id: int,
    meta: ChartMeta,
    cells: Sequence[ChartCell],
) -> BrandSizeChart:
    """Edit a chart by id (portal review). A new name used by another chart
    is a 409. Any change sends the chart back to ``pending``; ``source``
    stays as it was (an edited extraction is still an extraction)."""
    if not cells:
        raise _invalid("A size chart needs at least one measurement")
    chart = await get_chart(db, brand, chart_id)
    if meta.name != chart.name:
        other = await _chart_by_name(db, brand, meta.name)
        if other is not None:
            raise _name_taken()
    if meta.name == chart.name and _same(chart, meta, chart.source, cells):
        return chart
    if (chart.category, chart.audience) != (meta.category, meta.audience):
        chart.is_default = False
    chart.name = meta.name
    _apply(chart, meta, chart.source, cells)
    await db.commit()
    return await get_chart(db, brand, chart_id)


async def delete_chart(db: AsyncSession, brand: Brand, chart_id: int) -> None:
    """Delete a chart and its rows; products that used it fall back to the
    default chart (brand_products.size_chart_id is set NULL)."""
    chart = await get_chart(db, brand, chart_id)
    await db.delete(chart)
    await db.commit()


def cells_from_grid(sizes: Sequence[Tuple[str, Dict[str, str]]]) -> List[ChartCell]:
    """[(size label, {measurement: "88-92"})] from the portal editor into
    cells, with the CSV rules (422 with row numbers on any bad value)."""
    if len(sizes) > MAX_CHART_SIZES:
        raise B2BError(
            413, "chart_too_large", f"The size chart has more than {MAX_CHART_SIZES} sizes"
        )
    cells: List[ChartCell] = []
    bad: List[int] = []
    seen: set = set()
    for number, (label, values) in enumerate(sizes, 1):
        label = strip_invisible(label or "", keep_newlines=False).strip()
        row: List[ChartCell] = []
        ok = bool(label) and len(label) <= MAX_SIZE_LABEL and label.casefold() not in seen
        seen.add(label.casefold())
        for measurement, raw in (values or {}).items():
            if not ok:
                break
            raw = (raw or "").strip()
            if not raw:
                continue
            parsed = parse_cell(raw) if measurement in MEASUREMENTS else None
            if parsed is None:
                ok = False
                break
            row.append(ChartCell(label, measurement, parsed[0], parsed[1], number - 1))
        if ok and row:
            cells.extend(row)
        else:
            bad.append(number)
    if bad:
        raise _invalid(
            "Sizes with a missing or repeated name, no measurement, or a value that "
            f"is not centimetres (like 90 or 88-92): {_row_list(bad)}"
        )
    return cells


# --- Extraction (S1-03) -------------------------------------------------------


def upload_kind(data: bytes) -> str:
    """'pdf', 'image' or 'csv' from the bytes themselves (never the declared
    type): PDF magic, then the image formats b2b_image accepts, then text.
    Anything else (HEIC, XLSX, GIF...) is a 415."""
    if data[:5] == b"%PDF-":
        return "pdf"
    if b2b_image.sniff_format(data) is not None:
        return "image"
    if b"\x00" not in data:
        try:
            data.decode("utf-8")
            return "csv"
        except UnicodeDecodeError:
            pass
    raise _unsupported()


def _unsupported() -> B2BError:
    return B2BError(415, "unsupported_media_type", "Upload a CSV, an image or a PDF")


def _extract_unavailable() -> B2BError:
    return B2BError(503, "ai_unavailable", "Reading the size chart failed; try again later")


def _unreadable() -> B2BError:
    return _invalid(
        "No size chart could be read from this file. Try a sharper image or the CSV template."
    )


def cells_from_tool(data: Any) -> Tuple[List[ChartCell], str, int]:
    """(cells, kind, dropped cell count) from the tool input. Values are
    parsed with ``parse_cell``; inches are converted to cm (0.1 cm)."""
    if not isinstance(data, Mapping) or data.get("readable") is not True:
        raise _unreadable()
    inches = data.get("unit") == "in"
    kind = data.get("kind") if data.get("kind") in CHART_KINDS else "body"
    sizes = data.get("sizes")
    if not isinstance(sizes, list):
        raise _unreadable()
    cells: List[ChartCell] = []
    dropped = 0
    seen: set = set()
    order = 0
    for entry in sizes[:MAX_CHART_SIZES]:
        if not isinstance(entry, Mapping):
            continue
        label = strip_invisible(entry.get("size_label") or "", keep_newlines=False)
        label = label.strip() if isinstance(label, str) else ""
        values = entry.get("measurements")
        if not label or len(label) > MAX_SIZE_LABEL or label.casefold() in seen:
            dropped += len(values) if isinstance(values, list) else 0
            continue
        seen.add(label.casefold())
        row: List[ChartCell] = []
        taken: set = set()
        for item in values if isinstance(values, list) else []:
            measurement = item.get("measurement") if isinstance(item, Mapping) else None
            raw = item.get("value") if isinstance(item, Mapping) else None
            parsed = parse_cell(raw) if isinstance(raw, str) else None
            if measurement not in MEASUREMENTS or measurement in taken or parsed is None:
                dropped += 1
                continue
            low, high = parsed
            if inches:
                low = (low * INCH).quantize(Decimal("0.1"))
                high = (high * INCH).quantize(Decimal("0.1"))
                if high >= 300:
                    dropped += 1
                    continue
            taken.add(measurement)
            row.append(ChartCell(label, measurement, low, high, order))
        if row:
            cells.extend(row)
            order += 1
    if not cells:
        raise _unreadable()
    return cells, kind, dropped


async def _file_block(data: bytes) -> Dict[str, Any]:
    kind = upload_kind(data)
    if kind == "pdf":
        return extract_prompt.pdf_block(base64.b64encode(data).decode("ascii"))
    if kind == "image":
        jpeg = await b2b_image.decode_upload(
            data, MAX_CHART_IMAGE_PIXELS, max_side=CHART_IMAGE_SIDE
        )
        return extract_prompt.image_block(base64.b64encode(jpeg).decode("ascii"))
    raise _unsupported()


async def extract_chart(
    db: AsyncSession,
    brand: Brand,
    data: bytes,
    meta: ChartMeta,
    *,
    replace: bool = False,
    client: Any = None,
) -> Tuple[BrandSizeChart, bool, int]:
    """Read a chart from an image or PDF with Claude and save it as a
    ``pending`` ``extracted`` chart. Returns (chart, changed, dropped cells).
    The chart's ``kind`` (body or garment) is the one the model read from the
    file. Nothing about the file is logged."""
    if len(data) > MAX_CHART_UPLOAD_BYTES:
        raise B2BError(413, "chart_too_large", "The size chart file is larger than 5 MB")
    if not replace and await _chart_by_name(db, brand, meta.name) is not None:
        raise _name_taken()
    await db.commit()  # no transaction held open during the model call
    cells, kind, dropped = await read_chart(data, meta, client=client)
    meta = ChartMeta(meta.name, meta.category, meta.audience, meta.size_system, kind)
    chart, changed = await save_chart(db, brand, meta, cells, source="extracted", replace=replace)
    return chart, changed, dropped


async def read_chart(
    data: bytes, meta: ChartMeta, *, client: Any = None
) -> Tuple[List[ChartCell], str, int]:
    """Read an image or PDF chart with Claude, without saving: (cells, kind,
    dropped cell count). One call, no retry, bounded by
    EXTRACT_TIMEOUT_SECONDS: an API failure is 503 ai_unavailable, an
    unreadable chart 422. Also used by scripts/b2b/extract_size_chart.py."""
    from app.services.b2b_ai_client import _get_client, _log_usage, _tool_input
    from app.services.garment_recognition_service import STRICT_TOOLS

    if len(data) > MAX_CHART_UPLOAD_BYTES:
        raise B2BError(413, "chart_too_large", "The size chart file is larger than 5 MB")
    block = await _file_block(data)
    params = {
        "model": get_settings().b2b_size_chart_model,
        "max_tokens": EXTRACT_MAX_TOKENS,
        "system": extract_prompt.system_blocks(),
        "tools": [extract_prompt.record_size_chart_tool(strict=STRICT_TOOLS)],
        # auto, not forced: newer models refuse a forced tool_choice, and the
        # override (B2B_SIZE_CHART_MODEL) may name one. No tool call is 422.
        "tool_choice": dict(extract_prompt.TOOL_CHOICE),
        "messages": [
            {
                "role": "user",
                "content": [
                    block,
                    {
                        "type": "text",
                        "text": extract_prompt.request_text(
                            meta.category, meta.audience, meta.size_system
                        ),
                    },
                ],
            }
        ],
    }
    api = (client or _get_client()).with_options(timeout=EXTRACT_TIMEOUT_SECONDS, max_retries=0)
    try:
        response = await api.messages.create(**params)
    except Exception as exc:  # SDK errors; never log the body
        status = getattr(exc, "status_code", None)
        if status == 400:
            # A bad file, or a request the model refuses (config error):
            # keep the API's own message (it never echoes the file).
            logger.warning(
                "b2b size chart extraction rejected: %s status=400 %s",
                type(exc).__name__,
                str(getattr(exc, "message", ""))[:300],
            )
            raise _unreadable() from None
        logger.warning("b2b size chart extraction failed: %s status=%s", type(exc).__name__, status)
        raise _extract_unavailable() from None
    _log_usage("size_chart", response)
    return cells_from_tool(_tool_input(response, extract_prompt.TOOL_NAME))


async def get_chart(db: AsyncSession, brand: Brand, chart_id: int) -> BrandSizeChart:
    """One chart of this brand with its rows; 404 for an unknown id or
    another brand's."""
    chart = (
        await db.execute(
            select(BrandSizeChart)
            .options(selectinload(BrandSizeChart.rows))
            .where(BrandSizeChart.id == chart_id, BrandSizeChart.brand_id == brand.id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if chart is None:
        raise B2BError(404, "not_found", "No such size chart")
    return chart


async def approve_chart(db: AsyncSession, brand: Brand, chart_id: int) -> BrandSizeChart:
    chart = await get_chart(db, brand, chart_id)
    if chart.status != "approved":
        chart.status = "approved"
        await db.commit()
    return await get_chart(db, brand, chart_id)


async def set_default_chart(db: AsyncSession, brand: Brand, chart_id: int) -> BrandSizeChart:
    """Make the chart the default for its category and audience; the previous
    default of that pair stops being one."""
    chart = await get_chart(db, brand, chart_id)
    if not chart.is_default:
        await db.execute(
            update(BrandSizeChart)
            .where(
                BrandSizeChart.brand_id == brand.id,
                BrandSizeChart.category == chart.category,
                BrandSizeChart.audience == chart.audience,
                BrandSizeChart.is_default.is_(True),
            )
            .values(is_default=False)
            .execution_options(synchronize_session=False)
        )
        await db.flush()
        chart.is_default = True
        await db.commit()
    return await get_chart(db, brand, chart_id)


async def chart_for_product(
    db: AsyncSession, brand: Brand, product: BrandProduct
) -> Optional[BrandSizeChart]:
    """The approved chart size advice uses for ``product`` (rows loaded), or
    None. See the module docstring for the order."""
    if product.brand_id != brand.id:
        raise ValueError("product of another brand")
    query = select(BrandSizeChart).options(selectinload(BrandSizeChart.rows))
    approved = (BrandSizeChart.brand_id == brand.id, BrandSizeChart.status == "approved")
    if product.size_chart_id is not None:
        own = (
            await db.execute(query.where(*approved, BrandSizeChart.id == product.size_chart_id))
        ).scalar_one_or_none()
        if own is not None:
            return own
    if product.category not in SIZED_CATEGORIES:
        return None
    audiences = ["all"]
    if product.audience and product.audience != "all":
        audiences.insert(0, product.audience)
    defaults = {
        chart.audience: chart
        for chart in (
            await db.execute(
                query.where(
                    *approved,
                    BrandSizeChart.is_default.is_(True),
                    BrandSizeChart.category == product.category,
                    BrandSizeChart.audience.in_(audiences),
                )
            )
        ).scalars()
    }
    return next((defaults[a] for a in audiences if a in defaults), None)


# --- Route helpers ------------------------------------------------------------


async def upload_chart(
    db: AsyncSession, brand: Brand, data: bytes, meta: ChartMeta, *, replace: bool
) -> Tuple[BrandSizeChart, bool, int, str]:
    """One upload route for every format: (chart, changed, dropped cells,
    'csv' | 'image' | 'pdf'). The format comes from the bytes."""
    kind = upload_kind(data)
    if kind == "csv":
        chart, changed = await import_chart_csv(db, brand, data, meta, replace=replace)
        return chart, changed, 0, kind
    if not replace and await _chart_by_name(db, brand, meta.name) is not None:
        raise _name_taken()  # before the read budget is spent
    wait = take_size_chart_read(brand.id)
    if wait is not None:
        raise B2BError(429, "rate_limited", "Too many size charts read this hour", retry_after=wait)
    chart, changed, dropped = await extract_chart(db, brand, data, meta, replace=replace)
    return chart, changed, dropped, kind


def chart_out(chart: BrandSizeChart, **extra: Any) -> Dict[str, Any]:
    """A chart as the API shows it: sizes in order, each with its
    measurements as [min_cm, max_cm]."""
    sizes: Dict[str, Dict[str, List[float]]] = {}
    for row in sorted(chart.rows, key=lambda r: (r.sort_order, r.measurement)):
        sizes.setdefault(row.size_label, {})[row.measurement] = [
            float(row.min_cm),
            float(row.max_cm),
        ]
    return {
        "id": chart.id,
        "name": chart.name,
        "category": chart.category,
        "audience": chart.audience,
        "size_system": chart.size_system,
        "kind": chart.kind,
        "source": chart.source,
        "status": chart.status,
        "is_default": chart.is_default,
        "updated_at": chart.updated_at,
        "sizes": [{"size_label": k, "measurements": v} for k, v in sizes.items()],
        **extra,
    }
