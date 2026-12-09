"""
Brand portal accounts: login, tokens, invites, password reset and staff
management (docs/B2B Implementation Plan.md section 11).

Tenant scope always comes from the caller: portal routes pass the signed-in
user's brand, admin routes the brand named by slug. Every query on
brand_users is filtered by brand_id except the email lookups for login and
forgot-password, which are global because an email is unique.

bcrypt runs in a worker thread so a login does not block the event loop.
Login answers the same ``invalid_credentials`` for an unknown email, a wrong
password and a user who is not active, and checks a dummy hash when the
email is unknown, so neither the answer nor its timing reveals which emails
exist.

Nothing here logs a password, a token or a link.
"""

import logging
import secrets
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Tuple

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import TokenInvalid
from app.core.config import get_settings
from app.core.limiter import (
    portal_login_retry_after,
    record_portal_login_failure,
    take_portal_reset_email,
)
from app.core.portal_tokens import (
    LINK_TOKEN_LENGTH,
    IssuedTokens,
    PortalClaims,
    decode_refresh_token,
    hash_link_token,
    issue_tokens,
    new_link_token,
)
from app.core.security import pwd_context
from app.models.brand import Brand
from app.models.brand_user import PORTAL_ROLES, BrandUser, BrandUserToken

logger = logging.getLogger(__name__)

ROLE_RANK = {role: rank for rank, role in enumerate(PORTAL_ROLES)}

_dummy_hash: Optional[str] = None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def normalize_email(email: str) -> str:
    return email.strip().lower()


def role_at_least(role: str, min_role: str) -> bool:
    return ROLE_RANK.get(role, -1) >= ROLE_RANK[min_role]


# --- Passwords ----------------------------------------------------------------


async def _hash_password(password: str) -> str:
    # The schema already refused anything over bcrypt's 72-byte limit.
    return await run_in_threadpool(pwd_context.hash, password)


async def _dummy() -> str:
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = await _hash_password(secrets.token_urlsafe(24))
    return _dummy_hash


async def _verify_password(password: str, password_hash: Optional[str]) -> bool:
    """Constant work whether or not there is a hash to check."""
    target = password_hash or await _dummy()
    try:
        ok = await run_in_threadpool(pwd_context.verify, password, target)
    except ValueError:  # malformed stored hash or over-long input
        ok = False
    return ok and password_hash is not None


# --- Errors -------------------------------------------------------------------


def _invalid_credentials() -> B2BError:
    return B2BError(401, "invalid_credentials", "Email or password is incorrect")


