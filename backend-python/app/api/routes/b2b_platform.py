"""
Platform admin routes (docs/B2B Implementation Plan.md section 12), mounted at
/api/v1/b2b/platform. Magic Mirror staff manage every brand from the portal's
/admin area: shops, their owners and staff, usage, and other admins.

Sign-in needs email, password and an authenticator code. Every response is
no-store, every route is rate-limited (auth per IP, the rest per admin), and
every mutation writes a platform audit line with field names only. Brand rules
live in b2b_brand_service / b2b_portal_service, shared with admin_api.
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError
from app.core.database import get_db
from app.core.limiter import client_address, limiter, platform_admin_key
from app.core.platform_audit import platform_audit
from app.core.platform_auth import (
    count_platform_failure,
    get_platform_admin,
    guard_platform_attempt,
)
from app.core.platform_tokens import IssuedPlatformTokens, decode_access_token
from app.models.brand_product import BrandProduct
from app.models.brand_user import BrandUser
from app.models.platform_admin import PlatformAdmin
from app.schemas.b2b import AdminBrandCreate, AdminBrandOut, AdminBrandPatch, ErrorResponse
from app.schemas.b2b_platform import (
    PlatformAdminInvite,
    PlatformAdminOut,
    PlatformAdminPatch,
    PlatformBrandDetail,
    PlatformBrandRow,
    PlatformLogin,
    PlatformOverview,
    PlatformRefresh,
    PlatformSetupComplete,
    PlatformSetupInfo,
    PlatformSetupLink,
    PlatformSetupStart,
    PlatformTokens,
)
from app.schemas.b2b_portal import (
    PortalInviteResult,
    PortalUserInvite,
    PortalUserOut,
    PortalUserPatch,
)
from app.services import b2b_brand_service as brands
from app.services import b2b_portal_service as portal
from app.services import b2b_usage_service, email_service
from app.services import platform_admin_service as platform


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


router = APIRouter(prefix="/platform", dependencies=[Depends(_no_store)])

_ERRORS = {
    code: {"model": ErrorResponse} for code in (400, 401, 403, 404, 409, 422, 429, 503)
}
AUTH_LIMIT = "10/minute"
READ_LIMIT = "120/minute"
WRITE_LIMIT = "30/minute"


def _tokens(issued: IssuedPlatformTokens) -> PlatformTokens:
    return PlatformTokens(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        expires_in=issued.expires_in,
    )


async def _unauthenticated(request: Request, call):
    guard_platform_attempt(request)
    try:
        return await call()
    except B2BError as exc:
        count_platform_failure(request, exc)
        raise


# --- Auth ---------------------------------------------------------------------


@router.post("/auth/login", response_model=PlatformTokens, responses=_ERRORS)
@limiter.limit(AUTH_LIMIT)
async def login(
    request: Request, body: PlatformLogin, db: AsyncSession = Depends(get_db)
) -> PlatformTokens:
    issued = await _unauthenticated(
        request,
        lambda: platform.login(
            db, body.email, body.password, body.code, client=client_address(request)
        ),
    )
    return _tokens(issued)


@router.post("/auth/refresh", response_model=PlatformTokens, responses=_ERRORS)
@limiter.limit(AUTH_LIMIT)
async def refresh(
    request: Request, body: PlatformRefresh, db: AsyncSession = Depends(get_db)
) -> PlatformTokens:
    return _tokens(await _unauthenticated(request, lambda: platform.refresh(db, body.refresh_token)))


@router.post(
    "/auth/logout", status_code=status.HTTP_204_NO_CONTENT, response_class=Response, responses=_ERRORS
)
@limiter.limit(WRITE_LIMIT, key_func=platform_admin_key)
async def logout(
    request: Request,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    await platform.end_all_sessions(db, admin)
    platform_audit("platform_logout", admin.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/auth/setup/start", response_model=PlatformSetupInfo, responses=_ERRORS)
@limiter.limit(AUTH_LIMIT)
async def setup_start(
    request: Request, body: PlatformSetupStart, db: AsyncSession = Depends(get_db)
) -> PlatformSetupInfo:
    info = await _unauthenticated(request, lambda: platform.setup_start(db, body.token))
    return PlatformSetupInfo(
        email=info.email, secret=info.secret, otpauth_uri=info.otpauth_uri, qr_svg=info.qr_svg
    )


@router.post("/auth/setup/complete", response_model=PlatformTokens, responses=_ERRORS)
@limiter.limit(AUTH_LIMIT)
async def setup_complete(
    request: Request, body: PlatformSetupComplete, db: AsyncSession = Depends(get_db)
) -> PlatformTokens:
    issued = await _unauthenticated(
        request, lambda: platform.setup_complete(db, body.token, body.password, body.code)
    )
    # The admin is not signed in yet: take the id from the tokens just issued.
    platform_audit("platform_setup_complete", decode_access_token(issued.access_token).admin_id)
    return _tokens(issued)


@router.get("/me", response_model=PlatformAdminOut, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=platform_admin_key)
async def get_me(
    request: Request, admin: PlatformAdmin = Depends(get_platform_admin)
) -> PlatformAdminOut:
    return PlatformAdminOut.model_validate(admin)


# --- Shops --------------------------------------------------------------------


async def _counts(db: AsyncSession, model) -> dict:
    rows = await db.execute(select(model.brand_id, func.count()).group_by(model.brand_id))
    return dict(rows.all())


@router.get("/brands", response_model=PlatformOverview, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=platform_admin_key)
async def list_brands(
    request: Request,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformOverview:
    period = b2b_usage_service.current_period()
    users = await _counts(db, BrandUser)
    products = await _counts(db, BrandProduct)
    rows = []
    for brand in await brands.list_brands(db):
        out = brands.brand_out(brand)
        rows.append(
            PlatformBrandRow(
                slug=brand.slug,
                name=brand.name,
                status=brand.status,
                plan=brand.plan,
                enabled_features=out.enabled_features.model_dump(),
                users=users.get(brand.id, 0),
                products=products.get(brand.id, 0),
                usage=await b2b_usage_service.get_usage(db, brand, period),
                created_at=brand.created_at,
            )
        )
    return PlatformOverview(period=period, brands=rows)


@router.post(
    "/brands", status_code=status.HTTP_201_CREATED, response_model=AdminBrandOut, responses=_ERRORS
)
@limiter.limit(WRITE_LIMIT, key_func=platform_admin_key)
async def create_brand(
    request: Request,
    body: AdminBrandCreate,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminBrandOut:
    brand = await brands.create_brand(db, body)
    platform_audit("platform_brand_create", admin.id, brand_id=brand.id, slug=brand.slug)
    return brands.brand_out(brand)


@router.get("/brands/{slug}", response_model=PlatformBrandDetail, responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=platform_admin_key)
async def get_brand(
    request: Request,
    slug: str,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformBrandDetail:
    brand = await brands.get_brand_by_slug(db, slug)
    return PlatformBrandDetail(
        brand=brands.brand_out(brand), usage=await b2b_usage_service.get_usage(db, brand, None)
    )


@router.patch("/brands/{slug}", response_model=AdminBrandOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=platform_admin_key)
async def update_brand(
    request: Request,
    slug: str,
    body: AdminBrandPatch,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminBrandOut:
    brand = await brands.get_brand_by_slug(db, slug)
    fields = await brands.update_brand(db, brand, body)
    platform_audit("platform_brand_update", admin.id, brand_id=brand.id, slug=slug, fields=fields)
    return brands.brand_out(brand)


@router.delete(
    "/brands/{slug}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
    summary="Delete a shop and all its data (needs confirm=slug and a fresh code)",
)
@limiter.limit("10/minute", key_func=platform_admin_key)
async def delete_brand(
    request: Request,
    slug: str,
    confirm: str = Query(..., description="Must equal the slug"),
    code: Optional[str] = Header(None, alias="X-Platform-Code"),
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    brand = await brands.get_brand_by_slug(db, slug)
    if confirm != slug:
        raise B2BError(422, "validation_error", "confirm must equal the slug")
    await platform.check_fresh_code(db, admin, code)
    brand_id = brand.id
    await brands.delete_brand(db, brand, confirm)
    platform_audit("platform_brand_delete", admin.id, brand_id=brand_id, slug=slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Shop users ---------------------------------------------------------------


@router.get("/brands/{slug}/users", response_model=List[PortalUserOut], responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=platform_admin_key)
async def list_brand_users(
    request: Request,
    slug: str,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> List[PortalUserOut]:
    brand = await brands.get_brand_by_slug(db, slug)
    return [PortalUserOut.model_validate(u) for u in await portal.list_users(db, brand)]


@router.post(
    "/brands/{slug}/users",
    status_code=status.HTTP_201_CREATED,
    response_model=PortalInviteResult,
    responses=_ERRORS,
)
@limiter.limit("10/minute", key_func=platform_admin_key)
async def invite_brand_user(
    request: Request,
    slug: str,
    body: PortalUserInvite,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PortalInviteResult:
    brand = await brands.get_brand_by_slug(db, slug)
    invitation = await portal.invite_user(db, brand, body.email, body.role, body.name)
    sent = await email_service.send_brand_portal_invite_email(
        invitation.user.email, brand.name, invitation.url
    )
    platform_audit(
        "platform_brand_user_invite",
        admin.id,
        slug=slug,
        user_id=invitation.user.id,
        role=body.role,
        email_sent=sent,
    )
    return PortalInviteResult(
        user=PortalUserOut.model_validate(invitation.user),
        email_sent=sent,
        invite_url=None if sent else invitation.url,
    )


@router.post(
    "/brands/{slug}/users/{user_id}/resend-invite",
    response_model=PortalInviteResult,
    responses=_ERRORS,
)
@limiter.limit("10/minute", key_func=platform_admin_key)
async def resend_brand_invite(
    request: Request,
    slug: str,
    user_id: int,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PortalInviteResult:
    brand = await brands.get_brand_by_slug(db, slug)
    invitation = await portal.resend_invite(db, brand, user_id)
    sent = await email_service.send_brand_portal_invite_email(
        invitation.user.email, brand.name, invitation.url
    )
    platform_audit("platform_brand_user_resend", admin.id, slug=slug, user_id=user_id, email_sent=sent)
    return PortalInviteResult(
        user=PortalUserOut.model_validate(invitation.user),
        email_sent=sent,
        invite_url=None if sent else invitation.url,
    )


@router.patch("/brands/{slug}/users/{user_id}", response_model=PortalUserOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=platform_admin_key)
async def update_brand_user(
    request: Request,
    slug: str,
    user_id: int,
    body: PortalUserPatch,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PortalUserOut:
    brand = await brands.get_brand_by_slug(db, slug)
    user, fields = await portal.update_user(
        db, brand, user_id, role=body.role, status=body.status, name=body.name
    )
    platform_audit("platform_brand_user_update", admin.id, slug=slug, user_id=user_id, fields=fields)
    return PortalUserOut.model_validate(user)


@router.delete(
    "/brands/{slug}/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
)
@limiter.limit(WRITE_LIMIT, key_func=platform_admin_key)
async def remove_brand_user(
    request: Request,
    slug: str,
    user_id: int,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    brand = await brands.get_brand_by_slug(db, slug)
    await portal.remove_user(db, brand, user_id)
    platform_audit("platform_brand_user_remove", admin.id, slug=slug, user_id=user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Admins -------------------------------------------------------------------


@router.get("/admins", response_model=List[PlatformAdminOut], responses=_ERRORS)
@limiter.limit(READ_LIMIT, key_func=platform_admin_key)
async def list_admins(
    request: Request,
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> List[PlatformAdminOut]:
    return [PlatformAdminOut.model_validate(a) for a in await platform.list_admins(db)]


@router.post(
    "/admins",
    status_code=status.HTTP_201_CREATED,
    response_model=PlatformSetupLink,
    responses=_ERRORS,
    summary="Add an admin; the setup link is returned once, never emailed",
)
@limiter.limit("10/minute", key_func=platform_admin_key)
async def invite_admin(
    request: Request,
    body: PlatformAdminInvite,
    code: Optional[str] = Header(None, alias="X-Platform-Code"),
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformSetupLink:
    await platform.check_fresh_code(db, admin, code)
    link = await platform.create_admin(db, body.email, body.name)
    platform_audit("platform_admin_invite", admin.id, target_admin_id=link.admin.id)
    return PlatformSetupLink(admin=PlatformAdminOut.model_validate(link.admin), setup_url=link.url)


@router.post(
    "/admins/{admin_id}/reset",
    response_model=PlatformSetupLink,
    responses=_ERRORS,
    summary="Clear an admin's password and authenticator and issue a new setup link",
)
@limiter.limit("10/minute", key_func=platform_admin_key)
async def reset_admin(
    request: Request,
    admin_id: int,
    code: Optional[str] = Header(None, alias="X-Platform-Code"),
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformSetupLink:
    target = await platform.get_admin(db, admin_id)
    if target.id == admin.id:
        raise B2BError(409, "last_admin", "Reset your own account with the server command")
    await platform.check_fresh_code(db, admin, code)
    link = await platform.reset_admin(db, target)
    platform_audit("platform_admin_reset", admin.id, target_admin_id=admin_id)
    return PlatformSetupLink(admin=PlatformAdminOut.model_validate(link.admin), setup_url=link.url)


@router.patch("/admins/{admin_id}", response_model=PlatformAdminOut, responses=_ERRORS)
@limiter.limit(WRITE_LIMIT, key_func=platform_admin_key)
async def update_admin(
    request: Request,
    admin_id: int,
    body: PlatformAdminPatch,
    code: Optional[str] = Header(None, alias="X-Platform-Code"),
    admin: PlatformAdmin = Depends(get_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformAdminOut:
    await platform.check_fresh_code(db, admin, code)
    target = await platform.set_admin_status(db, admin, admin_id, body.status)
    platform_audit("platform_admin_update", admin.id, target_admin_id=admin_id, status=body.status)
    return PlatformAdminOut.model_validate(target)
