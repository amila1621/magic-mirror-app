"""
Brand portal tokens (docs/B2B Implementation Plan.md section 11.3).

Access / refresh tokens
    HS256 JWTs signed with ``B2B_PORTAL_SECRET`` (never the consumer
    SECRET_KEY or the widget secrets). Claims: typ, iss, sub (brand_users.id),
    bid (brand id), ver (brand_users.token_version), iat, exp. The two types
    differ only in ``typ`` and lifetime; each decoder accepts exactly one.

Link tokens
    Invite and password-reset links carry ``secrets.token_urlsafe(32)``
    (256 bits). Only its sha256 hex is stored, so a plain hash is enough.

Nothing here logs a token.
"""

import hashlib
import secrets
import time
from dataclasses import dataclass
from typing import Optional

import jwt

from app.core.b2b_tokens import (
    ALGORITHM,
    ISSUER,
    MIN_SECRET_LENGTH,
    TokenInvalid,
    _same_secret,
    b2b_available,
)
from app.core.config import Settings, get_settings

ACCESS_TYP = "b2b_portal_access"
REFRESH_TYP = "b2b_portal_refresh"
LINK_TOKEN_BYTES = 32
LINK_TOKEN_LENGTH = 43  # len(secrets.token_urlsafe(32))


def portal_secret_ok(settings: Optional[Settings] = None) -> bool:
    """B2B_PORTAL_SECRET set, >= 32 chars, and different from every other
    signing secret."""
    s = settings or get_settings()
    secret = s.B2B_PORTAL_SECRET or ""
    if len(secret) < MIN_SECRET_LENGTH:
        return False
    others = (s.SECRET_KEY, s.B2B_SESSION_SECRET, s.B2B_RECOGNITION_SECRET)
    return not any(other and _same_secret(secret, other) for other in others)


def portal_available(settings: Optional[Settings] = None) -> bool:
    """The B2B kill switch is on, the widget secrets are valid, and so is the
    portal secret. A bad portal secret disables only the portal."""
    s = settings or get_settings()
    return b2b_available(s) and portal_secret_ok(s)


@dataclass(frozen=True)
class PortalClaims:
    user_id: int
    brand_id: int
    version: int


@dataclass(frozen=True)
class IssuedTokens:
    access_token: str
    refresh_token: str
    expires_in: int

    def __repr__(self) -> str:  # keep tokens out of logs and tracebacks
        return f"IssuedTokens(expires_in={self.expires_in})"


def _secret(settings: Settings) -> str:
    if not portal_secret_ok(settings):
        raise TokenInvalid("portal secret is not configured")
    return settings.B2B_PORTAL_SECRET  # type: ignore[return-value]


def _encode(typ: str, claims: PortalClaims, ttl: int, settings: Settings) -> str:
    now = int(time.time())
    payload = {
        "typ": typ,
        "iss": ISSUER,
        "sub": str(claims.user_id),
        "bid": claims.brand_id,
        "ver": claims.version,
        "iat": now,
        "exp": now + ttl,
    }
    return jwt.encode(payload, _secret(settings), algorithm=ALGORITHM)


def issue_tokens(
    claims: PortalClaims, settings: Optional[Settings] = None
) -> IssuedTokens:
    s = settings or get_settings()
    access_ttl = s.B2B_PORTAL_ACCESS_TTL_SECONDS
    return IssuedTokens(
        access_token=_encode(ACCESS_TYP, claims, access_ttl, s),
        refresh_token=_encode(REFRESH_TYP, claims, s.B2B_PORTAL_REFRESH_TTL_SECONDS, s),
        expires_in=access_ttl,
    )


def _decode(token: str, typ: str, settings: Optional[Settings]) -> PortalClaims:
    s = settings or get_settings()
    try:
        payload = jwt.decode(
            token,
            _secret(s),
            algorithms=[ALGORITHM],
            issuer=ISSUER,
            options={"require": ["typ", "iss", "sub", "bid", "ver", "iat", "exp"]},
        )
    except jwt.PyJWTError:
        raise TokenInvalid("portal token invalid") from None
    if payload.get("typ") != typ:
        raise TokenInvalid("wrong portal token type")
    try:
        user_id = int(payload["sub"])
        brand_id = payload["bid"]
        version = payload["ver"]
    except (TypeError, ValueError):
        raise TokenInvalid("portal token claims invalid") from None
    if not isinstance(brand_id, int) or not isinstance(version, int):
        raise TokenInvalid("portal token claims invalid")
    return PortalClaims(user_id=user_id, brand_id=brand_id, version=version)


def decode_access_token(token: str, settings: Optional[Settings] = None) -> PortalClaims:
    return _decode(token, ACCESS_TYP, settings)


def decode_refresh_token(token: str, settings: Optional[Settings] = None) -> PortalClaims:
    return _decode(token, REFRESH_TYP, settings)


# --- Invite and reset links ---------------------------------------------------


def new_link_token() -> str:
    return secrets.token_urlsafe(LINK_TOKEN_BYTES)


def hash_link_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
