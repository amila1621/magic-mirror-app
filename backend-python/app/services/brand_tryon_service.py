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
    2. FASHN configured (503 tryon_unavailable). The route checks 1, 2, the
       brand allowance and every daily cap below BEFORE it reads the photo,
       and nothing is counted by then;
    3. the SKU is this brand's and in stock (404 sku_not_found), and tryable
       (``tryon_category`` set, else 409 not_tryable);
    4. the catalog image is fetched by ``app.core.safe_fetch`` (502
       image_fetch_failed). This runs before any unit is counted, so a
       broken catalog image costs the brand nothing;
    5. ``reserve``: in one transaction, serialised by a transaction-level
       advisory lock, the daily caps (below) and the brand's monthly
       ``tryon`` allowance (429 quota_exceeded, via
       ``b2b_usage_service.consume``) are applied and a ``tryon_started``
       event is written, then committed. Any cap refusing rolls the whole
       reservation back, so no counter moves without the others;
    6. FASHN (``FashnService.try_on``, the consumer client). Any failure is
       503 tryon_unavailable and the unit is NOT refunded (section 3.6: "a
       failed AI call does not refund the unit"; section 8 Phase 3: "no usage
       refund"). A FASHN input error about the shopper's photo (pose,
       moderation, unreadable) is 400 invalid_image: the brand unit stays
       spent, but the ``tryon_started`` event is marked
       ``{"outcome": "invalid_image"}``: it leaves the shared caps (global,
       brand share; FASHN does not bill a failed prediction) but keeps its
       client hash and still counts toward the per-session and per-client
       caps, so repeated bad photos stop there;
    7. ``tryon_completed`` event, commit, response. If the widget session was
       deleted while FASHN ran, the event is recorded without a session.

Daily caps (UTC day), counted from today's ``tryon_started`` events in
Postgres under ``pg_advisory_xact_lock``. The shared caps (global, brand
share) skip bad-photo starts (``payload.outcome`` set); the per-session and
per-client caps count every start:

- global, ``B2B_TRYON_DAILY_GLOBAL_CAP`` across all brands (429
  tryon_capacity; 0 disables try-on entirely). The plan names a Redis
  counter; the shared limiter storage is in-process memory in this
  deployment (no RATELIMIT_STORAGE_URI), so it would reset on every restart
  and be per worker. The Postgres count is persistent, shared and atomic
  with the brand allowance. It is the one deliberately cross-brand query and
  returns a count only;
- per brand, ``B2B_TRYON_BRAND_DAILY_SHARE`` of the global cap (at least 1;
  429 tryon_capacity), so one brand's traffic cannot use up every brand's
  try-ons for the day;
- per widget session, ``B2B_TRYON_PER_SESSION_PER_DAY`` (429 rate_limited);
- per client, ``B2B_TRYON_PER_IP_PER_DAY`` (429 rate_limited), across
  sessions and brands. The client is ``app.core.limiter.client_address``
  (the IPv6 /64). Events never hold an IP: ``tryon_started`` stores
  ``payload.client``, an HMAC-SHA256 of that address under a key derived
  from B2B_SESSION_SECRET and the UTC date, truncated to 128 bits. The key
  changes every day, so a value cannot be linked to another day's, and
  without the secret it cannot be tested against an address.

All 429s carry retry_after = seconds until the next UTC midnight.

