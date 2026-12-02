"""
Platform admin tokens, authenticator codes and secret encryption
(docs/B2B Implementation Plan.md section 12).

Access / refresh tokens
    HS256 JWTs signed with ``B2B_PLATFORM_SECRET``, which must differ from the
    consumer SECRET_KEY and every B2B secret, so no other token type can ever
    verify here. Claims: typ, iss, sub (platform_admins.id), ver, iat, exp.

Authenticator codes
    RFC 6238 TOTP (pyotp): 6 digits, 30-second steps, one step of drift either
    way. ``verify_code`` returns the matched step; callers store it and refuse
    any later code at or before it, so a code works once.

Secrets at rest
    Each admin's TOTP secret is stored Fernet-encrypted with
    ``B2B_PLATFORM_TOTP_KEY``: a database dump alone yields no second factor.

Nothing here logs a token, a code or a secret.
"""

import base64
import hashlib
import hmac
import io
import secrets
import time
from dataclasses import dataclass
from typing import Optional

import jwt
import pyotp
import segno
from cryptography.fernet import Fernet, InvalidToken

from app.core.b2b_tokens import (
    ALGORITHM,
    ISSUER,
    MIN_SECRET_LENGTH,
    TokenInvalid,
    _same_secret,
    b2b_available,
)
from app.core.config import Settings, get_settings

ACCESS_TYP = "b2b_platform_access"
REFRESH_TYP = "b2b_platform_refresh"
TOTP_ISSUER = "Magic Mirror admin"
TOTP_INTERVAL = 30
LINK_TOKEN_LENGTH = 43  # len(secrets.token_urlsafe(32))


def _fernet(settings: Settings) -> Optional[Fernet]:
    key = settings.B2B_PLATFORM_TOTP_KEY
    if not key:
        return None
    try:
        return Fernet(key.encode("ascii"))
    except (ValueError, TypeError):
        return None


def platform_secret_ok(settings: Optional[Settings] = None) -> bool:
    s = settings or get_settings()
    secret = s.B2B_PLATFORM_SECRET or ""
    if len(secret) < MIN_SECRET_LENGTH:
        return False
    others = (s.SECRET_KEY, s.B2B_SESSION_SECRET, s.B2B_RECOGNITION_SECRET, s.B2B_PORTAL_SECRET)
    return not any(other and _same_secret(secret, other) for other in others)


def platform_available(settings: Optional[Settings] = None) -> bool:
    """B2B on, and both platform settings valid. A bad platform setting
    disables only the platform routes."""
    s = settings or get_settings()
    return b2b_available(s) and platform_secret_ok(s) and _fernet(s) is not None


# --- JWTs ---------------------------------------------------------------------


@dataclass(frozen=True)
class PlatformClaims:
    admin_id: int
    version: int


@dataclass(frozen=True)
class IssuedPlatformTokens:
    access_token: str
    refresh_token: str
    expires_in: int

    def __repr__(self) -> str:
        return f"IssuedPlatformTokens(expires_in={self.expires_in})"


def _secret(settings: Settings) -> str:
    if not platform_secret_ok(settings):
        raise TokenInvalid("platform secret is not configured")
    return settings.B2B_PLATFORM_SECRET  # type: ignore[return-value]


def _encode(typ: str, claims: PlatformClaims, ttl: int, settings: Settings) -> str:
    now = int(time.time())
    payload = {
        "typ": typ,
        "iss": ISSUER,
        "sub": str(claims.admin_id),
        "ver": claims.version,
        "iat": now,
        "exp": now + ttl,
    }
    return jwt.encode(payload, _secret(settings), algorithm=ALGORITHM)


def issue_tokens(
    claims: PlatformClaims, settings: Optional[Settings] = None
) -> IssuedPlatformTokens:
    s = settings or get_settings()
    ttl = s.B2B_PLATFORM_ACCESS_TTL_SECONDS
    return IssuedPlatformTokens(
        access_token=_encode(ACCESS_TYP, claims, ttl, s),
        refresh_token=_encode(REFRESH_TYP, claims, s.B2B_PLATFORM_REFRESH_TTL_SECONDS, s),
        expires_in=ttl,
    )


def _decode(token: str, typ: str, settings: Optional[Settings]) -> PlatformClaims:
    s = settings or get_settings()
    try:
        payload = jwt.decode(
            token,
            _secret(s),
            algorithms=[ALGORITHM],
            issuer=ISSUER,
            options={"require": ["typ", "iss", "sub", "ver", "iat", "exp"]},
        )
    except jwt.PyJWTError:
        raise TokenInvalid("platform token invalid") from None
    if payload.get("typ") != typ:
        raise TokenInvalid("wrong platform token type")
    try:
        admin_id = int(payload["sub"])
    except (TypeError, ValueError):
        raise TokenInvalid("platform token claims invalid") from None
    version = payload["ver"]
    if not isinstance(version, int):
        raise TokenInvalid("platform token claims invalid")
    return PlatformClaims(admin_id=admin_id, version=version)


def decode_access_token(token: str, settings: Optional[Settings] = None) -> PlatformClaims:
    return _decode(token, ACCESS_TYP, settings)


def decode_refresh_token(token: str, settings: Optional[Settings] = None) -> PlatformClaims:
    return _decode(token, REFRESH_TYP, settings)


# --- Setup links --------------------------------------------------------------


def new_link_token() -> str:
    return secrets.token_urlsafe(32)


def hash_link_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


# --- Authenticator (TOTP) -----------------------------------------------------


def new_totp_secret() -> str:
    return pyotp.random_base32()


def encrypt_secret(secret: str, settings: Optional[Settings] = None) -> str:
    fernet = _fernet(settings or get_settings())
    if fernet is None:
        raise TokenInvalid("platform TOTP key is not configured")
    return fernet.encrypt(secret.encode("ascii")).decode("ascii")


def decrypt_secret(token: str, settings: Optional[Settings] = None) -> Optional[str]:
    fernet = _fernet(settings or get_settings())
    if fernet is None:
        return None
    try:
        return fernet.decrypt(token.encode("ascii")).decode("ascii")
    except (InvalidToken, ValueError):
        return None


def current_step(now: Optional[float] = None) -> int:
    return int((now if now is not None else time.time()) // TOTP_INTERVAL)


def verify_code(
    secret: str,
    code: str,
    last_step: Optional[int],
    now: Optional[float] = None,
) -> Optional[int]:
    """The step the code matches (current step ± 1) if it is later than
    ``last_step``; otherwise None."""
    if not (isinstance(code, str) and len(code) == 6 and code.isdigit()):
        return None
    totp = pyotp.TOTP(secret, interval=TOTP_INTERVAL)
    step_now = current_step(now)
    for step in (step_now - 1, step_now, step_now + 1):
        if last_step is not None and step <= last_step:
            continue
        if hmac.compare_digest(totp.at(step * TOTP_INTERVAL), code):
            return step
    return None


def provisioning_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret, interval=TOTP_INTERVAL).provisioning_uri(
        name=email, issuer_name=TOTP_ISSUER
    )


def qr_svg_data_uri(uri: str) -> str:
    """The provisioning URI as an inline SVG QR code (img-src data: is allowed)."""
    buffer = io.BytesIO()
    segno.make(uri, error="m").save(
        buffer, kind="svg", scale=5, border=2, dark="#1b1a17", light="#ffffff"
    )
    return "data:image/svg+xml;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")
