"""
B2B widget routes (B2B Implementation Plan, section 4.2), mounted at
/api/v1/b2b. Phase 1: /frame-policy, /session, /config, /events and
DELETE /session. Phase 2: /recognize and /match ("complete my look").
Phase 3: /tryon-consent and /tryon (try-on via catalog).
Phase 4: /style ("style it with what you own", product-first).
Wardrobe Insights: POST / DELETE /insights-consent (the shopper's opt-in).

Auth: /frame-policy (``?key=`` or X-Brand-Key) and POST /session
(X-Brand-Key only) take the public widget key; the rest take the session token
(Authorization: Bearer). Errors use the B2B envelope.

Rate limits: slowapi checks them after the auth dependency, so every
session-keyed limit has an IP-keyed limit stacked on it (minting new sessions
does not reset a client's budget), and failed authentication is counted
separately per IP by the auth dependencies (app/core/brand_auth.py).

Photos (/recognize, image-mode /match) are read by an in-memory multipart
reader, not FastAPI's UploadFile: Starlette spools file parts over 1 MB to a
temporary file on disk, and a shopper's photo must never touch the disk. The
reader runs inside the route, after auth, the rate limits, the complete_look
feature check and a non-consuming quota check, so a refused request is never
read or decoded. Photos are capped at MAX_WIDGET_IMAGE_BYTES and
MAX_WIDGET_IMAGE_PIXELS and decoded off the event loop by
app.services.b2b_image (not the consumer ImageService). Photos and request
text are never logged.

Photo routes release their DB connection (commit of the read-only checks)
before reading the body, so a slow upload or decode never holds a pooled
connection or an open transaction (M3); later queries take a new one. Each
widget session and each client IP may have one decode in flight at a time
(429 rate_limited), and a photo whose decode runs past its time budget is a
strike against both: three in 10 minutes is 429 rate_limited for that
session or IP (H1b, app.core.limiter.B2B_DECODE_TIMEOUT_LIMIT). Widget
photos come from canvas.toBlob (baseline JPEG), so progressive JPEGs and
JPEGs with more than b2b_image.MAX_JPEG_SCANS scans are 400 invalid_image.
"""

import json
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, Optional, Tuple, Type, TypeVar, Union

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import Field, ValidationError
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import MultipartParser, parse_options_header
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError, summarize_validation_errors
from app.core.brand_auth import WidgetSession, get_current_brand, get_widget_session
from app.core.database import get_db
from app.core.limiter import (
    b2b_ip_key,
    client_address,
    b2b_session_key,
    decode_timeout_retry_after,
    limiter,
    record_decode_timeout,
)
from app.b2b.vocabulary import normalize_language
from app.models.brand import Brand
from app.schemas.b2b import (
    ALLOWED_IMAGE_CONTENT_TYPES,
    MAX_WIDGET_IMAGE_BYTES,
    MAX_WIDGET_IMAGE_PIXELS,
    BrandConfig,
    ErrorDetail,
    ErrorResponse,
    EventCreateRequest,
    LanguageTag,
    MatchRequest,
    MatchResponse,
    MultipleItemsResponse,
    ProductSummary,
    RecognizeResponse,
    RequestModel,
    SessionCreateRequest,
    SessionCreateResponse,
    Sku,
    StyleRequest,
    StyleResponse,
    TryonConsentRequest,
    TryonConsentResponse,
    TryonResponse,
    InsightsConsentRequest,
    InsightsConsentResponse,
)
from app.services import (
    b2b_image,
    b2b_insights_service,
    b2b_session_service,
    brand_styling_service,
    brand_tryon_service,
)
from app.services.fashn_service import FashnService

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
        db, brand, body, client_ip=client_address(request)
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


