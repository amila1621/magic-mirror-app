"""
B2B keys and tokens (B2B Implementation Plan, sections 3.2 and 4.1).

Brand API keys
    ``mm_srv_<prefix8>_<secret43>`` (server) or ``mm_pub_<prefix8>_<secret43>``
    (widget). ``prefix8`` is 8 chars of [a-z0-9]; the secret is
    ``secrets.token_urlsafe(32)`` (256 bits), so a plain sha256 of the full key
    is a sufficient stored hash. ``key_prefix`` (the DB lookup column, the
    admin revoke path and the rate-limit key) is ``<prefix8>`` alone: it is not
    secret, and without the ``mm_srv_``/``mm_pub_`` tag a logged prefix (SQL
    echo, slowapi's 429 warning) never looks like a key.

Session token
    HS256 JWT signed with ``B2B_SESSION_SECRET``; claims typ, iss, sub
    (session public_id), bid, lang, iat, exp.

Recognition token
    HS256 JWT signed with the separate ``B2B_RECOGNITION_SECRET``; claims typ,
    bid, sid, jti, iat, exp, lang, items. At most 2 KB; no image data. Items
    use the short keys in ``RECOGNITION_ITEM_KEYS`` (id, cat, sub, main, fam,
    pat, ps, fo, sea, fab, fit, aud, lbl); see ``app.b2b.look_types``.

Nothing here logs a key or a token.
"""

import hashlib
import hmac
import secrets
import string
import time
import uuid
from dataclasses import dataclass
from typing import Any, Dict, List, Mapping, Optional, Tuple

import jwt

from app.core.config import Settings, get_settings

# --- Brand API keys -----------------------------------------------------------

KEY_TAGS: Mapping[str, str] = {"server": "mm_srv_", "widget": "mm_pub_"}
_KIND_BY_TAG = {tag: kind for kind, tag in KEY_TAGS.items()}
_PREFIX_ALPHABET = string.ascii_lowercase + string.digits
PREFIX_ID_LENGTH = 8
SECRET_LENGTH = 43  # len(secrets.token_urlsafe(32))
_SECRET_CHARS = frozenset(string.ascii_letters + string.digits + "-_")
KEY_LENGTH = 7 + PREFIX_ID_LENGTH + 1 + SECRET_LENGTH


@dataclass(frozen=True)
class GeneratedKey:
    """A new key. ``key`` is shown once and never stored."""

    key: str
    key_prefix: str
    key_hash: str
    kind: str

    def __repr__(self) -> str:  # keep the secret out of logs and tracebacks
        return f"GeneratedKey(key_prefix={self.key_prefix!r}, kind={self.kind!r})"


@dataclass(frozen=True)
class ParsedKey:
    kind: str
    key_prefix: str


def hash_key(key: str) -> str:
    """sha256 hex of the full key (what brand_api_keys.key_hash stores)."""
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def keys_match(presented_key: str, stored_hash: str) -> bool:
    """Constant-time comparison of a presented key against a stored hash."""
    return hmac.compare_digest(hash_key(presented_key), stored_hash or "")


def generate_brand_key(kind: str) -> GeneratedKey:
    if kind not in KEY_TAGS:
        raise ValueError(f"unknown key kind: {kind!r}")
    prefix_id = "".join(
        secrets.choice(_PREFIX_ALPHABET) for _ in range(PREFIX_ID_LENGTH)
    )
    key = f"{KEY_TAGS[kind]}{prefix_id}_{secrets.token_urlsafe(32)}"
    return GeneratedKey(
        key=key, key_prefix=prefix_id, key_hash=hash_key(key), kind=kind
    )


def parse_brand_key(key: Optional[str]) -> Optional[ParsedKey]:
    """Split a presented key into kind and public prefix, or None if malformed.
    Only the shape is checked; authenticity needs the stored hash."""
    if not key or len(key) != KEY_LENGTH:
        return None
    kind = _KIND_BY_TAG.get(key[:7])
    if kind is None:
        return None
    prefix_id = key[7 : 7 + PREFIX_ID_LENGTH]
    if any(c not in _PREFIX_ALPHABET for c in prefix_id):
        return None
    if key[7 + PREFIX_ID_LENGTH] != "_":
        return None
    if any(c not in _SECRET_CHARS for c in key[7 + PREFIX_ID_LENGTH + 1 :]):
        return None
    return ParsedKey(kind=kind, key_prefix=prefix_id)


