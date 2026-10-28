"""
B2B server-to-server routes (B2B Implementation Plan, section 4.3), mounted at
/api/v1/b2b. Auth: a server key in ``X-Brand-Key``. Phase 1: /usage.
"""

from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.brand_auth import get_current_brand
from app.core.database import get_db
from app.core.limiter import brand_key_key, limiter
from app.models.brand import Brand
from app.schemas.b2b import ErrorResponse, UsageResponse
from app.services import b2b_usage_service

router = APIRouter()

PERIOD_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"

_ERRORS = {
    401: {"model": ErrorResponse},
    403: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
    429: {"model": ErrorResponse},
    503: {"model": ErrorResponse},
}


@router.get(
    "/usage",
    response_model=UsageResponse,
    responses=_ERRORS,
    summary="Monthly usage against allowances",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def get_usage(
    request: Request,
    period: Optional[str] = Query(
        None, pattern=PERIOD_PATTERN, description="YYYY-MM (UTC); default current"
    ),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> UsageResponse:
    return await b2b_usage_service.get_usage(db, brand, period)
