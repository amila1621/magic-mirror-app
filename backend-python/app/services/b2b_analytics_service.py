"""
B2B brand analytics (B2B Implementation Plan, sections 4.3 and 4.4; task P5-04).

Everything here is counted from ``brand_events``, always filtered by
``brand_id``, over whole UTC days:

- ``get_summary``: the ``GET /analytics/summary`` numbers and top SKUs.
- ``export_rows`` / ``rows_to_csv``: the ``GET /analytics/export.csv`` rows
  (day, type, sku, count) for one ``YYYY-MM`` period.
- ``write_brand_report`` / ``run_monthly_rollup``: the monthly rollup the
  ``usage-rollup`` cron writes to ``B2B_REPORTS_DIR/<period>/``: per brand an
  events CSV, a summary CSV (analytics plus usage against allowances) and a
  self-contained HTML report to send to the brand.

Metric definitions (rates are ratios of counts, not quality scores):

- sessions = ``session_started``; widget_opens = ``widget_opened``
- looks = distinct ``look_id`` among ``match_shown``
- products_shown = ``match_shown``; product_clicks = ``match_clicked``
- add_to_cart = ``add_to_cart``; tryons = ``tryon_completed``
- click_through_rate = product_clicks / products_shown
- add_to_cart_rate = add_to_cart / products_shown
"""

import csv
import html
import io
import os
import tempfile
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from sqlalchemy import Date, case, cast, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.brand_event import BrandEvent
from app.models.brand_product import BrandProduct
from app.models.brand_wardrobe_count import BrandWardrobeCount
from app.schemas.b2b import (
    ANALYTICS_EXPORT_COLUMNS,
    AnalyticsSummary,
    TopSku,
    UsageResponse,
    WardrobeItem,
    WardrobePair,
    WardrobeReport,
    WardrobeTotal,
)
from app.services import b2b_insights_service, b2b_usage_service

TOP_SKU_LIMIT = 10
RATE_DECIMALS = 4

# Wardrobe Insights: a cell (item, pair, category or colour) is shown only with
# at least this many consented scans, so no single shopper can be picked out.
WARDROBE_MIN_SCANS = 20
WARDROBE_TOP_ITEMS = 20
WARDROBE_TOP_PAIRS = 10

_COUNTED_TYPES = (
    "session_started",
    "widget_opened",
    "match_shown",
    "match_clicked",
    "add_to_cart",
    "tryon_completed",
)
_SKU_TYPES = ("match_shown", "match_clicked", "add_to_cart")

# Leading characters that make spreadsheet apps treat a cell as a formula.
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


# --- Wardrobe Insights ----------------------------------------------------------


def _split_key(key: str) -> Tuple[str, Optional[str], str]:
    category, sub_type, colour = key.split("|")
    return category, sub_type or None, colour


