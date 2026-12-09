"""
B2B error envelope (B2B Implementation Plan, section 4).

Every B2B error is ``{"error": {"code", "message", "retry_after"}}``. B2B code
raises ``B2BError``; ``install_b2b_error_handlers`` maps it, and maps request
validation and rate-limit errors to the envelope only for paths under the B2B
prefix. Every other path keeps FastAPI's and slowapi's default responses, so
the consumer API's error format does not change.

Handlers are registered on the app (not caught inside the route), so an error
still propagates through ``get_db`` and rolls the transaction back.

Unhandled exceptions under the prefix become a 500 ``internal_error`` envelope
with no detail (``InternalErrorMiddleware``). Only the exception type and the
route path are logged: no message (SQLAlchemy messages carry bound
parameters), no traceback, no headers, no query string.
"""

import logging
from typing import Any, Dict, Iterable, Optional, Sequence

from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from starlette.types import ASGIApp, Message, Receive, Scope, Send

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


class InternalErrorMiddleware:
    """Pure ASGI middleware: an exception escaping a request whose path starts
    with one of ``path_prefixes`` is answered with 500 internal_error instead
    of reaching Starlette's ServerErrorMiddleware (which would log the full
    traceback and message). If the response had already started, the
    exception is re-raised. Other paths are untouched."""

    def __init__(self, app: ASGIApp, path_prefixes: Sequence[str]) -> None:
        self.app = app
        self.path_prefixes = tuple(path_prefixes)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope.get("path", "").startswith(
            self.path_prefixes
        ):
            await self.app(scope, receive, send)
            return

        response_started = False

        async def tracking_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, receive, tracking_send)
        except Exception as exc:
            if response_started:
                raise
            logger.error(
                "Unhandled %s on %s %s",
                type(exc).__name__,
                scope.get("method", ""),
                _route_path(scope),
            )
            response = error_response(500, "internal_error", "Internal server error")
            await response(scope, receive, send)


def _route_path(scope: Scope) -> str:
    """The route template (``/admin/brands/{slug}``) when known, else the path.
    Never the query string."""
    route = scope.get("route")
    path = scope.get("path", "")
    template = getattr(route, "path", None)
    regex = getattr(route, "path_regex", None)
    if not template:
        return path
    if regex is None or regex.match(path):
        return template
    # FastAPI >= 0.164 puts the route of an included router in the scope with
    # its own path, without the include prefix (/config, not
    # /api/v1/b2b/config). Recover the prefix: the part of the real path in
    # front of the part the route matches.
    start = path.find("/", 1)
    while start != -1:
        if regex.match(path[start:]):
            return path[:start] + template
        start = path.find("/", start + 1)
    return template


def install_b2b_error_handlers(app: FastAPI, path_prefix: Optional[str]) -> None:
    """Register B2BError, plus validation and rate-limit handlers scoped to
    ``path_prefix``, and the InternalErrorMiddleware for the same prefix.

    Both apps pass a prefix: app.main uses ``/api/v1/b2b/`` and admin_api uses
    ``/admin/`` (its /users and /stats routes keep their own error format).
    ``path_prefix=None`` applies the envelope to every path; nothing uses it.

    Call this before the app adds CORSMiddleware (see the end of the function)."""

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
    # Starlette wraps middleware in reverse order of add_middleware, so this
    # sits innermost only if the app adds CORS etc. after calling this function
    # (app.main and admin_api.main both do). The 500 it returns then still
    # passes out through CORSMiddleware and keeps the CORS headers.
    app.add_middleware(InternalErrorMiddleware, path_prefixes=(path_prefix or "/",))
