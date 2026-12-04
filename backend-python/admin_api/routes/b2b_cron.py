"""
Admin B2B cron routes (B2B Implementation Plan, sections 4.4 and 7.3).

POST /admin/b2b/cron/usage-rollup?period=YYYY-MM   — default: previous month
POST /admin/b2b/cron/cleanup                        — retention (b2b_retention_service)
POST /admin/b2b/cron/nightly-sync                   — feed sync of every active brand
POST /admin/b2b/cron/tagging-poll                   — collect tagging batches, tag pending

Called by deploy/cron/b2b_cron.sh on the host (0 4 1 * *). Writes, per brand
that is not offboarded, ``<period>/<slug>_events.csv``, ``_summary.csv`` and
``_report.html`` under ``B2B_REPORTS_DIR`` and returns their relative paths.
Re-running a period overwrites its files.

The cleanup route deletes expired widget sessions, events older than 400
days and Wardrobe Insights counters older than 24 months, and fails catalog
syncs still running after 1 hour; run it daily
(15 3 * * *).

nightly-sync (30 2 * * *) syncs every active brand that has a feed, one at a
time. Each brand gets at most NIGHTLY_SYNC_BRAND_TIMEOUT seconds, cut to what
is left of NIGHTLY_SYNC_BUDGET, so the whole call ends inside the cron
script's 900 s curl limit; brands not reached (less than
NIGHTLY_SYNC_MIN_SLOT left) are reported as "skipped" and run the next
night. One brand's failure never stops the rest.

tagging-poll (*/15 * * * *) first stores the results of every ended tagging
Message Batch, then runs AI tagging for each active brand with pending
in-stock products (fewer than 200: tagged now; more: one batch), under the
same per-brand timeout and time budget as nightly-sync.
"""

import asyncio
import time

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from admin_api.audit import log_action
from admin_api.auth import require_admin_key
from app.core.config import get_settings
from app.core.b2b_errors import B2BError
from app.core.database import get_db, get_session_factory
from app.models.brand import Brand
from app.schemas.b2b import (
    CleanupResponse,
    ErrorResponse,
    NightlySyncBrand,
    NightlySyncResponse,
    TaggingPollResponse,
    TaggingRunOut,
    UsageRollupResponse,
)
from app.services import (
    b2b_analytics_service,
    b2b_retention_service,
    b2b_tagging_service,
    catalog_service,
)
from app.services.b2b_brand_service import brands_with_feed, brands_with_pending_tags

router = APIRouter(prefix="/admin/b2b/cron", dependencies=[Depends(require_admin_key)])

PERIOD_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"
NIGHTLY_SYNC_BRAND_TIMEOUT = 300.0
NIGHTLY_SYNC_BUDGET = 840.0  # curl in b2b_cron.sh gives up at 900 s
NIGHTLY_SYNC_MIN_SLOT = 45.0  # a brand is not started with less time left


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


@router.post(
    "/nightly-sync",
    response_model=NightlySyncResponse,
    summary="Sync the catalog feed of every active brand, one at a time",
)
async def nightly_sync(
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> NightlySyncResponse:
    # Ids and slugs only: each brand is started in its own session, so a
    # refused start (rollback) cannot expire the rows of the other brands.
    targets = [(b.id, b.slug) for b in await brands_with_feed(db)]
    await db.rollback()
    started = time.monotonic()
    results = []
    for brand_id, slug in targets:
        remaining = NIGHTLY_SYNC_BUDGET - (time.monotonic() - started)
        if remaining < NIGHTLY_SYNC_MIN_SLOT:
            results.append(NightlySyncBrand(slug=slug, status="skipped"))
            continue
        async with session_factory() as session:
            brand = await session.get(Brand, brand_id)
            if brand is None:  # deleted since the list was read
                continue
            try:
                sync = await catalog_service.start_sync(session, brand, "cron")
            except B2BError as exc:  # sync_running: an import or sync holds it
                results.append(NightlySyncBrand(slug=slug, status=exc.code))
                continue
        try:
            sync = await asyncio.wait_for(
                catalog_service.run_sync(session_factory, brand_id, sync.id),
                min(NIGHTLY_SYNC_BRAND_TIMEOUT, remaining),
            )
        except asyncio.TimeoutError:
            await catalog_service.mark_sync_failed(
                session_factory, sync.id, "The sync took too long and was stopped"
            )
            results.append(NightlySyncBrand(slug=slug, status="failed", sync_id=sync.id))
            continue
        results.append(
            NightlySyncBrand(
                slug=slug,
                status=sync.status,
                sync_id=sync.id,
                counts=sync.counts or {},
            )
        )
    log_action(
        "b2b_cron_nightly_sync",
        detail={"brands": [{"slug": r.slug, "status": r.status} for r in results]},
    )
    return NightlySyncResponse(brands=results)


@router.post(
    "/tagging-poll",
    response_model=TaggingPollResponse,
    summary="Collect finished tagging batches and AI-tag pending products",
)
async def tagging_poll(
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> TaggingPollResponse:
    started = time.monotonic()
    collected = await b2b_tagging_service.collect_batches(session_factory)
    targets = [(b.id, b.slug) for b in await brands_with_pending_tags(db)]
    await db.rollback()
    results = []
    for brand_id, slug in targets:
        remaining = NIGHTLY_SYNC_BUDGET - (time.monotonic() - started)
        if remaining < NIGHTLY_SYNC_MIN_SLOT:
            results.append(TaggingRunOut(slug=slug, status="skipped"))
            continue
        try:
            summary = await asyncio.wait_for(
                b2b_tagging_service.run_tagging(session_factory, brand_id),
                min(NIGHTLY_SYNC_BRAND_TIMEOUT, remaining),
            )
        except asyncio.TimeoutError:
            # Results already stored stay; the rest is tagged next poll.
            results.append(TaggingRunOut(slug=slug, status="timeout"))
            continue
        results.append(
            TaggingRunOut(
                slug=slug,
                status=summary.status,
                tagged=summary.tagged,
                failed=summary.failed,
                pending=summary.pending,
            )
        )
    log_action(
        "b2b_cron_tagging_poll",
        detail={
            "collected": collected,
            "brands": [r.model_dump() for r in results],
        },
    )
    return TaggingPollResponse(collected=collected, brands=results)