Privacy: the shopper's photo, the catalog image and the result exist only in
memory for the length of the request. None is written to disk, the database
or a log, and no event payload carries image data (events hold the SKU, the
daily client hash and the outcome only). Logs carry brand ids and outcome
names.
"""

import hashlib
import hmac
import logging
import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

import httpx
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.b2b.vocabulary import tryon_bulky_for
from app.core import safe_fetch
from app.core.b2b_errors import B2BError
from app.core.config import get_settings
from app.models.brand import DEFAULT_ENABLED_FEATURES, Brand
from app.models.brand_event import BrandEvent
from app.models.brand_product import BrandProduct
from app.models.brand_session import BrandSession
from app.schemas.b2b import ProductSummary, TryonConsentResponse, TryonResponse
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
STARTED = "tryon_started"
BAD_INPUT_OUTCOME = "invalid_image"
CLIENT_HASH_HEX_CHARS = 32  # 128 bits of the HMAC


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


def _client_cap_reached(now: datetime) -> B2BError:
    return B2BError(
        429,
        "rate_limited",
        "You have used today's try-ons, try again tomorrow",
        retry_after=_seconds_until_utc_midnight(now),
    )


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


def utc_now() -> datetime:
    """The clock for the daily caps (tests replace it)."""
    return datetime.now(timezone.utc)


def _utc_day_start(now: datetime) -> datetime:
    return datetime(now.year, now.month, now.day, tzinfo=timezone.utc)


def client_hash(client_ip: Optional[str], now: datetime) -> Optional[str]:
    """The day's pseudonym for a client address (see the module docstring):
    HMAC-SHA256(HMAC-SHA256(B2B_SESSION_SECRET, "b2b-tryon-client:" + UTC
    date), address), first 128 bits in hex. None without an address."""
    if not client_ip:
        return None
    secret = (get_settings().B2B_SESSION_SECRET or "").encode()
    day = _utc_day_start(now).date().isoformat()
    day_key = hmac.new(secret, f"b2b-tryon-client:{day}".encode(), "sha256").digest()
    digest = hmac.new(day_key, client_ip.encode(), hashlib.sha256).hexdigest()
    return digest[:CLIENT_HASH_HEX_CHARS]


def brand_daily_cap(global_cap: int) -> int:
    """A brand's share of the global daily cap: at least 1, at most all."""
    share = min(1.0, max(0.0, float(get_settings().B2B_TRYON_BRAND_DAILY_SHARE)))
    return max(1, min(global_cap, math.floor(global_cap * share)))


async def _started_today(
    db: AsyncSession, now: datetime, *conditions, include_bad_input: bool = False
) -> int:
    """Try-ons started since UTC midnight matching ``conditions``. Starts
    whose FASHN call failed on the shopper's photo leave the shared caps
    (global, brand share) but stay on the per-session and per-client caps,
    so one client cannot spend brand units that no daily cap counts."""
    filters = [
        BrandEvent.type == STARTED,
        BrandEvent.created_at >= _utc_day_start(now),
        *conditions,
    ]
    if not include_bad_input:
        filters.append(BrandEvent.payload["outcome"].astext.is_(None))
    count = await db.execute(
        select(func.count()).select_from(BrandEvent).where(*filters)
    )
    return int(count.scalar_one())


async def _tryons_started_today(db: AsyncSession, now: datetime) -> int:
    """Try-ons started since UTC midnight, all brands (the global cap)."""
    return await _started_today(db, now)


async def _check_daily_caps(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    client: Optional[str],
    now: datetime,
) -> None:
    """429 tryon_capacity (global cap, brand share) or rate_limited (session,
    client) if any daily cap is used up. Counts nothing."""
    settings = get_settings()
    global_cap = int(settings.B2B_TRYON_DAILY_GLOBAL_CAP)
    if global_cap <= 0 or await _tryons_started_today(db, now) >= global_cap:
        raise _capacity_reached(now)
    if await _started_today(
        db, now, BrandEvent.brand_id == brand.id
    ) >= brand_daily_cap(global_cap):
        raise _capacity_reached(now)
    per_session = int(settings.B2B_TRYON_PER_SESSION_PER_DAY)
    if per_session > 0 and (
        await _started_today(
            db, now, BrandEvent.session_id == session.id, include_bad_input=True
        )
        >= per_session
    ):
        raise _client_cap_reached(now)
    per_client = int(settings.B2B_TRYON_PER_IP_PER_DAY)
    if per_client > 0 and client is not None:
        used = await _started_today(
            db,
            now,
            BrandEvent.payload["client"].astext == client,
            include_bad_input=True,
        )
        if used >= per_client:
            raise _client_cap_reached(now)


async def check_global_capacity(db: AsyncSession) -> None:
    """429 tryon_capacity if today's global cap is already used up. A
    non-locking peek; ``reserve`` is the authoritative check."""
    now = utc_now()
    cap = int(get_settings().B2B_TRYON_DAILY_GLOBAL_CAP)
    if cap <= 0 or await _tryons_started_today(db, now) >= cap:
        raise _capacity_reached(now)