async def _read_capped_body(
    request: Request,
    limit: int,
    too_large: Callable[[], B2BError],
    invalid_length: Callable[[], B2BError],
) -> bytes:
    """The body, at most ``limit`` bytes: a larger Content-Length is refused
    before reading, and without one the stream is read only up to the cap."""
    _check_declared_length(request, limit, too_large, invalid_length)
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            raise too_large()
    return bytes(body)


def _check_declared_length(
    request: Request,
    limit: int,
    too_large: Callable[[], B2BError],
    invalid_length: Callable[[], B2BError],
) -> None:
    declared = request.headers.get("content-length")
    if declared is None:
        return
    try:
        size = int(declared)
    except ValueError:
        raise invalid_length() from None
    if size < 0:
        raise invalid_length()
    if size > limit:
        raise too_large()


async def _read_event_body(request: Request) -> bytes:
    return await _read_capped_body(
        request,
        MAX_EVENT_BODY_BYTES,
        _event_too_large,
        lambda: B2BError(422, "invalid_event", "Invalid Content-Length header"),
    )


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


# --- Phase 2: /recognize and /match -------------------------------------------

# Room for boundaries, part headers and the small text fields on top of the
# photo itself.
MULTIPART_OVERHEAD_BYTES = 64 * 1024
MAX_FORM_FIELD_BYTES = 4096
MAX_MATCH_JSON_BYTES = 16 * 1024
IMAGE_FIELD = "image"

FormModel = TypeVar("FormModel", bound=RequestModel)


class RecognizeForm(RequestModel):
    """Text fields of multipart POST /recognize (besides ``image``).
    ``exclude_token``: the previous scan's recognition_token for the same
    photo ("find other items"); its items are not returned again."""

    language: Optional[LanguageTag] = None
    exclude_token: Optional[str] = None


class MatchImageForm(RequestModel):
    """Text fields of multipart POST /match (besides ``image``)."""

    request_text: Optional[str] = Field(None, max_length=300)
    language: Optional[LanguageTag] = None


def _image_too_large() -> B2BError:
    return B2BError(413, "image_too_large", "The photo is larger than 3 MB")


def _unsupported_media_type() -> B2BError:
    return B2BError(
        415, "unsupported_media_type", "Send the photo as a JPEG, PNG or WebP image"
    )


def _form_error(message: str) -> B2BError:
    return B2BError(422, "validation_error", message)


def _invalid_content_length() -> B2BError:
    return _form_error("Invalid Content-Length header")


def _media_type(value: Optional[str]) -> str:
    kind, _ = parse_options_header(value)
    return kind.decode("latin-1").strip().lower()


@dataclass
class _Part:
    name: str = ""
    content_type: str = ""
    data: bytearray = field(default_factory=bytearray)


