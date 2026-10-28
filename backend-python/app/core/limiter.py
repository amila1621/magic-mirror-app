"""
Shared rate limiter instance — imported by main.py and route modules
"""

from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request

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
    return f"b2b:ip:{get_remote_address(request)}"


def brand_key_key(request: Request) -> str:
    """``bkey``: the brand key's public prefix (set by get_current_brand)."""
    key_prefix = getattr(request.state, "b2b_key_prefix", None)
    if key_prefix:
        return f"b2b:bkey:{key_prefix}"
    return f"b2b:ip:{get_remote_address(request)}"
