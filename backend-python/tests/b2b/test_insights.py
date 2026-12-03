"""
Shopper Wardrobe Insights, Phase 1: POST / DELETE /insights-consent and the
anonymous monthly counts written by /recognize.

Real Postgres (TEST_DATABASE_URL) and the real app; recognition is faked.
Nothing is counted without the brand flag AND the session's opt-in to the
current text; a session counts once; a count row holds no session reference
and no time finer than the month.
"""

from datetime import date, datetime, timezone
from typing import Any, Dict, Sequence

import pytest
from sqlalchemy import inspect as sa_inspect

from app.b2b.look_types import Garment
from app.models.brand_session import BrandSession
from app.models.brand_wardrobe_count import BrandWardrobeCount
from app.services import garment_recognition_service
from app.services import b2b_insights_service as insights
from tests.b2b.conftest import B2B, bearer, error_code, rows
from tests.b2b.test_recognize_match_routes import JEANS, FakeAI, garment, photo

pytestmark = pytest.mark.asyncio

ON = {"complete_look": True, "wardrobe_insights": True}
VERSION = insights.INSIGHTS_CONSENT_VERSION
SHIRT_KEY = "top|shirt|white"
JEANS_KEY = "bottom|jeans|denim"


@pytest.fixture
def ai(monkeypatch) -> FakeAI:
    fake = FakeAI()
    monkeypatch.setattr(garment_recognition_service, "recognize", fake.recognize)
    return fake


@pytest.fixture
def shop(make_brand, make_session):
    """``brand, session, auth = await shop(enabled_features=...)``; another
    session of the same brand: ``await shop(brand=brand)``."""

    async def factory(slug: str = "acme", brand=None, **fields: Any):
        if brand is None:
            brand = await make_brand(slug, **fields)
        created = await make_session(brand)
        return brand, created.session, bearer(created.response.session_token)

    return factory


async def counts(session, brand) -> Dict[tuple, int]:
    found = await rows(session, BrandWardrobeCount, brand_id=brand.id)
    return {(r.kind, r.item_a, r.item_b): r.scans for r in found}


async def consent(api, auth, version: str = VERSION):
    return await api.post(
        f"{B2B}/insights-consent", json={"consent_version": version}, headers=auth
    )


async def scan(api, auth, garments: Sequence[Garment], ai: FakeAI):
    ai.garments = list(garments)
    response = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
    assert response.status_code == 200, response.text
    return response


# --- Config and consent -------------------------------------------------------


async def test_config_exposes_the_flag_and_the_consent_version(pg, api, shop):
    _, _, auth = await shop()

    body = (await api.get(f"{B2B}/config", headers=auth)).json()

    assert body["features"]["wardrobe_insights"] is False  # off by default
    assert body["insights_consent_version"] == VERSION


async def test_consent_is_refused_while_the_feature_is_off(pg, fresh, api, shop):
    brand, session, auth = await shop()

    response = await consent(api, auth)

    assert response.status_code == 403
    assert error_code(response) == "feature_disabled"
    stored = (await rows(fresh, BrandSession, id=session.id))[0]
    assert stored.consent_insights_at is None


async def test_consent_with_an_old_version_is_409(pg, api, shop):
    _, _, auth = await shop(enabled_features=ON)

    response = await consent(api, auth, version="2020-01")

    assert response.status_code == 409
    assert error_code(response) == "consent_version_mismatch"


async def test_consent_is_stored_on_the_session_only(pg, fresh, api, shop):
    brand, session, auth = await shop(enabled_features=ON)

    response = await consent(api, auth)

    assert response.status_code == 200, response.text
    assert set(response.json()) == {"consented_at"}
    stored = (await rows(fresh, BrandSession, id=session.id))[0]
    assert stored.consent_insights_version == VERSION
    assert stored.consent_insights_at is not None
    assert stored.consent_tryon_at is None  # try-on consent is separate
    assert stored.insights_recorded is False