class _InMemoryForm:
    """multipart/form-data collected in memory: one image part named
    ``image_field`` (allowed content type, at most ``max_image_bytes``) plus
    the named text fields (at most MAX_FORM_FIELD_BYTES each). The image's
    content type is checked as soon as its part headers arrive, before any of
    its bytes are kept."""

    def __init__(
        self,
        text_fields: frozenset,
        max_image_bytes: int,
        image_field: str = IMAGE_FIELD,
    ) -> None:
        self.text_fields = text_fields
        self.max_image_bytes = max_image_bytes
        self.image_field = image_field
        self.image: Optional[bytes] = None
        self.image_type = ""
        self.fields: Dict[str, str] = {}
        self._seen: set = set()
        self._part = _Part()
        self._headers: Dict[bytes, bytes] = {}
        self._header_name = b""
        self._header_value = b""

    def callbacks(self) -> Dict[str, Callable[..., None]]:
        return {
            "on_part_begin": self._on_part_begin,
            "on_header_field": self._on_header_field,
            "on_header_value": self._on_header_value,
            "on_header_end": self._on_header_end,
            "on_headers_finished": self._on_headers_finished,
            "on_part_data": self._on_part_data,
            "on_part_end": self._on_part_end,
        }

    def _on_part_begin(self) -> None:
        self._part = _Part()
        self._headers = {}

    def _on_header_field(self, data: bytes, start: int, end: int) -> None:
        self._header_name += data[start:end]

    def _on_header_value(self, data: bytes, start: int, end: int) -> None:
        self._header_value += data[start:end]

    def _on_header_end(self) -> None:
        self._headers[self._header_name.strip().lower()] = self._header_value.strip()
        self._header_name = b""
        self._header_value = b""

    def _on_headers_finished(self) -> None:
        _, options = parse_options_header(self._headers.get(b"content-disposition"))
        name = options.get(b"name", b"").decode("utf-8", "replace")
        if name != self.image_field and name not in self.text_fields:
            raise _form_error("Unexpected form field")
        if name in self._seen:
            raise _form_error(f"{name}: sent more than once")
        self._seen.add(name)
        self._part.name = name
        if name == self.image_field:
            content_type = _media_type(
                self._headers.get(b"content-type", b"").decode("latin-1")
            )
            if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
                raise _unsupported_media_type()
            self._part.content_type = content_type

    def _on_part_data(self, data: bytes, start: int, end: int) -> None:
        cap = (
            self.max_image_bytes
            if self._part.name == self.image_field
            else MAX_FORM_FIELD_BYTES
        )
        if len(self._part.data) + (end - start) > cap:
            if self._part.name == self.image_field:
                raise _image_too_large()
            raise _form_error(f"{self._part.name}: field is too large")
        self._part.data.extend(data[start:end])

    def _on_part_end(self) -> None:
        if self._part.name == self.image_field:
            self.image = bytes(self._part.data)
            self.image_type = self._part.content_type
            return
        try:
            value = self._part.data.decode("utf-8")
        except UnicodeDecodeError:
            raise _form_error(f"{self._part.name}: not valid UTF-8") from None
        if value.strip():  # an empty field counts as absent
            self.fields[self._part.name] = value


async def _read_image_form(
    request: Request, form_model: Type[FormModel], image_field: str = IMAGE_FIELD
) -> Tuple[bytes, str, FormModel]:
    """(image bytes, image content type, text fields) of a multipart request.
    415 for a non-multipart request or a disallowed image type, 413 over
    MAX_WIDGET_IMAGE_BYTES, 422 validation_error for a malformed body or
    missing image."""
    kind, params = parse_options_header(request.headers.get("content-type"))
    if kind.decode("latin-1").strip().lower() != "multipart/form-data":
        raise _unsupported_media_type()
    boundary = params.get(b"boundary")
    if not boundary:
        raise _form_error("Malformed multipart body")
    limit = MAX_WIDGET_IMAGE_BYTES + MULTIPART_OVERHEAD_BYTES
    _check_declared_length(request, limit, _image_too_large, _invalid_content_length)

    form = _InMemoryForm(
        frozenset(form_model.model_fields), MAX_WIDGET_IMAGE_BYTES, image_field
    )
    parser = MultipartParser(boundary, form.callbacks())
    received = 0
    try:
        async for chunk in request.stream():
            received += len(chunk)
            if received > limit:
                raise _image_too_large()
            parser.write(chunk)
        parser.finalize()
    except MultipartParseError:
        raise _form_error("Malformed multipart body") from None
    if form.image is None:
        raise _form_error(f"{image_field}: Field required")
    return form.image, form.image_type, _validate_form(form_model, form.fields)


def _validate_form(form_model: Type[FormModel], values: Dict[str, str]) -> FormModel:
    try:
        return form_model.model_validate(values)
    except ValidationError as exc:
        raise _form_error(summarize_validation_errors(exc.errors())) from None


def _client_keys(request: Request) -> Tuple[str, ...]:
    """The widget session's and the client IP's limiter keys."""
    return (b2b_session_key(request), b2b_ip_key(request))


