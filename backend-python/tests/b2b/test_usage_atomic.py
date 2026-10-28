"""
Atomic monthly usage (B2B Implementation Plan, section 3.6; gate G1-2).

The concurrency test gives every coroutine its own AsyncSession (and so its own
connection) on an engine with a pool large enough that all 20 run at once;
Postgres row locking on the conditional UPDATE is what must hold the line.
"""

import asyncio
import re

import pytest

from .conftest import B2B, brand_key, error_code

pytestmark = pytest.mark.asyncio

HARD_10 = {"styling": {"limit": 10, "hard": True}, "tryon": {"limit": 10, "hard": True}}


async def _consume_concurrently(pg_engine, brand, feature, n_callers, period=None):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_usage_service import consume
    from sqlalchemy.ext.asyncio import (
        AsyncSession,
        async_sessionmaker,
        create_async_engine,
    )

    engine = create_async_engine(pg_engine.url, pool_size=n_callers + 2, max_overflow=0)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    start = asyncio.Event()

    async def one_caller():
        async with factory() as session:
            await session.connection()  # check out before the race starts
            await start.wait()
            try:
                return await consume(session, brand, feature, period=period)
            except B2BError as exc:
                return exc

    try:
        tasks = [asyncio.create_task(one_caller()) for _ in range(n_callers)]
        await asyncio.sleep(0.2)
        start.set()
        return await asyncio.gather(*tasks)
    finally:
        await engine.dispose()


async def _stored_count(session, brand, feature, period):
    from sqlalchemy import text

    result = await session.execute(
        text(
            "SELECT count FROM brand_usage "
            "WHERE brand_id = :b AND feature = :f AND period = :p"
        ),
        {"b": brand.id, "f": feature, "p": period},
    )
    return result.scalar_one_or_none()


async def test_twenty_concurrent_consumes_with_hard_limit_ten_allow_exactly_ten(
    pg, pg_engine, fresh, make_brand
):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_usage_service import current_period

    brand = await make_brand(allowances=HARD_10)

    results = await _consume_concurrently(pg_engine, brand, "tryon", 20)

    succeeded = sorted(r for r in results if isinstance(r, int))
    refused = [r for r in results if isinstance(r, B2BError)]
    assert succeeded == list(range(1, 11))
    assert len(refused) == 10
    assert {(e.status_code, e.code) for e in refused} == {(429, "quota_exceeded")}
    assert await _stored_count(fresh, brand, "tryon", current_period()) == 10


async def test_concurrent_consumes_on_a_soft_limit_all_succeed_and_count_overage(
    pg, pg_engine, fresh, make_brand
):
    from app.services.b2b_usage_service import current_period, get_usage

    brand = await make_brand(
        allowances={
            "styling": {"limit": 10, "hard": False},
            "tryon": {"limit": 1, "hard": True},
        }
    )

    results = await _consume_concurrently(pg_engine, brand, "styling", 20)

    assert sorted(results) == list(range(1, 21))
    usage = await get_usage(fresh, brand)
    assert usage.period == current_period()
    assert usage.features.styling.model_dump() == {
        "count": 20,
        "limit": 10,
        "hard": False,
        "overage": 10,
    }


async def test_unlimited_features_are_counted_never_blocked(pg, make_brand):
    from app.services.b2b_usage_service import consume, get_usage

    brand = await make_brand()

    counts = [await consume(pg, brand, "match", period="2030-05") for _ in range(3)]

    assert counts == [1, 2, 3]
    usage = await get_usage(pg, brand, "2030-05")
    assert usage.features.match.count == 3


async def test_consume_n_above_remaining_hard_allowance_is_refused_without_counting(
    pg, fresh, make_brand
):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_usage_service import consume

    brand = await make_brand(allowances=HARD_10)
    assert await consume(pg, brand, "tryon", 8, period="2030-01") == 8

    with pytest.raises(B2BError) as refused:
        await consume(pg, brand, "tryon", 3, period="2030-01")

    assert refused.value.code == "quota_exceeded"
    assert await _stored_count(fresh, brand, "tryon", "2030-01") == 8
    assert await consume(pg, brand, "tryon", 2, period="2030-01") == 10


async def test_hard_limit_resets_in_the_next_period(pg, fresh, make_brand):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_usage_service import consume

    brand = await make_brand(allowances=HARD_10)
    for _ in range(10):
        await consume(pg, brand, "tryon", period="2098-12")
    with pytest.raises(B2BError):
        await consume(pg, brand, "tryon", period="2098-12")

    assert await consume(pg, brand, "tryon", period="2099-01") == 1
    assert await _stored_count(fresh, brand, "tryon", "2098-12") == 10
    assert await _stored_count(fresh, brand, "tryon", "2099-01") == 1


