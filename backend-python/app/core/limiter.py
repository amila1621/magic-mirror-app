"""
Shared rate limiter instance — imported by main.py and route modules
"""

import logging
import math
import time
from typing import Optional

from limits import RateLimitItem, parse
from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request

logger = logging.getLogger(__name__)

limiter = Limiter(key_func=get_remote_address)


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
    return f"b2b:ip:{get_remote_address(request)}"


# --- B2B authentication-failure budget ----------------------------------------
# slowapi checks route limits only after the dependencies have run, so a request
# that fails authentication is never counted by them. The B2B auth dependencies
# call these two functions directly against the limiter's storage instead:
# check before any DB lookup, record after a rejection. Both are no-ops while
# the limiter is disabled (tests), and fail open with a warning if the storage
# errors, like slowapi itself.

B2B_AUTH_FAILURE_LIMIT: RateLimitItem = parse("30/minute")
_AUTH_FAILURE_NAMESPACE = "b2b:authfail"


def auth_failure_retry_after(request: Request) -> Optional[int]:
    """Seconds until this IP may authenticate again, or None if under budget."""
    if not limiter.enabled:
        return None
    ip = get_remote_address(request)
    try:
        strategy = limiter.limiter
        if strategy.test(B2B_AUTH_FAILURE_LIMIT, _AUTH_FAILURE_NAMESPACE, ip):
            return None
        stats = strategy.get_window_stats(
            B2B_AUTH_FAILURE_LIMIT, _AUTH_FAILURE_NAMESPACE, ip
        )
    except Exception as exc:  # storage outage: fail open, as slowapi does
        logger.warning("B2B auth-failure budget check failed: %s", type(exc).__name__)
        return None
    return max(1, math.ceil(stats.reset_time - time.time()))


def record_auth_failure(request: Request) -> None:
    """Count one rejected authentication against the client IP."""
    if not limiter.enabled:
        return
    try:
        limiter.limiter.hit(
            B2B_AUTH_FAILURE_LIMIT, _AUTH_FAILURE_NAMESPACE, get_remote_address(request)
        )
    except Exception as exc:
        logger.warning("B2B auth-failure budget hit failed: %s", type(exc).__name__)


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