def _check_decode_budget(request: Request) -> None:
    """429 rate_limited while the session or IP has used up its slow-photo
    budget (H1b)."""
    retry_after = decode_timeout_retry_after(_client_keys(request))
    if retry_after is not None:
        raise B2BError(
            429,
            "rate_limited",
            "Too many photos could not be processed, try again later",
            retry_after=retry_after,
        )


async def _prepare_photo_request(
    request: Request, widget: WidgetSession, db: AsyncSession, *, with_match: bool
) -> None:
    """Every check a photo route runs before reading the body: the
    slow-photo budget (429 rate_limited), complete_look and the hard
    allowances (403 / 429 quota_exceeded). Then the read-only transaction
    those checks opened is committed, which returns the connection to the
    pool for the body read and the decode (M3). The session is
    expire_on_commit=False, so ``widget`` stays loaded, and the next query
    checks a connection out again as usual."""
    _check_decode_budget(request)
    await brand_styling_service.check_photo_allowed(
        db, widget.brand, with_match=with_match
    )
    await db.commit()


async def _decode_photo(request: Request, raw: bytes) -> bytes:
    """The photo as a metadata-free JPEG, decoded in memory in a worker
    thread. The real format (sniffed, not the declared content type) must be
    JPEG, PNG or WebP (else 415); over MAX_WIDGET_IMAGE_PIXELS is 413; an
    unreadable photo, oversized metadata, a progressive JPEG or a JPEG scan
    bomb is 400 invalid_image; a second decode for the same session or IP
    while one is in flight is 429 rate_limited; a decode over the time budget
    is 503 ai_unavailable and, if the decode itself was slow, a strike
    against the session and the IP."""
    keys = _client_keys(request)
    async with b2b_image.one_decode_per_client(keys):
        try:
            return await b2b_image.decode_upload(
                raw, MAX_WIDGET_IMAGE_PIXELS, allow_progressive=False
            )
        except b2b_image.DecodeTimedOut:
            record_decode_timeout(keys)
            raise


def _language(requested: Optional[str], widget: WidgetSession) -> Optional[str]:
    """A supported language from a free tag ("fi-FI"), else the session's."""
    return normalize_language(requested) if requested else widget.session.language


_IMAGE_ERRORS = {
    **_AUTH_ERRORS,
    400: {"model": ErrorResponse},
    413: {"model": ErrorResponse},
    415: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
}


def _multipart_schema(
    form_model: Type[RequestModel], image_field: str = IMAGE_FIELD
) -> Dict[str, Any]:
    schema = form_model.model_json_schema()
    properties = {image_field: {"type": "string", "format": "binary"}}
    properties.update(schema.get("properties", {}))
    required = [image_field, *schema.get("required", [])]
    return {"type": "object", "required": required, "properties": properties}