async def check_tryon_allowed(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    client_ip: Optional[str] = None,
) -> None:
    """Every check /tryon runs in the database BEFORE it reads the photo: 403
    feature_disabled / consent_required, 429 quota_exceeded / tryon_capacity
    / rate_limited. A non-locking peek; ``reserve`` is authoritative. Counts
    nothing."""
    require_tryon(brand)
    require_consent(session, brand)
    await check_available(db, brand, USAGE_FEATURE)
    now = utc_now()
    await _check_daily_caps(db, session, brand, client_hash(client_ip, now), now)


async def reserve(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    sku: str,
    *,
    client_ip: Optional[str] = None,
) -> int:
    """Apply the daily caps and the brand allowance atomically, write
    ``tryon_started`` and commit; returns the event id. On any 429 nothing
    is counted. ``client_ip`` is the limiter's client address (None: no
    per-client cap, internal callers only)."""
    now = utc_now()
    client = client_hash(client_ip, now)
    try:
        await db.execute(_GLOBAL_CAP_LOCK_SQL)
        await _check_daily_caps(db, session, brand, client, now)
        await consume(db, brand, USAGE_FEATURE, commit=False)
        event = await record_event(
            db,
            brand.id,
            STARTED,
            session_id=session.id,
            sku=sku,
            payload={"client": client} if client else None,
        )
        # The caps count by this clock, so the row is stamped with it too.
        event.created_at = now
        await db.flush()
        event_id = int(event.id)
        await db.commit()  # releases the advisory lock
    except Exception:
        await db.rollback()
        raise
    return event_id


async def _uncount_start(db: AsyncSession, event_id: int) -> None:
    """Mark a ``tryon_started`` whose FASHN call failed on the shopper's
    photo, so it leaves the shared caps (global, brand share). It keeps its
    client hash and still counts toward the per-session and per-client
    caps. The brand unit stays spent. Never raises: the shopper still gets
    their 400."""
    try:
        current = await db.scalar(
            select(BrandEvent.payload).where(
                BrandEvent.id == event_id, BrandEvent.type == STARTED
            )
        )
        await db.execute(
            update(BrandEvent)
            .where(BrandEvent.id == event_id, BrandEvent.type == STARTED)
            .values(payload={**(current or {}), "outcome": BAD_INPUT_OUTCOME})
            .execution_options(synchronize_session=False)
        )
        await db.commit()
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.error("B2B try-on start not uncounted: %s", type(exc).__name__)


# --- Product ------------------------------------------------------------------


@dataclass(frozen=True)
class TryableProduct:
    sku: str
    image_url: str
    category: str
    segmentation_free: bool = False


