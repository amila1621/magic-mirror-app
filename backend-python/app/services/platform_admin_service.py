"""
Platform admin accounts: setup, sign-in with password + authenticator code,
tokens, and the admins list (docs/B2B Implementation Plan.md section 12).

Sign-in answers the same ``invalid_credentials`` for an unknown email, a wrong
password, a wrong or reused code, and a non-active admin. It runs a dummy
bcrypt check for unknown emails and checks the code even when the password is
wrong, so neither the answer nor its timing says which part failed.

Setup: ``setup_start`` (link → authenticator secret + QR) does not use up the
link and returns the same pending secret on every call, so reloading the page
never invalidates a QR code already scanned. ``setup_complete`` checks a code
against that secret, sets the password and uses up the link.

Nothing here logs a password, a code, a secret, a token or a link.
"""

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import TokenInvalid
from app.core.config import get_settings
from app.core.limiter import platform_login_retry_after, record_platform_login_failure
from app.core.platform_tokens import (
    LINK_TOKEN_LENGTH,
    IssuedPlatformTokens,
    PlatformClaims,
    decode_refresh_token,
    decrypt_secret,
    encrypt_secret,
    hash_link_token,
    issue_tokens,
    new_link_token,
    new_totp_secret,
    provisioning_uri,
    qr_svg_data_uri,
    verify_code,
)
from app.models.platform_admin import PlatformAdmin, PlatformAdminToken
from app.services import b2b_portal_service

SETUP = "setup"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def normalize_email(email: str) -> str:
    return email.strip().lower()


def _invalid_credentials() -> B2BError:
    return B2BError(401, "invalid_credentials", "Email, password or code is incorrect")


