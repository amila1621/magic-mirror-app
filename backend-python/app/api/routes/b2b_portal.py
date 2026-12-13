"""
Brand portal routes (docs/B2B Implementation Plan.md section 11.4), mounted
at /api/v1/b2b/portal. Brand staff sign in with email and password and get a
bearer access token; the brand is always the signed-in user's, never a path
parameter.

Roles: viewer < admin < owner. Every response carries Cache-Control:
no-store. Auth routes are rate-limited per client IP, signed-in routes per
user. Every mutation writes a portal audit line (field names only).
"""

from typing import List, Optional

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes.b2b_server import PERIOD_PATTERN, _summary_range
from app.b2b.vocabulary import TagStatus
from app.core.b2b_errors import B2BError
from app.core.database import get_db, get_session_factory
from app.core.limiter import limiter, portal_user_key
from app.core.portal_audit import portal_audit
from app.core.portal_auth import (
    PortalPrincipal,
    count_portal_failure,
    get_portal_user,
    guard_portal_attempt,
)
from app.core.portal_tokens import IssuedTokens
from app.schemas.b2b import (
    MAX_IMPORT_FILE_BYTES,
    AdminBrandPatch,
    AdminKeyCreate,
    AdminKeyCreated,
    AdminKeyOut,
    AdminProductOut,
    AdminProductPatch,
    AdminSyncOut,
    AnalyticsSummary,
    AnalyticsSummaryQuery,
    CatalogSyncStarted,
    ErrorResponse,
    ProductFitIn,
    ProductFitOut,
    SizeChartIn,
    SizeChartOut,
    SizeChartUploadOut,
    UsageResponse,
    WardrobeReport,
)
from app.schemas.b2b_portal import (
    PortalAcceptInvite,
    PortalBrandOut,
    PortalBrandPatch,
    PortalBrandSummary,
    PortalChangePassword,
    PortalForgotPassword,
    PortalInviteResult,
    PortalLogin,
    PortalMe,
    PortalRefresh,
    PortalResetPassword,
    PortalTokens,
    PortalUserInvite,
    PortalUserOut,
    PortalUserPatch,
)
from app.services import (
    b2b_analytics_service,
    b2b_tagging_service,
    b2b_usage_service,
    catalog_service,
)
from app.services import b2b_brand_service as brands
from app.services import fit_note_service as fits
from app.services import size_chart_service as charts
from app.services import b2b_portal_service as portal
from app.services import email_service


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


router = APIRouter(prefix="/portal", dependencies=[Depends(_no_store)])

_ERRORS = {
    400: {"model": ErrorResponse},
    401: {"model": ErrorResponse},
    403: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
    409: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
    429: {"model": ErrorResponse},
    503: {"model": ErrorResponse},
}

AUTH_LIMIT = "10/minute"  # per client IP
READ_LIMIT = "120/minute"  # per user
WRITE_LIMIT = "30/minute"  # per user

viewer = get_portal_user("viewer")
admin = get_portal_user("admin")
owner = get_portal_user("owner")


def _tokens(issued: IssuedTokens) -> PortalTokens:
    return PortalTokens(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        expires_in=issued.expires_in,
    )


async def _unauthenticated(request: Request, call):
    """Run an auth-route action with the pre-DB guard; count failures
    against the per-IP auth-failure budget."""
    guard_portal_attempt(request)
    try:
        return await call()
    except B2BError as exc:
        count_portal_failure(request, exc)
        raise


# --- Auth ---------------------------------------------------------------------


@router.post("/auth/login", response_model=PortalTokens, responses=_ERRORS)
@limiter.limit(AUTH_LIMIT)
async def login(
    request: Request, body: PortalLogin, db: AsyncSession = Depends(get_db)
) -> PortalTokens:
    issued = await _unauthenticated(
        request, lambda: portal.login(db, body.email, body.password)
    )
    return _tokens(issued)


@router.post("/auth/refresh", response_model=PortalTokens, responses=_ERRORS)
@limiter.limit(AUTH_LIMIT)
async def refresh(
    request: Request, body: PortalRefresh, db: AsyncSession = Depends(get_db)
) -> PortalTokens:
    issued = await _unauthenticated(
        request, lambda: portal.refresh(db, body.refresh_token)
    )
    return _tokens(issued)