async def load_tryable_product(
    db: AsyncSession, brand: Brand, sku: str
) -> TryableProduct:
    """This brand's in-stock product ``sku`` with a try-on category: 404
    sku_not_found (also another brand's SKU or out of stock), 409
    not_tryable."""
    row = (
        await db.execute(
            select(
                BrandProduct.sku,
                BrandProduct.image_url,
                BrandProduct.tryon_category,
                BrandProduct.category,
                BrandProduct.sub_type,
                BrandProduct.tryon_bulky,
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
    bulky = (
        row.tryon_bulky
        if row.tryon_bulky is not None
        else tryon_bulky_for(row.category, row.sub_type)
    )
    return TryableProduct(
        sku=row.sku,
        image_url=row.image_url,
        category=category,
        segmentation_free=bool(bulky),
    )


async def product_summary(db: AsyncSession, brand: Brand, sku: str) -> ProductSummary:
    """This brand's in-stock product ``sku`` for the widget's direct try-on:
    404 sku_not_found (also another brand's SKU or out of stock), the same
    rule /tryon applies. A non-tryable product is returned with
    tryon_available false, so the widget can say so before asking for a
    photo."""
    product = (
        await db.execute(
            select(BrandProduct).where(
                BrandProduct.brand_id == brand.id,
                BrandProduct.sku == sku,
                BrandProduct.in_stock.is_(True),
            )
        )
    ).scalar_one_or_none()
    if product is None:
        raise _sku_not_found()
    return ProductSummary(
        sku=product.sku,
        name=product.name,
        url=product.url,
        image_url=product.image_url,
        price=product.price,
        currency=product.currency,
        tryon_available=tryon_enabled(brand)
        and (product.tryon_category or "") in FASHN_CATEGORIES,
    )


# --- Try-on -------------------------------------------------------------------


def make_fashn_service() -> FashnService:
    """The FASHN client (tests replace this with one on a fake transport)."""
    return FashnService()


def require_fashn_configured(fashn: FashnService) -> None:
    """503 tryon_unavailable when FASHN has no API key: checked before the
    photo is read and before anything is counted."""
    if not fashn.is_configured:
        logger.warning("B2B try-on refused: FASHN is not configured")
        raise _unavailable()


async def _run_fashn(
    fashn: FashnService,
    brand: Brand,
    person_jpeg: bytes,
    garment_jpeg: bytes,
    category: str,
    segmentation_free: bool = False,
) -> str:
    try:
        result = await fashn.try_on(
            person_jpeg,
            garment_jpeg,
            category=category,
            garment_photo_type=GARMENT_PHOTO_TYPE,
            segmentation_free=segmentation_free,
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


async def _record_completed(
    db: AsyncSession, session: BrandSession, brand: Brand, sku: str
) -> None:
    """``tryon_completed``. If the widget session was deleted while FASHN
    ran (DELETE /session), the foreign key refuses its id: record the event
    without a session instead. Never raises; the shopper gets the image."""
    # A rollback expires every loaded object; read the ids first.
    brand_id, session_id = brand.id, session.id
    for event_session_id in (session_id, None):
        try:
            await record_event(
                db, brand_id, "tryon_completed", session_id=event_session_id, sku=sku
            )
            await db.commit()
            return
        except IntegrityError:
            await db.rollback()
        except SQLAlchemyError as exc:
            await db.rollback()
            logger.error(
                "B2B try-on completion not recorded brand_id=%s: %s",
                brand_id,
                type(exc).__name__,
            )
            return
    logger.error("B2B try-on completion not recorded brand_id=%s", brand_id)


async def tryon(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    person_image_jpeg: bytes,
    sku: str,
    *,
    client_ip: Optional[str] = None,
    fashn: Optional[FashnService] = None,
    resolver: Optional[safe_fetch.Resolver] = None,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> TryonResponse:
    """POST /tryon after the route has decoded the shopper's photo (see the
    module docstring for the order). ``client_ip`` is the limiter's client
    address; ``resolver`` / ``transport`` reach ``safe_fetch`` (tests only)."""
    require_tryon(brand)
    require_consent(session, brand)
    fashn = fashn or make_fashn_service()
    require_fashn_configured(fashn)
    product = await load_tryable_product(db, brand, sku)
    image_hosts: Iterable[str] = list(brand.image_hosts or [])
    # Release the connection: the fetch and FASHN can take a while.
    await db.commit()
    garment_jpeg = await safe_fetch.fetch_catalog_image(
        product.image_url, image_hosts, resolver=resolver, transport=transport
    )
    started_id = await reserve(db, session, brand, product.sku, client_ip=client_ip)
    try:
        result = await _run_fashn(
            fashn,
            brand,
            person_image_jpeg,
            garment_jpeg,
            product.category,
            product.segmentation_free,
        )
    except B2BError as exc:
        if exc.code == "invalid_image":
            await _uncount_start(db, started_id)
        raise
    brand_id = brand.id
    await _record_completed(db, session, brand, product.sku)
    logger.info("B2B try-on completed brand_id=%s", brand_id)
    return TryonResponse(image=result, sku=product.sku)


__all__ = [
    "TryableProduct",
    "brand_daily_cap",
    "check_global_capacity",
    "check_tryon_allowed",
    "client_hash",
    "consent",
    "has_current_consent",
    "load_tryable_product",
    "make_fashn_service",
    "require_consent",
    "require_fashn_configured",
    "require_tryon",
    "reserve",
    "tryon",
    "tryon_enabled",
    "utc_now",
]
