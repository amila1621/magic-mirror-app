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
changes nothing. A changed chart goes back to ``pending``: only approved
charts are used, and a wrong chart gives wrong sizes. Any bad cell rejects
the whole file (422 with row numbers only, never values).

``chart_for_product``: the product's own chart if approved, else the brand's
approved default chart for the product's category and audience, else the
approved default for that category and audience ``all``, else None.

Every query filters by brand_id.
"""

import csv
import io
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Dict, List, Optional, Sequence, Tuple

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.b2b.vocabulary import normalize_audience, normalize_category
from app.core.b2b_errors import B2BError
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
from app.schemas.b2b import strip_invisible

MAX_CHART_FILE_BYTES = 256 * 1024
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
) -> Tuple[BrandSizeChart, bool]:
    """Create or replace the brand's chart named ``meta.name``. Returns
    (chart, changed). Unchanged: nothing is written. Changed: the chart is
    ``pending`` again, and loses its default flag if its category or
    audience moved. Commits."""
    if source not in CHART_SOURCES:
        raise ValueError("unknown chart source")
    if not cells:
        raise _invalid("A size chart needs at least one measurement")
    chart = await _chart_by_name(db, brand, meta.name)
    if chart is not None and _same(chart, meta, source, cells):
        return chart, False
    if chart is None:
        chart = BrandSizeChart(brand_id=brand.id, name=meta.name, rows=[])
        db.add(chart)
    elif (chart.category, chart.audience) != (meta.category, meta.audience):
        chart.is_default = False
    chart.category = meta.category
    chart.audience = meta.audience
    chart.size_system = meta.size_system
    chart.kind = meta.kind
    chart.source = source
    chart.status = "pending"
    _set_rows(chart, cells)
    await db.commit()
    return await get_chart(db, brand, chart.id), True


async def import_chart_csv(
    db: AsyncSession, brand: Brand, data: bytes, meta: ChartMeta
) -> Tuple[BrandSizeChart, bool]:
    """Parse a CSV in the template and save it as an ``upload`` chart."""
    return await save_chart(db, brand, meta, parse_chart_csv(data), source="upload")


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