def platform_auth_invalid() -> B2BError:
    return B2BError(
        401,
        "portal_auth_invalid",
        "Sign-in is invalid or has expired",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _link_invalid() -> B2BError:
    return B2BError(400, "link_invalid", "This setup link is invalid, used or expired")


def _tokens_for(admin: PlatformAdmin) -> IssuedPlatformTokens:
    return issue_tokens(PlatformClaims(admin_id=admin.id, version=admin.token_version))


# --- Sign-in ------------------------------------------------------------------


def _check_code(admin: Optional[PlatformAdmin], code: str) -> Optional[int]:
    if admin is None or not admin.totp_enabled or not admin.totp_secret_enc:
        return None
    secret = decrypt_secret(admin.totp_secret_enc)
    if secret is None:
        return None
    return verify_code(secret, code, admin.last_totp_step)


async def login(
    db: AsyncSession, email: str, password: str, code: str, client: Optional[str] = None
) -> IssuedPlatformTokens:
    """``client`` is the caller's rate-limit address (limiter.client_address):
    failures lock that (email, client) pair, plus a per-email backstop."""
    email = normalize_email(email)
    retry_after = platform_login_retry_after(email, client)
    if retry_after is not None:
        raise B2BError(
            429, "rate_limited", "Too many failed sign-in attempts", retry_after=retry_after
        )
    admin = (
        await db.execute(
            select(PlatformAdmin).where(PlatformAdmin.email == email).with_for_update()
        )
    ).scalar_one_or_none()
    # Both checks always run, so timing does not reveal which one failed.
    password_ok = await b2b_portal_service._verify_password(
        password, admin.password_hash if admin else None
    )
    step = _check_code(admin, code)
    if not password_ok or step is None or admin is None or admin.status != "active":
        record_platform_login_failure(email, client)
        raise _invalid_credentials()
    admin.last_totp_step = step
    admin.last_login_at = _now()
    await db.commit()
    return _tokens_for(admin)


async def load_principal(db: AsyncSession, claims: PlatformClaims) -> PlatformAdmin:
    admin = (
        await db.execute(select(PlatformAdmin).where(PlatformAdmin.id == claims.admin_id))
    ).scalar_one_or_none()
    if admin is None or admin.status != "active" or admin.token_version != claims.version:
        raise platform_auth_invalid()
    return admin


async def refresh(db: AsyncSession, refresh_token: str) -> IssuedPlatformTokens:
    try:
        claims = decode_refresh_token(refresh_token)
    except TokenInvalid:
        raise platform_auth_invalid() from None
    return _tokens_for(await load_principal(db, claims))


async def end_all_sessions(db: AsyncSession, admin: PlatformAdmin) -> None:
    admin.token_version += 1
    await db.commit()


async def check_fresh_code(db: AsyncSession, admin: PlatformAdmin, code: Optional[str]) -> None:
    """Step-up for destructive actions: a current authenticator code, used once.
    A wrong code counts toward the admin's sign-in lockout (5 per 15 minutes,
    P6-01 L1), so a stolen token cannot guess codes indefinitely."""
    if not code:
        raise B2BError(403, "code_required", "Enter a current authenticator code")
    retry_after = platform_login_retry_after(admin.email)
    if retry_after is not None:
        raise B2BError(
            429, "rate_limited", "Too many wrong codes", retry_after=retry_after
        )
    locked = (
        await db.execute(
            select(PlatformAdmin).where(PlatformAdmin.id == admin.id).with_for_update()
        )
    ).scalar_one()
    step = _check_code(locked, code)
    if step is None:
        record_platform_login_failure(admin.email)
        raise B2BError(403, "invalid_code", "That code is not valid")
    locked.last_totp_step = step
    await db.flush()


# --- Setup links --------------------------------------------------------------


def setup_url(token: str) -> str:
    base = get_settings().PORTAL_BASE_URL.rstrip("/")
    return f"{base}/admin/setup#token={token}"


async def _issue_setup_link(db: AsyncSession, admin: PlatformAdmin) -> str:
    """Void unused setup links and add a new one. The caller commits."""
    now = _now()
    await db.execute(
        update(PlatformAdminToken)
        .where(PlatformAdminToken.admin_id == admin.id, PlatformAdminToken.used_at.is_(None))
        .values(used_at=now)
        .execution_options(synchronize_session=False)
    )
    token = new_link_token()
    db.add(
        PlatformAdminToken(
            admin_id=admin.id,
            purpose=SETUP,
            token_hash=hash_link_token(token),
            expires_at=now + timedelta(seconds=get_settings().B2B_PLATFORM_SETUP_TTL_SECONDS),
        )
    )
    return token


async def _valid_link(db: AsyncSession, token: str) -> PlatformAdminToken:
    if len(token) != LINK_TOKEN_LENGTH:
        raise _link_invalid()
    row = (
        await db.execute(
            select(PlatformAdminToken)
            .where(
                PlatformAdminToken.token_hash == hash_link_token(token),
                PlatformAdminToken.purpose == SETUP,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None or row.used_at is not None or row.expires_at <= _now():
        raise _link_invalid()
    return row


async def _admin_for_link(db: AsyncSession, row: PlatformAdminToken) -> PlatformAdmin:
    admin = (
        await db.execute(
            select(PlatformAdmin).where(PlatformAdmin.id == row.admin_id).with_for_update()
        )
    ).scalar_one_or_none()
    if admin is None or admin.status != "invited":
        raise _link_invalid()
    return admin


@dataclass
class SetupInfo:
    email: str
    secret: str = field(repr=False)
    otpauth_uri: str = field(repr=False)
    qr_svg: str = field(repr=False)


async def setup_start(db: AsyncSession, token: str) -> SetupInfo:
    row = await _valid_link(db, token)
    admin = await _admin_for_link(db, row)
    secret = decrypt_secret(admin.totp_secret_enc) if admin.totp_secret_enc else None
    if secret is None:
        secret = new_totp_secret()
        admin.totp_secret_enc = encrypt_secret(secret)
        admin.totp_enabled = False
        await db.commit()
    uri = provisioning_uri(secret, admin.email)
    return SetupInfo(email=admin.email, secret=secret, otpauth_uri=uri, qr_svg=qr_svg_data_uri(uri))


async def setup_complete(
    db: AsyncSession, token: str, password: str, code: str
) -> IssuedPlatformTokens:
    row = await _valid_link(db, token)
    admin = await _admin_for_link(db, row)
    secret = decrypt_secret(admin.totp_secret_enc) if admin.totp_secret_enc else None
    if secret is None:
        raise B2BError(400, "invalid_code", "Open the setup link again to scan the code")
    step = verify_code(secret, code, None)
    if step is None:
        # The link stays valid: try again with the next code.
        raise B2BError(400, "invalid_code", "That code is not valid. Check the time on your phone.")
    row.used_at = _now()
    admin.password_hash = await b2b_portal_service._hash_password(password)
    admin.totp_enabled = True
    admin.status = "active"
    admin.last_totp_step = step
    admin.last_login_at = _now()
    admin.token_version += 1
    await db.commit()
    return _tokens_for(admin)


# --- Admin accounts -----------------------------------------------------------


@dataclass
class SetupLink:
    admin: PlatformAdmin
    url: str = field(repr=False)


async def create_admin(db: AsyncSession, email: str, name: Optional[str]) -> SetupLink:
    email = normalize_email(email)
    admin = PlatformAdmin(email=email, name=name, status="invited")
    try:
        async with db.begin_nested():
            db.add(admin)
    except IntegrityError:
        raise B2BError(409, "email_taken", "This email already has an admin account") from None
    token = await _issue_setup_link(db, admin)
    await db.commit()
    await db.refresh(admin)
    return SetupLink(admin=admin, url=setup_url(token))


async def get_admin(db: AsyncSession, admin_id: int) -> PlatformAdmin:
    admin = (
        await db.execute(select(PlatformAdmin).where(PlatformAdmin.id == admin_id))
    ).scalar_one_or_none()
    if admin is None:
        raise B2BError(404, "not_found", "Admin not found")
    return admin


async def get_admin_by_email(db: AsyncSession, email: str) -> PlatformAdmin:
    admin = (
        await db.execute(
            select(PlatformAdmin).where(PlatformAdmin.email == normalize_email(email))
        )
    ).scalar_one_or_none()
    if admin is None:
        raise B2BError(404, "not_found", "Admin not found")
    return admin


async def reset_admin(db: AsyncSession, admin: PlatformAdmin) -> SetupLink:
    """Lost phone or password: clear both factors, end every session, and
    issue a new setup link."""
    admin.password_hash = None
    admin.totp_secret_enc = None
    admin.totp_enabled = False
    admin.last_totp_step = None
    admin.status = "invited"
    admin.token_version += 1
    token = await _issue_setup_link(db, admin)
    await db.commit()
    await db.refresh(admin)
    return SetupLink(admin=admin, url=setup_url(token))


async def list_admins(db: AsyncSession) -> List[PlatformAdmin]:
    rows = await db.execute(select(PlatformAdmin).order_by(PlatformAdmin.created_at, PlatformAdmin.id))
    return list(rows.scalars())


async def set_admin_status(
    db: AsyncSession, actor: PlatformAdmin, admin_id: int, status: str
) -> PlatformAdmin:
    admin = await get_admin(db, admin_id)
    if admin.status == status:
        return admin
    if admin.status == "invited":
        raise B2BError(422, "validation_error", "An invited admin is activated by the setup link")
    if status == "disabled":
        if admin.id == actor.id:
            raise B2BError(409, "last_admin", "You cannot disable your own account")
        active = (
            await db.execute(
                select(func.count())
                .select_from(PlatformAdmin)
                .where(PlatformAdmin.status == "active")
            )
        ).scalar_one()
        if active <= 1:
            raise B2BError(409, "last_admin", "At least one active admin must remain")
    admin.status = status
    admin.token_version += 1
    await db.commit()
    await db.refresh(admin)
    return admin
