"""
Fashion Tips endpoint -- returns random fashion tips for loading screen display.
Public endpoint (no auth required).
"""
import random
import logging
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.models.fashion_tip import FashionTip

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/random", summary="Get random fashion tips")
async def get_random_tips(
    category: str = Query("loading", max_length=50),
    count: int = Query(6, ge=1, le=20),
    db: AsyncSession = Depends(get_db),
):
    """Returns random active fashion tips for the given category."""
    try:
        stmt = select(FashionTip).where(
            FashionTip.category == category,
            FashionTip.is_active == True,
        ).order_by(FashionTip.display_order)
        result = await db.execute(stmt)
        tips = result.scalars().all()

        if not tips:
            return {"tips": [], "total": 0}

        selected = random.sample(tips, min(count, len(tips)))
        return {
            "tips": [t.to_dict() for t in selected],
            "total": len(selected),
        }
    except Exception as e:
        logger.error("Failed to fetch fashion tips: %s", e)
        return {"tips": [], "total": 0}
