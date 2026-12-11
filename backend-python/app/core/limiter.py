"""
Shared rate limiter instance — imported by main.py and route modules
"""

import hashlib
import ipaddress
import logging
import math
import time
from typing import Iterable, Optional

from limits import RateLimitItem, parse
from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request

logger = logging.getLogger(__name__)


def client_address(request: Request) -> str:
    """The client address for rate-limit keys. An IPv6 client is keyed on its
    /64, since one subscriber usually gets a whole /64 and could otherwise
    rotate through endless addresses. IPv4 and non-IP values pass through."""
    address = get_remote_address(request)
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    if ip.version == 4:
        return str(ip)
    if ip.ipv4_mapped is not None:
        return str(ip.ipv4_mapped)
    return str(ipaddress.ip_network(f"{ip}/64", strict=False))


limiter = Limiter(key_func=client_address)


# --- B2B key functions (B2B Implementation Plan, section 4) -------------------
# slowapi runs the key function after FastAPI has resolved the route's
# dependencies, so the B2B auth dependencies have already stored a non-secret
# identity on request.state. Without it (should not happen on an authenticated
# route) the client IP is used, in a separate namespace.


def b2b_session_key(request: Request) -> str:
    """``sess``: the widget session's public_id (set by get_widget_session)."""
    session_id = getattr(request.state, "b2b_session_id", None)
    if session_id:
        return f"b2b:sess:{session_id}"
    return b2b_ip_key(request)


def brand_key_key(request: Request) -> str:
    """``bkey``: the brand key's public prefix (set by get_current_brand)."""
    key_prefix = getattr(request.state, "b2b_key_prefix", None)
    if key_prefix:
        return f"b2b:bkey:{key_prefix}"
    return b2b_ip_key(request)


def b2b_ip_key(request: Request) -> str:
    """``ip``: the client address. Stacked on session-keyed limits so minting
    new sessions does not reset a client's budget."""
    return f"b2b:ip:{client_address(request)}"


# --- B2B authentication-failure budget ----------------------------------------
# slowapi checks route limits only after the dependencies have run, so a request
# that fails authentication is never counted by them. The B2B auth dependencies
# call these two functions directly against the limiter's storage instead:
# check before any DB lookup, record after a rejection. Both are no-ops while
# the limiter is disabled (tests), and fail open with a warning if the storage
# errors, like slowapi itself.

B2B_AUTH_FAILURE_LIMIT: RateLimitItem = parse("30/minute")
_AUTH_FAILURE_NAMESPACE = "b2b:authfail"


def _budget_retry_after(
    item: RateLimitItem, namespace: str, ident: str
) -> Optional[int]:
    """Seconds until ``ident`` is under ``item`` again, or None if it is now.
    None while the limiter is disabled or if the storage errors (fail open)."""
    if not limiter.enabled:
        return None
    try:
        strategy = limiter.limiter
        if strategy.test(item, namespace, ident):
            return None
        stats = strategy.get_window_stats(item, namespace, ident)
    except Exception as exc:  # storage outage: fail open, as slowapi does
        logger.warning("B2B %s budget check failed: %s", namespace, type(exc).__name__)
        return None
    return max(1, math.ceil(stats.reset_time - time.time()))


def _budget_hit(item: RateLimitItem, namespace: str, ident: str) -> None:
    if not limiter.enabled:
        return
    try:
        limiter.limiter.hit(item, namespace, ident)
    except Exception as exc:
        logger.warning("B2B %s budget hit failed: %s", namespace, type(exc).__name__)


def auth_failure_retry_after(request: Request) -> Optional[int]:
    """Seconds until this IP may authenticate again, or None if under budget."""
    return _budget_retry_after(
        B2B_AUTH_FAILURE_LIMIT, _AUTH_FAILURE_NAMESPACE, client_address(request)
    )


def record_auth_failure(request: Request) -> None:
    """Count one rejected authentication against the client IP."""
    _budget_hit(
        B2B_AUTH_FAILURE_LIMIT, _AUTH_FAILURE_NAMESPACE, client_address(request)
    )