# --- Counting -----------------------------------------------------------------


async def test_no_opt_in_no_counts(pg, fresh, api, shop, ai):
    brand, session, auth = await shop(enabled_features=ON)

    await scan(api, auth, [garment(), garment(**JEANS)], ai)

    assert await counts(fresh, brand) == {}
    assert (await rows(fresh, BrandSession, id=session.id))[
        0
    ].insights_recorded is False


async def test_a_consented_scan_adds_one_to_scan_items_and_pair(
    pg, fresh, api, shop, ai
):
    brand, session, auth = await shop(enabled_features=ON)
    assert (await consent(api, auth)).status_code == 200

    await scan(api, auth, [garment(), garment(**JEANS)], ai)

    assert await counts(fresh, brand) == {
        ("scan", "", ""): 1,
        ("item", SHIRT_KEY, ""): 1,
        ("item", JEANS_KEY, ""): 1,
        ("pair", JEANS_KEY, SHIRT_KEY): 1,
    }
    assert (await rows(fresh, BrandSession, id=session.id))[0].insights_recorded is True


async def test_count_rows_carry_only_the_month(pg, fresh, api, shop, ai):
    brand, _, auth = await shop(enabled_features=ON)
    await consent(api, auth)

    await scan(api, auth, [garment()], ai)

    now = datetime.now(timezone.utc)
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    for row in await rows(fresh, BrandWardrobeCount, brand_id=brand.id):
        assert row.month == date(now.year, now.month, 1)
        assert row.created_at == month_start and row.updated_at == month_start
    columns = {c.key for c in sa_inspect(BrandWardrobeCount).columns}
    assert not {"session_id", "visitor_hash", "look_id"} & columns


async def test_a_session_is_counted_once(pg, fresh, api, shop, ai):
    brand, _, auth = await shop(enabled_features=ON)
    await consent(api, auth)
    first = await scan(api, auth, [garment()], ai)

    # "Find other items" on the same photo, then a new photo: not counted.
    other = await api.post(
        f"{B2B}/recognize",
        files=photo(),
        data={"exclude_token": first.json()["recognition_token"]},
        headers=auth,
    )
    assert other.status_code == 200, other.text
    await scan(api, auth, [garment(**JEANS)], ai)

    assert await counts(fresh, brand) == {
        ("scan", "", ""): 1,
        ("item", SHIRT_KEY, ""): 1,
    }


async def test_sessions_add_up_and_brands_stay_apart(pg, fresh, api, shop, ai):
    brand, _, auth = await shop(enabled_features=ON)
    _, _, auth2 = await shop(brand=brand)
    other, _, auth_other = await shop("other", enabled_features=ON)
    for a in (auth, auth2, auth_other):
        await consent(api, a)

    await scan(api, auth, [garment()], ai)
    await scan(api, auth2, [garment(), garment(**JEANS)], ai)
    await scan(api, auth_other, [garment(**JEANS)], ai)

    assert await counts(fresh, brand) == {
        ("scan", "", ""): 2,
        ("item", SHIRT_KEY, ""): 2,
        ("item", JEANS_KEY, ""): 1,
        ("pair", JEANS_KEY, SHIRT_KEY): 1,
    }
    assert await counts(fresh, other) == {
        ("scan", "", ""): 1,
        ("item", JEANS_KEY, ""): 1,
    }


async def test_the_same_garment_twice_in_one_scan_counts_once(pg, fresh, api, shop, ai):
    brand, _, auth = await shop(enabled_features=ON)
    await consent(api, auth)

    await scan(api, auth, [garment(), garment(label="another white shirt")], ai)

    assert await counts(fresh, brand) == {
        ("scan", "", ""): 1,
        ("item", SHIRT_KEY, ""): 1,
    }


