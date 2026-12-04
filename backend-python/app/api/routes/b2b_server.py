"""
B2B server-to-server routes (B2B Implementation Plan, section 4.3), mounted at
/api/v1/b2b. Auth: a server key in ``X-Brand-Key``. Routes: /catalog/sync,
/catalog/sync/{sync_id}, /usage, /analytics/summary, /analytics/export.csv.
"""

import json
import logging
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Body, Depends, Query, Request, Response
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.b2b_errors import B2BError, summarize_validation_errors
from app.core.brand_auth import get_current_brand
from app.core.database import get_db, get_session_factory
from app.core.limiter import brand_key_key, limiter
from app.models.brand import Brand
from app.schemas.b2b import (
    AnalyticsSummary,
    AnalyticsSummaryQuery,
    CatalogSyncOut,
    CatalogSyncRequest,
    CatalogSyncStarted,
    ErrorResponse,
    UsageResponse,
)
from app.services import (
    b2b_analytics_service,
    b2b_tagging_service,
    b2b_usage_service,
    catalog_service,
)

router = APIRouter()

audit_logger = logging.getLogger("b2b_server_audit")
audit_logger.setLevel(logging.INFO)


def _audit(action: str, brand: Brand, **detail) -> None:
    """One JSON line per server-key mutation: ids and counts only."""
    audit_logger.info(
        json.dumps(
            {
                "ts": datetime.now(timezone.utc).isoformat(),
                "actor": "server_key",
                "action": action,
                "brand_id": brand.id,
                "slug": brand.slug,
                "detail": detail,
            },
            default=str,
        )
    )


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


@router.post(
    "/catalog/sync",
    status_code=202,
    response_model=CatalogSyncStarted,
    responses={**_ERRORS, 409: {"model": ErrorResponse}, 412: {"model": ErrorResponse}},
    summary="Start a catalog sync from the stored feed URL",
)
@limiter.limit("6/hour", key_func=brand_key_key)
async def start_catalog_sync(
    request: Request,
    background: BackgroundTasks,
    body: CatalogSyncRequest = Body(default_factory=CatalogSyncRequest),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> CatalogSyncStarted:
    """Downloads the brand's stored feed (no URL override) after the 202,
    then AI-tags new and changed products. Poll GET /catalog/sync/{sync_id}
    for the sync result."""
    sync = await catalog_service.start_sync(db, brand, "server_api")
    background.add_task(b2b_tagging_service.sync_then_tag, session_factory, brand.id, sync.id)
    _audit("b2b_server_catalog_sync", brand, sync_id=sync.id)
    return CatalogSyncStarted(sync_id=sync.id)


@router.get(
    "/catalog/sync/{sync_id}",
    response_model=CatalogSyncOut,
    responses={**_ERRORS, 404: {"model": ErrorResponse}},
    summary="Status and counts of one catalog sync",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def get_catalog_sync(
    request: Request,
    sync_id: int,
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> CatalogSyncOut:
    sync = await catalog_service.get_sync(db, brand, sync_id)
    return CatalogSyncOut.model_validate(catalog_service.sync_out(sync).model_dump())
