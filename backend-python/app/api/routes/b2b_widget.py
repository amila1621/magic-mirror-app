"""
B2B widget routes (B2B Implementation Plan, section 4.2), mounted at
/api/v1/b2b. Phase 1: /frame-policy, /session, /config, /events and
DELETE /session.

Auth: /frame-policy (``?key=`` or X-Brand-Key) and POST /session
(X-Brand-Key only) take the public widget key; the rest take the session token
(Authorization: Bearer). Errors use the B2B envelope.

Rate limits: slowapi checks them after the auth dependency, so every
session-keyed limit has an IP-keyed limit stacked on it (minting new sessions
does not reset a client's budget), and failed authentication is counted
separately per IP by the auth dependencies (app/core/brand_auth.py).
"""

import json
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import ValidationError
from slowapi.util import get_remote_address
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError, summarize_validation_errors
from app.core.brand_auth import WidgetSession, get_current_brand, get_widget_session
from app.core.database import get_db
from app.core.limiter import b2b_ip_key, b2b_session_key, limiter
from app.models.brand import Brand
from app.schemas.b2b import (
    BrandConfig,
    ErrorResponse,
    EventCreateRequest,
    SessionCreateRequest,
    SessionCreateResponse,
)
from app.services import b2b_session_service

router = APIRouter()

MAX_EVENT_BODY_BYTES = 4096

_AUTH_ERRORS = {
    401: {"model": ErrorResponse},
    403: {"model": ErrorResponse},
    429: {"model": ErrorResponse},
    503: {"model": ErrorResponse},
}


def require_widget_origin(request: Request) -> None:
    """Runs before the key lookup; see create_session."""
    b2b_session_service.check_request_origin(
        request.headers.get("origin"), request.headers.get("sec-fetch-site")
    )


@router.get(
    "/frame-policy",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_AUTH_ERRORS,
    summary="Frame-ancestors policy for nginx auth_request",
)
@limiter.limit("60/minute", key_func=b2b_ip_key)
async def frame_policy(
    request: Request,
    origin: Optional[str] = Query(None, description="Host page origin"),
    brand: Brand = Depends(
        get_current_brand("widget", invalid_status=403, allow_query_key=True)
    ),
) -> Response:
    """204 with ``X-Frame-Ancestors`` when ``origin`` is allowed for the brand of
    the widget key in ``?key=``. Every auth or origin refusal is a 403 so nginx
    serves 403 (rate limits are 429).

    ``?origin=`` is advisory, not authorisation: the enforcement is the
    frame-ancestors header built from the brand's stored origins. Only stored
    origins that are valid exact origins are emitted."""
    allowed = b2b_session_service.valid_allowed_origins(brand)
    wanted = b2b_session_service.normalize_origin(origin)
    if not wanted or wanted not in allowed:
        raise B2BError(
            403, "origin_not_allowed", "This page is not allowed to use the widget"
        )
    ancestors = " ".join(allowed)
    return Response(
        status_code=status.HTTP_204_NO_CONTENT,
        headers={"X-Frame-Ancestors": ancestors},
    )


@router.post(
    "/session",
    status_code=status.HTTP_201_CREATED,
    response_model=SessionCreateResponse,
    responses=_AUTH_ERRORS,
    summary="Start a widget session",
)
@limiter.limit("20/minute", key_func=b2b_ip_key)
async def create_session(
    request: Request,
    body: SessionCreateRequest,
    _origin_checked: None = Depends(require_widget_origin),
    brand: Brand = Depends(get_current_brand("widget")),
    db: AsyncSession = Depends(get_db),
) -> SessionCreateResponse:
    """Start a session for the brand of the widget key in ``X-Brand-Key``
    (``?key=`` is not read here).

    Browser requests must come from the widget origin: an ``Origin`` header
    other than WIDGET_BASE_URL's origin (or http://localhost:5173 outside
    production), or ``Sec-Fetch-Site: cross-site`` without it, is 403
    origin_not_allowed. Requests without those headers (brand servers, native
    WebViews) are accepted.

    ``host_origin`` in the body is checked against the brand's allowed_origins
    but is advisory, not authorisation: any holder of the public widget key can
    send any value. The real controls are frame-ancestors (via /frame-policy),
    the Origin check above, rate limits, the per-(brand, client IP) daily
    session cap (B2B_SESSIONS_PER_BRAND_IP_PER_DAY, 429 rate_limited) and
    quotas."""
    created = await b2b_session_service.create_session(
        db, brand, body, client_ip=get_remote_address(request)
    )
    return created.response


@router.get(
    "/config",
    response_model=BrandConfig,
    responses=_AUTH_ERRORS,
    summary="Brand configuration for the widget",
)
@limiter.limit("120/minute", key_func=b2b_ip_key)
@limiter.limit("60/minute", key_func=b2b_session_key)
async def get_config(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
) -> BrandConfig:
    return b2b_session_service.build_brand_config(widget.brand)


def _event_too_large() -> B2BError:
    return B2BError(422, "invalid_event", "Event body is too large")


async def _read_event_body(request: Request) -> bytes:
    """The body, at most MAX_EVENT_BODY_BYTES: a larger Content-Length is
    refused before reading, and without one the stream is read only up to the
    cap."""
    declared = request.headers.get("content-length")
    if declared is not None:
        try:
            size = int(declared)
        except ValueError:
            raise B2BError(
                422, "invalid_event", "Invalid Content-Length header"
            ) from None
        if size < 0:
            raise B2BError(422, "invalid_event", "Invalid Content-Length header")
        if size > MAX_EVENT_BODY_BYTES:
            raise _event_too_large()
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_EVENT_BODY_BYTES:
            raise _event_too_large()
    return bytes(body)


async def _parse_event(request: Request) -> EventCreateRequest:
    """Any malformed or server-only event is 422 invalid_event (not validation_error)."""
    raw = await _read_event_body(request)
    try:
        return EventCreateRequest.model_validate(json.loads(raw or b"null"))
    except ValidationError as exc:
        raise B2BError(
            422, "invalid_event", summarize_validation_errors(exc.errors())
        ) from None
    except ValueError:
        raise B2BError(422, "invalid_event", "Event body is not valid JSON") from None


@router.post(
    "/events",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={**_AUTH_ERRORS, 422: {"model": ErrorResponse}},
    summary="Record a client widget event",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {"schema": EventCreateRequest.model_json_schema()}
            },
        }
    },
)
@limiter.limit("300/minute", key_func=b2b_ip_key)
@limiter.limit("120/minute", key_func=b2b_session_key)
async def create_event(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> Response:
    event = await _parse_event(request)
    await b2b_session_service.record_client_event(
        db, widget.brand.id, widget.session.id, event
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/session",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_AUTH_ERRORS,
    summary="End the widget session and delete its row",
)
@limiter.limit("20/minute", key_func=b2b_ip_key)
@limiter.limit("5/minute", key_func=b2b_session_key)
async def delete_session(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await b2b_session_service.delete_session(db, widget.brand.id, widget.session.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
