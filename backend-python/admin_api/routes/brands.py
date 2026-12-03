"""
Admin B2B brand management (B2B Implementation Plan, section 4.4).

POST   /admin/brands                              — create a brand
GET    /admin/brands                              — list (feed_url masked)
GET    /admin/brands/{slug}                       — detail (feed_url masked)
PATCH  /admin/brands/{slug}                       — update any brand field
DELETE /admin/brands/{slug}?confirm=<slug>        — delete; cascades all brand data
GET    /admin/brands/{slug}/keys                  — list keys (never the secret)
POST   /admin/brands/{slug}/keys                  — create; the only time the full key is returned
DELETE /admin/brands/{slug}/keys/{key_prefix}     — revoke
GET    /admin/brands/{slug}/products              — list products
PATCH  /admin/brands/{slug}/products/{sku}        — manual tag edit (tag_status=manual)
POST   /admin/brands/{slug}/catalog/import        — upsert a JSON/CSV file by SKU
POST   /admin/brands/{slug}/catalog/sync          — sync from the stored feed (synchronous)
POST   /admin/brands/{slug}/catalog/tag           — AI-tag pending products now (or submit a batch)
GET    /admin/brands/{slug}/users                 — list brand portal users
POST   /admin/brands/{slug}/users                 — invite a portal user (normally the first owner)
PATCH  /admin/brands/{slug}/users/{user_id}       — change role, status or name
DELETE /admin/brands/{slug}/users/{user_id}       — remove a portal user

Catalog sync and the cron routes come in later phases. Every route
requires X-Admin-Key; every mutation writes an audit line. Audit lines carry
ids, slugs, key prefixes and changed field names only: never a key, a token
or feed_url.
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from admin_api.audit import log_action
from admin_api.auth import require_admin_key
from app.b2b.vocabulary import TagStatus
from app.core.database import get_db, get_session_factory
from app.schemas.b2b import (
    MAX_IMPORT_FILE_BYTES,
    AdminBrandCreate,
    AdminBrandOut,
    AdminBrandPatch,
    AdminKeyCreate,
    AdminKeyCreated,
    AdminKeyOut,
    AdminProductOut,
    AdminProductPatch,
    AdminSyncOut,
    TaggingRunOut,
    ErrorResponse,
)
from app.schemas.b2b_portal import (
    PortalInviteResult,
    PortalUserInvite,
    PortalUserOut,
    PortalUserPatch,
)
from app.services import b2b_brand_service as brands
from app.services import b2b_portal_service as portal
from app.services import b2b_tagging_service, catalog_service, email_service

router = APIRouter(prefix="/admin/brands", dependencies=[Depends(require_admin_key)])

_ERRORS = {
    404: {"model": ErrorResponse},
    409: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
}


def _audit(action: str, brand_id: int, slug: str, **detail) -> None:
    log_action(action, detail={"brand_id": brand_id, "slug": slug, **detail})


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=AdminBrandOut,
    responses=_ERRORS,
    summary="Create a brand",
)
async def create_brand(
    body: AdminBrandCreate, db: AsyncSession = Depends(get_db)
) -> AdminBrandOut:
    brand = await brands.create_brand(db, body)
    _audit("b2b_brand_create", brand.id, brand.slug)
    return brands.brand_out(brand)


@router.get("", response_model=List[AdminBrandOut], summary="List brands")
async def list_brands(db: AsyncSession = Depends(get_db)) -> List[AdminBrandOut]:
    return [brands.brand_out(b) for b in await brands.list_brands(db)]


@router.get(
    "/{slug}", response_model=AdminBrandOut, responses=_ERRORS, summary="Get a brand"
)
async def get_brand(slug: str, db: AsyncSession = Depends(get_db)) -> AdminBrandOut:
    return brands.brand_out(await brands.get_brand_by_slug(db, slug))


@router.patch(
    "/{slug}", response_model=AdminBrandOut, responses=_ERRORS, summary="Update a brand"
)
async def update_brand(
    slug: str, body: AdminBrandPatch, db: AsyncSession = Depends(get_db)
) -> AdminBrandOut:
    brand = await brands.get_brand_by_slug(db, slug)
    fields = await brands.update_brand(db, brand, body)
    _audit("b2b_brand_update", brand.id, brand.slug, fields=fields)
    return brands.brand_out(brand)


@router.delete(
    "/{slug}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
    summary="Delete a brand and all its data",
)
async def delete_brand(
    slug: str,
    confirm: str = Query(..., description="Must equal the slug"),
    db: AsyncSession = Depends(get_db),
) -> Response:
    brand = await brands.get_brand_by_slug(db, slug)
    brand_id = brand.id
    await brands.delete_brand(db, brand, confirm)
    _audit("b2b_brand_delete", brand_id, slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{slug}/keys",
    response_model=List[AdminKeyOut],
    responses=_ERRORS,
    summary="List a brand's API keys (prefixes only)",
)
async def list_keys(slug: str, db: AsyncSession = Depends(get_db)) -> List[AdminKeyOut]:
    brand = await brands.get_brand_by_slug(db, slug)
    return await brands.list_api_keys(db, brand)


@router.post(
    "/{slug}/keys",
    status_code=status.HTTP_201_CREATED,
    response_model=AdminKeyCreated,
    responses=_ERRORS,
    summary="Create an API key (the full key is shown only here)",
)
async def create_key(
    slug: str, body: AdminKeyCreate, db: AsyncSession = Depends(get_db)
) -> AdminKeyCreated:
    brand = await brands.get_brand_by_slug(db, slug)
    created = await brands.create_api_key(db, brand, body.kind, body.label)
    _audit(
        "b2b_key_create",
        brand.id,
        brand.slug,
        kind=body.kind,
        key_prefix=created.response.key_prefix,
    )
    return created.response


@router.delete(
    "/{slug}/keys/{key_prefix}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
    summary="Revoke an API key",
)
async def revoke_key(
    slug: str, key_prefix: str, db: AsyncSession = Depends(get_db)
) -> Response:
    """Revoke a key: it fails authentication from the next request on.

    Revoking a widget key does not end sessions it already started; they stay
    valid until their token expires (at most B2B_SESSION_TTL_SECONDS). Pause
    the brand (PATCH status=paused) for an immediate stop."""
    brand = await brands.get_brand_by_slug(db, slug)
    changed = await brands.revoke_api_key(db, brand, key_prefix)
    _audit(
        "b2b_key_revoke",
        brand.id,
        brand.slug,
        key_prefix=key_prefix,
        already_revoked=not changed,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{slug}/products",
    response_model=List[AdminProductOut],
    responses=_ERRORS,
    summary="List a brand's products",
)
async def list_products(
    slug: str,
    tag_status: Optional[TagStatus] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> List[AdminProductOut]:
    brand = await brands.get_brand_by_slug(db, slug)
    return await brands.list_products(db, brand, tag_status, limit)


@router.patch(
    "/{slug}/products/{sku}",
    response_model=AdminProductOut,
    responses=_ERRORS,
    summary="Edit a product's tags by hand (sets tag_status=manual)",
)
async def patch_product(
    slug: str, sku: str, body: AdminProductPatch, db: AsyncSession = Depends(get_db)
) -> AdminProductOut:
    brand = await brands.get_brand_by_slug(db, slug)
    product, fields = await brands.patch_product(db, brand, sku, body)
    _audit("b2b_product_patch", brand.id, brand.slug, sku=sku, fields=fields)
    return AdminProductOut.model_validate(product)


_IMPORT_ERRORS = {
    **_ERRORS,
    413: {"model": ErrorResponse},
    415: {"model": ErrorResponse},
}


async def _read_capped(upload: UploadFile) -> bytes:
    """The upload's bytes; one byte over the cap is enough to answer 413."""
    data = await upload.read(MAX_IMPORT_FILE_BYTES + 1)
    await upload.close()
    return data


