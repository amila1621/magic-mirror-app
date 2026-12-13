"""
Fit notes (size advice plan, S1-04): how a product fits, set by the brand.

The portal sets a shift (runs small, true to size, runs large) and a short
note per widget language; widget product cards show the shift as a
translated label and the note in the shopper's language, else English.
A note set in the portal is ``manual`` and replaces any generated one; the
Phase 4 fit-note job never overwrites a manual note.

Every query filters by brand_id. Fits for cards are loaded in one query for
the products shown (``fits_for``), never through a lazy relationship.
"""

from typing import Dict, Iterable, List, Optional, Tuple

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError
from app.models.brand import Brand
from app.models.brand_product import BrandProduct
from app.models.brand_product_fit import BrandProductFit
from app.schemas.b2b import FitNoteOut, ProductFitIn, ProductFitOut

# How many sizes to move from the shopper's usual size (see the model).
SHIFT_STEPS = {"runs_small": 1, "true_to_size": 0, "runs_large": -1}
LIST_LIMIT = 500


def _sku_not_found() -> B2BError:
    return B2BError(404, "sku_not_found", "That product is not in your catalog")


async def _product(db: AsyncSession, brand: Brand, sku: str) -> BrandProduct:
    product = (
        await db.execute(
            select(BrandProduct).where(
                BrandProduct.brand_id == brand.id, BrandProduct.sku == sku
            )
        )
    ).scalar_one_or_none()
    if product is None:
        raise _sku_not_found()
    return product


async def _fit(
    db: AsyncSession, brand: Brand, product_id: int
) -> Optional[BrandProductFit]:
    return (
        await db.execute(
            select(BrandProductFit).where(
                BrandProductFit.brand_id == brand.id,
                BrandProductFit.product_id == product_id,
            )
        )
    ).scalar_one_or_none()


def fit_out(product: BrandProduct, fit: Optional[BrandProductFit]) -> ProductFitOut:
    return ProductFitOut(
        sku=product.sku,
        name=product.name,
        image_url=product.image_url,
        category=product.category,
        in_stock=product.in_stock,
        fit_shift=fit.fit_shift if fit else None,
        notes=dict(fit.notes or {}) if fit else {},
        source=fit.source if fit else None,
        updated_at=fit.updated_at if fit else None,
    )


async def list_fits(
    db: AsyncSession, brand: Brand, limit: int = LIST_LIMIT
) -> List[ProductFitOut]:
    """The brand's products by name, each with its fit note or none."""
    rows = await db.execute(
        select(BrandProduct, BrandProductFit)
        .outerjoin(
            BrandProductFit,
            (BrandProductFit.product_id == BrandProduct.id)
            & (BrandProductFit.brand_id == brand.id),
        )
        .where(BrandProduct.brand_id == brand.id)
        .order_by(BrandProduct.name, BrandProduct.sku)
        .limit(limit)
    )
    return [fit_out(product, fit) for product, fit in rows.all()]


async def set_fit(
    db: AsyncSession, brand: Brand, sku: str, body: ProductFitIn
) -> Tuple[ProductFitOut, bool]:
    """Upsert the manual fit note of ``sku``; (result, removed). An empty
    shift and no notes remove the note. 404 sku_not_found."""
    product = await _product(db, brand, sku)
    fit = await _fit(db, brand, product.id)
    if body.fit_shift is None and not body.notes:
        if fit is not None:
            await db.delete(fit)
            await db.commit()
        return fit_out(product, None), fit is not None
    if fit is None:
        fit = BrandProductFit(brand_id=brand.id, product_id=product.id)
        db.add(fit)
    fit.fit_shift = body.fit_shift
    fit.shift_steps = SHIFT_STEPS.get(body.fit_shift or "", 0)
    fit.notes = dict(body.notes)
    fit.note_key = None
    fit.source = "manual"
    await db.commit()
    await db.refresh(fit)
    return fit_out(product, fit), False


async def delete_fit(db: AsyncSession, brand: Brand, sku: str) -> bool:
    """Remove the fit note of ``sku``; False if it had none. 404 sku_not_found."""
    product = await _product(db, brand, sku)
    result = await db.execute(
        delete(BrandProductFit).where(
            BrandProductFit.brand_id == brand.id,
            BrandProductFit.product_id == product.id,
        )
    )
    await db.commit()
    return bool(result.rowcount)


async def fits_for(
    db: AsyncSession, brand_id: int, product_ids: Iterable[int]
) -> Dict[int, BrandProductFit]:
    """Fit notes of the given products, by product id, in one query."""
    ids = sorted({pid for pid in product_ids if pid is not None})
    if not ids:
        return {}
    rows = await db.execute(
        select(BrandProductFit).where(
            BrandProductFit.brand_id == brand_id,
            BrandProductFit.product_id.in_(ids),
        )
    )
    return {fit.product_id: fit for fit in rows.scalars()}


def card_fit(fit: Optional[BrandProductFit], language: str) -> Optional[FitNoteOut]:
    """The card's fit line: the shift, and the note in ``language``, else
    English. None when there is neither."""
    if fit is None:
        return None
    notes = fit.notes or {}
    note = notes.get(language) or notes.get("en") or None
    if fit.fit_shift is None and note is None:
        return None
    return FitNoteOut(shift=fit.fit_shift, note=note)
