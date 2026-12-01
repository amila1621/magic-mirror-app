"""
Brand portal authentication (docs/B2B Implementation Plan.md section 11.3).

``get_portal_user(min_role)`` authenticates ``Authorization: Bearer <portal
access token>`` and returns the user and their brand. Checks, in order:
B2B available, per-IP auth-failure budget, no server key in the URL, portal
secret configured, token signature and type, user active in that brand with
the same token_version, brand active, role at least ``min_role``.

``guard_portal_attempt`` runs the pre-database checks for the unauthenticated
auth routes (login, refresh, invite, reset).

Tenant scope comes only from the token, re-read from the database: no portal
path carries a brand slug or id. A widget session token, a consumer access
token or a refresh token fails the type check here.
"""

import logging
from dataclasses import dataclass
from typing import Awaitable, Callable

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import TokenInvalid
from app.core.brand_auth import _bearer_token, _guard_attempt
from app.core.database import get_db
from app.core.limiter import record_auth_failure
from app.core.portal_tokens import decode_access_token, portal_secret_ok
from app.models.brand import Brand
from app.models.brand_user import PORTAL_ROLES, BrandUser
from app.services import b2b_portal_service as portal

logger = logging.getLogger(__name__)

# Rejections that count against the per-IP auth-failure budget.
PORTAL_FAILURE_CODES = frozenset(
    {"portal_auth_invalid", "invalid_credentials", "link_invalid", "brand_inactive"}
)


def ensure_portal_available() -> None:
    if not portal_secret_ok():
        raise B2BError(503, "b2b_disabled", "The brand portal is not available")


def guard_portal_attempt(request: Request) -> None:
    """Pre-database checks for every portal request."""
    _guard_attempt(request, 401)
    ensure_portal_available()


def count_portal_failure(request: Request, exc: B2BError) -> None:
    if exc.code in PORTAL_FAILURE_CODES:
        record_auth_failure(request)


@dataclass
class PortalPrincipal:
    user: BrandUser
    brand: Brand


def get_portal_user(min_role: str) -> Callable[..., Awaitable[PortalPrincipal]]:
    """Dependency factory: ``Depends(get_portal_user("admin"))``."""
    if min_role not in PORTAL_ROLES:
        raise ValueError(f"unknown portal role: {min_role!r}")

    async def authenticate(request: Request, db: AsyncSession) -> PortalPrincipal:
        token = _bearer_token(request)
        if token is None:
            raise portal.portal_auth_invalid()
        try:
            claims = decode_access_token(token)
        except TokenInvalid:
            raise portal.portal_auth_invalid() from None
        user, brand = await portal.load_principal(db, claims)
        return PortalPrincipal(user=user, brand=brand)

    async def dependency(
        request: Request, db: AsyncSession = Depends(get_db)
    ) -> PortalPrincipal:
        guard_portal_attempt(request)
        try:
            principal = await authenticate(request, db)
        except B2BError as exc:
            count_portal_failure(request, exc)
            raise
        # The limiter key is set before the role check so a viewer probing
        # admin routes is still rate-limited per user.
        request.state.b2b_portal_user_id = principal.user.id
        if not portal.role_at_least(principal.user.role, min_role):
            raise B2BError(
                403, "forbidden_role", f"This action needs the {min_role} role"
            )
        return principal

    dependency.__name__ = f"get_portal_user_{min_role}"
    return dependency
