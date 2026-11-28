"""
B2B analytics (B2B Implementation Plan, section 8 "Analytics"; gates G5-4, G5-5).

Seeded events -> summary counts and rates match; the CSV has the planned
columns; a cross-brand event or one outside the range is never counted; every
statement on brand_events / brand_products constrains brand_id; the monthly
rollup writes each brand's CSVs and HTML report.
"""

import csv
import inspect
import io
from datetime import date, datetime, timezone

import pytest

from .conftest import B2B, brand_key, error_code, unscoped_statements

ORIGIN_B = "https://b-shop.example"


def _at(day: str, hour: int = 12) -> datetime:
    y, m, d = (int(p) for p in day.split("-"))
    return datetime(y, m, d, hour, tzinfo=timezone.utc)


@pytest.fixture
def seed_events(pg):
    from app.models.brand_event import BrandEvent

    async def factory(brand, events):
        """events: (type, day, look_id, sku, payload) tuples; created at noon UTC
        unless day is a datetime."""
        for event_type, when, look_id, sku, payload in events:
            pg.add(
                BrandEvent(
                    brand_id=brand.id,
                    type=event_type,
                    look_id=look_id,
                    sku=sku,
                    payload=payload,
                    created_at=when if isinstance(when, datetime) else _at(when),
                )
            )
        await pg.commit()

    return factory


@pytest.fixture
def setup(make_brand, make_key, make_product, seed_events):
    """Brand A with a November of events, brand B with noise in the same days."""

    async def factory():
        a = await make_brand("brand-a", name="Brand A")
        b = await make_brand("brand-b", name="Brand B", allowed_origins=[ORIGIN_B])
        keys = {
            "a_server": await make_key(a, "server"),
            "a_widget": await make_key(a, "widget"),
            "b_server": await make_key(b, "server"),
        }
        await make_product(a, "SKU-1", name="Unikko dress")
        await make_product(a, "SKU-2", name="Kivet shirt")
        # SKU-GONE has events but is no longer in A's catalog.
        await make_product(b, "SKU-1", name="Brand B's SKU-1")

        d = "2026-11-10"
        await seed_events(
            a,
            [
                ("session_started", d, None, None, None),
                ("session_started", d, None, None, None),
                ("session_started", "2026-11-11", None, None, None),
                ("widget_opened", d, None, None, None),
                ("widget_opened", d, None, None, None),
                ("item_scanned", d, None, None, {"category": "top", "main_colour": "red"}),
                # look L1: 3 shown, L2: 2 shown -> 2 looks, 5 shown
                ("match_shown", d, "L1", "SKU-1", None),
                ("match_shown", d, "L1", "SKU-2", None),
                ("match_shown", d, "L1", "SKU-GONE", None),
                ("match_shown", "2026-11-11", "L2", "SKU-1", None),
                ("match_shown", "2026-11-11", "L2", "SKU-2", None),
                ("match_clicked", d, "L1", "SKU-1", None),
                ("match_clicked", "2026-11-11", "L2", "SKU-1", None),
                ("add_to_cart", d, "L1", "SKU-1", None),
                ("tryon_started", d, None, "SKU-1", None),
                ("tryon_started", d, None, "SKU-1", None),
                ("tryon_completed", d, None, "SKU-1", None),
                ("feedback", d, "L1", None, {"value": "up"}),
                ("feedback", d, "L1", None, {"value": "up"}),
                ("feedback", d, "L2", None, {"value": "down"}),
                # Outside 2026-11-10..2026-11-11 (and outside November)
                ("session_started", datetime(2026, 11, 9, 23, 59, tzinfo=timezone.utc), None, None, None),
                ("match_shown", datetime(2026, 12, 1, 0, 0, tzinfo=timezone.utc), "L9", "SKU-1", None),
            ],
        )
        await seed_events(
            b,
            [
                ("session_started", d, None, None, None),
                ("match_shown", d, "B1", "SKU-1", None),
                ("match_shown", d, "B1", "SKU-1", None),
                ("match_clicked", d, "B1", "SKU-1", None),
                ("add_to_cart", d, "B1", "SKU-1", None),
                ("tryon_completed", d, None, "SKU-1", None),
                ("feedback", d, "B1", None, {"value": "down"}),
            ],
        )
        return a, b, keys

    return factory


