"""
B2B widget sessions, events and the public brand config
(B2B Implementation Plan, sections 3.4, 3.5 and 4.2).

Every query filters by brand_id. The raw visitor id is never stored, only
its HMAC; event payloads hold whitelisted keys only.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.b2b.vocabulary import EVENT_TYPES, LANGUAGES
from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import encode_session_token, visitor_hash
from app.models.brand import DEFAULT_ENABLED_FEATURES, Brand
from app.models.brand_event import BrandEvent
from app.models.brand_session import BrandSession
from app.schemas.b2b import (
    BrandConfig,
    Branding,
    EventCreateRequest,
    FeatureFlags,
    SessionCreateRequest,
    SessionCreateResponse,
)

SESSION_ROW_TTL = timedelta(days=30)  # section 3.4: created_at + 30 days

# Section 3.5: payload keys allowed per event type; anything else is dropped.
EVENT_PAYLOAD_KEYS: Dict[str, frozenset] = {
    "item_scanned": frozenset({"category", "main_colour"}),
    "feedback": frozenset({"value"}),
}


def normalize_origin(origin: Optional[str]) -> str:
    return (origin or "").strip().rstrip("/").lower()


def origin_allowed(brand: Brand, origin: Optional[str]) -> bool:
    wanted = normalize_origin(origin)
    return bool(wanted) and wanted in {
        normalize_origin(o) for o in (brand.allowed_origins or [])
    }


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


@dataclass
class CreatedSession:
    session: BrandSession
    response: SessionCreateResponse


async def create_session(
    db: AsyncSession, brand: Brand, request: SessionCreateRequest
) -> CreatedSession:
    """Check the host origin, create the session row and its session_started
    event, commit, and return the token response. 403 origin_not_allowed."""
    if not origin_allowed(brand, request.host_origin):
        raise B2BError(
            403, "origin_not_allowed", "This page is not allowed to use the widget"
        )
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
