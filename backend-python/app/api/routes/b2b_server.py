"""
B2B server-to-server routes (B2B Implementation Plan, section 4.3), mounted at
/api/v1/b2b. Auth: a server key in ``X-Brand-Key``. Routes: /usage, /analytics/summary,
/analytics/export.csv.
"""

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError, summarize_validation_errors
from app.core.brand_auth import get_current_brand
from app.core.database import get_db
from app.core.limiter import brand_key_key, limiter
from app.models.brand import Brand
from app.schemas.b2b import (
    AnalyticsSummary,
    AnalyticsSummaryQuery,
    ErrorResponse,
    UsageResponse,
)
from app.services import b2b_analytics_service, b2b_usage_service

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


def _summary_range(
    from_date: date = Query(..., alias="from", description="YYYY-MM-DD (UTC), inclusive"),
    to_date: date = Query(..., alias="to", description="YYYY-MM-DD (UTC), inclusive"),
) -> AnalyticsSummaryQuery:
    try:
        return AnalyticsSummaryQuery.model_validate({"from": from_date, "to": to_date})
    except ValidationError as exc:
        raise B2BError(
            422, "validation_error", summarize_validation_errors(exc.errors())
        ) from None


@router.get(
    "/analytics/summary",
    response_model=AnalyticsSummary,
    responses=_ERRORS,
    summary="Widget analytics over a date range (at most 92 days)",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def get_analytics_summary(
    request: Request,
    query: AnalyticsSummaryQuery = Depends(_summary_range),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsSummary:
    return await b2b_analytics_service.get_summary(
        db, brand, query.from_date, query.to_date
    )


@router.get(
    "/analytics/export.csv",
    responses={**_ERRORS, 200: {"content": {"text/csv": {}}}},
    response_class=Response,
    summary="Daily event counts by type and SKU for one month (CSV)",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def export_analytics_csv(
    request: Request,
    period: str = Query(..., pattern=PERIOD_PATTERN, description="YYYY-MM (UTC)"),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    rows = await b2b_analytics_service.export_rows(db, brand, period)
    return Response(
        content=b2b_analytics_service.events_csv(rows),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{brand.slug}-{period}-events.csv"',
            "Cache-Control": "no-store",
        },
    )