@router.post(
    "/{slug}/catalog/import",
    response_model=AdminSyncOut,
    responses=_IMPORT_ERRORS,
    summary="Import products from a JSON or CSV file (upsert by SKU)",
)
async def import_catalog(
    slug: str,
    file: UploadFile = File(..., description=".json or .csv, at most 5 MB"),
    with_tags: bool = Form(False),
    db: AsyncSession = Depends(get_db),
) -> AdminSyncOut:
    """Upsert products by SKU; products not in the file are untouched.

    JSON: a list of objects or ``{"products": [...]}``. CSV: a header line,
    UTF-8 (a BOM is fine), list cells separated by ``|``. Columns: sku, name,
    url, image_url (required); price, currency, in_stock, description; with
    ``with_tags`` also category, sub_type, main_colour, colour_families,
    pattern, pattern_scale, formality, seasons, collection, fabric (or
    material), audience, fit, occasions, style_tags, tryon_category.
    Skipped rows are listed by number in ``error``; the audit line carries
    counts only."""
    brand = await brands.get_brand_by_slug(db, slug)
    source = catalog_service.detect_source(file.filename, file.content_type)
    rows = catalog_service.parse_import_file(await _read_capped(file), source)
    sync = await catalog_service.import_products(db, brand, rows, source, with_tags)
    _audit(
        "b2b_catalog_import",
        brand.id,
        brand.slug,
        sync_id=sync.id,
        source=source,
        with_tags=with_tags,
        counts=dict(sync.counts or {}),
    )
    return catalog_service.sync_out(sync)


