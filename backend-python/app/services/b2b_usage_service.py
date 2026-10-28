"""
B2B monthly usage counters (B2B Implementation Plan, section 3.6).

``consume`` increments ``brand_usage`` atomically with the two statements from
the spec: an ``INSERT ... ON CONFLICT DO NOTHING`` that makes sure the row
exists, then one conditional ``UPDATE ... RETURNING``. Postgres row locking
on the UPDATE serialises concurrent consumers, so a hard limit is never
overshot. No returned row means the hard limit is reached: 429
``quota_exceeded``.

Limits come from ``brand.allowances[feature]`` and fall back to
``settings.B2B_DEFAULT_ALLOWANCES``. Features with no allowance anywhere
(``match``, ``style_owned``, ``tagging`` by default) are counted, never
blocked. A failed AI call does not refund the unit (accepted at pilot scale).
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, Mapping, Optional

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.b2b.vocabulary import USAGE_FEATURES
from app.core.b2b_errors import B2BError
from app.core.config import get_settings
from app.models.brand import Brand
from app.models.brand_usage import BrandUsage
from app.schemas.b2b import (
    FeatureAllowanceUsage,
    FeatureCountUsage,
    UsageFeatures,
    UsageResponse,
)

logger = logging.getLogger(__name__)

_ENSURE_ROW_SQL = text(
    "INSERT INTO brand_usage (brand_id, period, feature, count, created_at, updated_at) "
    "VALUES (:b, :p, :f, 0, now(), now()) "
    "ON CONFLICT (brand_id, period, feature) DO NOTHING"
)
_CONSUME_SQL = text(
    "UPDATE brand_usage SET count = count + :n, updated_at = now() "
    "WHERE brand_id = :b AND period = :p AND feature = :f "
    "AND (:hard = false OR count + :n <= :limit) "
    "RETURNING count"
)


@dataclass(frozen=True)
class AllowanceLimit:
    limit: int
    hard: bool


def current_period(now: Optional[datetime] = None) -> str:
    """``YYYY-MM`` in UTC."""
    return (
        (now or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m")
    )


def seconds_until_next_period(now: Optional[datetime] = None) -> int:
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    year, month = (now.year + 1, 1) if now.month == 12 else (now.year, now.month + 1)
    start = datetime(year, month, 1, tzinfo=timezone.utc)
    return max(1, int((start - now).total_seconds()))


def _parse_allowance(value: Any) -> Optional[AllowanceLimit]:
    if not isinstance(value, Mapping):
        return None
    limit, hard = value.get("limit"), value.get("hard")
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 0:
        return None
    if not isinstance(hard, bool):
        return None
    return AllowanceLimit(limit=limit, hard=hard)


def resolve_allowance(brand: Brand, feature: str) -> Optional[AllowanceLimit]:
    """The brand's allowance for ``feature``, else the settings default, else
    None (counted but unlimited). Malformed brand values fall back."""
    brand_value = (brand.allowances or {}).get(feature)
    parsed = _parse_allowance(brand_value)
    if parsed is None and brand_value is not None:
        logger.warning(
            "Malformed allowance for brand_id=%s feature=%s; using default",
            brand.id,
            feature,
        )
    if parsed is None:
        parsed = _parse_allowance(get_settings().B2B_DEFAULT_ALLOWANCES.get(feature))
    return parsed


async def consume(
    db: AsyncSession,
    brand: Brand,
    feature: str,
    n: int = 1,
    *,
    period: Optional[str] = None,
    commit: bool = True,
) -> int:
    """Count ``n`` units of ``feature`` for this month; return the new count.

    Raises B2BError 429 quota_exceeded when a hard limit would be exceeded.

    ``commit=True`` (default) commits straight away: the row lock taken by
    the UPDATE is then held for milliseconds, not for the length of the AI
    call that follows, and the unit stays counted even if that call fails.
    Note this also commits anything else pending on ``db``.
    """
    if feature not in USAGE_FEATURES:
        raise ValueError(f"unknown usage feature: {feature!r}")
    if n < 1:
        raise ValueError("n must be >= 1")
    allowance = resolve_allowance(brand, feature)
    params: Dict[str, Any] = {
        "b": brand.id,
        "p": period or current_period(),
        "f": feature,
        "n": n,
        "hard": bool(allowance and allowance.hard),
        "limit": allowance.limit if allowance else 0,
    }
    await db.execute(_ENSURE_ROW_SQL, params)
    new_count = (await db.execute(_CONSUME_SQL, params)).scalar_one_or_none()
    if commit:
        await db.commit()
    if new_count is None:
        raise _quota_exceeded(brand, feature, params["p"], with_retry=period is None)
    return int(new_count)


async def check_available(
    db: AsyncSession, brand: Brand, feature: str, n: int = 1
) -> None:
    """Raise 429 quota_exceeded if consuming ``n`` units of ``feature`` now
    would hit a hard limit. Counts nothing: a cheap pre-check that lets a
    route refuse before doing expensive work (reading and decoding a photo).
    ``consume`` stays the authoritative, atomic check."""
    allowance = resolve_allowance(brand, feature)
    if allowance is None or not allowance.hard:
        return
    period = current_period()
    count = (
        await db.execute(
            select(BrandUsage.count).where(
                BrandUsage.brand_id == brand.id,
                BrandUsage.period == period,
                BrandUsage.feature == feature,
            )
        )
    ).scalar_one_or_none()
    if int(count or 0) + n > allowance.limit:
        raise _quota_exceeded(brand, feature, period, with_retry=True)


def _quota_exceeded(
    brand: Brand, feature: str, period: str, *, with_retry: bool
) -> B2BError:
    logger.info(
        "B2B quota exceeded brand_id=%s feature=%s period=%s",
        brand.id,
        feature,
        period,
    )
    return B2BError(
        429,
        "quota_exceeded",
        f"The monthly {feature} allowance for this brand is used up",
        retry_after=seconds_until_next_period() if with_retry else None,
    )


def _allowance_usage(
    count: int, allowance: Optional[AllowanceLimit]
) -> FeatureAllowanceUsage:
    limit = allowance.limit if allowance else 0
    hard = allowance.hard if allowance else False
    return FeatureAllowanceUsage(
        count=count, limit=limit, hard=hard, overage=max(0, count - limit)
    )


async def get_usage(
    db: AsyncSession, brand: Brand, period: Optional[str] = None
) -> UsageResponse:
    """Counts for one month (default: current UTC month) in the /usage shape."""
    period = period or current_period()
    rows = await db.execute(
        select(BrandUsage.feature, BrandUsage.count).where(
            BrandUsage.brand_id == brand.id, BrandUsage.period == period
        )
    )
    counts: Dict[str, int] = {feature: int(count) for feature, count in rows.all()}
    features = UsageFeatures(
        styling=_allowance_usage(
            counts.get("styling", 0), resolve_allowance(brand, "styling")
        ),
        tryon=_allowance_usage(
            counts.get("tryon", 0), resolve_allowance(brand, "tryon")
        ),
        match=FeatureCountUsage(count=counts.get("match", 0)),
        style_owned=FeatureCountUsage(count=counts.get("style_owned", 0)),
        tagging=FeatureCountUsage(count=counts.get("tagging", 0)),
    )
    return UsageResponse(period=period, features=features)
