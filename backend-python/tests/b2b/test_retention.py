"""
B2B retention: POST /admin/b2b/cron/cleanup (B2B Implementation Plan, 4.4).

Expired widget sessions are deleted (their events keep a NULL session_id),
events older than 400 days are deleted, catalog syncs still running after
1 hour are failed; anything newer is left alone, for every brand.
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from .conftest import rows

NOW = datetime.now(timezone.utc)


@pytest.fixture
def seed(pg, make_brand):
    from app.models.brand_catalog_sync import BrandCatalogSync
    from app.models.brand_event import BrandEvent
    from app.models.brand_session import BrandSession

    async def factory():
        a = await make_brand("brand-a")
        b = await make_brand("brand-b")

        def session(brand, expires_at):
            return BrandSession(
                public_id=uuid.uuid4().hex,
                brand_id=brand.id,
                visitor_hash="0" * 64,
                host_origin="https://shop.example",
                language="en",
                expires_at=expires_at,
            )

        expired = session(a, NOW - timedelta(minutes=1))
        live = session(b, NOW + timedelta(days=1))
        pg.add_all([expired, live])
        await pg.flush()
        pg.add_all(
            [
                BrandEvent(brand_id=a.id, session_id=expired.id, type="item_scanned"),
                BrandEvent(
                    brand_id=a.id,
                    type="match_shown",
                    created_at=NOW - timedelta(days=401),
                ),
                BrandEvent(
                    brand_id=b.id,
                    type="match_shown",
                    created_at=NOW - timedelta(days=402),
                ),
                BrandEvent(
                    brand_id=b.id,
                    type="match_shown",
                    created_at=NOW - timedelta(days=399),
                ),
                BrandCatalogSync(
                    brand_id=a.id,
                    trigger="cron",
                    status="running",
                    started_at=NOW - timedelta(hours=2),
                ),
                BrandCatalogSync(
                    brand_id=b.id,
                    trigger="cron",
                    status="running",
                    started_at=NOW - timedelta(minutes=10),
                ),
            ]
        )
        await pg.commit()
        return a, b, expired.id, live.id

    return factory


@pytest.mark.asyncio
async def test_cleanup_applies_each_retention_rule(pg, fresh, admin, seed, audit_log):
    from app.models.brand_catalog_sync import BrandCatalogSync
    from app.models.brand_event import BrandEvent
    from app.models.brand_session import BrandSession

    a, b, expired_id, live_id = await seed()

    response = await admin.post("/admin/b2b/cron/cleanup")
    assert response.status_code == 200, response.text
    counts = {"sessions_deleted": 1, "events_deleted": 2, "syncs_failed": 1}
    assert response.json() == counts

    assert [s.id for s in await rows(fresh, BrandSession)] == [live_id]

    events_a = await rows(fresh, BrandEvent, brand_id=a.id)
    assert [(e.type, e.session_id) for e in events_a] == [("item_scanned", None)]
    events_b = await rows(fresh, BrandEvent, brand_id=b.id)
    assert len(events_b) == 1  # 399 days old: kept

    syncs = {s.brand_id: s for s in await rows(fresh, BrandCatalogSync)}
    assert syncs[a.id].status == "failed" and syncs[a.id].finished_at is not None
    assert syncs[a.id].error == "Sync did not finish within 1 hour"
    assert syncs[b.id].status == "running"

    assert audit_log.records()[-1]["action"] == "b2b_cron_cleanup"
    assert audit_log.records()[-1]["detail"] == counts


@pytest.mark.asyncio
async def test_cleanup_twice_deletes_nothing_more(pg, admin, seed):
    await seed()
    assert (await admin.post("/admin/b2b/cron/cleanup")).status_code == 200

    again = await admin.post("/admin/b2b/cron/cleanup")
    assert again.json() == {
        "sessions_deleted": 0,
        "events_deleted": 0,
        "syncs_failed": 0,
    }


@pytest.mark.asyncio
async def test_cleanup_requires_the_admin_key(pg, admin):
    response = await admin.post(
        "/admin/b2b/cron/cleanup", headers={"X-Admin-Key": "wrong"}
    )
    assert response.status_code in (401, 403)
