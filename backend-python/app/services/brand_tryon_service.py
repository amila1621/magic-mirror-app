"""
Try-on via catalog (B2B Implementation Plan, Phase 3: sections 3.4, 3.6,
4.2 /tryon-consent and /tryon, and decision O2).

``consent``
    Stores the shopper's try-on consent on the widget session
    (``consent_tryon_at``, ``consent_version``). The version sent must be the
    brand's current ``consent_version``, else 409 consent_version_mismatch.

``tryon``
    Shopper photo (already decoded to a clean JPEG by the route) + SKU ->
    FASHN try-on with the product's catalog image -> the result as a
    ``data:image/jpeg;base64,...`` URL. Order of checks:

    1. ``tryon`` feature on (403 feature_disabled) and consent given for the
       brand's current version (403 consent_required);
    2. the SKU is this brand's and in stock (404 sku_not_found), and tryable
       (``tryon_category`` set, else 409 not_tryable);
    3. the catalog image is fetched by ``app.core.safe_fetch`` (502
       image_fetch_failed). This runs before any unit is counted, so a
       broken catalog image costs the brand nothing;
    4. ``reserve``: in one transaction, serialised by a transaction-level
       advisory lock, the global daily cap (429 tryon_capacity) and the
       brand's monthly ``tryon`` allowance (429 quota_exceeded, via
       ``b2b_usage_service.consume``) are both applied and a
       ``tryon_started`` event is written, then committed. Either cap
       refusing rolls the whole reservation back, so neither counter moves
       without the other;
    5. FASHN (``FashnService.try_on``, the consumer client). Any failure is
       503 tryon_unavailable (a FASHN input error about the shopper's photo
       is 400 invalid_image). The unit is NOT refunded (section 3.6: "a
       failed AI call does not refund the unit"; section 8 Phase 3: "no usage
       refund");
    6. ``tryon_completed`` event, commit, response.

Global daily cap (``B2B_TRYON_DAILY_GLOBAL_CAP``, UTC day): counted as the
number of ``tryon_started`` events since UTC midnight across all brands,
under ``pg_advisory_xact_lock``. The plan names a Redis counter; the shared
limiter storage is in-process memory in this deployment (no
RATELIMIT_STORAGE_URI), so it would reset on every restart and be per
worker. The Postgres count is persistent, shared and atomic with the brand
allowance. It is the one deliberately cross-brand query and returns a count
only. 0 disables try-on entirely.

Privacy: the shopper's photo, the catalog image and the result exist only in
memory for the length of the request. None is written to disk, the database
or a log, and no event payload carries image data (events hold the SKU
only). Logs carry brand ids and outcome names.
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

import httpx
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import safe_fetch
from app.core.b2b_errors import B2BError
from app.core.config import get_settings
from app.models.brand import DEFAULT_ENABLED_FEATURES, Brand
from app.models.brand_event import BrandEvent
from app.models.brand_product import BrandProduct
from app.models.brand_session import BrandSession
from app.schemas.b2b import TryonConsentResponse, TryonResponse
from app.services.b2b_session_service import record_event
from app.services.b2b_usage_service import check_available, consume
from app.services.fashn_service import FashnService, TryOnError

logger = logging.getLogger(__name__)

FEATURE = "tryon"
USAGE_FEATURE = "tryon"
# The catalog's tryon_category values are FASHN's categories.
FASHN_CATEGORIES = {"tops": "tops", "bottoms": "bottoms", "one-pieces": "one-pieces"}
GARMENT_PHOTO_TYPE = "auto"  # catalog images may be flat-lays or on a model
RESULT_PREFIX = "data:image/jpeg;base64,"
MAX_RESULT_CHARS = 16 * 1024 * 1024
# Any constant works; it only has to be the same in every process.
_GLOBAL_CAP_LOCK_SQL = text("SELECT pg_advisory_xact_lock(hashtext('b2b_tryon_day'))")


# --- Errors -------------------------------------------------------------------


def _feature_disabled() -> B2BError:
    return B2BError(403, "feature_disabled", "Try-on is not enabled for this brand")


def _consent_required() -> B2BError:
    return B2BError(403, "consent_required", "Consent to try-on is required first")


def _sku_not_found() -> B2BError:
    return B2BError(404, "sku_not_found", "That product is not available")


def _not_tryable() -> B2BError:
    return B2BError(409, "not_tryable", "This product cannot be tried on")


def _unavailable() -> B2BError:
    return B2BError(
        503, "tryon_unavailable", "Try-on is unavailable right now, try again later"
    )


def _seconds_until_utc_midnight(now: datetime) -> int:
    midnight = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)
    return max(1, int((midnight + timedelta(days=1) - now).total_seconds()))


def _capacity_reached(now: datetime) -> B2BError:
    return B2BError(
        429,
        "tryon_capacity",
        "Try-on has reached today's capacity, try again tomorrow",
        retry_after=_seconds_until_utc_midnight(now),
    )


# --- Consent ------------------------------------------------------------------


def tryon_enabled(brand: Brand) -> bool:
    features = {**DEFAULT_ENABLED_FEATURES, **(brand.enabled_features or {})}
    return bool(features.get(FEATURE))


def require_tryon(brand: Brand) -> None:
    if not tryon_enabled(brand):
        raise _feature_disabled()


def has_current_consent(session: BrandSession, brand: Brand) -> bool:
    return bool(
        session.consent_tryon_at is not None
        and session.consent_version == brand.consent_version
    )


def require_consent(session: BrandSession, brand: Brand) -> None:
    if not has_current_consent(session, brand):
        raise _consent_required()


async def consent(
    db: AsyncSession, session: BrandSession, brand: Brand, consent_version: str
) -> TryonConsentResponse:
    """POST /tryon-consent. 409 consent_version_mismatch unless
    ``consent_version`` is the brand's current one (the widget then reloads
    /config and shows the new text). Consenting again refreshes the time."""
    if consent_version != brand.consent_version:
        raise B2BError(
            409,
            "consent_version_mismatch",
            "The consent text has changed, please review it again",
        )
    now = datetime.now(timezone.utc)
    await db.execute(
        update(BrandSession)
        .where(BrandSession.id == session.id, BrandSession.brand_id == brand.id)
        .values(consent_tryon_at=now, consent_version=brand.consent_version)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    session.consent_tryon_at = now
    session.consent_version = brand.consent_version
    logger.info("B2B try-on consent brand_id=%s", brand.id)
    return TryonConsentResponse(consented_at=now)


# --- Caps ---------------------------------------------------------------------


def _utc_day_start(now: datetime) -> datetime:
    return datetime(now.year, now.month, now.day, tzinfo=timezone.utc)


async def _tryons_started_today(db: AsyncSession, now: datetime) -> int:
    """Try-ons started since UTC midnight, all brands (the global cap)."""
    count = await db.execute(
        select(func.count())
        .select_from(BrandEvent)
        .where(
            BrandEvent.type == "tryon_started",
            BrandEvent.created_at >= _utc_day_start(now),
        )
    )
    return int(count.scalar_one())


async def check_global_capacity(db: AsyncSession) -> None:
    """429 tryon_capacity if today's global cap is already used up. A
    non-locking peek; ``reserve`` is the authoritative check."""
    now = datetime.now(timezone.utc)
    cap = int(get_settings().B2B_TRYON_DAILY_GLOBAL_CAP)
    if cap <= 0 or await _tryons_started_today(db, now) >= cap:
        raise _capacity_reached(now)


async def check_tryon_allowed(
    db: AsyncSession, session: BrandSession, brand: Brand
) -> None:
    """Every check /tryon runs BEFORE it reads the photo: 403
    feature_disabled / consent_required, 429 quota_exceeded / tryon_capacity.
    Counts nothing."""
    require_tryon(brand)
    require_consent(session, brand)
    await check_available(db, brand, USAGE_FEATURE)
    await check_global_capacity(db)


async def reserve(
    db: AsyncSession, session: BrandSession, brand: Brand, sku: str
) -> None:
    """Apply the global daily cap and the brand allowance atomically, write
    ``tryon_started`` and commit. On either 429 nothing is counted."""
    now = datetime.now(timezone.utc)
    cap = int(get_settings().B2B_TRYON_DAILY_GLOBAL_CAP)
    try:
        await db.execute(_GLOBAL_CAP_LOCK_SQL)
        if cap <= 0 or await _tryons_started_today(db, now) >= cap:
            raise _capacity_reached(now)
        await consume(db, brand, USAGE_FEATURE, commit=False)
        await record_event(
            db, brand.id, "tryon_started", session_id=session.id, sku=sku
        )
        await db.commit()  # releases the advisory lock
    except Exception:
        await db.rollback()
        raise


# --- Product ------------------------------------------------------------------


@dataclass(frozen=True)
class TryableProduct:
    sku: str
    image_url: str
    category: str


async def load_tryable_product(
    db: AsyncSession, brand: Brand, sku: str
) -> TryableProduct:
    """This brand's in-stock product ``sku`` with a try-on category: 404
    sku_not_found (also another brand's SKU or out of stock), 409
    not_tryable."""
    row = (
        await db.execute(
            select(
                BrandProduct.sku, BrandProduct.image_url, BrandProduct.tryon_category
            ).where(
                BrandProduct.brand_id == brand.id,
                BrandProduct.sku == sku,
                BrandProduct.in_stock.is_(True),
            )
        )
    ).one_or_none()
    if row is None:
        raise _sku_not_found()
    category = FASHN_CATEGORIES.get(row.tryon_category or "")
    if category is None:
        raise _not_tryable()
    return TryableProduct(sku=row.sku, image_url=row.image_url, category=category)


# --- Try-on -------------------------------------------------------------------


def make_fashn_service() -> FashnService:
    """The FASHN client (tests replace this with one on a fake transport)."""
    return FashnService()


async def _run_fashn(
    fashn: FashnService,
    brand: Brand,
    person_jpeg: bytes,
    garment_jpeg: bytes,
    category: str,
) -> str:
    try:
        result = await fashn.try_on(
            person_jpeg,
            garment_jpeg,
            category=category,
            garment_photo_type=GARMENT_PHOTO_TYPE,
        )
    except TryOnError as exc:
        logger.warning("B2B try-on failed brand_id=%s code=%s", brand.id, exc.code)
        if exc.code == "tryon_bad_input":
            raise B2BError(
                400,
                "invalid_image",
                "The photo could not be used for try-on, use a well-lit, "
                "front-facing photo",
            ) from None
        raise _unavailable() from None
    except Exception as exc:  # malformed provider reply, transport bug, ...
        logger.warning(
            "B2B try-on failed brand_id=%s error=%s", brand.id, type(exc).__name__
        )
        raise _unavailable() from None
    if (
        not isinstance(result, str)
        or not result.startswith(RESULT_PREFIX)
        or len(result) > MAX_RESULT_CHARS
    ):
        logger.warning("B2B try-on returned an unusable result brand_id=%s", brand.id)
        raise _unavailable()
    return result


async def tryon(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    person_image_jpeg: bytes,
    sku: str,
    *,
    fashn: Optional[FashnService] = None,
    resolver: Optional[safe_fetch.Resolver] = None,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> TryonResponse:
    """POST /tryon after the route has decoded the shopper's photo (see the
    module docstring for the order). ``resolver`` / ``transport`` reach
    ``safe_fetch`` (tests only)."""
    require_tryon(brand)
    require_consent(session, brand)
    product = await load_tryable_product(db, brand, sku)
    image_hosts: Iterable[str] = list(brand.image_hosts or [])
    # Release the connection: the fetch and FASHN can take a while.
    await db.commit()
    garment_jpeg = await safe_fetch.fetch_catalog_image(
        product.image_url, image_hosts, resolver=resolver, transport=transport
    )
    await reserve(db, session, brand, product.sku)
    result = await _run_fashn(
        fashn or make_fashn_service(),
        brand,
        person_image_jpeg,
        garment_jpeg,
        product.category,
    )
    await record_event(
        db, brand.id, "tryon_completed", session_id=session.id, sku=product.sku
    )
    await db.commit()
    logger.info("B2B try-on completed brand_id=%s", brand.id)
    return TryonResponse(image=result, sku=product.sku)


__all__ = [
    "TryableProduct",
    "check_global_capacity",
    "check_tryon_allowed",
    "consent",
    "has_current_consent",
    "load_tryable_product",
    "make_fashn_service",
    "require_consent",
    "require_tryon",
    "reserve",
    "tryon",
    "tryon_enabled",
]