@router.post(
    "/recognize",
    response_model=RecognizeResponse,
    responses=_IMAGE_ERRORS,
    summary="Recognise the garments in a shopper's photo",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {"schema": _multipart_schema(RecognizeForm)}
            },
        }
    },
)
@limiter.limit("30/minute", key_func=b2b_ip_key)
@limiter.limit("6/minute", key_func=b2b_session_key)
async def recognize(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> RecognizeResponse:
    """Multipart ``image`` (JPEG, PNG or WebP, at most 3 MB and 12 megapixels),
    optional ``language`` and optional ``exclude_token``. At most 4 items,
    main garment first. The photo is processed in memory and never stored or
    logged.

    "Find other items": re-send the same photo with ``exclude_token`` = the
    previous scan's recognition_token (at most 4 KB). It is verified like a
    /match token; the answer is a normal scan (new token, ids from i1) of
    the other items, counted as one more scan. 422 no_garment when there are
    none.

    400 invalid_image (also a progressive JPEG), 401 recognition_invalid /
    recognition_expired, 403 recognition_mismatch, 413 image_too_large, 415
    unsupported_media_type, 422 validation_error / no_garment, 403
    feature_disabled, 429 quota_exceeded / rate_limited (also another photo
    of this session or IP still decoding, or too many slow photos), 503
    ai_unavailable / b2b_disabled."""
    await _prepare_photo_request(request, widget, db, with_match=False)
    raw, _, fields = await _read_image_form(request, RecognizeForm)
    photo = await _decode_photo(request, raw)
    return await brand_styling_service.recognize(
        db,
        widget.session,
        widget.brand,
        photo,
        _language(fields.language, widget),
        exclude_token=fields.exclude_token,
    )


async def _match_by_token(
    request: Request, widget: WidgetSession, db: AsyncSession
) -> MatchResponse:
    raw = await _read_capped_body(
        request,
        MAX_MATCH_JSON_BYTES,
        lambda: _form_error("Request body is too large"),
        _invalid_content_length,
    )
    try:
        body = MatchRequest.model_validate_json(raw or b"null")
    except ValidationError as exc:
        raise _form_error(summarize_validation_errors(exc.errors())) from None
    return await brand_styling_service.match_for_item(
        db,
        widget.session,
        widget.brand,
        recognition_token=body.recognition_token,
        item_id=body.item_id,
        request_text=body.request_text,
        lang=normalize_language(body.language) if body.language else None,
    )


def _multiple_items(recognized: RecognizeResponse) -> JSONResponse:
    """409 multiple_items with the /recognize body, so the widget carries on
    with tap-select and a JSON-mode /match on the returned token."""
    body = MultipleItemsResponse.model_validate(
        {
            **recognized.model_dump(),
            "error": ErrorDetail(
                code="multiple_items",
                message="The photo shows more than one item, pick one",
            ),
        }
    )
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT, content=body.model_dump(mode="json")
    )


async def _match_by_photo(
    request: Request, widget: WidgetSession, db: AsyncSession
) -> Union[MatchResponse, JSONResponse]:
    await _prepare_photo_request(request, widget, db, with_match=True)
    raw, _, fields = await _read_image_form(request, MatchImageForm)
    photo = await _decode_photo(request, raw)
    language = _language(fields.language, widget)
    recognition = await brand_styling_service.recognize_with_garments(
        db, widget.session, widget.brand, photo, language
    )
    if recognition.response.multi_item:
        return _multiple_items(recognition.response)
    return await brand_styling_service.match_for_item(
        db,
        widget.session,
        widget.brand,
        garments=recognition.garments,
        item_id=recognition.response.items[0].item_id,
        request_text=fields.request_text,
        lang=language,
    )