# --- B2B slow-photo budget (H1b) ----------------------------------------------
# A photo whose decode runs past the time budget is a strike against both the
# widget session and the client IP (the b2b_session_key / b2b_ip_key strings).
# A dedicated budget, not the auth-failure one: a slow photo is not an
# authentication failure, and it must also block the session when the
# attacker rotates IPs. Three strikes in 10 minutes and that session or IP
# gets 429 on photo routes until the window ends; one honest slow photo never
# trips it. Same storage and fail-open behaviour as the auth-failure budget.

B2B_DECODE_TIMEOUT_LIMIT: RateLimitItem = parse("3 per 10 minutes")
_DECODE_TIMEOUT_NAMESPACE = "b2b:decodeslow"


def decode_timeout_retry_after(keys: Iterable[str]) -> Optional[int]:
    """Seconds until every key is under the slow-photo budget, or None."""
    waits = [
        _budget_retry_after(B2B_DECODE_TIMEOUT_LIMIT, _DECODE_TIMEOUT_NAMESPACE, key)
        for key in set(keys)
    ]
    return max((w for w in waits if w is not None), default=None)


def record_decode_timeout(keys: Iterable[str]) -> None:
    """Count one decode that ran past its time budget against each key."""
    for key in set(keys):
        _budget_hit(B2B_DECODE_TIMEOUT_LIMIT, _DECODE_TIMEOUT_NAMESPACE, key)


# --- B2B per-(brand, client IP) daily session budget --------------------------
# POST /session hits this before inserting the session. The UTC date is part of
# the storage key, so the budget resets at UTC midnight whatever the window
# strategy. Like the auth-failure budget: skipped while the limiter is disabled
# (tests), and fails open with a warning if the storage errors.

_SESSION_DAY_NAMESPACE = "b2b:sessday"


def hit_brand_ip_session_budget(
    brand_id: int, ip: str, per_day: int, utc_date: str
) -> bool:
    """Count one session start for (brand, ip) today. False once ``per_day``
    starts have already been counted; True otherwise (including when the
    limiter is off, ``per_day`` is 0, or the storage fails)."""
    if per_day <= 0 or not limiter.enabled:
        return True
    item = parse(f"{per_day}/day")
    try:
        return bool(
            limiter.limiter.hit(
                item, _SESSION_DAY_NAMESPACE, f"{brand_id}:{ip}", utc_date
            )
        )
    except Exception as exc:
        logger.warning("B2B per-IP session budget check failed: %s", type(exc).__name__)
        return True


# --- B2B brand portal ---------------------------------------------------------


def portal_user_key(request: Request) -> str:
    """``puser``: the signed-in portal user id (set by get_portal_user)."""
    user_id = getattr(request.state, "b2b_portal_user_id", None)
    if user_id:
        return f"b2b:puser:{user_id}"
    return b2b_ip_key(request)


# Per-email login lockout: 5 failed logins per email per 15 minutes, on top of
# the per-IP auth-failure budget, so password guessing spread across many IPs
# still stops. The storage key is a hash of the lowercased email, never the
# address itself. Same storage and fail-open behaviour as the budgets above.

PORTAL_LOGIN_FAILURE_LIMIT: RateLimitItem = parse("5 per 15 minutes")
_PORTAL_LOGIN_NAMESPACE = "b2b:plogin"


def _email_ident(email: str) -> str:
    return hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()


def portal_login_retry_after(email: str) -> Optional[int]:
    """Seconds until this email may try to log in again, or None."""
    return _budget_retry_after(
        PORTAL_LOGIN_FAILURE_LIMIT, _PORTAL_LOGIN_NAMESPACE, _email_ident(email)
    )


def record_portal_login_failure(email: str) -> None:
    _budget_hit(PORTAL_LOGIN_FAILURE_LIMIT, _PORTAL_LOGIN_NAMESPACE, _email_ident(email))


# Password-reset emails: 3 per address per hour (P6-01 L7), on top of the
# per-IP route limit, so nobody can flood one mailbox from many IPs. The
# route answers 202 either way, so the cap is silent.
PORTAL_RESET_EMAIL_LIMIT: RateLimitItem = parse("3 per hour")
_PORTAL_RESET_NAMESPACE = "b2b:preset"