async def get_wardrobe(
    db: AsyncSession, brand: Brand, period: str, now: Optional[datetime] = None
) -> WardrobeReport:
    """What consenting shoppers of ``brand`` wore in ``period`` (YYYY-MM),
    from the anonymous monthly counters. Cells under ``WARDROBE_MIN_SCANS``
    are dropped (counted in hidden_*); with fewer consented scans than that
    in total, every list is empty. Shares are of that month's consented
    scans. Category and colour totals sum only the shown item cells, so a
    hidden cell can't be worked out by subtraction (a scan with two tops
    counts twice in "top"). The current month is never reported: watching it
    change would show what one shopper wore."""
    first, _ = period_bounds(period)
    k = WARDROBE_MIN_SCANS
    enabled = b2b_insights_service.insights_enabled(brand)
    if period >= b2b_usage_service.current_period(now):
        return WardrobeReport(
            period=period, enabled=enabled, month_closed=False, min_scans=k, scans=0
        )
    cells = (
        await db.execute(
            select(
                BrandWardrobeCount.kind,
                BrandWardrobeCount.item_a,
                BrandWardrobeCount.item_b,
                BrandWardrobeCount.scans,
            ).where(
                BrandWardrobeCount.brand_id == brand.id,
                BrandWardrobeCount.month == first,
            )
        )
    ).all()
    total = sum(c.scans for c in cells if c.kind == "scan")
    base = dict(
        period=period,
        enabled=enabled,
        month_closed=True,
        min_scans=k,
        scans=total,
    )
    if total < k:
        return WardrobeReport(**base)

    stocked = {
        (row.category, row.main_colour)
        for row in (
            await db.execute(
                select(BrandProduct.category, BrandProduct.main_colour)
                .where(
                    BrandProduct.brand_id == brand.id, BrandProduct.in_stock.is_(True)
                )
                .distinct()
            )
        ).all()
    }

    def share(n: int) -> float:
        return round(min(1.0, n / total), RATE_DECIMALS)

    def item(key: str, n: int) -> WardrobeItem:
        category, sub_type, colour = _split_key(key)
        return WardrobeItem(
            category=category,
            sub_type=sub_type,
            main_colour=colour,
            scans=n,
            share=share(n),
            in_catalog=(category, colour) in stocked,
        )

    def totals(counts: Dict[str, int]) -> List[WardrobeTotal]:
        kept = sorted(
            ((n, name) for name, n in counts.items() if n >= k),
            key=lambda t: (-t[0], t[1]),
        )
        return [WardrobeTotal(name=name, scans=n, share=share(n)) for n, name in kept]

    items = [(c.item_a, c.scans) for c in cells if c.kind == "item"]
    item_scans = dict(items)
    pairs = [(c.item_a, c.item_b, c.scans) for c in cells if c.kind == "pair"]
    by_category: Dict[str, int] = {}
    by_colour: Dict[str, int] = {}
    for key, n in items:
        if n < k:
            continue  # a hidden cell must not be recoverable from a total
        category, _, colour = _split_key(key)
        by_category[category] = by_category.get(category, 0) + n
        by_colour[colour] = by_colour.get(colour, 0) + n

    shown_items = sorted(
        ((n, key) for key, n in items if n >= k), key=lambda t: (-t[0], t[1])
    )
    shown_pairs = sorted(
        ((n, a, b) for a, b, n in pairs if n >= k), key=lambda t: (-t[0], t[1], t[2])
    )
    # A garment of a shown pair was in at least as many scans as the pair, so
    # its own count is over the threshold too.
    return WardrobeReport(
        **base,
        categories=totals(by_category),
        colours=totals(by_colour),
        items=[item(key, n) for n, key in shown_items[:WARDROBE_TOP_ITEMS]],
        pairs=[
            WardrobePair(
                first=item(a, item_scans.get(a, n)),
                second=item(b, item_scans.get(b, n)),
                scans=n,
                share=share(n),
            )
            for n, a, b in shown_pairs[:WARDROBE_TOP_PAIRS]
        ],
        hidden_items=sum(1 for _, n in items if n < k),
        hidden_pairs=sum(1 for _, _, n in pairs if n < k),
    )


# --- Periods and day ranges ---------------------------------------------------


def period_bounds(period: str) -> Tuple[date, date]:
    """``"2026-11"`` -> (2026-11-01, 2026-11-30), both inclusive."""
    year, month = (int(part) for part in period.split("-"))
    first = date(year, month, 1)
    next_first = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    return first, next_first - timedelta(days=1)


def previous_period(now: Optional[datetime] = None) -> str:
    """The calendar month before ``now`` (UTC), as ``YYYY-MM``."""
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    first_of_month = date(now.year, now.month, 1)
    return (first_of_month - timedelta(days=1)).strftime("%Y-%m")


