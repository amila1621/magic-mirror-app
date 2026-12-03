"""
B2B brand administration (B2B Implementation Plan, section 4.4): brands, API
keys and catalog product edits, used by admin_api/routes/brands.py.

Every query on a brand_* table filters by brand_id. The full API key exists
only in the return value of ``create_api_key``; ``feed_url`` is only ever
written, and AdminBrandOut masks it on the way out. Writes commit here.
"""

import copy
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.b2b.vocabulary import SUB_TYPE_CATEGORY, tryon_category_for
from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import GeneratedKey, generate_brand_key
from app.core.config import get_settings
from app.models.brand import DEFAULT_ALLOWANCES, DEFAULT_ENABLED_FEATURES, Brand
from app.models.brand_api_key import BrandApiKey
from app.models.brand_product import BrandProduct
from app.schemas.b2b import (
    AdminBrandCreate,
    AdminBrandOut,
    AdminBrandPatch,
    AdminKeyCreated,
    AdminKeyOut,
    AdminProductOut,
    AdminProductPatch,
)

_KEY_CREATE_ATTEMPTS = 3

# Brand columns that are NOT NULL: an explicit null in a PATCH is a 422.
_BRAND_NOT_NULL = frozenset(
    {
        "name",
        "status",
        "plan",
        "branding",
        "enabled_features",
        "allowances",
        "default_language",
        "languages",
        "allowed_origins",
        "image_hosts",
        "consent_version",
        "min_age",
    }
)
_PRODUCT_LIST_FIELDS = frozenset(
    {"colour_families", "seasons", "occasions", "style_tags"}
)


def _validation_error(message: str) -> B2BError:
    return B2BError(422, "validation_error", message)


def default_allowances() -> Dict[str, Any]:
    configured = get_settings().B2B_DEFAULT_ALLOWANCES or DEFAULT_ALLOWANCES
    return copy.deepcopy(dict(configured))


def brand_out(brand: Brand) -> AdminBrandOut:
    """AdminBrandOut with missing JSON keys filled from the defaults."""
    allowances = {**DEFAULT_ALLOWANCES, **default_allowances()}
    allowances.update(brand.allowances or {})
    data = {
        name: getattr(brand, name)
        for name in AdminBrandOut.model_fields
        if hasattr(brand, name)
    }
    data.update(
        branding=brand.branding or {},
        enabled_features={**DEFAULT_ENABLED_FEATURES, **(brand.enabled_features or {})},
        allowances=allowances,
        feed_url=brand.feed_url,  # popped and masked by AdminBrandOut
    )
    return AdminBrandOut.model_validate(data)


# --- Brands -------------------------------------------------------------------


async def get_brand_by_slug(db: AsyncSession, slug: str) -> Brand:
    brand = (
        await db.execute(select(Brand).where(Brand.slug == slug))
    ).scalar_one_or_none()
    if brand is None:
        raise B2BError(404, "not_found", "Brand not found")
    return brand


async def list_brands(db: AsyncSession) -> List[Brand]:
    return list((await db.execute(select(Brand).order_by(Brand.slug))).scalars())


def _check_origin_schemes(origins: Optional[List[str]]) -> None:
    """http:// origins (localhost dev only, per the Origin type) are refused in
    production: a production brand must never allow a plain-http embedder."""
    if not origins or get_settings().ENVIRONMENT != "production":
        return
    if any(o.startswith("http://") for o in origins):
        raise _validation_error(
            "allowed_origins: http:// origins are not allowed in production"
        )


async def create_brand(db: AsyncSession, body: AdminBrandCreate) -> Brand:
    _check_origin_schemes(body.allowed_origins)
    exists = (
        await db.execute(select(Brand.id).where(Brand.slug == body.slug))
    ).scalar_one_or_none()
    if exists is not None:
        raise B2BError(409, "slug_taken", "A brand with this slug already exists")
    brand = Brand(
        **body.model_dump(),
        allowances=default_allowances(),
        enabled_features=dict(DEFAULT_ENABLED_FEATURES),
    )
    db.add(brand)
    try:
        await db.commit()
    except IntegrityError:  # concurrent create with the same slug
        await db.rollback()
        raise B2BError(
            409, "slug_taken", "A brand with this slug already exists"
        ) from None
    await db.refresh(brand)
    return brand


def _patch_values(body: AdminBrandPatch) -> Dict[str, Any]:
    values = body.model_dump(exclude_unset=True)
    nulls = sorted(k for k, v in values.items() if v is None and k in _BRAND_NOT_NULL)
    if nulls:
        raise _validation_error(f"These fields cannot be null: {', '.join(nulls)}")
    if body.branding is not None:
        values["branding"] = body.branding.model_dump(exclude_none=True)
    return values


async def update_brand(
    db: AsyncSession, brand: Brand, body: AdminBrandPatch
) -> List[str]:
    """Apply a PATCH; return the names of the fields that were set (for audit)."""
    values = _patch_values(body)
    _check_origin_schemes(values.get("allowed_origins"))
    languages = values.get("languages", brand.languages)
    default_language = values.get("default_language", brand.default_language)
    if default_language not in languages:
        raise _validation_error("default_language must be one of languages")
    for name, value in values.items():
        setattr(brand, name, value)
    await db.commit()
    await db.refresh(brand)
    return sorted(values)


async def delete_brand(db: AsyncSession, brand: Brand, confirm: str) -> None:
    """Delete the brand; the FKs cascade to keys, products, sessions, events,
    usage and syncs. ``confirm`` must repeat the slug."""
    if confirm != brand.slug:
        raise _validation_error("confirm must equal the brand slug")
    await db.execute(
        delete(Brand)
        .where(Brand.id == brand.id)
        .execution_options(synchronize_session=False)
    )
    await db.commit()