VISITOR_KEY_LABEL = b"mm-b2b/visitor/v1"


def visitor_hash_key(settings: Optional[Settings] = None) -> bytes:
    """HMAC-SHA256(B2B_SESSION_SECRET, VISITOR_KEY_LABEL): a sub-key, so the JWT
    signing secret is never used directly as the visitor-hash key."""
    secret = _require_secret((settings or get_settings()).B2B_SESSION_SECRET)
    return hmac.new(secret.encode("utf-8"), VISITOR_KEY_LABEL, hashlib.sha256).digest()


def visitor_hash(visitor_id: str, settings: Optional[Settings] = None) -> str:
    """HMAC-SHA256(visitor sub-key, visitor_id) hex; the raw id is never stored."""
    return hmac.new(
        visitor_hash_key(settings), visitor_id.encode("utf-8"), hashlib.sha256
    ).hexdigest()


# --- Configuration readiness --------------------------------------------------

MIN_SECRET_LENGTH = 32


def b2b_secrets_ok(settings: Optional[Settings] = None) -> bool:
    """Both secrets set, >= 32 chars, different from each other and from the
    consumer API's SECRET_KEY."""
    s = settings or get_settings()
    session_secret = s.B2B_SESSION_SECRET or ""
    recognition_secret = s.B2B_RECOGNITION_SECRET or ""
    consumer_secret = s.SECRET_KEY or ""
    return (
        len(session_secret) >= MIN_SECRET_LENGTH
        and len(recognition_secret) >= MIN_SECRET_LENGTH
        and not _same_secret(session_secret, recognition_secret)
        and not _same_secret(session_secret, consumer_secret)
        and not _same_secret(recognition_secret, consumer_secret)
    )


def _same_secret(a: str, b: str) -> bool:
    # Bytes: compare_digest rejects non-ASCII str.
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def b2b_available(settings: Optional[Settings] = None) -> bool:
    s = settings or get_settings()
    return bool(s.B2B_ENABLED) and b2b_secrets_ok(s)


class TokenConfigError(RuntimeError):
    """A signing secret is missing; callers check b2b_available() first."""


def _require_secret(secret: Optional[str]) -> str:
    if not secret or len(secret) < MIN_SECRET_LENGTH:
        raise TokenConfigError("B2B signing secret is not configured")
    return secret


# --- JWTs ---------------------------------------------------------------------

ALGORITHM = "HS256"
ISSUER = "mm-b2b"
SESSION_TYP = "b2b_session"
RECOGNITION_TYP = "b2b_recognition"
RECOGNITION_LEEWAY_SECONDS = 5
MAX_RECOGNITION_TOKEN_BYTES = 2048


class TokenInvalid(Exception):
    """Bad signature, wrong type, malformed or missing claims."""


class TokenExpired(TokenInvalid):
    pass


class TokenMismatch(TokenInvalid):
    """Valid token, but for another brand or session."""


@dataclass(frozen=True)
class SessionClaims:
    session_public_id: str
    brand_id: int
    lang: str
    iat: int
    exp: int


def encode_session_token(
    session_public_id: str,
    brand_id: int,
    lang: str,
    *,
    settings: Optional[Settings] = None,
    now: Optional[int] = None,
) -> Tuple[str, int]:
    """Return (token, expires_in seconds)."""
    s = settings or get_settings()
    iat = int(now if now is not None else time.time())
    ttl = int(s.B2B_SESSION_TTL_SECONDS)
    claims = {
        "typ": SESSION_TYP,
        "iss": ISSUER,
        "sub": session_public_id,
        "bid": int(brand_id),
        "lang": lang,
        "iat": iat,
        "exp": iat + ttl,
    }
    token = jwt.encode(
        claims, _require_secret(s.B2B_SESSION_SECRET), algorithm=ALGORITHM
    )
    return token, ttl