async def test_quota_exceeded_in_the_current_month_carries_retry_after_to_next_month(
    pg, make_brand
):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_usage_service import consume, seconds_until_next_period

    brand = await make_brand(
        allowances={
            "styling": {"limit": 1, "hard": True},
            "tryon": {"limit": 0, "hard": True},
        }
    )

    with pytest.raises(B2BError) as refused:
        await consume(pg, brand, "tryon")

    assert refused.value.status_code == 429
    expected = seconds_until_next_period()
    assert 0 < refused.value.retry_after <= expected + 1
    assert refused.value.retry_after >= expected - 5


async def test_usage_of_one_brand_does_not_count_against_another(pg, fresh, make_brand):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_usage_service import consume

    first = await make_brand("first", allowances=HARD_10)
    second = await make_brand("second", allowances=HARD_10)
    for _ in range(10):
        await consume(pg, first, "tryon", period="2031-03")

    with pytest.raises(B2BError):
        await consume(pg, first, "tryon", period="2031-03")
    assert await consume(pg, second, "tryon", period="2031-03") == 1


async def test_malformed_brand_allowance_falls_back_to_settings_default(
    pg, make_brand, b2b_settings, monkeypatch
):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_usage_service import consume

    monkeypatch.setattr(
        b2b_settings,
        "B2B_DEFAULT_ALLOWANCES",
        {"tryon": {"limit": 2, "hard": True}, "styling": {"limit": 5, "hard": False}},
    )
    brand = await make_brand(allowances={"tryon": {"limit": "lots", "hard": "yes"}})

    await consume(pg, brand, "tryon", period="2032-01")
    await consume(pg, brand, "tryon", period="2032-01")
    with pytest.raises(B2BError):
        await consume(pg, brand, "tryon", period="2032-01")


@pytest.mark.parametrize("feature,n", [("unknown", 1), ("tryon", 0), ("tryon", -1)])
async def test_consume_rejects_unknown_feature_and_non_positive_n(
    pg, make_brand, feature, n
):
    from app.services.b2b_usage_service import consume

    brand = await make_brand()

    with pytest.raises(ValueError):
        await consume(pg, brand, feature, n)


# --- GET /usage -----------------------------------------------------------------


async def test_usage_route_returns_the_documented_shape(pg, api, make_brand, make_key):
    from app.services.b2b_usage_service import consume, current_period

    brand = await make_brand(
        allowances={
            "styling": {"limit": 2, "hard": False},
            "tryon": {"limit": 30, "hard": True},
        }
    )
    server = await make_key(brand, "server")
    for _ in range(3):
        await consume(pg, brand, "styling")
    await consume(pg, brand, "tryon")
    await consume(pg, brand, "match")

    response = await api.get(f"{B2B}/usage", headers=brand_key(server.key))

    assert response.status_code == 200
    body = response.json()
    assert body["period"] == current_period()
    assert re.fullmatch(r"\d{4}-\d{2}", body["period"])
    features = body["features"]
    assert {"styling", "tryon", "match"} <= set(features)
    assert features["styling"] == {"count": 3, "limit": 2, "hard": False, "overage": 1}
    assert features["tryon"] == {"count": 1, "limit": 30, "hard": True, "overage": 0}
    assert features["match"] == {"count": 1}
    assert set(features) - {"styling", "tryon", "match"} <= {"style_owned", "tagging"}
    assert response.headers["Cache-Control"].startswith("no-cache")


async def test_usage_route_reads_an_explicit_period(pg, api, make_brand, make_key):
    from app.services.b2b_usage_service import consume

    brand = await make_brand()
    server = await make_key(brand, "server")
    await consume(pg, brand, "styling", period="2029-07")

    old = await api.get(
        f"{B2B}/usage", params={"period": "2029-07"}, headers=brand_key(server.key)
    )
    empty = await api.get(
        f"{B2B}/usage", params={"period": "2029-08"}, headers=brand_key(server.key)
    )

    assert old.json()["features"]["styling"]["count"] == 1
    assert empty.json()["period"] == "2029-08"
    assert empty.json()["features"]["styling"]["count"] == 0


@pytest.mark.parametrize("period", ["2026-13", "2026-1", "26-01", "2026-00", "x"])
async def test_usage_route_rejects_a_malformed_period_with_422(
    pg, api, make_brand, make_key, period
):
    brand = await make_brand()
    server = await make_key(brand, "server")

    response = await api.get(
        f"{B2B}/usage", params={"period": period}, headers=brand_key(server.key)
    )

    assert response.status_code == 422
    assert error_code(response) == "validation_error"
