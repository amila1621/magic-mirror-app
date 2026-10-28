"""
B2B widget routes (B2B Implementation Plan, section 4.2), mounted at
/api/v1/b2b. Phase 1: /frame-policy, /session, /config, /events and
DELETE /session.

Auth: /frame-policy and POST /session take the public widget key; the rest
take the session token (Authorization: Bearer). Errors use the B2B envelope.
"""

import json
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError, summarize_validation_errors
from app.core.brand_auth import WidgetSession, get_current_brand, get_widget_session
from app.core.database import get_db
from app.core.limiter import b2b_session_key, limiter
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


@router.get(
    "/frame-policy",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_AUTH_ERRORS,
    summary="Frame-ancestors policy for nginx auth_request",
)
@limiter.limit("60/minute")
async def frame_policy(
    request: Request,
    origin: Optional[str] = Query(None, description="Host page origin"),
    brand: Brand = Depends(get_current_brand("widget", invalid_status=403)),
) -> Response:
    """204 with ``X-Frame-Ancestors`` when ``origin`` is allowed for the brand of
    the widget key in ``?key=``. Every refusal is a 403 so nginx serves 403."""
    if not b2b_session_service.origin_allowed(brand, origin):
        raise B2BError(
            403, "origin_not_allowed", "This page is not allowed to use the widget"
        )
    ancestors = " ".join(
        b2b_session_service.normalize_origin(o) for o in brand.allowed_origins
    )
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
@limiter.limit("20/minute")
async def create_session(
    request: Request,
    body: SessionCreateRequest,
    brand: Brand = Depends(get_current_brand("widget")),
    db: AsyncSession = Depends(get_db),
) -> SessionCreateResponse:
    created = await b2b_session_service.create_session(db, brand, body)
    return created.response


@router.get(
    "/config",
    response_model=BrandConfig,
    responses=_AUTH_ERRORS,
    summary="Brand configuration for the widget",
)
@limiter.limit("60/minute", key_func=b2b_session_key)
async def get_config(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
) -> BrandConfig:
    return b2b_session_service.build_brand_config(widget.brand)


async def _parse_event(request: Request) -> EventCreateRequest:
    """Any malformed or server-only event is 422 invalid_event (not validation_error)."""
    raw = await request.body()
    if len(raw) > MAX_EVENT_BODY_BYTES:
        raise B2BError(422, "invalid_event", "Event body is too large")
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
@limiter.limit("5/minute", key_func=b2b_session_key)
async def delete_session(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await b2b_session_service.delete_session(db, widget.brand.id, widget.session.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