def _utc_range(from_date: date, to_date: date) -> Tuple[datetime, datetime]:
    """Inclusive UTC days -> [start, end) datetimes."""
    start = datetime.combine(from_date, time.min, tzinfo=timezone.utc)
    end = datetime.combine(to_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
    return start, end


def _ratio(numerator: int, denominator: int) -> float:
    return round(numerator / denominator, RATE_DECIMALS) if denominator else 0.0


# --- Summary ------------------------------------------------------------------


async def get_summary(
    db: AsyncSession, brand: Brand, from_date: date, to_date: date
) -> AnalyticsSummary:
    """Counts, rates and top SKUs for ``brand`` over inclusive UTC days."""
    start, end = _utc_range(from_date, to_date)
    in_range = (
        BrandEvent.brand_id == brand.id,
        BrandEvent.created_at >= start,
        BrandEvent.created_at < end,
    )

    by_type: Dict[str, int] = {t: 0 for t in _COUNTED_TYPES}
    result = await db.execute(
        select(BrandEvent.type, func.count())
        .where(*in_range, BrandEvent.type.in_(_COUNTED_TYPES))
        .group_by(BrandEvent.type)
    )
    for event_type, count in result.all():
        by_type[event_type] = int(count)

    looks = await db.scalar(
        select(func.count(distinct(BrandEvent.look_id))).where(
            *in_range,
            BrandEvent.type == "match_shown",
            BrandEvent.look_id.is_not(None),
        )
    )

    shown = by_type["match_shown"]
    clicks = by_type["match_clicked"]
    carts = by_type["add_to_cart"]
    return AnalyticsSummary(
        sessions=by_type["session_started"],
        widget_opens=by_type["widget_opened"],
        looks=int(looks or 0),
        products_shown=shown,
        product_clicks=clicks,
        add_to_cart=carts,
        tryons=by_type["tryon_completed"],
        click_through_rate=_ratio(clicks, shown),
        add_to_cart_rate=_ratio(carts, shown),
        top_skus=await _top_skus(db, brand.id, start, end),
    )


async def _top_skus(
    db: AsyncSession, brand_id: int, start: datetime, end: datetime
) -> List[TopSku]:
    def _count(event_type: str):
        return func.sum(case((BrandEvent.type == event_type, 1), else_=0))

    shown, clicked, added = (_count(t) for t in _SKU_TYPES)
    result = await db.execute(
        select(BrandEvent.sku, shown, clicked, added)
        .where(
            BrandEvent.brand_id == brand_id,
            BrandEvent.created_at >= start,
            BrandEvent.created_at < end,
            BrandEvent.type.in_(_SKU_TYPES),
            BrandEvent.sku.is_not(None),
        )
        .group_by(BrandEvent.sku)
        .order_by(shown.desc(), clicked.desc(), added.desc(), BrandEvent.sku)
        .limit(TOP_SKU_LIMIT)
    )
    top = result.all()
    if not top:
        return []

    skus = [row[0] for row in top]
    names = dict(
        (
            await db.execute(
                select(BrandProduct.sku, BrandProduct.name).where(
                    BrandProduct.brand_id == brand_id, BrandProduct.sku.in_(skus)
                )
            )
        ).all()
    )
    # A SKU removed from the catalog since keeps its events; show the SKU as its name.
    return [
        TopSku(
            sku=sku,
            name=names.get(sku) or sku,
            shown=int(s or 0),
            clicked=int(c or 0),
            added=int(a or 0),
        )
        for sku, s, c, a in top
    ]


async def get_feedback_counts(
    db: AsyncSession, brand: Brand, from_date: date, to_date: date
) -> Dict[str, int]:
    """Thumbs up/down on looks: ``{"up": n, "down": n}``."""
    start, end = _utc_range(from_date, to_date)
    value = BrandEvent.payload["value"].astext
    result = await db.execute(
        select(value, func.count())
        .where(
            BrandEvent.brand_id == brand.id,
            BrandEvent.created_at >= start,
            BrandEvent.created_at < end,
            BrandEvent.type == "feedback",
            value.in_(("up", "down")),
        )
        .group_by(value)
    )
    counts = {"up": 0, "down": 0}
    for key, count in result.all():
        counts[key] = int(count)
    return counts


# --- CSV export ---------------------------------------------------------------


async def export_rows(
    db: AsyncSession, brand: Brand, period: str
) -> List[Tuple[str, str, str, int]]:
    """(day, type, sku, count) for ``period``, grouped by UTC day, type and SKU."""
    start, end = _utc_range(*period_bounds(period))
    day = cast(func.timezone("UTC", BrandEvent.created_at), Date)
    result = await db.execute(
        select(day, BrandEvent.type, BrandEvent.sku, func.count())
        .where(
            BrandEvent.brand_id == brand.id,
            BrandEvent.created_at >= start,
            BrandEvent.created_at < end,
        )
        .group_by(day, BrandEvent.type, BrandEvent.sku)
        .order_by(day, BrandEvent.type, BrandEvent.sku.nulls_first())
    )
    return [(d.isoformat(), t, sku or "", int(n)) for d, t, sku, n in result.all()]


def _cell(value) -> str:
    text = "" if value is None else str(value)
    return "'" + text if text.startswith(_FORMULA_PREFIXES) else text


def rows_to_csv(header: Sequence[str], rows: Sequence[Sequence]) -> str:
    """CSV text with a header row. Text cells that a spreadsheet would run as a
    formula get a leading apostrophe."""
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(header)
    for row in rows:
        writer.writerow([v if isinstance(v, (int, float)) else _cell(v) for v in row])
    return out.getvalue()


def events_csv(rows: Sequence[Sequence]) -> str:
    return rows_to_csv(ANALYTICS_EXPORT_COLUMNS, rows)


# --- Monthly rollup -----------------------------------------------------------


@dataclass
class MonthlyReport:
    brand_name: str
    slug: str
    period: str
    summary: AnalyticsSummary
    feedback: Dict[str, int]
    usage: UsageResponse
    events: List[Tuple[str, str, str, int]] = field(default_factory=list)
    wardrobe: Optional[WardrobeReport] = None

    @property
    def looks_per_session(self) -> float:
        return _ratio(self.summary.looks, self.summary.sessions)


async def build_monthly_report(
    db: AsyncSession, brand: Brand, period: str
) -> MonthlyReport:
    first, last = period_bounds(period)
    return MonthlyReport(
        brand_name=brand.name,
        slug=brand.slug,
        period=period,
        summary=await get_summary(db, brand, first, last),
        feedback=await get_feedback_counts(db, brand, first, last),
        usage=await b2b_usage_service.get_usage(db, brand, period),
        events=await export_rows(db, brand, period),
        wardrobe=await get_wardrobe(db, brand, period),
    )


def summary_csv(report: MonthlyReport) -> str:
    s = report.summary
    rows: List[Tuple[str, object]] = [
        ("period", report.period),
        ("sessions", s.sessions),
        ("widget_opens", s.widget_opens),
        ("looks", s.looks),
        ("looks_per_session", report.looks_per_session),
        ("products_shown", s.products_shown),
        ("product_clicks", s.product_clicks),
        ("add_to_cart", s.add_to_cart),
        ("tryons", s.tryons),
        ("click_through_rate", s.click_through_rate),
        ("add_to_cart_rate", s.add_to_cart_rate),
        ("feedback_up", report.feedback["up"]),
        ("feedback_down", report.feedback["down"]),
    ]
    for name, usage in report.usage.features.model_dump().items():
        if not usage:
            continue
        rows.append((f"usage_{name}_count", usage.get("count", 0)))
        if usage.get("limit") is not None:
            rows.append((f"usage_{name}_limit", usage["limit"]))
        if usage.get("overage") is not None:
            rows.append((f"usage_{name}_overage", usage["overage"]))
    return rows_to_csv(("metric", "value"), rows)


def _pct(rate: float) -> str:
    return f"{rate * 100:.1f}%"


def _words(value: Optional[str]) -> str:
    return (value or "").replace("_", " ")


def _plural(n: int, word: str) -> str:
    return f"{n:,} {word}{'' if n == 1 else 's'}"


def _garment(item: WardrobeItem) -> str:
    return f"{_words(item.main_colour)} {_words(item.sub_type or item.category)}"


def _wardrobe_html(w: Optional[WardrobeReport]) -> str:
    """The "What shoppers wore" section; empty when the brand has Wardrobe
    Insights off and no counts."""
    if w is None or (not w.enabled and w.scans == 0):
        return ""
    e = html.escape
    head = "<h2>What shoppers wore</h2>"
    if w.scans < w.min_scans:
        return (
            f"{head}<p class='empty'>Fewer than {w.min_scans} shoppers opted in this "
            "month, so nothing is shown.</p>"
        )
    if w.items:
        item_rows = "".join(
            f"<tr><td>{e(_garment(i))}</td><td>{e(_words(i.category))}</td>"
            f"<td class='num'>{i.scans:,}</td><td class='num'>{_pct(i.share)}</td>"
            f"<td>{'yes' if i.in_catalog else 'no'}</td></tr>"
            for i in w.items
        )
    else:
        item_rows = (
            "<tr><td colspan='5' class='empty'>No item reached the threshold</td></tr>"
        )
    pairs = ""
    if w.pairs:
        pair_rows = "".join(
            f"<tr><td>{e(_garment(p.first))} + {e(_garment(p.second))}</td>"
            f"<td class='num'>{p.scans:,}</td><td class='num'>{_pct(p.share)}</td></tr>"
            for p in w.pairs
        )
        pairs = (
            "<h3>Worn together</h3><div class='scroll'><table><thead><tr><th>Pair</th>"
            "<th class='num'>Scans</th><th class='num'>Share</th></tr></thead>"
            f"<tbody>{pair_rows}</tbody></table></div>"
        )
    return (
        f"{head}<p class='note'>{w.scans:,} shoppers opted in. Items worn by fewer than "
        f"{w.min_scans} of them are not shown ({_plural(w.hidden_items, 'item')}, "
        f"{_plural(w.hidden_pairs, 'pair')}). \"In your catalogue: no\" means you have no "
        "in-stock product of that category and colour.</p>"
        "<div class='scroll'><table><thead><tr><th>Item</th><th>Category</th>"
        "<th class='num'>Scans</th><th class='num'>Share</th><th>In your catalogue</th>"
        f"</tr></thead><tbody>{item_rows}</tbody></table></div>{pairs}"
    )


def report_html(report: MonthlyReport) -> str:
    """A self-contained HTML page (no scripts, no external assets)."""
    e = html.escape
    s = report.summary
    tiles = [
        ("Sessions", f"{s.sessions:,}"),
        ("Widget opens", f"{s.widget_opens:,}"),
        ("Styled looks", f"{s.looks:,}"),
        ("Looks per session", f"{report.looks_per_session:.2f}"),
        ("Products shown", f"{s.products_shown:,}"),
        ("Product clicks", f"{s.product_clicks:,}"),
        ("Click-through rate", _pct(s.click_through_rate)),
        ("Add to cart", f"{s.add_to_cart:,}"),
        ("Add-to-cart rate", _pct(s.add_to_cart_rate)),
        ("Try-ons", f"{s.tryons:,}"),
        ("Feedback 👍 / 👎", f"{report.feedback['up']:,} / {report.feedback['down']:,}"),
    ]
    tile_html = "".join(
        f'<div class="tile"><div class="label">{e(label)}</div>'
        f'<div class="value">{e(value)}</div></div>'
        for label, value in tiles
    )
    if s.top_skus:
        sku_rows = "".join(
            f"<tr><td>{e(t.name)}</td><td class='mono'>{e(t.sku)}</td>"
            f"<td class='num'>{t.shown:,}</td><td class='num'>{t.clicked:,}</td>"
            f"<td class='num'>{t.added:,}</td></tr>"
            for t in s.top_skus
        )
    else:
        sku_rows = "<tr><td colspan='5' class='empty'>No products shown this month</td></tr>"

    usage_rows = ""
    for name, usage in report.usage.features.model_dump().items():
        if not usage:
            continue
        limit = usage.get("limit")
        usage_rows += (
            f"<tr><td>{e(name.replace('_', ' ').capitalize())}</td>"
            f"<td class='num'>{usage.get('count', 0):,}</td>"
            f"<td class='num'>{'—' if limit is None else f'{limit:,}'}</td></tr>"
        )

    first, last = period_bounds(report.period)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(report.brand_name)} · MagicMirror report {e(report.period)}</title>