# --- API keys -----------------------------------------------------------------


@dataclass
class CreatedKey:
    row: BrandApiKey
    response: AdminKeyCreated = field(repr=False)  # holds the full key


async def create_api_key(
    db: AsyncSession, brand: Brand, kind: str, label: Optional[str]
) -> CreatedKey:
    """Create a key; the response is the only place the full key ever appears."""
    for _ in range(_KEY_CREATE_ATTEMPTS):
        generated: GeneratedKey = generate_brand_key(kind)
        row = BrandApiKey(
            brand_id=brand.id,
            kind=kind,
            key_prefix=generated.key_prefix,
            key_hash=generated.key_hash,
            label=label,
        )
        try:
            async with db.begin_nested():
                db.add(row)
        except IntegrityError:  # prefix collision (~1 in 2^41); draw again
            continue
        await db.commit()
        return CreatedKey(
            row=row,
            response=AdminKeyCreated(
                key=generated.key, key_prefix=generated.key_prefix, kind=kind
            ),
        )
    raise RuntimeError("could not allocate a unique key prefix")


async def list_api_keys(db: AsyncSession, brand: Brand) -> List[AdminKeyOut]:
    rows = await db.execute(
        select(BrandApiKey)
        .where(BrandApiKey.brand_id == brand.id)
        .order_by(BrandApiKey.created_at, BrandApiKey.id)
    )
    return [AdminKeyOut.model_validate(r) for r in rows.scalars()]


async def revoke_api_key(db: AsyncSession, brand: Brand, key_prefix: str) -> bool:
    """Revoke a key of this brand. Return False if it was already revoked."""
    row = (
        await db.execute(
            select(BrandApiKey).where(
                BrandApiKey.brand_id == brand.id, BrandApiKey.key_prefix == key_prefix
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise B2BError(404, "not_found", "Key not found")
    if row.revoked_at is not None:
        return False
    row.revoked_at = datetime.now(timezone.utc)
    await db.commit()
    return True


# --- Products -----------------------------------------------------------------


async def list_products(
    db: AsyncSession, brand: Brand, tag_status: Optional[str], limit: int
) -> List[AdminProductOut]:
    query = select(BrandProduct).where(BrandProduct.brand_id == brand.id)
    if tag_status:
        query = query.where(BrandProduct.tag_status == tag_status)
    rows = await db.execute(query.order_by(BrandProduct.sku).limit(limit))
    return [AdminProductOut.model_validate(r) for r in rows.scalars()]


async def patch_product(
    db: AsyncSession, brand: Brand, sku: str, body: AdminProductPatch
) -> Tuple[BrandProduct, List[str]]:
    """Apply manual tag edits and set tag_status=manual; return the product and
    the names of the fields that were set (for audit).
    A sub-type always implies its category: a sub-type sent without a category
    (or with a null one) sets the category, and a category change that the
    current sub-type does not belong to clears the sub-type. A category or
    sub-type change without an explicit tryon_category re-derives it."""
    product = await get_product(db, brand, sku)
    values = body.model_dump(exclude_unset=True)
    if "in_stock" in values and values["in_stock"] is None:
        raise _validation_error("in_stock cannot be null")
    if "image_url" in values and values["image_url"] not in product.image_urls:
        raise _validation_error("image_url must be one of the product's image_urls")
    for name in _PRODUCT_LIST_FIELDS & values.keys():
        values[name] = values[name] or []
    if "category" in values or "sub_type" in values:
        category = values.get("category", product.category)
        sub_type = values.get("sub_type", product.sub_type)
        if values.get("sub_type") and not values.get("category"):
            category = SUB_TYPE_CATEGORY[sub_type]
        elif sub_type and SUB_TYPE_CATEGORY.get(sub_type) != category:
            sub_type = None  # the old sub-type no longer fits
        if category != product.category or "category" in values:
            values["category"] = category
        if sub_type != product.sub_type or "sub_type" in values:
            values["sub_type"] = sub_type
        if "tryon_category" not in values:
            values["tryon_category"] = tryon_category_for(category, sub_type)
    for name, value in values.items():
        setattr(product, name, value)
    if "image_url" in values:
        product.tryon_image_locked = True  # keep this pick across re-imports
    product.tag_status = "manual"
    await db.commit()
    await db.refresh(product)
    return product, sorted(values)


async def get_product(db: AsyncSession, brand: Brand, sku: str) -> BrandProduct:
    product = (
        await db.execute(
            select(BrandProduct).where(
                BrandProduct.brand_id == brand.id, BrandProduct.sku == sku
            )
        )
    ).scalar_one_or_none()
    if product is None:
        raise B2BError(404, "sku_not_found", "Product not found")
    return product


async def brands_with_feed(db: AsyncSession) -> List[Brand]:
    """Active brands with a feed URL and format, by id (for the nightly sync)."""
    rows = await db.execute(
        select(Brand)
        .where(
            Brand.status == "active",
            Brand.feed_url.is_not(None),
            Brand.feed_format.is_not(None),
        )
        .order_by(Brand.id)
    )
    return list(rows.scalars())


async def brands_with_pending_tags(db: AsyncSession) -> List[Brand]:
    """Active brands with in-stock products waiting for AI tags, by id."""
    from app.models.brand_product import BrandProduct

    pending = (
        select(BrandProduct.id)
        .where(
            BrandProduct.brand_id == Brand.id,
            BrandProduct.tag_status == "pending",
            BrandProduct.in_stock.is_(True),
        )
        .exists()
    )
    rows = await db.execute(
        select(Brand).where(Brand.status == "active", pending).order_by(Brand.id)
    )
    return list(rows.scalars())