def decode_session_token(
    token: str, *, settings: Optional[Settings] = None
) -> SessionClaims:
    s = settings or get_settings()
    try:
        claims = jwt.decode(
            token,
            _require_secret(s.B2B_SESSION_SECRET),
            algorithms=[ALGORITHM],
            issuer=ISSUER,
            options={"require": ["typ", "iss", "sub", "bid", "iat", "exp"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenExpired("session token expired") from exc
    except jwt.InvalidTokenError as exc:
        raise TokenInvalid("session token invalid") from exc
    if claims.get("typ") != SESSION_TYP:
        raise TokenInvalid("wrong token type")
    sub, bid = claims.get("sub"), claims.get("bid")
    if (
        not isinstance(sub, str)
        or not sub
        or isinstance(bid, bool)
        or not isinstance(bid, int)
    ):
        raise TokenInvalid("malformed session claims")
    return SessionClaims(
        session_public_id=sub,
        brand_id=bid,
        lang=str(claims.get("lang") or ""),
        iat=int(claims["iat"]),
        exp=int(claims["exp"]),
    )


# Recognition items use short keys to stay under 2 KB (section 4.1): id, cat,
# sub, main, fam, pat, ps, fo, sea, fab, fit, aud, lbl. app.b2b.look_types maps
# them to and from a Garment; bbox and hex are never stored in the token.
RECOGNITION_ITEM_KEYS = frozenset(
    {
        "id",
        "cat",
        "sub",
        "main",
        "fam",
        "pat",
        "ps",
        "fo",
        "sea",
        "fab",
        "fit",
        "aud",
        "lbl",
    }
)


@dataclass(frozen=True)
class RecognitionClaims:
    brand_id: int
    session_public_id: str
    jti: str
    lang: str
    items: List[Dict[str, Any]]
    iat: int
    exp: int

    def item(self, item_id: str) -> Optional[Dict[str, Any]]:
        return next((i for i in self.items if i.get("id") == item_id), None)


def _compact_item(item: Mapping[str, Any]) -> Dict[str, Any]:
    unknown = set(item) - RECOGNITION_ITEM_KEYS
    if unknown:
        raise ValueError(f"unknown recognition item keys: {sorted(unknown)}")
    if not item.get("id"):
        raise ValueError("recognition item needs an id")
    return {k: v for k, v in item.items() if v not in (None, [], "")}


def encode_recognition_token(
    brand_id: int,
    session_public_id: str,
    lang: str,
    items: List[Mapping[str, Any]],
    *,
    settings: Optional[Settings] = None,
    now: Optional[int] = None,
) -> Tuple[str, str]:
    """Return (token, jti). Raises ValueError if the token would exceed 2 KB."""
    s = settings or get_settings()
    iat = int(now if now is not None else time.time())
    jti = uuid.uuid4().hex
    claims = {
        "typ": RECOGNITION_TYP,
        "bid": int(brand_id),
        "sid": session_public_id,
        "jti": jti,
        "iat": iat,
        "exp": iat + int(s.B2B_RECOGNITION_TTL_SECONDS),
        "lang": lang,
        "items": [_compact_item(i) for i in items],
    }
    token = jwt.encode(
        claims, _require_secret(s.B2B_RECOGNITION_SECRET), algorithm=ALGORITHM
    )
    if len(token.encode("ascii")) > MAX_RECOGNITION_TOKEN_BYTES:
        raise ValueError("recognition token exceeds 2 KB; trim labels or items")
    return token, jti


def decode_recognition_token(
    token: str,
    *,
    brand_id: int,
    session_public_id: str,
    settings: Optional[Settings] = None,
) -> RecognitionClaims:
    """Verify signature, typ, exp (5 s leeway), and that bid/sid match the caller's
    session. Raises TokenExpired, TokenMismatch or TokenInvalid."""
    s = settings or get_settings()
    if not token or len(token) > 4 * MAX_RECOGNITION_TOKEN_BYTES:
        raise TokenInvalid("recognition token invalid")
    try:
        claims = jwt.decode(
            token,
            _require_secret(s.B2B_RECOGNITION_SECRET),
            algorithms=[ALGORITHM],
            leeway=RECOGNITION_LEEWAY_SECONDS,
            options={"require": ["typ", "bid", "sid", "jti", "iat", "exp"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenExpired("recognition token expired") from exc
    except jwt.InvalidTokenError as exc:
        raise TokenInvalid("recognition token invalid") from exc
    items = claims.get("items")
    if claims.get("typ") != RECOGNITION_TYP or not isinstance(items, list):
        raise TokenInvalid("recognition token invalid")
    if claims.get("bid") != brand_id or claims.get("sid") != session_public_id:
        raise TokenMismatch("recognition token belongs to another session")
    return RecognitionClaims(
        brand_id=int(claims["bid"]),
        session_public_id=str(claims["sid"]),
        jti=str(claims["jti"]),
        lang=str(claims.get("lang") or ""),
        items=[i for i in items if isinstance(i, dict)],
        iat=int(claims["iat"]),
        exp=int(claims["exp"]),
    )
