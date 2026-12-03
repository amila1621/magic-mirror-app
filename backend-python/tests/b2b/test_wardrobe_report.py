"""
Shopper Wardrobe Insights, Phase 2: GET /portal/analytics/wardrobe and the
"What shoppers wore" section of the monthly report.

Counts are seeded straight into brand_wardrobe_counts. Every cell under
WARDROBE_MIN_SCANS is left out; below that many consented scans in a month,
nothing is shown at all.
"""

from datetime import date
from typing import Dict

import pytest

from app.models.brand_wardrobe_count import BrandWardrobeCount
from app.services import b2b_analytics_service as analytics
from tests.b2b.test_portal import PORTAL, auth, signed_in
from tests.b2b.test_portal import make_user  # noqa: F401  (fixture)

pytestmark = pytest.mark.asyncio

K = analytics.WARDROBE_MIN_SCANS
MONTH = date(2026, 11, 1)
PERIOD = "2026-11"
SHIRT = "top|shirt|white"
JEANS = "bottom|jeans|denim"
COAT = "outerwear|trench_coat|beige"
ON = {"complete_look": True, "wardrobe_insights": True}


async def seed(pg, brand, cells: Dict[tuple, int], month: date = MONTH) -> None:
    for (kind, a, b), n in cells.items():
        pg.add(
            BrandWardrobeCount(
                brand_id=brand.id, month=month, kind=kind, item_a=a, item_b=b, scans=n
            )
        )
    await pg.commit()


async def report(api, user, period: str = PERIOD):
    tokens = await signed_in(api, user)
    response = await api.get(
        f"{PORTAL}/analytics/wardrobe?period={period}", headers=auth(tokens)
    )
    assert response.status_code == 200, response.text
    return response.json()


async def test_cells_under_the_threshold_are_hidden(
    pg, api, make_brand, make_user, make_product
):
    brand = await make_brand("acme", enabled_features=ON)
    await make_product(brand, "s1", category="top", main_colour="white", in_stock=True)
    await make_product(
        brand, "c1", category="outerwear", main_colour="beige", in_stock=False
    )
    await seed(
        pg,
        brand,
        {
            ("scan", "", ""): 50,
            ("item", SHIRT, ""): 30,
            ("item", JEANS, ""): 25,
            ("item", COAT, ""): K - 1,
            ("pair", JEANS, SHIRT): K,
            ("pair", COAT, SHIRT): K - 1,
        },
    )

    body = await report(api, await make_user(brand, "viewer"))

    assert body["enabled"] is True and body["scans"] == 50 and body["min_scans"] == K
    assert [
        (i["category"], i["sub_type"], i["main_colour"], i["scans"])
        for i in body["items"]
    ] == [
        ("top", "shirt", "white", 30),
        ("bottom", "jeans", "denim", 25),
    ]
    assert body["items"][0]["share"] == 0.6
    assert body["items"][0]["in_catalog"] is True
    assert body["items"][1]["in_catalog"] is False  # no denim bottoms in stock
    assert body["hidden_items"] == 1 and body["hidden_pairs"] == 1
    assert len(body["pairs"]) == 1
    pair = body["pairs"][0]
    assert pair["scans"] == K
    assert (pair["first"]["sub_type"], pair["first"]["scans"]) == ("jeans", 25)
    assert (pair["second"]["sub_type"], pair["second"]["scans"]) == ("shirt", 30)
    # Totals sum the item cells, and also drop those under the threshold.
    assert {c["name"]: c["scans"] for c in body["categories"]} == {
        "top": 30,
        "bottom": 25,
    }
    assert {c["name"]: c["scans"] for c in body["colours"]} == {
        "white": 30,
        "denim": 25,
    }


async def test_a_month_under_the_threshold_shows_nothing(
    pg, api, make_brand, make_user
):
    brand = await make_brand("acme", enabled_features=ON)
    await seed(pg, brand, {("scan", "", ""): K - 1, ("item", SHIRT, ""): K - 1})

    body = await report(api, await make_user(brand, "viewer"))

    assert body["scans"] == K - 1
    assert body["items"] == [] and body["pairs"] == []
    assert body["categories"] == [] and body["colours"] == []
    assert body["hidden_items"] == 0  # nothing about the cells leaks either


