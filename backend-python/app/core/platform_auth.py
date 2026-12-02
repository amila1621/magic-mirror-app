"""
Platform admin authentication (docs/B2B Implementation Plan.md section 12).

``get_platform_admin`` authenticates ``Authorization: Bearer <platform access
token>``. Checks, in order: B2B available, per-IP auth-failure budget, no
server key in the URL, platform secret and TOTP key configured, signature and
type, admin active with the same token_version.

``guard_platform_attempt`` runs the pre-database checks for the unauthenticated
routes (login, refresh, setup).

Portal, widget, consumer and server credentials never pass: the platform
secret differs from every other signing secret and the token types differ.
"""

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import TokenInvalid
from app.core.brand_auth import _bearer_token, _guard_attempt
from app.core.database import get_db
from app.core.limiter import record_auth_failure
from app.core.platform_tokens import decode_access_token, platform_available
from app.models.platform_admin import PlatformAdmin
from app.services import platform_admin_service as platform

PLATFORM_FAILURE_CODES = frozenset(
    {"portal_auth_invalid", "invalid_credentials", "link_invalid", "invalid_code"}
)


def guard_platform_attempt(request: Request) -> None:
    _guard_attempt(request, 401)
    if not platform_available():
        raise B2BError(503, "b2b_disabled", "The admin area is not available")


def count_platform_failure(request: Request, exc: B2BError) -> None:
    if exc.code in PLATFORM_FAILURE_CODES:
        record_auth_failure(request)


async def get_platform_admin(
    request: Request, db: AsyncSession = Depends(get_db)
) -> PlatformAdmin:
    guard_platform_attempt(request)
    try:
        token = _bearer_token(request)
        if token is None:
            raise platform.platform_auth_invalid()
        try:
            claims = decode_access_token(token)
        except TokenInvalid:
            raise platform.platform_auth_invalid() from None
        admin = await platform.load_principal(db, claims)
    except B2BError as exc:
        count_platform_failure(request, exc)
        raise
    request.state.b2b_platform_admin_id = admin.id
    return admin