def portal_auth_invalid() -> B2BError:
    return B2BError(
        401,
        "portal_auth_invalid",
        "Sign-in is invalid or has expired",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _link_invalid() -> B2BError:
    return B2BError(400, "link_invalid", "This link is invalid, used or expired")


def _not_found() -> B2BError:
    return B2BError(404, "not_found", "User not found")


# --- Tokens and sign-in -------------------------------------------------------


def _tokens_for(user: BrandUser) -> IssuedTokens:
    return issue_tokens(
        PortalClaims(user_id=user.id, brand_id=user.brand_id, version=user.token_version)
    )


async def load_principal(
    db: AsyncSession, claims: PortalClaims
) -> Tuple[BrandUser, Brand]:
    """The user and brand behind a verified token: the user exists in that
    brand, is active and on the same token_version, and the brand is active."""
    user = (
        await db.execute(
            select(BrandUser).where(
                BrandUser.id == claims.user_id, BrandUser.brand_id == claims.brand_id
            )
        )
    ).scalar_one_or_none()
    if (
        user is None
        or user.status != "active"
        or user.token_version != claims.version
    ):
        raise portal_auth_invalid()
    brand = await _active_brand(db, user.brand_id)
    return user, brand


async def _active_brand(db: AsyncSession, brand_id: int) -> Brand:
    brand = (
        await db.execute(select(Brand).where(Brand.id == brand_id))
    ).scalar_one_or_none()
    if brand is None or brand.status != "active":
        raise B2BError(403, "brand_inactive", "This brand is not active")
    return brand


async def login(db: AsyncSession, email: str, password: str) -> IssuedTokens:
    email = normalize_email(email)
    retry_after = portal_login_retry_after(email)
    if retry_after is not None:
        raise B2BError(
            429, "rate_limited", "Too many failed sign-in attempts", retry_after=retry_after
        )
    user = (
        await db.execute(select(BrandUser).where(BrandUser.email == email))
    ).scalar_one_or_none()
    ok = await _verify_password(password, user.password_hash if user else None)
    if not ok or user is None or user.status != "active":
        record_portal_login_failure(email)
        raise _invalid_credentials()
    await _active_brand(db, user.brand_id)
    user.last_login_at = _now()
    await db.commit()
    return _tokens_for(user)


async def refresh(db: AsyncSession, refresh_token: str) -> IssuedTokens:
    try:
        claims = decode_refresh_token(refresh_token)
    except TokenInvalid:
        raise portal_auth_invalid() from None
    user, _ = await load_principal(db, claims)
    return _tokens_for(user)


async def end_all_sessions(db: AsyncSession, user: BrandUser) -> None:
    """Invalidate every access and refresh token the user holds."""
    user.token_version += 1
    await db.commit()


# --- Invite and reset links ---------------------------------------------------


def link_url(path: str, token: str) -> str:
    """The token goes in the fragment, so it never reaches a server log or a
    Referer header; the portal app reads it from location.hash."""
    base = get_settings().PORTAL_BASE_URL.rstrip("/")
    return f"{base}/{path}#token={token}"


async def _issue_link(db: AsyncSession, user: BrandUser, purpose: str) -> str:
    """Void the user's unused links of this purpose and add a new one. The
    caller commits."""
    settings = get_settings()
    ttl = (
        settings.B2B_PORTAL_INVITE_TTL_SECONDS
        if purpose == "invite"
        else settings.B2B_PORTAL_RESET_TTL_SECONDS
    )
    now = _now()
    await db.execute(
        update(BrandUserToken)
        .where(
            BrandUserToken.user_id == user.id,
            BrandUserToken.purpose == purpose,
            BrandUserToken.used_at.is_(None),
        )
        .values(used_at=now)
        .execution_options(synchronize_session=False)
    )
    token = new_link_token()
    db.add(
        BrandUserToken(
            user_id=user.id,
            brand_id=user.brand_id,
            purpose=purpose,
            token_hash=hash_link_token(token),
            expires_at=now + timedelta(seconds=ttl),
        )
    )
    return token


async def _consume_link(db: AsyncSession, token: str, purpose: str) -> BrandUser:
    """Mark a valid, unused, unexpired link used and return its user (row
    locked). Every failure is the same link_invalid."""
    if len(token) != LINK_TOKEN_LENGTH:
        raise _link_invalid()
    row = (
        await db.execute(
            select(BrandUserToken)
            .where(
                BrandUserToken.token_hash == hash_link_token(token),
                BrandUserToken.purpose == purpose,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None or row.used_at is not None or row.expires_at <= _now():
        raise _link_invalid()
    row.used_at = _now()
    user = (
        await db.execute(
            select(BrandUser)
            .where(BrandUser.id == row.user_id, BrandUser.brand_id == row.brand_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if user is None:
        raise _link_invalid()
    return user


async def _set_password(user: BrandUser, password: str) -> None:
    user.password_hash = await _hash_password(password)
    user.password_changed_at = _now()
    user.token_version += 1  # ends every existing session


async def accept_invite(
    db: AsyncSession, token: str, password: str, name: Optional[str]
) -> Tuple[BrandUser, IssuedTokens]:
    user = await _consume_link(db, token, "invite")
    if user.status != "invited":
        raise _link_invalid()
    await _active_brand(db, user.brand_id)
    await _set_password(user, password)
    user.status = "active"
    user.last_login_at = _now()
    if name:
        user.name = name
    await db.commit()
    return user, _tokens_for(user)


@dataclass
class ResetLink:
    email: str
    url: str = field(repr=False)


async def start_password_reset(db: AsyncSession, email: str) -> Optional[ResetLink]:
    """A reset link for an active user of an active brand, else None. The
    route answers 202 either way and sends the email in the background.
    At most 3 links per address per hour (P6-01 L7)."""
    if not take_portal_reset_email(normalize_email(email)):
        return None
    user = (
        await db.execute(
            select(BrandUser).where(BrandUser.email == normalize_email(email))
        )
    ).scalar_one_or_none()
    if user is None or user.status != "active":
        return None
    brand = (
        await db.execute(select(Brand.status).where(Brand.id == user.brand_id))
    ).scalar_one_or_none()
    if brand != "active":
        return None
    token = await _issue_link(db, user, "reset")
    await db.commit()
    return ResetLink(email=user.email, url=link_url("reset-password", token))


async def reset_password(db: AsyncSession, token: str, password: str) -> BrandUser:
    user = await _consume_link(db, token, "reset")
    if user.status != "active":
        raise _link_invalid()
    await _set_password(user, password)
    await db.commit()
    return user


async def change_password(
    db: AsyncSession, user: BrandUser, current: str, new: str
) -> IssuedTokens:
    """Other devices are signed out; this one gets a fresh pair. A wrong
    current password counts toward the sign-in lockout (P6-01 L6), so a
    stolen session cannot guess it."""
    retry_after = portal_login_retry_after(user.email)
    if retry_after is not None:
        raise B2BError(
            429, "rate_limited", "Too many failed sign-in attempts", retry_after=retry_after
        )
    if not await _verify_password(current, user.password_hash):
        record_portal_login_failure(user.email)
        raise _invalid_credentials()
    await _set_password(user, new)
    await db.commit()
    return _tokens_for(user)


# --- Staff --------------------------------------------------------------------


async def list_users(db: AsyncSession, brand: Brand) -> List[BrandUser]:
    rows = await db.execute(
        select(BrandUser)
        .where(BrandUser.brand_id == brand.id)
        .order_by(BrandUser.created_at, BrandUser.id)
    )
    return list(rows.scalars())


async def get_user(db: AsyncSession, brand: Brand, user_id: int) -> BrandUser:
    user = (
        await db.execute(
            select(BrandUser).where(
                BrandUser.id == user_id, BrandUser.brand_id == brand.id
            )
        )
    ).scalar_one_or_none()
    if user is None:
        raise _not_found()
    return user


def _email_taken() -> B2BError:
    # Deliberately does not say which brand holds the address.
    return B2BError(409, "email_taken", "This email already has a portal account")


@dataclass
class Invitation:
    user: BrandUser
    url: str = field(repr=False)


async def invite_user(
    db: AsyncSession, brand: Brand, email: str, role: str, name: Optional[str]
) -> Invitation:
    email = normalize_email(email)
    exists = (
        await db.execute(select(BrandUser.id).where(BrandUser.email == email))
    ).scalar_one_or_none()
    if exists is not None:
        raise _email_taken()
    user = BrandUser(
        brand_id=brand.id, email=email, role=role, name=name, status="invited"
    )
    try:
        async with db.begin_nested():
            db.add(user)
    except IntegrityError:  # concurrent invite of the same email
        raise _email_taken() from None
    token = await _issue_link(db, user, "invite")
    await db.commit()
    await db.refresh(user)
    return Invitation(user=user, url=link_url("accept-invite", token))


async def resend_invite(db: AsyncSession, brand: Brand, user_id: int) -> Invitation:
    user = await get_user(db, brand, user_id)
    if user.status != "invited":
        raise B2BError(422, "validation_error", "This user has already accepted the invite")
    token = await _issue_link(db, user, "invite")
    await db.commit()
    return Invitation(user=user, url=link_url("accept-invite", token))


async def _guard_last_owner(db: AsyncSession, brand: Brand, user: BrandUser) -> None:
    """Refuse a change that would leave the brand with no active owner. The
    active owners' rows are locked, so two owners demoting each other at the
    same time cannot both succeed."""
    owner_ids = (
        await db.execute(
            select(BrandUser.id)
            .where(
                BrandUser.brand_id == brand.id,
                BrandUser.role == "owner",
                BrandUser.status == "active",
            )
            .with_for_update()
        )
    ).scalars().all()
    if user.id in owner_ids and len(owner_ids) <= 1:
        raise B2BError(
            409, "last_owner", "A brand must keep at least one active owner"
        )


async def update_user(
    db: AsyncSession,
    brand: Brand,
    user_id: int,
    *,
    role: Optional[str] = None,
    status: Optional[str] = None,
    name: Optional[str] = None,
) -> Tuple[BrandUser, List[str]]:
    """Apply a role / status / name change; return the changed field names.
    A role or status change ends the user's sessions."""
    user = await get_user(db, brand, user_id)
    changed: List[str] = []
    if status is not None and status != user.status:
        if user.status == "invited":
            raise B2BError(
                422, "validation_error", "An invited user is activated by the invite"
            )
    loses_owner = (role is not None and role != "owner") or status == "disabled"
    if user.role == "owner" and user.status == "active" and loses_owner:
        await _guard_last_owner(db, brand, user)
    if role is not None and role != user.role:
        user.role = role
        changed.append("role")
    if status is not None and status != user.status:
        user.status = status
        changed.append("status")
    if name is not None and name != user.name:
        user.name = name
        changed.append("name")
    if "role" in changed or "status" in changed:
        user.token_version += 1
    await db.commit()
    await db.refresh(user)
    return user, changed


async def remove_user(db: AsyncSession, brand: Brand, user_id: int) -> BrandUser:
    user = await get_user(db, brand, user_id)
    if user.role == "owner" and user.status == "active":
        await _guard_last_owner(db, brand, user)
    await db.delete(user)
    await db.commit()
    return user