@router.post(
    "/match",
    response_model=MatchResponse,
    responses={
        **_IMAGE_ERRORS,
        404: {"model": ErrorResponse},
        409: {"model": MultipleItemsResponse},
    },
    summary="Products that complete the look of one scanned item",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {"schema": MatchRequest.model_json_schema()},
                "multipart/form-data": {"schema": _multipart_schema(MatchImageForm)},
            },
        }
    },
)
@limiter.limit("60/minute", key_func=b2b_ip_key)
@limiter.limit("12/minute", key_func=b2b_session_key)
async def match(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> Union[MatchResponse, JSONResponse]:
    """JSON ``{recognition_token, item_id, request_text?, language?}``, or
    multipart ``{image, request_text?, language?}`` (recognise and match in
    one call). A photo with 2+ items is 409 multiple_items whose body is the
    /recognize 200 shape plus ``error``.

    401 recognition_invalid / recognition_expired, 403 recognition_mismatch /
    feature_disabled, 404 item_not_found, 409 multiple_items, 429 match_limit /
    quota_exceeded / rate_limited, plus the /recognize photo errors in image
    mode. Any other content type is 415 unsupported_media_type."""
    kind = _media_type(request.headers.get("content-type"))
    if kind == "application/json":
        return await _match_by_token(request, widget, db)
    if kind == "multipart/form-data":
        return await _match_by_photo(request, widget, db)
    raise _unsupported_media_type()


# --- Phase 4: /style --------------------------------------------------------------


@router.post(
    "/style",
    response_model=StyleResponse,
    responses={**_AUTH_ERRORS, 404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    summary="Style the shop's product with the shopper's own items",
)
@limiter.limit("30/minute", key_func=b2b_ip_key)
@limiter.limit("6/minute", key_func=b2b_session_key)
async def style(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> StyleResponse:
    """JSON ``{recognition_token, anchor_sku, item_ids?, request_text?,
    language?}``. ``recognition_token`` is a /recognize answer for a photo
    of the shopper's own clothes; ``item_ids`` picks some of its items
    (default: all). Returns advice on wearing ``anchor_sku`` (the shop's
    product page) with them, one note per owned item used, and 0-3 extra
    products; the anchor itself is never among the extras.

    401 recognition_invalid / recognition_expired, 403 recognition_mismatch /
    feature_disabled, 404 item_not_found / sku_not_found (also out of stock
    or another brand's SKU), 415 unsupported_media_type, 422
    validation_error, 429 match_limit / quota_exceeded / rate_limited, 503
    ai_unavailable."""
    if _media_type(request.headers.get("content-type")) != "application/json":
        raise _unsupported_media_type()
    raw = await _read_capped_body(
        request,
        MAX_MATCH_JSON_BYTES,
        lambda: _form_error("Request body is too large"),
        _invalid_content_length,
    )
    try:
        body = StyleRequest.model_validate_json(raw or b"null")
    except ValidationError as exc:
        raise _form_error(summarize_validation_errors(exc.errors())) from None
    return await brand_styling_service.style_with_owned(
        db,
        widget.session,
        widget.brand,
        recognition_token=body.recognition_token,
        anchor_sku=body.anchor_sku,
        item_ids=body.item_ids,
        request_text=body.request_text,
        lang=normalize_language(body.language) if body.language else None,
    )


# --- Phase 3: /tryon-consent and /tryon ------------------------------------------

PERSON_IMAGE_FIELD = "person_image"


class TryonForm(RequestModel):
    """Text fields of multipart POST /tryon (besides ``person_image``)."""

    sku: Sku


@router.get(
    "/product",
    response_model=ProductSummary,
    responses={**_AUTH_ERRORS, 404: {"model": ErrorResponse}},
    summary="One catalog product, for direct try-on from a product page",
)
@limiter.limit("120/minute", key_func=b2b_ip_key)
@limiter.limit("30/minute", key_func=b2b_session_key)
async def get_product(
    request: Request,
    sku: Sku = Query(..., description="The product's SKU in this brand's catalog"),
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> ProductSummary:
    """The product the shop's "Try on" button opened the widget for (loader
    ``open({sku, mode: "tryon"})``): name and image for the try-on screens,
    and ``tryon_available``. 404 sku_not_found for an unknown, out-of-stock
    or other brand's SKU. Read-only; charges nothing."""
    return await brand_tryon_service.product_summary(db, widget.brand, sku)


@router.post(
    "/tryon-consent",
    response_model=TryonConsentResponse,
    responses={**_AUTH_ERRORS, 409: {"model": ErrorResponse}},
    summary="Record the shopper's consent to try-on",
)
@limiter.limit("30/minute", key_func=b2b_ip_key)
@limiter.limit("10/minute", key_func=b2b_session_key)
async def tryon_consent(
    request: Request,
    body: TryonConsentRequest,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> TryonConsentResponse:
    """``{consent_version}`` must be the brand's current consent_version
    (from /config), else 409 consent_version_mismatch. Stored on the
    session; /tryon requires it."""
    return await brand_tryon_service.consent(
        db, widget.session, widget.brand, body.consent_version
    )


@router.post(
    "/insights-consent",
    response_model=InsightsConsentResponse,
    responses={**_AUTH_ERRORS, 403: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
    summary="Record the shopper's opt-in to anonymous wardrobe insights",
)
@limiter.limit("30/minute", key_func=b2b_ip_key)
@limiter.limit("10/minute", key_func=b2b_session_key)
async def insights_consent(
    request: Request,
    body: InsightsConsentRequest,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> InsightsConsentResponse:
    """``{consent_version}`` must be /config's ``insights_consent_version``,
    else 409 consent_version_mismatch; 403 feature_disabled when the brand
    has ``wardrobe_insights`` off. Stored on the session; the session's first
    /recognize after it adds 1 to the brand's anonymous monthly counts."""
    return await b2b_insights_service.consent(
        db, widget.session, widget.brand, body.consent_version
    )


@router.delete(
    "/insights-consent",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_AUTH_ERRORS,
    summary="Withdraw the shopper's wardrobe insights opt-in",
)
@limiter.limit("30/minute", key_func=b2b_ip_key)
@limiter.limit("10/minute", key_func=b2b_session_key)
async def withdraw_insights_consent(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Always allowed (also with the feature off) and idempotent. Counts
    already added are anonymous and are not changed."""
    await b2b_insights_service.withdraw(db, widget.session, widget.brand)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _prepare_tryon_request(
    request: Request, widget: WidgetSession, db: AsyncSession
) -> FashnService:
    """Checks /tryon runs before reading the body: slow-photo budget (429
    rate_limited), feature (403 feature_disabled), consent (403
    consent_required), brand allowance and the daily caps (429
    quota_exceeded / tryon_capacity / rate_limited), FASHN configured (503
    tryon_unavailable); nothing is counted. Then the connection is released
    for the upload and decode (M3). Returns the FASHN client to use."""
    _check_decode_budget(request)
    await brand_tryon_service.check_tryon_allowed(
        db, widget.session, widget.brand, client_address(request)
    )
    await db.commit()
    fashn = brand_tryon_service.make_fashn_service()
    brand_tryon_service.require_fashn_configured(fashn)
    return fashn


@router.post(
    "/tryon",
    response_model=TryonResponse,
    responses={
        **_IMAGE_ERRORS,
        404: {"model": ErrorResponse},
        409: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Try a catalog product on the shopper's photo",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": _multipart_schema(TryonForm, PERSON_IMAGE_FIELD)
                }
            },
        }
    },
)
@limiter.limit("10/minute", key_func=b2b_ip_key)
@limiter.limit("3/minute", key_func=b2b_session_key)
async def try_on(
    request: Request,
    widget: WidgetSession = Depends(get_widget_session),
    db: AsyncSession = Depends(get_db),
) -> TryonResponse:
    """Multipart ``person_image`` (JPEG, PNG or WebP, at most 3 MB and 12
    megapixels) and ``sku``. 200 ``{image: "data:image/jpeg;base64,...",
    sku}``. The shopper's photo and the result are processed in memory only:
    never stored, cached or logged.

    403 consent_required (POST /tryon-consent first) / feature_disabled, 404
    sku_not_found, 409 not_tryable, 429 quota_exceeded / tryon_capacity
    (global or brand daily cap) / rate_limited (per-minute limits, or the
    session's or client IP's daily try-ons used up), 502 image_fetch_failed (the catalog image), 503
    tryon_unavailable, plus the /recognize photo errors (400 invalid_image
    also when the try-on provider cannot use the photo, 413, 415, 422)."""
    fashn = await _prepare_tryon_request(request, widget, db)
    raw, _, fields = await _read_image_form(request, TryonForm, PERSON_IMAGE_FIELD)
    # A wrong SKU is refused before the photo is decoded.
    await brand_tryon_service.load_tryable_product(db, widget.brand, fields.sku)
    await db.commit()
    photo = await _decode_photo(request, raw)
    del raw
    return await brand_tryon_service.tryon(
        db,
        widget.session,
        widget.brand,
        photo,
        fields.sku,
        client_ip=client_address(request),
        fashn=fashn,
    )
