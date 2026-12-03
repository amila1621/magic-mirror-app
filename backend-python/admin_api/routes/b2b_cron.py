"""
Admin B2B cron routes (B2B Implementation Plan, sections 4.4 and 7.3).

POST /admin/b2b/cron/usage-rollup?period=YYYY-MM   — default: previous month
POST /admin/b2b/cron/cleanup                        — retention (b2b_retention_service)

Called by deploy/cron/b2b_cron.sh on the host (0 4 1 * *). Writes, per brand
that is not offboarded, ``<period>/<slug>_events.csv``, ``_summary.csv`` and
``_report.html`` under ``B2B_REPORTS_DIR`` and returns their relative paths.
Re-running a period overwrites its files.

The cleanup route deletes expired widget sessions, events older than 400
days and Wardrobe Insights counters older than 24 months, and fails catalog
syncs still running after 1 hour; run it daily
(15 3 * * *). The nightly-sync and tagging-poll cron routes are not built yet.
"""

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from admin_api.audit import log_action
from admin_api.auth import require_admin_key
from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.b2b import CleanupResponse, ErrorResponse, UsageRollupResponse
from app.services import b2b_analytics_service, b2b_retention_service

router = APIRouter(prefix="/admin/b2b/cron", dependencies=[Depends(require_admin_key)])

PERIOD_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"


@router.post(
    "/usage-rollup",
    response_model=UsageRollupResponse,
    responses={422: {"model": ErrorResponse}},
    summary="Write the monthly analytics and usage rollup for every brand",
)
async def usage_rollup(
    period: Optional[str] = Query(
        None, pattern=PERIOD_PATTERN, description="YYYY-MM (UTC); default previous month"
    ),
    db: AsyncSession = Depends(get_db),
) -> UsageRollupResponse:
    period = period or b2b_analytics_service.previous_period()
    out_dir = Path(get_settings().B2B_REPORTS_DIR)
    files = await b2b_analytics_service.run_monthly_rollup(db, period, out_dir)
    log_action("b2b_cron_usage_rollup", detail={"period": period, "files": len(files)})
    return UsageRollupResponse(files=files)


@router.post(
    "/cleanup",
    response_model=CleanupResponse,
    summary="Delete expired widget sessions and old events; fail stale syncs",
)
async def cleanup(db: AsyncSession = Depends(get_db)) -> CleanupResponse:
    counts = await b2b_retention_service.run_cleanup(db)
    result = CleanupResponse(
        sessions_deleted=counts.sessions_deleted,
        events_deleted=counts.events_deleted,
        syncs_failed=counts.syncs_failed,
        wardrobe_cells_deleted=counts.wardrobe_cells_deleted,
    )
    log_action("b2b_cron_cleanup", detail=result.model_dump())
    return result
