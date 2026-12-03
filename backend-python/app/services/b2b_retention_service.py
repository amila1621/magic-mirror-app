"""
B2B data retention (B2B Implementation Plan, section 4.4: ``/cron/cleanup``).

``run_cleanup`` is platform-level (it spans every brand) and is called only
from the admin cron route ``POST /admin/b2b/cron/cleanup``:

- deletes widget sessions whose ``expires_at`` has passed (each holds a
  ``visitor_hash``); their events keep a NULL ``session_id`` (FK SET NULL);
- deletes ``brand_events`` older than ``EVENT_RETENTION`` (400 days, so a
  full previous year stays comparable);
- marks catalog syncs still ``running`` after ``STALE_SYNC_AFTER`` as failed;
- deletes Wardrobe Insights counters for months more than
  ``WARDROBE_RETENTION_MONTHS`` before the current one.
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand_catalog_sync import BrandCatalogSync
from app.models.brand_event import BrandEvent
from app.models.brand_session import BrandSession
from app.models.brand_wardrobe_count import BrandWardrobeCount

EVENT_RETENTION = timedelta(days=400)
STALE_SYNC_AFTER = timedelta(hours=1)
STALE_SYNC_ERROR = "Sync did not finish within 1 hour"
WARDROBE_RETENTION_MONTHS = 24


@dataclass(frozen=True)
class CleanupCounts:
    sessions_deleted: int
    events_deleted: int
    syncs_failed: int
    wardrobe_cells_deleted: int = 0


def wardrobe_cutoff(now: datetime) -> date:
    """The first day of the oldest month kept. The current month and the
    ``WARDROBE_RETENTION_MONTHS`` before it are kept; earlier months go."""
    months = now.year * 12 + (now.month - 1) - WARDROBE_RETENTION_MONTHS
    return date(months // 12, months % 12 + 1, 1)


async def run_cleanup(
    db: AsyncSession, now: Optional[datetime] = None
) -> CleanupCounts:
    """One pass of the retention rules above, committed together."""
    now = now or datetime.now(timezone.utc)

    sessions = await db.execute(
        delete(BrandSession)
        .where(BrandSession.expires_at < now)
        .execution_options(synchronize_session=False)
    )
    events = await db.execute(
        delete(BrandEvent)
        .where(BrandEvent.created_at < now - EVENT_RETENTION)
        .execution_options(synchronize_session=False)
    )
    syncs = await db.execute(
        update(BrandCatalogSync)
        .where(
            BrandCatalogSync.status == "running",
            BrandCatalogSync.started_at < now - STALE_SYNC_AFTER,
        )
        .values(status="failed", finished_at=now, error=STALE_SYNC_ERROR)
        .execution_options(synchronize_session=False)
    )
    wardrobe = await db.execute(
        delete(BrandWardrobeCount)
        .where(BrandWardrobeCount.month < wardrobe_cutoff(now))
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    return CleanupCounts(
        sessions_deleted=sessions.rowcount or 0,
        events_deleted=events.rowcount or 0,
        syncs_failed=syncs.rowcount or 0,
        wardrobe_cells_deleted=wardrobe.rowcount or 0,
    )