def take_portal_reset_email(email: str) -> bool:
    """Count one reset request for this address; False once over the cap."""
    ident = _email_ident(email)
    if _budget_retry_after(PORTAL_RESET_EMAIL_LIMIT, _PORTAL_RESET_NAMESPACE, ident) is not None:
        return False
    _budget_hit(PORTAL_RESET_EMAIL_LIMIT, _PORTAL_RESET_NAMESPACE, ident)
    return True


# --- Size chart reading (size advice plan, S1-03) -------------------------------

# AI reads of chart images and PDFs, per brand across the portal and the
# server key. CSV uploads do not count. Each read is one paid model call.
SIZE_CHART_READ_LIMIT: RateLimitItem = parse("20 per hour")
_SIZE_CHART_READ_NAMESPACE = "b2b:chartread"


def take_size_chart_read(brand_id: int) -> Optional[int]:
    """Count one chart read for the brand: None if allowed, else the seconds
    until the next one is."""
    ident = str(brand_id)
    wait = _budget_retry_after(SIZE_CHART_READ_LIMIT, _SIZE_CHART_READ_NAMESPACE, ident)
    if wait is not None:
        return wait
    _budget_hit(SIZE_CHART_READ_LIMIT, _SIZE_CHART_READ_NAMESPACE, ident)
    return None


# --- B2B platform admin -------------------------------------------------------


def platform_admin_key(request: Request) -> str:
    """``padmin``: the signed-in platform admin id (set by get_platform_admin)."""
    admin_id = getattr(request.state, "b2b_platform_admin_id", None)
    if admin_id:
        return f"b2b:padmin:{admin_id}"
    return b2b_ip_key(request)


# Platform admin lockout. Sign-in failures count per (email, client address):
# 5 per 15 minutes, so a stranger guessing from their own address can no longer
# lock out the real admin (P6-01 L2). A per-email backstop of 30 per 15 minutes
# still stops guessing spread over many addresses; the authenticator code makes
# that hopeless anyway. Step-up code failures (check_fresh_code) count per email
# only: they need a signed-in session, so a stranger cannot add to them. Sign-in
# checks that count too, so wrong step-up codes still lock sign-in (L1).
_PLATFORM_LOGIN_NAMESPACE = "b2b:pflogin"
_PLATFORM_LOGIN_CLIENT_NAMESPACE = "b2b:pfloginip"
PLATFORM_LOGIN_EMAIL_BACKSTOP: RateLimitItem = parse("30 per 15 minutes")
_PLATFORM_LOGIN_BACKSTOP_NAMESPACE = "b2b:pfloginall"


def platform_login_retry_after(email: str, client: Optional[str] = None) -> Optional[int]:
    """Seconds until this email may try again, or None. With ``client`` (sign-in)
    the (email, client) lockout, the per-email backstop and the step-up count
    apply; without it (step-up codes) only the step-up count applies."""
    ident = _email_ident(email)
    step_up = _budget_retry_after(PORTAL_LOGIN_FAILURE_LIMIT, _PLATFORM_LOGIN_NAMESPACE, ident)
    if client is None:
        return step_up
    waits = [
        step_up,
        _budget_retry_after(
            PORTAL_LOGIN_FAILURE_LIMIT, _PLATFORM_LOGIN_CLIENT_NAMESPACE, f"{ident}:{client}"
        ),
        _budget_retry_after(
            PLATFORM_LOGIN_EMAIL_BACKSTOP, _PLATFORM_LOGIN_BACKSTOP_NAMESPACE, ident
        ),
    ]
    waits = [w for w in waits if w is not None]
    return max(waits) if waits else None


def record_platform_login_failure(email: str, client: Optional[str] = None) -> None:
    ident = _email_ident(email)
    if client is None:
        _budget_hit(PORTAL_LOGIN_FAILURE_LIMIT, _PLATFORM_LOGIN_NAMESPACE, ident)
        return
    _budget_hit(PORTAL_LOGIN_FAILURE_LIMIT, _PLATFORM_LOGIN_CLIENT_NAMESPACE, f"{ident}:{client}")
    _budget_hit(PLATFORM_LOGIN_EMAIL_BACKSTOP, _PLATFORM_LOGIN_BACKSTOP_NAMESPACE, ident)
