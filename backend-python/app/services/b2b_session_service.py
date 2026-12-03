"""
B2B widget sessions, events and the public brand config
(B2B Implementation Plan, sections 3.4, 3.5 and 4.2).

Every query filters by brand_id. The raw visitor id is never stored, only
its HMAC; event payloads hold whitelisted keys only.

What host_origin is and is not
    ``host_origin`` (POST /session body) and ``?origin=`` (/frame-policy) are
    supplied by the caller. They are checked against the brand's
    allowed_origins, but anyone holding the public widget key can send any
    value, so they are NOT authorisation. What actually limits use of a
    widget key is:

    - the ``frame-ancestors`` policy nginx builds from /frame-policy, which
      stops other sites from embedding the widget iframe;
    - the Origin check on POST /session (``check_request_origin``): a browser
      can only start a session from the widget's own origin;
    - rate limits, the per-(brand, client IP) daily session cap and the
      monthly quotas.

    host_origin is stored for analytics and abuse investigation only.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, FrozenSet, List, Optional, Set, Tuple
from urllib.parse import urlsplit

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.b2b.vocabulary import EVENT_TYPES, LANGUAGES
from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import encode_session_token, visitor_hash
from app.core.config import Settings, get_settings
from app.core.limiter import hit_brand_ip_session_budget
from app.models.brand import DEFAULT_ENABLED_FEATURES, Brand
from app.models.brand_event import BrandEvent
from app.models.brand_session import BrandSession
from app.services.b2b_insights_service import INSIGHTS_CONSENT_VERSION
from app.schemas.b2b import (
    BrandConfig,
    Branding,
    EventCreateRequest,
    FeatureFlags,
    SessionCreateRequest,
    SessionCreateResponse,
    is_valid_origin,
)

logger = logging.getLogger(__name__)

SESSION_ROW_TTL = timedelta(days=30)  # section 3.4: created_at + 30 days

# Section 3.5: payload keys allowed per event type; anything else is dropped.
EVENT_PAYLOAD_KEYS: Dict[str, frozenset] = {
    # No payload: what a shopper wears is kept only with a separate analytics
    # consent (Shopper Wardrobe Insights), never on a plain scan.
    "item_scanned": frozenset(),
    "feedback": frozenset({"value"}),
    # Server-written only (brand_tryon_service): the day's client hash for the
    # per-client cap, and "invalid_image" once a start stops counting.
    "tryon_started": frozenset({"client", "outcome"}),
}


def normalize_origin(origin: Optional[str]) -> str:
    return (origin or "").strip().rstrip("/").lower()


def valid_allowed_origins(brand: Brand) -> List[str]:
    """The brand's allowed_origins, normalised, keeping only exact origins.
    A stored value that is not one (written before validation, or by hand) is
    dropped, so it can never reach the frame-ancestors header."""
    kept: List[str] = []
    dropped = 0
    for raw in brand.allowed_origins or []:
        origin = normalize_origin(raw)
        if is_valid_origin(origin):
            kept.append(origin)
        else:
            dropped += 1
    if dropped:
        logger.warning(
            "Brand %s has %d invalid allowed_origins entries; ignored",
            brand.id,
            dropped,
        )
    return list(dict.fromkeys(kept))


def origin_allowed(brand: Brand, origin: Optional[str]) -> bool:
    """Advisory only: see the module docstring."""
    wanted = normalize_origin(origin)
    return bool(wanted) and wanted in valid_allowed_origins(brand)


# Origin of the widget's Vite dev server; accepted outside production only.
DEV_WIDGET_ORIGIN = "http://localhost:5173"


def _url_origin(url: str) -> str:
    parts = urlsplit((url or "").strip())
    if not parts.scheme or not parts.netloc:
        return ""
    return f"{parts.scheme}://{parts.netloc}".lower()


def widget_request_origins(settings: Optional[Settings] = None) -> FrozenSet[str]:
    """Browser origins allowed to call POST /session: WIDGET_BASE_URL's origin,
    plus DEV_WIDGET_ORIGIN when ENVIRONMENT != production."""
    s = settings or get_settings()
    origins = {_url_origin(s.WIDGET_BASE_URL)}
    if s.ENVIRONMENT != "production":
        origins.add(DEV_WIDGET_ORIGIN)
    return frozenset(o for o in origins if o)


def check_request_origin(
    origin_header: Optional[str],
    sec_fetch_site: Optional[str],
    settings: Optional[Settings] = None,
) -> None:
    """403 origin_not_allowed unless a browser request comes from the widget.

    - ``Origin`` present: it must be the widget origin.
    - ``Sec-Fetch-Site: cross-site`` without an allowed Origin: refused.
    - Neither header (brand server, native WebView, curl): allowed, as before;
      the widget key, rate limits and quotas still apply.
    """
    allowed = widget_request_origins(settings)
    origin = normalize_origin(origin_header) if origin_header is not None else None
    cross_site = (sec_fetch_site or "").strip().lower() == "cross-site"
    if (origin is not None or cross_site) and origin not in allowed:
        raise B2BError(
            403, "origin_not_allowed", "Sessions must be started from the widget"
        )


def brand_languages(brand: Brand) -> List[str]:
    languages = [lang for lang in (brand.languages or []) if lang in LANGUAGES]
    default = brand_default_language(brand)
    return languages if default in languages else [default, *languages]


def brand_default_language(brand: Brand) -> str:
    return brand.default_language if brand.default_language in LANGUAGES else "en"


def pick_language(brand: Brand, requested: Optional[str]) -> str:
    """The requested language if the brand offers it, else the brand default."""
    if requested and requested in brand_languages(brand):
        return requested
    return brand_default_language(brand)


def build_brand_config(brand: Brand) -> BrandConfig:
    features = {**DEFAULT_ENABLED_FEATURES, **(brand.enabled_features or {})}
    return BrandConfig(
        brand_name=brand.name,
        branding=Branding.model_validate(brand.branding or {}),
        features=FeatureFlags(
            **{k: bool(features[k]) for k in DEFAULT_ENABLED_FEATURES}
        ),
        languages=brand_languages(brand),
        default_language=brand_default_language(brand),
        privacy_url=brand.privacy_url,
        consent_version=brand.consent_version,
        insights_consent_version=INSIGHTS_CONSENT_VERSION,
        min_age=brand.min_age,
    )


def _filter_payload(
    event_type: str, payload: Optional[Dict[str, Any]]
) -> Optional[Dict[str, Any]]:
    if not payload:
        return None
    allowed = EVENT_PAYLOAD_KEYS.get(event_type, frozenset())
    kept = {k: v for k, v in payload.items() if k in allowed}
    return kept or None


async def record_event(
    db: AsyncSession,
    brand_id: int,
    event_type: str,
    *,
    session_id: Optional[int] = None,
    look_id: Optional[str] = None,
    sku: Optional[str] = None,
    payload: Optional[Dict[str, Any]] = None,
) -> BrandEvent:
    """Add one event (server- or client-emitted). Caller commits."""
    if event_type not in EVENT_TYPES:
        raise ValueError(f"unknown event type: {event_type!r}")
    event = BrandEvent(
        brand_id=brand_id,
        session_id=session_id,
        type=event_type,
        look_id=look_id,
        sku=sku,
        payload=_filter_payload(event_type, payload),
    )
    db.add(event)
    return event


def _next_utc_midnight(now: datetime) -> datetime:
    return datetime(now.year, now.month, now.day, tzinfo=timezone.utc) + timedelta(
        days=1
    )


# (brand_id, UTC date) pairs already warned about by this process.
_alerted_brand_days: Set[Tuple[int, date]] = set()


async def alert_on_daily_session_volume(
    db: AsyncSession, brand: Brand, settings: Optional[Settings] = None
) -> None:
    """Log a WARNING (brand id and count only) once the brand has started
    B2B_SESSIONS_PER_BRAND_ALERT_PER_DAY sessions this UTC day; never refuses.
    At most one warning per brand per UTC day per process. 0 disables it.

    This used to be a hard cap. The widget key is public, so a few dozen IPs
    could use up a brand's whole day and lock out real shoppers. Availability
    wins over a strict brand-wide cap: abuse per client is capped by
    check_ip_daily_session_cap, and AI cost is bounded by the monthly quotas.

    Counts session_started events (ix_be_brand_type_created), not session rows,
    so DELETE /session cannot reset the count.
    """
    threshold = int((settings or get_settings()).B2B_SESSIONS_PER_BRAND_ALERT_PER_DAY)
    if threshold <= 0:
        return
    now = datetime.now(timezone.utc)
    alert_key = (brand.id, now.date())
    if alert_key in _alerted_brand_days:
        return
    day_start = _next_utc_midnight(now) - timedelta(days=1)
    started_today = (
        await db.execute(
            select(func.count(BrandEvent.id)).where(
                BrandEvent.brand_id == brand.id,
                BrandEvent.type == "session_started",
                BrandEvent.created_at >= day_start,
            )
        )
    ).scalar_one()
    if started_today >= threshold:
        # Drop earlier days so the set stays bounded by today's brands.
        _alerted_brand_days.difference_update(
            [k for k in _alerted_brand_days if k[1] != alert_key[1]]
        )
        _alerted_brand_days.add(alert_key)
        logger.warning(
            "B2B brand %s reached %d widget sessions today (alert threshold)",
            brand.id,
            started_today,
        )


def check_ip_daily_session_cap(
    brand: Brand, client_ip: str, settings: Optional[Settings] = None
) -> None:
    """429 rate_limited once this client IP has started
    B2B_SESSIONS_PER_BRAND_IP_PER_DAY sessions for this brand this UTC day
    (0 disables the cap).

    Counted in the shared slowapi limiter storage (Redis in production), so it
    is shared by every worker and checked before the session row is inserted.
    Skipped while the limiter is disabled; if the storage fails the session is
    allowed (logged), preferring availability, since AI cost is bounded by the
    monthly quotas anyway.
    """
    per_day = int((settings or get_settings()).B2B_SESSIONS_PER_BRAND_IP_PER_DAY)
    now = datetime.now(timezone.utc)
    if hit_brand_ip_session_budget(
        brand.id, client_ip, per_day, now.date().isoformat()
    ):
        return
    retry_after = int((_next_utc_midnight(now) - now).total_seconds()) + 1
    raise B2BError(
        429,
        "rate_limited",
        "Daily session limit reached for this client",
        retry_after=retry_after,
    )


@dataclass
class CreatedSession:
    session: BrandSession
    response: SessionCreateResponse


async def create_session(
    db: AsyncSession,
    brand: Brand,
    request: SessionCreateRequest,
    client_ip: Optional[str] = None,
) -> CreatedSession:
    """Check the host origin and the per-IP daily cap, create the session row
    and its session_started event, commit, and return the token response.

    403 origin_not_allowed if host_origin is not one of the brand's origins.
    That check is advisory (host_origin is caller-supplied, see the module
    docstring); 429 rate_limited from check_ip_daily_session_cap when
    ``client_ip`` is given. The brand-wide daily volume only logs an alert."""
    if not origin_allowed(brand, request.host_origin):
        raise B2BError(
            403, "origin_not_allowed", "This page is not allowed to use the widget"
        )
    if client_ip is not None:
        check_ip_daily_session_cap(brand, client_ip)
    await alert_on_daily_session_volume(db, brand)
    language = pick_language(brand, request.supported_language)
    session = BrandSession(
        public_id=uuid.uuid4().hex,
        brand_id=brand.id,
        visitor_hash=visitor_hash(request.visitor_id) if request.visitor_id else None,
        host_origin=normalize_origin(request.host_origin),
        language=language,
        expires_at=datetime.now(timezone.utc) + SESSION_ROW_TTL,
    )
    db.add(session)
    await db.flush()
    await record_event(
        db, brand.id, "session_started", session_id=session.id, sku=request.sku
    )
    await db.commit()
    token, expires_in = encode_session_token(session.public_id, brand.id, language)
    return CreatedSession(
        session=session,
        response=SessionCreateResponse(
            session_token=token,
            expires_in=expires_in,
            session_id=session.public_id,
            config=build_brand_config(brand),
        ),
    )


async def record_client_event(
    db: AsyncSession, brand_id: int, session_id: int, event: EventCreateRequest
) -> None:
    payload = {"value": event.value} if event.value is not None else None
    await record_event(
        db,
        brand_id,
        event.type,
        session_id=session_id,
        look_id=event.look_id,
        sku=event.sku,
        payload=payload,
    )
    await db.commit()


async def delete_session(db: AsyncSession, brand_id: int, session_id: int) -> None:
    """Delete the session row; events keep a NULL session_id (FK ON DELETE SET NULL)."""
    await db.execute(
        delete(BrandSession)
        .where(BrandSession.id == session_id, BrandSession.brand_id == brand_id)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