<style>
  :root {{ --fg:#1d1d1f; --muted:#6e6e73; --line:#e5e5ea; --bg:#ffffff; --tile:#f5f5f7; }}
  @media (prefers-color-scheme: dark) {{
    :root {{ --fg:#f5f5f7; --muted:#a1a1a6; --line:#3a3a3c; --bg:#1c1c1e; --tile:#2c2c2e; }}
  }}
  body {{ margin:0; background:var(--bg); color:var(--fg);
         font:15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }}
  main {{ max-width:900px; margin:0 auto; padding:32px 16px 48px; }}
  h1 {{ font-size:26px; margin:0 0 4px; }}
  h2 {{ font-size:18px; margin:36px 0 12px; }}
  h3 {{ font-size:15px; margin:20px 0 8px; }}
  .sub {{ color:var(--muted); margin:0; }}
  .tiles {{ display:grid; grid-template-columns:repeat(auto-fill, minmax(160px, 1fr)); gap:12px; margin-top:24px; }}
  .tile {{ background:var(--tile); border-radius:12px; padding:14px 16px; }}
  .label {{ color:var(--muted); font-size:13px; }}
  .value {{ font-size:24px; font-weight:600; font-variant-numeric:tabular-nums; }}
  .scroll {{ overflow-x:auto; }}
  table {{ width:100%; border-collapse:collapse; }}
  th, td {{ text-align:left; padding:8px 10px; border-bottom:1px solid var(--line); }}
  th {{ color:var(--muted); font-weight:500; font-size:13px; }}
  .num {{ text-align:right; font-variant-numeric:tabular-nums; }}
  .mono {{ font-family:ui-monospace, Menlo, monospace; font-size:13px; }}
  .empty {{ color:var(--muted); }}
  .note {{ color:var(--muted); font-size:13px; }}
  ul {{ padding-left:20px; }}
</style>
</head>
<body>
<main>
  <h1>{e(report.brand_name)}: MagicMirror monthly report</h1>
  <p class="sub">{e(first.isoformat())} to {e(last.isoformat())} (UTC)</p>

  <div class="tiles">{tile_html}</div>
  <p class="note">Rates are shares of products shown: clicks ÷ shown and add-to-cart ÷ shown.</p>

  <h2>Top products</h2>
  <div class="scroll"><table>
    <thead><tr><th>Product</th><th>SKU</th><th class="num">Shown</th>
    <th class="num">Clicked</th><th class="num">Added to cart</th></tr></thead>
    <tbody>{sku_rows}</tbody>
  </table></div>

  <h2>Usage against allowances</h2>
  <div class="scroll"><table>
    <thead><tr><th>Feature</th><th class="num">Used</th><th class="num">Allowance</th></tr></thead>
    <tbody>{usage_rows}</tbody>
  </table></div>

  {_wardrobe_html(report.wardrobe)}

  <h2>Measures that need your data</h2>
  <ul>
    <li>Share of product-page visitors who opened the widget (needs your product-page visitor count)</li>
    <li>Conversion and basket size of widget users against comparable non-users</li>
    <li>Returns on the piloted products</li>
  </ul>
  <p class="note">The daily breakdown by event and SKU is in the attached CSV.</p>
</main>
</body>
</html>
"""


def _write_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
            fh.write(text)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


async def write_brand_report(
    db: AsyncSession, brand: Brand, period: str, out_dir: Path
) -> List[str]:
    """Write one brand's three rollup files; return their paths relative to ``out_dir``."""
    report = await build_monthly_report(db, brand, period)
    files = {
        f"{period}/{brand.slug}_events.csv": events_csv(report.events),
        f"{period}/{brand.slug}_summary.csv": summary_csv(report),
        f"{period}/{brand.slug}_report.html": report_html(report),
    }
    for relative, text in files.items():
        _write_atomic(out_dir / relative, text)
    return list(files)


async def run_monthly_rollup(
    db: AsyncSession, period: str, out_dir: Path
) -> List[str]:
    """Rollup files for every brand that is not offboarded (a brand paused
    mid-month still had usage to report). Brand-level: lists brands."""
    brands = (
        await db.execute(
            select(Brand).where(Brand.status != "offboarded").order_by(Brand.slug)
        )
    ).scalars()
    written: List[str] = []
    for brand in brands:
        written.extend(await write_brand_report(db, brand, period, out_dir))
    return written