# --- Pure helpers -------------------------------------------------------------


def test_period_bounds_cover_the_whole_month():
    from app.services.b2b_analytics_service import period_bounds

    assert period_bounds("2026-02") == (date(2026, 2, 1), date(2026, 2, 28))
    assert period_bounds("2028-02") == (date(2028, 2, 1), date(2028, 2, 29))
    assert period_bounds("2026-12") == (date(2026, 12, 1), date(2026, 12, 31))


def test_previous_period_crosses_the_year():
    from app.services.b2b_analytics_service import previous_period

    assert previous_period(datetime(2027, 1, 1, 4, tzinfo=timezone.utc)) == "2026-12"
    assert previous_period(datetime(2026, 11, 28, tzinfo=timezone.utc)) == "2026-10"


def test_csv_neutralises_spreadsheet_formulas():
    from app.services.b2b_analytics_service import events_csv

    text = events_csv([("2026-11-10", "match_shown", "=HYPERLINK(1)", 3)])
    rows = list(csv.reader(io.StringIO(text)))
    assert rows[0] == ["day", "type", "sku", "count"]
    assert rows[1] == ["2026-11-10", "match_shown", "'=HYPERLINK(1)", "3"]


def test_every_analytics_query_function_requires_the_brand():
    from app.services import b2b_analytics_service as svc

    brand_level = {"run_monthly_rollup"}
    checked = []
    for name, fn in inspect.getmembers(svc, inspect.iscoroutinefunction):
        if fn.__module__ != svc.__name__ or name.startswith("_") or name in brand_level:
            continue
        params = inspect.signature(fn).parameters
        assert "brand" in params and params["brand"].default is inspect.Parameter.empty, name
        checked.append(name)
    assert {"get_summary", "export_rows", "get_feedback_counts", "write_brand_report"} <= set(
        checked
    )


# --- GET /analytics/summary ---------------------------------------------------


@pytest.mark.asyncio
async def test_summary_counts_and_rates_match_the_seeded_events(pg, api, setup, capture_sql):
    a, b, keys = await setup()

    with capture_sql() as cap:
        response = await api.get(
            f"{B2B}/analytics/summary",
            params={"from": "2026-11-10", "to": "2026-11-11"},
            headers=brand_key(keys["a_server"].key),
        )
    assert response.status_code == 200, response.text
    body = response.json()
    assert {k: v for k, v in body.items() if k != "top_skus"} == {
        "sessions": 3,
        "widget_opens": 2,
        "looks": 2,
        "products_shown": 5,
        "product_clicks": 2,
        "add_to_cart": 1,
        "tryons": 1,
        "click_through_rate": 0.4,
        "add_to_cart_rate": 0.2,
    }
    assert body["top_skus"] == [
        {"sku": "SKU-1", "name": "Unikko dress", "shown": 2, "clicked": 2, "added": 1},
        {"sku": "SKU-2", "name": "Kivet shirt", "shown": 2, "clicked": 0, "added": 0},
        {"sku": "SKU-GONE", "name": "SKU-GONE", "shown": 1, "clicked": 0, "added": 0},
    ]
    assert cap.brand_scoped()
    assert unscoped_statements(cap.statements) == []