# --- Brand portal users (docs/B2B Implementation Plan.md section 11.5) -------
# Audit lines carry user ids and roles, never an email, a link or a token.


@router.get(
    "/{slug}/users",
    response_model=List[PortalUserOut],
    responses=_ERRORS,
    summary="List a brand's portal users",
)
async def list_users(slug: str, db: AsyncSession = Depends(get_db)) -> List[PortalUserOut]:
    brand = await brands.get_brand_by_slug(db, slug)
    return [PortalUserOut.model_validate(u) for u in await portal.list_users(db, brand)]


@router.post(
    "/{slug}/users",
    status_code=status.HTTP_201_CREATED,
    response_model=PortalInviteResult,
    responses=_ERRORS,
    summary="Invite a portal user (the invite link is returned only if no email was sent)",
)
async def invite_user(
    slug: str, body: PortalUserInvite, db: AsyncSession = Depends(get_db)
) -> PortalInviteResult:
    brand = await brands.get_brand_by_slug(db, slug)
    invitation = await portal.invite_user(db, brand, body.email, body.role, body.name)
    sent = await email_service.send_brand_portal_invite_email(
        invitation.user.email, brand.name, invitation.url
    )
    _audit(
        "b2b_portal_user_invite",
        brand.id,
        brand.slug,
        user_id=invitation.user.id,
        role=body.role,
        email_sent=sent,
    )
    return PortalInviteResult(
        user=PortalUserOut.model_validate(invitation.user),
        email_sent=sent,
        invite_url=None if sent else invitation.url,
    )


@router.patch(
    "/{slug}/users/{user_id}",
    response_model=PortalUserOut,
    responses=_ERRORS,
    summary="Change a portal user's role, status or name",
)
async def update_user(
    slug: str, user_id: int, body: PortalUserPatch, db: AsyncSession = Depends(get_db)
) -> PortalUserOut:
    brand = await brands.get_brand_by_slug(db, slug)
    user, fields = await portal.update_user(
        db, brand, user_id, role=body.role, status=body.status, name=body.name
    )
    _audit("b2b_portal_user_update", brand.id, brand.slug, user_id=user_id, fields=fields)
    return PortalUserOut.model_validate(user)


@router.delete(
    "/{slug}/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=_ERRORS,
    summary="Remove a portal user",
)
async def remove_user(
    slug: str, user_id: int, db: AsyncSession = Depends(get_db)
) -> Response:
    brand = await brands.get_brand_by_slug(db, slug)
    await portal.remove_user(db, brand, user_id)
    _audit("b2b_portal_user_remove", brand.id, brand.slug, user_id=user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{slug}/catalog/sync",
    response_model=AdminSyncOut,
    responses={**_ERRORS, 412: {"model": ErrorResponse}},
    summary="Sync the catalog from the stored feed URL (waits for the result)",
)
async def sync_catalog(
    slug: str,
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> AdminSyncOut:
    """Downloads the brand's feed (CSV, JSON or Google Shopping XML), upserts
    it by SKU and marks in-stock products missing from it out of stock. A
    feed that cannot be downloaded or parsed fails the run and changes
    nothing; the reason is in ``error``. 409 while an import or another sync
    runs, 412 without a feed."""
    brand = await brands.get_brand_by_slug(db, slug)
    sync = await catalog_service.start_sync(db, brand, "admin")
    sync = await catalog_service.run_sync(session_factory, brand.id, sync.id)
    _audit(
        "b2b_catalog_sync",
        brand.id,
        brand.slug,
        sync_id=sync.id,
        status=sync.status,
        counts=dict(sync.counts or {}),
    )
    return catalog_service.sync_out(sync)


@router.post(
    "/{slug}/catalog/tag",
    response_model=TaggingRunOut,
    responses=_ERRORS,
    summary="AI-tag the brand's pending in-stock products",
)
async def tag_catalog(
    slug: str,
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> TaggingRunOut:
    """Fewer than 200 pending: tagged now and counted. More: submitted as one
    Message Batch (status batch_submitted), collected by the tagging-poll
    cron. status running / batch_open: another run or batch holds the brand;
    unavailable: no Claude API key or the batch could not be submitted."""
    brand = await brands.get_brand_by_slug(db, slug)
    summary = await b2b_tagging_service.run_tagging(session_factory, brand.id)
    out = TaggingRunOut(
        slug=brand.slug,
        status=summary.status,
        tagged=summary.tagged,
        failed=summary.failed,
        pending=summary.pending,
    )
    _audit("b2b_catalog_tag", brand.id, brand.slug, **out.model_dump(exclude={"slug"}))
    return out
