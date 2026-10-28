"""
B2B authentication dependencies (B2B Implementation Plan, section 4.1).

``get_current_brand(kind)``
    Authenticates a brand API key from ``X-Brand-Key``. Only /frame-policy
    (``allow_query_key=True``, called by nginx ``auth_request``) also reads a
    widget key from the ``key`` query parameter. Checks, in order: B2B
    available, auth-failure budget, no server key in the query string, key
    shape, prefix lookup, constant-time hash compare, not revoked, brand
    active, key kind. Returns the ``Brand``.

``get_widget_session``
    Authenticates ``Authorization: Bearer <session token>``: signature and
    type, session row exists for that brand and has not expired, brand active.

Both stash a non-secret rate-limit identity on ``request.state``
(``b2b_key_prefix`` / ``b2b_session_id``) for the key functions in
``app/core/limiter.py``. Keys and tokens are never logged.

Auth-failure budget: slowapi route limits run after the dependencies, so they
never see a rejected request. Both dependencies therefore count every
invalid_key / session_invalid / wrong_key_kind / brand_inactive rejection per
client IP (``record_auth_failure``) and answer 429 rate_limited before any DB
lookup once the IP is over ``B2B_AUTH_FAILURE_LIMIT``.

Server keys in a URL: a value starting ``mm_srv_`` anywhere in the query
string is rejected (invalid_key) on every route before any DB lookup, so a
leaked server key is never used even when it would be valid. The brand should
rotate it.

Key revocation: sessions are not linked to the widget key that started them,
so revoking a widget key does not end existing sessions; they stay valid until
their token expires (at most ``B2B_SESSION_TTL_SECONDS``). Pause the brand
(status != active) for an immediate stop: every session-auth request checks
brand status.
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
    KEY_TAGS,
    SessionClaims,
    TokenInvalid,
    b2b_available,
    decode_session_token,
    keys_match,
    parse_brand_key,
)
from app.core.database import get_db
from app.core.limiter import auth_failure_retry_after, record_auth_failure
from app.models.brand import Brand
from app.models.brand_api_key import BrandApiKey
from app.models.brand_session import BrandSession

logger = logging.getLogger(__name__)

BRAND_KEY_HEADER = "X-Brand-Key"
LAST_USED_RESOLUTION = timedelta(minutes=5)
# Hash compared when the prefix is unknown, so both paths do the same work.
_DUMMY_HASH = "0" * 64
# Rejections that count against the per-IP auth-failure budget.
AUTH_FAILURE_CODES = frozenset(
    {"invalid_key", "session_invalid", "wrong_key_kind", "brand_inactive"}
)
_SERVER_KEY_TAG = KEY_TAGS["server"]


def ensure_b2b_available() -> None:
    """503 b2b_disabled when the kill switch is off or the secrets are missing."""
    if not b2b_available():
        raise B2BError(503, "b2b_disabled", "The B2B service is not available")


def _invalid_key(status_code: int) -> B2BError:
    return B2BError(status_code, "invalid_key", "Invalid or missing brand key")


def _presented_key(request: Request, allow_query_key: bool) -> Optional[str]:
    key = request.headers.get(BRAND_KEY_HEADER)
    if not key and allow_query_key:
        # Widget keys are public; /frame-policy is called by nginx auth_request
        # with the key in the query string.
        key = request.query_params.get("key")
    return key.strip() if key else None


def _server_key_in_query(request: Request) -> bool:
    return any(
        _SERVER_KEY_TAG in name or _SERVER_KEY_TAG in value
        for name, value in request.query_params.multi_items()
    )


def _guard_attempt(request: Request, invalid_status: int) -> None:
    """Checks that run before any DB lookup: availability, the per-IP
    auth-failure budget, and no server key in the URL."""
    ensure_b2b_available()
    retry_after = auth_failure_retry_after(request)
    if retry_after is not None:
        raise B2BError(
            429,
            "rate_limited",
            "Too many failed authentication attempts",
            retry_after=retry_after,
        )
    if _server_key_in_query(request):
        record_auth_failure(request)
        raise _invalid_key(invalid_status)


def _count_failure(request: Request, exc: B2BError) -> None:
    if exc.code in AUTH_FAILURE_CODES:
        record_auth_failure(request)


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
    kind: str, *, invalid_status: int = 401, allow_query_key: bool = False
) -> Callable[..., Awaitable[Brand]]:
    """Dependency factory: ``Depends(get_current_brand("server"))``.

    ``invalid_status`` lets /frame-policy answer 403 instead of 401 so nginx
    ``auth_request`` serves a plain 403. ``allow_query_key`` (widget keys
    only, /frame-policy only) also reads the key from ``?key=``.
    """
    if kind not in ("server", "widget"):
        raise ValueError(f"unknown key kind: {kind!r}")
    if allow_query_key and kind != "widget":
        raise ValueError("only widget keys may be read from the query string")

    async def authenticate(request: Request, db: AsyncSession) -> Brand:
        api_key = await authenticate_brand_key(
            db,
            _presented_key(request, allow_query_key),
            invalid_status=invalid_status,
        )
        brand = await load_active_brand(db, api_key.brand_id)
        if api_key.kind != kind:
            raise B2BError(
                403, "wrong_key_kind", f"A {kind} key is required for this route"
            )
        request.state.b2b_key_prefix = api_key.key_prefix
        await _touch_last_used(db, api_key)
        return brand

    async def dependency(request: Request, db: AsyncSession = Depends(get_db)) -> Brand:
        _guard_attempt(request, invalid_status)
        try:
            return await authenticate(request, db)
        except B2BError as exc:
            _count_failure(request, exc)
            raise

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
    _guard_attempt(request, 401)
    try:
        return await _authenticate_session(request, db)
    except B2BError as exc:
        _count_failure(request, exc)
        raise


async def _authenticate_session(request: Request, db: AsyncSession) -> WidgetSession:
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