@pytest.mark.asyncio
async def test_summary_for_brand_b_never_counts_brand_a(pg, api, setup):
    a, b, keys = await setup()
    response = await api.get(
        f"{B2B}/analytics/summary",
        params={"from": "2026-11-01", "to": "2026-11-30"},
        headers=brand_key(keys["b_server"].key),
    )
    body = response.json()
    assert body["sessions"] == 1 and body["products_shown"] == 2 and body["looks"] == 1
    assert body["click_through_rate"] == 0.5 and body["add_to_cart_rate"] == 0.5
    assert body["top_skus"] == [
        {"sku": "SKU-1", "name": "Brand B's SKU-1", "shown": 2, "clicked": 1, "added": 1}
    ]


@pytest.mark.asyncio
async def test_summary_with_no_events_has_zero_rates(pg, api, setup):
    a, b, keys = await setup()
    response = await api.get(
        f"{B2B}/analytics/summary",
        params={"from": "2025-01-01", "to": "2025-01-31"},
        headers=brand_key(keys["a_server"].key),
    )
    body = response.json()
    assert response.status_code == 200
    assert body["products_shown"] == 0 and body["click_through_rate"] == 0.0
    assert body["top_skus"] == []


@pytest.mark.asyncio
async def test_top_skus_are_capped_at_ten(pg, api, make_brand, make_key, seed_events):
    brand = await make_brand("many")
    key = await make_key(brand, "server")
    await seed_events(
        brand,
        [("match_shown", "2026-11-10", "L", f"S{i:02d}", None) for i in range(12) for _ in range(i + 1)],
    )
    response = await api.get(
        f"{B2B}/analytics/summary",
        params={"from": "2026-11-10", "to": "2026-11-10"},
        headers=brand_key(key.key),
    )
    top = response.json()["top_skus"]
    assert len(top) == 10
    assert [t["sku"] for t in top[:2]] == ["S11", "S10"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "params",
    [
        {"from": "2026-01-01", "to": "2026-04-03"},  # 93 days
        {"from": "2026-11-11", "to": "2026-11-10"},  # to before from
        {"from": "2026-11-10"},  # missing to
        {"from": "not-a-date", "to": "2026-11-10"},
    ],
)
async def test_summary_rejects_bad_ranges(pg, api, setup, params):
    a, b, keys = await setup()
    response = await api.get(
        f"{B2B}/analytics/summary", params=params, headers=brand_key(keys["a_server"].key)
    )
    assert response.status_code == 422
    assert error_code(response) == "validation_error"


@pytest.mark.asyncio
async def test_summary_accepts_exactly_92_days(pg, api, setup):
    a, b, keys = await setup()
    response = await api.get(
        f"{B2B}/analytics/summary",
        params={"from": "2026-09-01", "to": "2026-12-01"},
        headers=brand_key(keys["a_server"].key),
    )
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_analytics_routes_refuse_a_widget_key(pg, api, setup):
    a, b, keys = await setup()
    headers = brand_key(keys["a_widget"].key)
    summary = await api.get(
        f"{B2B}/analytics/summary", params={"from": "2026-11-10", "to": "2026-11-10"}, headers=headers
    )
    export = await api.get(f"{B2B}/analytics/export.csv", params={"period": "2026-11"}, headers=headers)
    assert summary.status_code == export.status_code == 403
    assert error_code(summary) == error_code(export) == "wrong_key_kind"


@pytest.mark.asyncio
async def test_analytics_routes_require_a_key(pg, api):
    response = await api.get(f"{B2B}/analytics/export.csv", params={"period": "2026-11"})
    assert response.status_code == 401


# --- GET /analytics/export.csv ------------------------------------------------


