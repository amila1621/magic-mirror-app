"""
B2B error envelope (B2B Implementation Plan, section 4).

Every B2B error is ``{"error": {"code", "message", "retry_after"}}``. B2B code
raises ``B2BError``; ``install_b2b_error_handlers`` maps it, and maps request
validation and rate-limit errors to the envelope only for paths under the B2B
prefix. Every other path keeps FastAPI's and slowapi's default responses, so
the consumer API's error format does not change.

Handlers are registered on the app (not caught inside the route), so an error
still propagates through ``get_db`` and rolls the transaction back.
"""

import logging
from typing import Any, Dict, Iterable, Optional

from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.schemas.b2b import ErrorCode

logger = logging.getLogger(__name__)


class B2BError(Exception):
    """An error a B2B route returns to its caller with a stable snake_case code."""

    def __init__(
        self,
        status_code: int,
        code: ErrorCode,
        message: str,
        retry_after: Optional[int] = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> None:
        super().__init__(f"{status_code} {code}")
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retry_after = retry_after
        self.headers = dict(headers or {})


def error_body(
    code: str, message: str, retry_after: Optional[int] = None
) -> Dict[str, Any]:
    return {"error": {"code": code, "message": message, "retry_after": retry_after}}


def error_response(
    status_code: int,
    code: str,
    message: str,
    retry_after: Optional[int] = None,
    headers: Optional[Dict[str, str]] = None,
) -> JSONResponse:
    all_headers = dict(headers or {})
    if retry_after is not None:
        all_headers.setdefault("Retry-After", str(retry_after))
    return JSONResponse(
        status_code=status_code,
        content=error_body(code, message, retry_after),
        headers=all_headers or None,
    )


def summarize_validation_errors(errors: Iterable[Dict[str, Any]]) -> str:
    """'body.host_origin: String should match pattern ...'. Never echoes input values,
    which could hold keys or tokens."""
    parts = []
    for err in list(errors)[:3]:
        loc = ".".join(str(p) for p in err.get("loc", ()))
        parts.append(
            f"{loc}: {err.get('msg', 'invalid')}" if loc else err.get("msg", "")
        )
    return "; ".join(p for p in parts if p) or "Invalid request"


def _rate_limit_retry_after(exc: RateLimitExceeded) -> int:
    try:
        return int(exc.limit.limit.get_expiry())
    except Exception:  # slowapi internals; the header is advisory
        return 60


def install_b2b_error_handlers(app: FastAPI, path_prefix: Optional[str]) -> None:
    """Register B2BError, plus validation and rate-limit handlers scoped to
    ``path_prefix``. With ``path_prefix=None`` the envelope applies to every path
    (used by admin_api, which has no other error contract to preserve)."""

    def in_scope(request: Request) -> bool:
        return path_prefix is None or request.url.path.startswith(path_prefix)

    async def handle_b2b_error(request: Request, exc: B2BError) -> JSONResponse:
        return error_response(
            exc.status_code, exc.code, exc.message, exc.retry_after, exc.headers
        )

    async def handle_validation(request: Request, exc: RequestValidationError):
        if not in_scope(request):
            return await request_validation_exception_handler(request, exc)
        return error_response(
            422, "validation_error", summarize_validation_errors(exc.errors())
        )

    async def handle_rate_limit(request: Request, exc: RateLimitExceeded):
        if not in_scope(request):
            return _rate_limit_exceeded_handler(request, exc)
        return error_response(
            429,
            "rate_limited",
            "Too many requests",
            retry_after=_rate_limit_retry_after(exc),
        )

    app.add_exception_handler(B2BError, handle_b2b_error)
    app.add_exception_handler(RequestValidationError, handle_validation)
    app.add_exception_handler(RateLimitExceeded, handle_rate_limit)
