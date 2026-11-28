"""
Admin B2B cron routes (B2B Implementation Plan, sections 4.4 and 7.3).

POST /admin/b2b/cron/usage-rollup?period=YYYY-MM   — default: previous month

Called by deploy/cron/b2b_cron.sh on the host (0 4 1 * *). Writes, per brand
that is not offboarded, ``<period>/<slug>_events.csv``, ``_summary.csv`` and
``_report.html`` under ``B2B_REPORTS_DIR`` and returns their relative paths.
Re-running a period overwrites its files.

The nightly-sync, tagging-poll and cleanup cron routes are not built yet.
"""

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from admin_api.audit import log_action
from admin_api.auth import require_admin_key
from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.b2b import ErrorResponse, UsageRollupResponse
from app.services import b2b_analytics_service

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