async def test_feature_switched_off_after_consent_stops_counting(
    pg, fresh, api, shop, ai
):
    brand, _, auth = await shop(enabled_features=ON)
    await consent(api, auth)
    brand.enabled_features = {"complete_look": True, "wardrobe_insights": False}
    await pg.commit()

    await scan(api, auth, [garment()], ai)

    assert await counts(fresh, brand) == {}


async def test_an_older_consent_version_is_not_counted(pg, fresh, api, shop, ai):
    brand, session, auth = await shop(enabled_features=ON)
    await consent(api, auth)
    await pg.execute(
        BrandSession.__table__.update()
        .where(BrandSession.id == session.id)
        .values(consent_insights_version="2020-01")
    )
    await pg.commit()

    await scan(api, auth, [garment()], ai)

    assert await counts(fresh, brand) == {}


# --- Withdrawal ---------------------------------------------------------------


async def test_withdraw_stops_counting_and_works_with_the_feature_off(
    pg, fresh, api, shop, ai
):
    brand, session, auth = await shop(enabled_features=ON)
    await consent(api, auth)
    brand.enabled_features = {"complete_look": True, "wardrobe_insights": False}
    await pg.commit()

    response = await api.delete(f"{B2B}/insights-consent", headers=auth)
    assert response.status_code == 204
    again = await api.delete(f"{B2B}/insights-consent", headers=auth)
    assert again.status_code == 204  # idempotent

    stored = (await rows(fresh, BrandSession, id=session.id))[0]
    assert (
        stored.consent_insights_at is None and stored.consent_insights_version is None
    )

    brand.enabled_features = ON
    await pg.commit()
    await scan(api, auth, [garment()], ai)
    assert await counts(fresh, brand) == {}


async def test_consent_again_after_a_counted_scan_never_counts_twice(
    pg, fresh, api, shop, ai
):
    brand, _, auth = await shop(enabled_features=ON)
    await consent(api, auth)
    await scan(api, auth, [garment()], ai)
    await api.delete(f"{B2B}/insights-consent", headers=auth)
    await consent(api, auth)

    await scan(api, auth, [garment()], ai)

    assert (await counts(fresh, brand))[("scan", "", "")] == 1


# --- Routes -------------------------------------------------------------------


@pytest.mark.parametrize("endpoint", ["insights_consent", "withdraw_insights_consent"])
async def test_routes_have_stacked_ip_and_session_limits(endpoint):
    import app.api.routes.b2b_widget  # noqa: F401  registers the route limits
    from app.core.limiter import b2b_ip_key, b2b_session_key, limiter

    limits = {
        (lim.key_func, str(lim.limit))
        for lim in limiter._route_limits[f"app.api.routes.b2b_widget.{endpoint}"]
    }

    assert limits == {
        (b2b_ip_key, "30 per 1 minute"),
        (b2b_session_key, "10 per 1 minute"),
    }


async def test_routes_need_a_session(pg, api):
    assert (await consent(api, {})).status_code == 401
    assert (await api.delete(f"{B2B}/insights-consent")).status_code == 401


async def test_scan_cells_are_sorted_and_distinct():
    cells = insights.scan_cells([garment(**JEANS), garment(), garment(**JEANS)])

    assert cells == [
        ("scan", "", ""),
        ("item", JEANS_KEY, ""),
        ("item", SHIRT_KEY, ""),
        ("pair", JEANS_KEY, SHIRT_KEY),
    ]
    assert insights.garment_key(garment(sub_type=None)) == "top||white"


async def test_admin_can_switch_the_feature_on(pg, admin, api, shop):
    brand, _, auth = await shop()

    response = await admin.patch(
        f"/admin/brands/{brand.slug}",
        json={"enabled_features": {"complete_look": True, "wardrobe_insights": True}},
    )

    assert response.status_code == 200, response.text
    assert response.json()["enabled_features"]["wardrobe_insights"] is True
    config = (await api.get(f"{B2B}/config", headers=auth)).json()
    assert config["features"]["wardrobe_insights"] is True
    assert (await consent(api, auth)).status_code == 200
