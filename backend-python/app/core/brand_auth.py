"""
B2B authentication dependencies (B2B Implementation Plan, section 4.1).

``get_current_brand(kind)``
    Authenticates a brand API key from ``X-Brand-Key`` (widget keys may also
    come in the ``key`` query parameter). Checks, in order: B2B available,
    key shape, prefix lookup, constant-time hash compare, not revoked, brand
    active, key kind. Returns the ``Brand``.

``get_widget_session``
    Authenticates ``Authorization: Bearer <session token>``: signature and
    type, session row exists for that brand and has not expired, brand active.

Both stash a non-secret rate-limit identity on ``request.state``
(``b2b_key_prefix`` / ``b2b_session_id``) for the key functions in
``app/core/limiter.py``. Keys and tokens are never logged.
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Awaitable, Callable, Optional

from fastapi import Depends, Request
from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import (
    SessionClaims,
    TokenInvalid,
    b2b_available,
    decode_session_token,
    keys_match,
    parse_brand_key,
)
from app.core.database import get_db
from app.models.brand import Brand
from app.models.brand_api_key import BrandApiKey
from app.models.brand_session import BrandSession

logger = logging.getLogger(__name__)

BRAND_KEY_HEADER = "X-Brand-Key"
LAST_USED_RESOLUTION = timedelta(minutes=5)
# Hash compared when the prefix is unknown, so both paths do the same work.
_DUMMY_HASH = "0" * 64


def ensure_b2b_available() -> None:
    """503 b2b_disabled when the kill switch is off or the secrets are missing."""
    if not b2b_available():
        raise B2BError(503, "b2b_disabled", "The B2B service is not available")


def _invalid_key(status_code: int) -> B2BError:
    return B2BError(status_code, "invalid_key", "Invalid or missing brand key")


def _presented_key(request: Request, kind: str) -> Optional[str]:
    key = request.headers.get(BRAND_KEY_HEADER)
    if not key and kind == "widget":
        # Widget keys are public; /frame-policy is called by nginx auth_request
        # with the key in the query string.
        key = request.query_params.get("key")
    return key.strip() if key else None


async def _touch_last_used(db: AsyncSession, api_key: BrandApiKey) -> None:
    """Update last_used_at at most every 5 minutes (one conditional UPDATE)."""
    now = datetime.now(timezone.utc)
    if api_key.last_used_at and now - api_key.last_used_at < LAST_USED_RESOLUTION:
        return
    await db.execute(
        update(BrandApiKey)
        .where(
            BrandApiKey.id == api_key.id,
            BrandApiKey.brand_id == api_key.brand_id,
            or_(
                BrandApiKey.last_used_at.is_(None),
                BrandApiKey.last_used_at < now - LAST_USED_RESOLUTION,
            ),
        )
        .values(last_used_at=now)
        .execution_options(synchronize_session=False)
    )


async def authenticate_brand_key(
    db: AsyncSession,
    presented_key: Optional[str],
    *,
    invalid_status: int = 401,
) -> BrandApiKey:
    """Return the key row for a well-formed, matching, unrevoked key; raise
    B2BError invalid_key otherwise. Brand status and kind are checked by the
    caller, in that order."""
    parsed = parse_brand_key(presented_key)
    if parsed is None:
        raise _invalid_key(invalid_status)
    api_key = (
        await db.execute(
            select(BrandApiKey).where(BrandApiKey.key_prefix == parsed.key_prefix)
        )
    ).scalar_one_or_none()
    stored_hash = api_key.key_hash if api_key is not None else _DUMMY_HASH
    if not keys_match(presented_key, stored_hash) or api_key is None:
        raise _invalid_key(invalid_status)
    if api_key.revoked_at is not None:
        raise _invalid_key(invalid_status)
    return api_key


async def load_active_brand(db: AsyncSession, brand_id: int) -> Brand:
    brand = (
        await db.execute(select(Brand).where(Brand.id == brand_id))
    ).scalar_one_or_none()
    if brand is None or brand.status != "active":
        raise B2BError(403, "brand_inactive", "This brand is not active")
    return brand


def get_current_brand(
    kind: str, *, invalid_status: int = 401
) -> Callable[..., Awaitable[Brand]]:
    """Dependency factory: ``Depends(get_current_brand("server"))``.

    ``invalid_status`` lets /frame-policy answer 403 instead of 401 so nginx
    ``auth_request`` serves a plain 403.
    """
    if kind not in ("server", "widget"):
        raise ValueError(f"unknown key kind: {kind!r}")

    async def dependency(request: Request, db: AsyncSession = Depends(get_db)) -> Brand:
        ensure_b2b_available()
        api_key = await authenticate_brand_key(
            db, _presented_key(request, kind), invalid_status=invalid_status
        )
        brand = await load_active_brand(db, api_key.brand_id)
        if api_key.kind != kind:
            raise B2BError(
                403, "wrong_key_kind", f"A {kind} key is required for this route"
            )
        request.state.b2b_key_prefix = api_key.key_prefix
        await _touch_last_used(db, api_key)
        return brand

    dependency.__name__ = f"get_current_brand_{kind}"
    return dependency


@dataclass
class WidgetSession:
    brand: Brand
    session: BrandSession
    claims: SessionClaims


def _session_invalid() -> B2BError:
    return B2BError(
        401,
        "session_invalid",
        "Session is invalid or has expired",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _bearer_token(request: Request) -> Optional[str]:
    header = request.headers.get("Authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return None
    return token.strip()


async def get_widget_session(
    request: Request, db: AsyncSession = Depends(get_db)
) -> WidgetSession:
    ensure_b2b_available()
    token = _bearer_token(request)
    if token is None:
        raise _session_invalid()
    try:
        claims = decode_session_token(token)
    except TokenInvalid:
        raise _session_invalid() from None
    session = (
        await db.execute(
            select(BrandSession).where(
                BrandSession.public_id == claims.session_public_id,
                BrandSession.brand_id == claims.brand_id,
            )
        )
    ).scalar_one_or_none()
    if session is None or session.expires_at <= datetime.now(timezone.utc):
        raise _session_invalid()
    brand = await load_active_brand(db, claims.brand_id)
    request.state.b2b_session_id = session.public_id
    return WidgetSession(brand=brand, session=session, claims=claims)