async def test_report_is_per_brand_and_per_month(pg, api, make_brand, make_user):
    brand = await make_brand("acme", enabled_features=ON)
    other = await make_brand("other", enabled_features=ON)
    await seed(pg, other, {("scan", "", ""): 99, ("item", SHIRT, ""): 99})
    await seed(
        pg,
        brand,
        {("scan", "", ""): 40, ("item", SHIRT, ""): 40},
        month=date(2026, 10, 1),
    )

    user = await make_user(brand, "viewer")
    november = await report(api, user)
    october = await report(api, user, "2026-10")

    assert november["scans"] == 0 and november["items"] == []
    assert october["scans"] == 40 and october["items"][0]["scans"] == 40


async def test_off_brand_reports_enabled_false(pg, api, make_brand, make_user):
    brand = await make_brand("acme")

    body = await report(api, await make_user(brand, "viewer"))

    assert body["enabled"] is False and body["scans"] == 0


async def test_bad_period_is_422(pg, api, make_brand, make_user):
    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, "viewer"))

    response = await api.get(
        f"{PORTAL}/analytics/wardrobe?period=2026-13", headers=auth(tokens)
    )

    assert response.status_code == 422


async def test_monthly_report_html_has_the_section_only_when_relevant(pg, make_brand):
    on = await make_brand("acme", enabled_features=ON)
    off = await make_brand("other")
    await seed(
        pg,
        on,
        {("scan", "", ""): 40, ("item", SHIRT, ""): 30, ("item", "top|<b>|x", ""): 25},
    )

    page = analytics.report_html(await analytics.build_monthly_report(pg, on, PERIOD))
    plain = analytics.report_html(await analytics.build_monthly_report(pg, off, PERIOD))

    assert "What shoppers wore" in page and "white shirt" in page
    assert "<b>" not in page and "&lt;b&gt;" in page  # escaped
    assert "What shoppers wore" not in plain


async def test_monthly_report_under_threshold_says_so(pg, make_brand):
    brand = await make_brand("acme", enabled_features=ON)
    await seed(pg, brand, {("scan", "", ""): 3, ("item", SHIRT, ""): 3})

    page = analytics.report_html(
        await analytics.build_monthly_report(pg, brand, PERIOD)
    )

    assert f"Fewer than {K} shoppers opted in" in page
    assert "white shirt" not in page


async def test_a_hidden_item_cannot_be_recovered_from_its_category_total(
    pg, api, make_brand, make_user
):
    brand = await make_brand("acme", enabled_features=ON)
    await seed(
        pg,
        brand,
        {
            ("scan", "", ""): 60,
            ("item", SHIRT, ""): 30,
            ("item", "top|blouse|red", ""): 5,  # hidden
        },
    )

    body = await report(api, await make_user(brand, "viewer"))

    assert {c["name"]: c["scans"] for c in body["categories"]} == {"top": 30}
    assert {c["name"]: c["scans"] for c in body["colours"]} == {"white": 30}
    assert body["hidden_items"] == 1


async def test_the_current_month_is_never_shown(pg, api, make_brand, make_user):
    brand = await make_brand("acme", enabled_features=ON)
    this_month = analytics.b2b_usage_service.current_period()
    await seed(
        pg,
        brand,
        {("scan", "", ""): 99, ("item", SHIRT, ""): 99},
        month=date.fromisoformat(f"{this_month}-01"),
    )

    body = await report(api, await make_user(brand, "viewer"), this_month)

    assert body["month_closed"] is False
    assert body["scans"] == 0 and body["items"] == [] and body["categories"] == []


async def test_default_period_is_last_month(pg, api, make_brand, make_user):
    brand = await make_brand("acme", enabled_features=ON)
    tokens = await signed_in(api, await make_user(brand, "viewer"))

    response = await api.get(f"{PORTAL}/analytics/wardrobe", headers=auth(tokens))

    assert response.json()["period"] == analytics.previous_period()
    assert response.json()["month_closed"] is True