@router.post(
    "/auth/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
    summary="Sign out on every device",
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def logout(
    request: Request,
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await portal.end_all_sessions(db, me.user)
    portal_audit("portal_logout", me.brand, me.user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/auth/forgot-password",
    status_code=status.HTTP_202_ACCEPTED,
    response_class=Response,
    responses=_ERRORS,
    summary="Email a reset link (always 202, whether or not the email exists)",
)
@limiter.limit("5/minute")
async def forgot_password(
    request: Request,
    body: PortalForgotPassword,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> Response:
    guard_portal_attempt(request)
    link = await portal.start_password_reset(db, body.email)
    if link is not None:
        # Sent after the response, so its timing does not reveal the account.
        background.add_task(email_service.send_brand_portal_reset_email, link.email, link.url)
    return Response(status_code=status.HTTP_202_ACCEPTED)


@router.post(
    "/auth/reset-password",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
    summary="Set a new password from a reset link; ends every session",
)
@limiter.limit(AUTH_LIMIT)
async def reset_password(
    request: Request, body: PortalResetPassword, db: AsyncSession = Depends(get_db)
) -> Response:
    await _unauthenticated(
        request, lambda: portal.reset_password(db, body.token, body.password)
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/auth/accept-invite", response_model=PortalTokens, responses=_ERRORS)
@limiter.limit(AUTH_LIMIT)
async def accept_invite(
    request: Request, body: PortalAcceptInvite, db: AsyncSession = Depends(get_db)
) -> PortalTokens:
    _, issued = await _unauthenticated(
        request, lambda: portal.accept_invite(db, body.token, body.password, body.name)
    )
    return _tokens(issued)


# --- Me -----------------------------------------------------------------------


@router.get("/me", response_model=PortalMe, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def get_me(request: Request, me: PortalPrincipal = Depends(viewer)) -> PortalMe:
    return PortalMe(
        user=PortalUserOut.model_validate(me.user),
        brand=PortalBrandSummary.model_validate(me.brand),
    )


@router.post(
    "/me/password",
    response_model=PortalTokens,
    responses=_ERRORS,
    summary="Change password; other devices are signed out",
)
@limiter.limit("5/minute", key_func=portal_user_key)
async def change_password(
    request: Request,
    body: PortalChangePassword,
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> PortalTokens:
    issued = await portal.change_password(
        db, me.user, body.current_password, body.new_password
    )
    portal_audit("portal_password_change", me.brand, me.user)
    return _tokens(issued)


# --- Brand settings -----------------------------------------------------------


@router.get("/brand", response_model=PortalBrandOut, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def get_brand(
    request: Request, me: PortalPrincipal = Depends(viewer)
) -> PortalBrandOut:
    return PortalBrandOut.model_validate(brands.brand_out(me.brand).model_dump())


@router.patch("/brand", response_model=PortalBrandOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def update_brand(
    request: Request,
    body: PortalBrandPatch,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> PortalBrandOut:
    # PortalBrandPatch fields are a subset of AdminBrandPatch, so the shared
    # update path (null checks, http-origin check, language rules) applies.
    patch = AdminBrandPatch.model_validate(body.model_dump(exclude_unset=True))
    fields = await brands.update_brand(db, me.brand, patch)
    portal_audit("portal_brand_update", me.brand, me.user, fields=fields)
    return PortalBrandOut.model_validate(brands.brand_out(me.brand).model_dump())


# --- API keys -----------------------------------------------------------------


@router.get("/keys", response_model=List[AdminKeyOut], responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def list_keys(
    request: Request,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> List[AdminKeyOut]:
    return await brands.list_api_keys(db, me.brand)


@router.post(
    "/keys",
    status_code=status.HTTP_201_CREATED,
    response_model=AdminKeyCreated,
    responses=_ERRORS,
    summary="Create an API key (the full key is shown only here)",
)
@limiter.limit("10/minute", key_func=portal_user_key)
async def create_key(
    request: Request,
    body: AdminKeyCreate,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> AdminKeyCreated:
    created = await brands.create_api_key(db, me.brand, body.kind, body.label)
    portal_audit(
        "portal_key_create",
        me.brand,
        me.user,
        kind=body.kind,
        key_prefix=created.response.key_prefix,
    )
    return created.response


@router.delete(
    "/keys/{key_prefix}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
    summary="Revoke an API key",
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def revoke_key(
    request: Request,
    key_prefix: str,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    changed = await brands.revoke_api_key(db, me.brand, key_prefix)
    portal_audit(
        "portal_key_revoke",
        me.brand,
        me.user,
        key_prefix=key_prefix,
        already_revoked=not changed,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Catalog ------------------------------------------------------------------


@router.get("/products", response_model=List[AdminProductOut], responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def list_products(
    request: Request,
    tag_status: Optional[TagStatus] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> List[AdminProductOut]:
    return await brands.list_products(db, me.brand, tag_status, limit)


@router.patch("/products/{sku}", response_model=AdminProductOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def patch_product(
    request: Request,
    sku: str,
    body: AdminProductPatch,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> AdminProductOut:
    product, fields = await brands.patch_product(db, me.brand, sku, body)
    portal_audit("portal_product_patch", me.brand, me.user, sku=sku, fields=fields)
    return AdminProductOut.model_validate(product)


@router.post(
    "/catalog/import",
    response_model=AdminSyncOut,
    responses={**_ERRORS, 413: {"model": ErrorResponse}, 415: {"model": ErrorResponse}},
    summary="Import products from a JSON or CSV file (upsert by SKU)",
)
@limiter.limit("6/minute", key_func=portal_user_key)
async def import_catalog(
    request: Request,
    file: UploadFile = File(..., description=".json or .csv, at most 5 MB"),
    with_tags: bool = Form(False),
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> AdminSyncOut:
    """Same file format and rules as the admin import: upsert by SKU,
    products not in the file are untouched."""
    data = await file.read(MAX_IMPORT_FILE_BYTES + 1)
    await file.close()
    source = catalog_service.detect_source(file.filename, file.content_type)
    rows = catalog_service.parse_import_file(data, source)
    sync = await catalog_service.import_products(db, me.brand, rows, source, with_tags)
    portal_audit(
        "portal_catalog_import",
        me.brand,
        me.user,
        sync_id=sync.id,
        source=source,
        with_tags=with_tags,
        counts=dict(sync.counts or {}),
    )
    return catalog_service.sync_out(sync)


# --- Size charts (size advice plan, S1-03) ------------------------------------


@router.get("/size-charts", response_model=List[SizeChartOut], responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def list_size_charts(
    request: Request,
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> List[SizeChartOut]:
    return [
        SizeChartOut.model_validate(charts.chart_out(c))
        for c in await charts.list_charts(db, me.brand)
    ]


@router.get("/size-charts/template.csv", responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def size_chart_template(
    request: Request, me: PortalPrincipal = Depends(viewer)
) -> Response:
    return Response(
        content=charts.CHART_CSV_TEMPLATE,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="size-chart-template.csv"'},
    )


@router.get("/size-charts/{chart_id}", response_model=SizeChartOut, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def get_size_chart(
    request: Request,
    chart_id: int,
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> SizeChartOut:
    return SizeChartOut.model_validate(
        charts.chart_out(await charts.get_chart(db, me.brand, chart_id))
    )


@router.post(
    "/size-charts",
    status_code=201,
    response_model=SizeChartUploadOut,
    responses={**_ERRORS, 413: {"model": ErrorResponse}, 415: {"model": ErrorResponse}},
    summary="Upload a size chart: CSV in the template, or an image or PDF to read",
)
@limiter.limit("60/hour", key_func=portal_user_key)
async def upload_size_chart(
    request: Request,
    file: UploadFile = File(..., description="CSV (256 KB), or JPEG, PNG, WebP or PDF (5 MB)"),
    name: str = Form(..., max_length=100),
    category: str = Form(..., max_length=32),
    audience: Optional[str] = Form(None, max_length=32),
    size_system: Optional[str] = Form(None, max_length=8),
    kind: str = Form("body", max_length=8),
    replace: bool = Form(False),
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> SizeChartUploadOut:
    """The chart is saved ``pending``: check it, then approve it. An image
    or PDF is read by AI, which can misread: check every value."""
    meta = charts.chart_meta(
        name=name, category=category, audience=audience, size_system=size_system, kind=kind
    )
    data = await file.read(charts.MAX_CHART_UPLOAD_BYTES + 1)
    await file.close()
    chart, changed, dropped, fmt = await charts.upload_chart(
        db, me.brand, data, meta, replace=replace
    )
    portal_audit(
        "portal_size_chart_upload",
        me.brand,
        me.user,
        chart_id=chart.id,
        format=fmt,
        changed=changed,
        dropped_cells=dropped,
    )
    return SizeChartUploadOut.model_validate(
        charts.chart_out(chart, changed=changed, dropped_cells=dropped)
    )


@router.put("/size-charts/{chart_id}", response_model=SizeChartOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def update_size_chart(
    request: Request,
    chart_id: int,
    body: SizeChartIn,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> SizeChartOut:
    """Replace the chart's fields and table. Any change makes it
    ``pending`` again."""
    meta = charts.chart_meta(
        name=body.name,
        category=body.category,
        audience=body.audience,
        size_system=body.size_system,
        kind=body.kind,
    )
    cells = charts.cells_from_grid([(row.size_label, row.values) for row in body.sizes])
    chart = await charts.update_chart(db, me.brand, chart_id, meta, cells)
    portal_audit("portal_size_chart_update", me.brand, me.user, chart_id=chart_id)
    return SizeChartOut.model_validate(charts.chart_out(chart))


@router.post(
    "/size-charts/{chart_id}/approve", response_model=SizeChartOut, responses=_ERRORS
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def approve_size_chart(
    request: Request,
    chart_id: int,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> SizeChartOut:
    chart = await charts.approve_chart(db, me.brand, chart_id)
    portal_audit("portal_size_chart_approve", me.brand, me.user, chart_id=chart_id)
    return SizeChartOut.model_validate(charts.chart_out(chart))


@router.post(
    "/size-charts/{chart_id}/default", response_model=SizeChartOut, responses=_ERRORS
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def default_size_chart(
    request: Request,
    chart_id: int,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> SizeChartOut:
    chart = await charts.set_default_chart(db, me.brand, chart_id)
    portal_audit("portal_size_chart_default", me.brand, me.user, chart_id=chart_id)
    return SizeChartOut.model_validate(charts.chart_out(chart))


@router.delete(
    "/size-charts/{chart_id}", status_code=status.HTTP_204_NO_CONTENT, responses=_ERRORS
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def delete_size_chart(
    request: Request,
    chart_id: int,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await charts.delete_chart(db, me.brand, chart_id)
    portal_audit("portal_size_chart_delete", me.brand, me.user, chart_id=chart_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Fit notes (size advice plan, S1-04) --------------------------------------


@router.get("/fit-notes", response_model=List[ProductFitOut], responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def list_fit_notes(
    request: Request,
    limit: int = Query(fits.LIST_LIMIT, ge=1, le=fits.LIST_LIMIT),
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> List[ProductFitOut]:
    """Every product (by name) with its fit note, if any."""
    return await fits.list_fits(db, me.brand, limit)


@router.put("/products/{sku}/fit", response_model=ProductFitOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def put_fit_note(
    request: Request,
    sku: str,
    body: ProductFitIn,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> ProductFitOut:
    """Set how ``sku`` fits; an empty shift and no notes remove the note."""
    out, removed = await fits.set_fit(db, me.brand, sku, body)
    portal_audit(
        "portal_fit_note_delete" if removed else "portal_fit_note_set",
        me.brand,
        me.user,
        sku=sku,
        fit_shift=body.fit_shift,
        languages=sorted(body.notes),
    )
    return out


@router.delete(
    "/products/{sku}/fit", status_code=status.HTTP_204_NO_CONTENT, responses=_ERRORS
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def delete_fit_note(
    request: Request,
    sku: str,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    removed = await fits.delete_fit(db, me.brand, sku)
    portal_audit(
        "portal_fit_note_delete", me.brand, me.user, sku=sku, existed=removed
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Usage and analytics ------------------------------------------------------


@router.get("/usage", response_model=UsageResponse, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def get_usage(
    request: Request,
    period: Optional[str] = Query(None, pattern=PERIOD_PATTERN),
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> UsageResponse:
    return await b2b_usage_service.get_usage(db, me.brand, period)


@router.get("/analytics/summary", response_model=AnalyticsSummary, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def get_analytics_summary(
    request: Request,
    query: AnalyticsSummaryQuery = Depends(_summary_range),
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsSummary:
    return await b2b_analytics_service.get_summary(
        db, me.brand, query.from_date, query.to_date
    )


@router.get("/analytics/wardrobe", response_model=WardrobeReport, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def get_analytics_wardrobe(
    request: Request,
    period: Optional[str] = Query(None, pattern=PERIOD_PATTERN),
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> WardrobeReport:
    """Wardrobe Insights for one closed UTC month (default: last month): anonymous
    counts of what consenting shoppers wore, cells under the threshold left
    out. Any role; the brand comes from the token only."""
    return await b2b_analytics_service.get_wardrobe(
        db, me.brand, period or b2b_analytics_service.previous_period()
    )


@router.get(
    "/analytics/export.csv",
    responses={**_ERRORS, 200: {"content": {"text/csv": {}}}},
    response_class=Response,
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def export_analytics_csv(
    request: Request,
    period: str = Query(..., pattern=PERIOD_PATTERN),
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> Response:
    rows = await b2b_analytics_service.export_rows(db, me.brand, period)
    return Response(
        content=b2b_analytics_service.events_csv(rows),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{me.brand.slug}-{period}-events.csv"',
            "Cache-Control": "no-store",
        },
    )


# --- Staff (owner only) -------------------------------------------------------


@router.get("/users", response_model=List[PortalUserOut], responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=portal_user_key)
async def list_users(
    request: Request,
    me: PortalPrincipal = Depends(owner),
    db: AsyncSession = Depends(get_db),
) -> List[PortalUserOut]:
    return [PortalUserOut.model_validate(u) for u in await portal.list_users(db, me.brand)]


async def _send_invite(invitation: portal.Invitation, brand_name: str) -> PortalInviteResult:
    sent = await email_service.send_brand_portal_invite_email(
        invitation.user.email, brand_name, invitation.url
    )
    return PortalInviteResult(
        user=PortalUserOut.model_validate(invitation.user),
        email_sent=sent,
        # Only when the email did not go out: then this response is the one
        # place the link appears, and the owner passes it on themselves.
        invite_url=None if sent else invitation.url,
    )


@router.post(
    "/users",
    status_code=status.HTTP_201_CREATED,
    response_model=PortalInviteResult,
    responses=_ERRORS,
    summary="Invite a staff member by email",
)
@limiter.limit("10/minute", key_func=portal_user_key)
async def invite_user(
    request: Request,
    body: PortalUserInvite,
    me: PortalPrincipal = Depends(owner),
    db: AsyncSession = Depends(get_db),
) -> PortalInviteResult:
    invitation = await portal.invite_user(db, me.brand, body.email, body.role, body.name)
    portal_audit(
        "portal_user_invite", me.brand, me.user, target_user_id=invitation.user.id, role=body.role
    )
    return await _send_invite(invitation, me.brand.name)


@router.post(
    "/users/{user_id}/resend-invite",
    response_model=PortalInviteResult,
    responses=_ERRORS,
    summary="Send a new invite link (the old one stops working)",
)
@limiter.limit("10/minute", key_func=portal_user_key)
async def resend_invite(
    request: Request,
    user_id: int,
    me: PortalPrincipal = Depends(owner),
    db: AsyncSession = Depends(get_db),
) -> PortalInviteResult:
    invitation = await portal.resend_invite(db, me.brand, user_id)
    portal_audit("portal_user_resend_invite", me.brand, me.user, target_user_id=user_id)
    return await _send_invite(invitation, me.brand.name)


@router.patch("/users/{user_id}", response_model=PortalUserOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def update_user(
    request: Request,
    user_id: int,
    body: PortalUserPatch,
    me: PortalPrincipal = Depends(owner),
    db: AsyncSession = Depends(get_db),
) -> PortalUserOut:
    user, fields = await portal.update_user(
        db, me.brand, user_id, role=body.role, status=body.status, name=body.name
    )
    portal_audit("portal_user_update", me.brand, me.user, target_user_id=user_id, fields=fields)
    return PortalUserOut.model_validate(user)


@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
)
@limiter.limit(WRITE_LIMIT, key_func=portal_user_key)
async def remove_user(
    request: Request,
    user_id: int,
    me: PortalPrincipal = Depends(owner),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await portal.remove_user(db, me.brand, user_id)
    portal_audit("portal_user_remove", me.brand, me.user, target_user_id=user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/catalog/sync",
    status_code=202,
    response_model=CatalogSyncStarted,
    responses={**_ERRORS, 409: {"model": ErrorResponse}, 412: {"model": ErrorResponse}},
    summary="Start a catalog sync from the stored feed URL",
)
@limiter.limit("6/hour", key_func=portal_user_key)
async def start_catalog_sync(
    request: Request,
    background: BackgroundTasks,
    me: PortalPrincipal = Depends(admin),
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> CatalogSyncStarted:
    """Same as the server-key sync: runs after the 202; poll
    GET /catalog/sync/{sync_id}."""
    sync = await catalog_service.start_sync(db, me.brand, "admin")
    background.add_task(
        b2b_tagging_service.sync_then_tag, session_factory, me.brand.id, sync.id
    )
    portal_audit("portal_catalog_sync", me.brand, me.user, sync_id=sync.id)
    return CatalogSyncStarted(sync_id=sync.id)


@router.get(
    "/catalog/sync/{sync_id}",
    response_model=AdminSyncOut,
    responses={**_ERRORS, 404: {"model": ErrorResponse}},
    summary="Status and counts of one catalog sync or import",
)
@limiter.limit("60/minute", key_func=portal_user_key)
async def get_catalog_sync(
    request: Request,
    sync_id: int,
    me: PortalPrincipal = Depends(viewer),
    db: AsyncSession = Depends(get_db),
) -> AdminSyncOut:
    return catalog_service.sync_out(await catalog_service.get_sync(db, me.brand, sync_id))
