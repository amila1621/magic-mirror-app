"""
Shopper Wardrobe Insights, Phase 1: the shopper's opt-in and the anonymous
monthly counts (design doc "Shopper Wardrobe Insights — Design & Plan").

``consent`` / ``withdraw``
    POST / DELETE /insights-consent. The opt-in is separate from try-on
    consent: its own text, its own version (``INSIGHTS_CONSENT_VERSION``,
    platform-wide because the text ships in the widget), its own columns on
    the session. Withdrawing always works, even with the feature off.

``record_scan``
    Called by /recognize. Only when the brand has ``wardrobe_insights`` on
    and the session consented to the current version, and only for the
    session's first such scan (claimed atomically on ``insights_recorded``),
    it adds 1 to the month's ``scan`` cell, each distinct garment's ``item``
    cell and each pair's ``pair`` cell in ``brand_wardrobe_counts``. Nothing
    per scan or per shopper is written: no session id, no visitor hash, and
    timestamps are the first of the month.
"""

import logging
from datetime import date, datetime, timezone
from itertools import combinations
from typing import Iterable, List, Optional, Sequence, Tuple

from sqlalchemy import update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError
from app.models.brand import DEFAULT_ENABLED_FEATURES, Brand
from app.models.brand_session import BrandSession
from app.models.brand_wardrobe_count import BrandWardrobeCount
from app.schemas.b2b import InsightsConsentResponse

logger = logging.getLogger(__name__)

FEATURE = "wardrobe_insights"
# Bump whenever the widget's insights.* consent strings change: sessions that
# agreed to an older text stop being counted until they agree again.
INSIGHTS_CONSENT_VERSION = "2026-12-13"

Cell = Tuple[str, str, str]  # (kind, item_a, item_b)


def insights_enabled(brand: Brand) -> bool:
    features = {**DEFAULT_ENABLED_FEATURES, **(brand.enabled_features or {})}
    return bool(features.get(FEATURE))


def _now() -> datetime:
    return datetime.now(timezone.utc)


# --- Opt-in -------------------------------------------------------------------


async def consent(
    db: AsyncSession, session: BrandSession, brand: Brand, consent_version: str
) -> InsightsConsentResponse:
    """POST /insights-consent. 403 feature_disabled when the brand has
    Wardrobe Insights off; 409 consent_version_mismatch unless
    ``consent_version`` is ``INSIGHTS_CONSENT_VERSION``."""
    if not insights_enabled(brand):
        raise B2BError(
            403, "feature_disabled", "Wardrobe insights are not enabled for this brand"
        )
    if consent_version != INSIGHTS_CONSENT_VERSION:
        raise B2BError(
            409,
            "consent_version_mismatch",
            "The consent text has changed, please review it again",
        )
    now = _now()
    await db.execute(
        update(BrandSession)
        .where(BrandSession.id == session.id, BrandSession.brand_id == brand.id)
        .values(
            consent_insights_at=now, consent_insights_version=INSIGHTS_CONSENT_VERSION
        )
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    session.consent_insights_at = now
    session.consent_insights_version = INSIGHTS_CONSENT_VERSION
    logger.info("B2B insights consent brand_id=%s", brand.id)
    return InsightsConsentResponse(consented_at=now)


async def withdraw(db: AsyncSession, session: BrandSession, brand: Brand) -> None:
    """DELETE /insights-consent: clears the opt-in; idempotent. Counts already
    added are anonymous and stay. ``insights_recorded`` stays too, so agreeing
    again in the same session never counts a second scan."""
    await db.execute(
        update(BrandSession)
        .where(BrandSession.id == session.id, BrandSession.brand_id == brand.id)
        .values(consent_insights_at=None, consent_insights_version=None)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    session.consent_insights_at = None
    session.consent_insights_version = None
    logger.info("B2B insights consent withdrawn brand_id=%s", brand.id)


# --- Counting -----------------------------------------------------------------


def garment_key(garment) -> str:
    """``category|sub_type|main_colour``, all from the closed vocabulary."""
    return f"{garment.category}|{garment.sub_type or ''}|{garment.main_colour}"


def scan_cells(garments: Iterable) -> List[Cell]:
    """The cells one scan adds 1 to: the scan, each distinct garment, each
    pair of distinct garments (sorted, so a pair has one spelling)."""
    keys = sorted({garment_key(g) for g in garments})
    cells: List[Cell] = [("scan", "", "")]
    cells += [("item", k, "") for k in keys]
    cells += [("pair", a, b) for a, b in combinations(keys, 2)]
    return cells


async def record_scan(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    garments: Sequence,
    now: Optional[datetime] = None,
) -> bool:
    """Count this scan if the rules in the module docstring allow it. Returns
    whether it was counted. The caller commits (with the scan's own rows)."""
    if not garments or not insights_enabled(brand):
        return False
    claimed = await db.execute(
        update(BrandSession)
        .where(
            BrandSession.id == session.id,
            BrandSession.brand_id == brand.id,
            BrandSession.insights_recorded.is_(False),
            BrandSession.consent_insights_at.is_not(None),
            BrandSession.consent_insights_version == INSIGHTS_CONSENT_VERSION,
        )
        .values(insights_recorded=True)
        .returning(BrandSession.id)
        .execution_options(synchronize_session=False)
    )
    if claimed.first() is None:
        return False
    session.insights_recorded = True

    now = now or _now()
    month = date(now.year, now.month, 1)
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    rows = [
        {
            "brand_id": brand.id,
            "month": month,
            "kind": kind,
            "item_a": item_a,
            "item_b": item_b,
            "scans": 1,
            "created_at": month_start,
            "updated_at": month_start,
        }
        for kind, item_a, item_b in scan_cells(garments)
    ]
    statement = insert(BrandWardrobeCount).values(rows)
    await db.execute(
        statement.on_conflict_do_update(
            constraint="uq_brand_wardrobe_counts_cell",
            set_={
                "scans": BrandWardrobeCount.scans + 1,
                "updated_at": statement.excluded.updated_at,
            },
        )
    )
    return True