@pytest.mark.asyncio
async def test_export_csv_has_daily_rows_for_the_brand_only(pg, api, setup, capture_sql):
    a, b, keys = await setup()
    with capture_sql() as cap:
        response = await api.get(
            f"{B2B}/analytics/export.csv",
            params={"period": "2026-11"},
            headers=brand_key(keys["a_server"].key),
        )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert 'filename="brand-a-2026-11-events.csv"' in response.headers["content-disposition"]

    rows = list(csv.reader(io.StringIO(response.text)))
    assert rows[0] == ["day", "type", "sku", "count"]
    data = {(d, t, s): int(n) for d, t, s, n in rows[1:]}
    assert data[("2026-11-10", "session_started", "")] == 2
    assert data[("2026-11-09", "session_started", "")] == 1
    assert data[("2026-11-10", "match_shown", "SKU-1")] == 1
    assert data[("2026-11-11", "match_shown", "SKU-1")] == 1
    assert data[("2026-11-10", "tryon_started", "SKU-1")] == 2
    assert not any(day.startswith("2026-12") for day, _, _ in data)
    # Brand B's 2 SKU-1 shows on 2026-11-10 are not in A's file.
    assert sum(n for (d, t, s), n in data.items() if t == "match_shown") == 5
    assert unscoped_statements(cap.statements) == []


@pytest.mark.asyncio
async def test_export_csv_rejects_a_bad_period(pg, api, setup):
    a, b, keys = await setup()
    response = await api.get(
        f"{B2B}/analytics/export.csv",
        params={"period": "2026-13"},
        headers=brand_key(keys["a_server"].key),
    )
    assert response.status_code == 422


# --- Monthly rollup (admin cron) ----------------------------------------------


@pytest.mark.asyncio
async def test_usage_rollup_writes_each_brands_files(
    pg, admin, setup, make_brand, monkeypatch, tmp_path, audit_log, b2b_settings
):
    a, b, keys = await setup()
    await make_brand("gone", status="offboarded")
    await make_brand("evil", name="<script>alert(1)</script>")
    monkeypatch.setattr(b2b_settings, "B2B_REPORTS_DIR", str(tmp_path))

    response = await admin.post("/admin/b2b/cron/usage-rollup", params={"period": "2026-11"})
    assert response.status_code == 200, response.text
    files = response.json()["files"]
    assert files == [
        f"2026-11/{slug}_{kind}"
        for slug in ("brand-a", "brand-b", "evil")
        for kind in ("events.csv", "summary.csv", "report.html")
    ]
    for relative in files:
        assert (tmp_path / relative).is_file()

    summary = dict(
        csv.reader(io.StringIO((tmp_path / "2026-11/brand-a_summary.csv").read_text()))
    )
    assert summary["sessions"] == "4"  # whole November, incl. 2026-11-09
    assert summary["products_shown"] == "5"  # 2026-12-01 excluded
    assert summary["looks_per_session"] == "0.5"
    assert summary["feedback_up"] == "2" and summary["feedback_down"] == "1"
    assert "usage_styling_count" in summary

    report = (tmp_path / "2026-11/brand-a_report.html").read_text()
    assert "Brand A: MagicMirror monthly report" in report
    assert "Unikko dress" in report and "Brand B&#x27;s" not in report
    evil = (tmp_path / "2026-11/evil_report.html").read_text()
    assert "<script>" not in evil and "&lt;script&gt;" in evil

    assert audit_log.records()[-1]["action"] == "b2b_cron_usage_rollup"
    assert audit_log.records()[-1]["detail"] == {"period": "2026-11", "files": 9}


@pytest.mark.asyncio
async def test_usage_rollup_defaults_to_the_previous_month(
    pg, admin, make_brand, monkeypatch, tmp_path, b2b_settings
):
    from app.services import b2b_analytics_service

    await make_brand("acme")
    monkeypatch.setattr(b2b_settings, "B2B_REPORTS_DIR", str(tmp_path))
    monkeypatch.setattr(b2b_analytics_service, "previous_period", lambda: "2026-10")

    response = await admin.post("/admin/b2b/cron/usage-rollup")
    assert response.status_code == 200
    assert response.json()["files"][0] == "2026-10/acme_events.csv"


@pytest.mark.asyncio
async def test_usage_rollup_requires_the_admin_key(pg, admin):
    response = await admin.post(
        "/admin/b2b/cron/usage-rollup", headers={"X-Admin-Key": "wrong"}
    )
    assert response.status_code in (401, 403)
