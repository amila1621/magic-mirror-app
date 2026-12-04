"""
Tenant isolation (B2B Implementation Plan, section 8 "Phase 1"; gate G1-2).

Two brands, A and B, share every table. Each test acts as A and checks that
nothing of B's is read, written or changed. Every HTTP test also captures the
SQL sent to Postgres and requires each statement on a brand_* table to
constrain brand_id (``unscoped_statements`` in conftest.py); the one exception
is the key-prefix lookup that discovers which brand a key belongs to.
"""

import inspect

import pytest

from .conftest import (
    B2B,
    ORIGIN,
    bearer,
    brand_key,
    count_rows,
    error_code,
    rows,
    unscoped_statements,
)


ORIGIN_B = "https://b-shop.example"


@pytest.fixture
def two_brands(make_brand, make_key):
    async def factory():
        a = await make_brand("brand-a", name="Brand A", allowed_origins=[ORIGIN])
        b = await make_brand("brand-b", name="Brand B", allowed_origins=[ORIGIN_B])
        keys = {
            "a_server": await make_key(a, "server"),
            "a_widget": await make_key(a, "widget"),
            "b_server": await make_key(b, "server"),
            "b_widget": await make_key(b, "widget"),
        }
        return a, b, keys

    return factory


def _assert_all_scoped(cap):
    assert cap.brand_scoped(), "no brand_* SQL captured; the capture is broken"
    assert unscoped_statements(cap.statements) == []


# --- The SQL checker itself -----------------------------------------------------


def test_unscoped_statement_checker_flags_queries_without_brand_id():
    flagged = unscoped_statements(
        [
            ("SELECT brand_products.brand_id FROM brand_products", None),
            ("SELECT * FROM brand_events WHERE brand_events.sku = %s", None),
            ("DELETE FROM brand_sessions WHERE brand_sessions.public_id = $1", None),
            ("INSERT INTO brand_events (type, sku) VALUES (%s, %s)", None),
            ("UPDATE brand_usage SET count = 1 WHERE period = %s", None),
        ]
    )
    allowed = unscoped_statements(
        [
            ("SELECT * FROM brands WHERE brands.id = %s", None),
            (
                "SELECT brand_api_keys.id FROM brand_api_keys "
                "WHERE brand_api_keys.key_prefix = %s",
                None,
            ),
            ("INSERT INTO brand_events (brand_id, type) VALUES (%s, %s)", None),
            ("DELETE FROM brand_sessions WHERE id = $1 AND brand_id = $2", None),
            (  # ORM flush of a row loaded by a brand-scoped SELECT
                "UPDATE brand_products SET category=$1::VARCHAR "
                "WHERE brand_products.id = $2::INTEGER",
                None,
            ),
        ]
    )

    assert len(flagged) == 5
    assert allowed == []


# --- Server key: /usage ---------------------------------------------------------


@pytest.mark.asyncio
async def test_server_key_of_brand_a_sees_only_brand_a_usage(
    pg, api, two_brands, capture_sql
):
    from app.services.b2b_usage_service import consume, current_period

    a, b, keys = await two_brands()
    for _ in range(2):
        await consume(pg, a, "styling")
    for _ in range(7):
        await consume(pg, b, "styling")
    for _ in range(4):
        await consume(pg, b, "match")

    with capture_sql() as cap:
        response = await api.get(
            f"{B2B}/usage", headers=brand_key(keys["a_server"].key)
        )

    assert response.status_code == 200
    features = response.json()["features"]
    assert response.json()["period"] == current_period()
    assert features["styling"]["count"] == 2
    assert features["match"]["count"] == 0
    _assert_all_scoped(cap)
    usage_reads = [
        params for stmt, params in cap.statements if "FROM brand_usage" in stmt
    ]
    assert usage_reads and all(a.id in params for params in usage_reads)
    assert all(b.id not in params for params in usage_reads)


@pytest.mark.asyncio
async def test_brand_b_server_key_still_sees_brand_b_usage(pg, api, two_brands):
    from app.services.b2b_usage_service import consume

    a, b, keys = await two_brands()
    await consume(pg, a, "styling")
    await consume(pg, b, "styling", 3)

    response = await api.get(f"{B2B}/usage", headers=brand_key(keys["b_server"].key))

    assert response.json()["features"]["styling"]["count"] == 3


# --- Session token: /config, /events, DELETE /session -------------------------


@pytest.mark.asyncio
async def test_session_of_brand_a_reads_only_brand_a_config(
    pg, api, two_brands, capture_sql
):
    a, b, keys = await two_brands()
    started = await api.post(
        f"{B2B}/session",
        json={"host_origin": ORIGIN},
        headers=brand_key(keys["a_widget"].key),
    )
    token = started.json()["session_token"]

    with capture_sql() as cap:
        response = await api.get(f"{B2B}/config", headers=bearer(token))

    assert response.status_code == 200
    assert response.json()["brand_name"] == "Brand A"
    _assert_all_scoped(cap)


@pytest.mark.asyncio
async def test_token_claiming_brand_b_for_a_brand_a_session_is_401(
    pg, api, two_brands, make_session
):
    """Even a correctly signed token cannot pair A's session with B's brand id:
    the session row is looked up by (public_id, brand_id)."""
    from app.core.b2b_tokens import encode_session_token

    a, b, _ = await two_brands()
    session_a = (await make_session(a)).session
    cross, _ = encode_session_token(session_a.public_id, b.id, "en")

    config = await api.get(f"{B2B}/config", headers=bearer(cross))
    event = await api.post(
        f"{B2B}/events", json={"type": "widget_opened"}, headers=bearer(cross)
    )
    delete = await api.delete(f"{B2B}/session", headers=bearer(cross))

    for response in (config, event, delete):
        assert response.status_code == 401
        assert error_code(response) == "session_invalid"


@pytest.mark.asyncio
async def test_widget_key_of_brand_a_cannot_open_a_session_on_brand_b_origin(
    pg, api, two_brands
):
    a, b, keys = await two_brands()

    response = await api.post(
        f"{B2B}/session",
        json={"host_origin": ORIGIN_B},
        headers=brand_key(keys["a_widget"].key),
    )

    assert response.status_code == 403
    assert error_code(response) == "origin_not_allowed"


@pytest.mark.asyncio
async def test_events_land_under_the_brand_of_the_session(
    pg, api, fresh, two_brands, capture_sql
):
    from app.models.brand_event import BrandEvent

    a, b, keys = await two_brands()
    token_a = (
        await api.post(
            f"{B2B}/session",
            json={"host_origin": ORIGIN},
            headers=brand_key(keys["a_widget"].key),
        )
    ).json()["session_token"]
    token_b = (
        await api.post(
            f"{B2B}/session",
            json={"host_origin": ORIGIN_B},
            headers=brand_key(keys["b_widget"].key),
        )
    ).json()["session_token"]

    with capture_sql() as cap:
        for _ in range(3):
            await api.post(
                f"{B2B}/events",
                json={"type": "add_to_cart", "sku": "A-1"},
                headers=bearer(token_a),
            )
        await api.post(
            f"{B2B}/events",
            json={"type": "feedback", "value": "down"},
            headers=bearer(token_b),
        )

    a_events = await rows(fresh, BrandEvent, brand_id=a.id)
    b_events = await rows(fresh, BrandEvent, brand_id=b.id)
    assert sorted(e.type for e in a_events) == ["add_to_cart"] * 3 + ["session_started"]
    assert sorted(e.type for e in b_events) == ["feedback", "session_started"]
    a_sessions = {e.session_id for e in a_events}
    b_sessions = {e.session_id for e in b_events}
    assert len(a_sessions) == len(b_sessions) == 1
    assert a_sessions.isdisjoint(b_sessions)
    _assert_all_scoped(cap)


@pytest.mark.asyncio
async def test_deleting_brand_a_session_leaves_brand_b_sessions_alone(
    pg, api, fresh, two_brands, make_session, capture_sql
):
    a, b, _ = await two_brands()
    created_a = await make_session(a)
    await make_session(b, host_origin=ORIGIN_B)

    with capture_sql() as cap:
        response = await api.delete(
            f"{B2B}/session", headers=bearer(created_a.response.session_token)
        )

    assert response.status_code == 204
    assert await count_rows(fresh, "brand_sessions", a.id) == 0
    assert await count_rows(fresh, "brand_sessions", b.id) == 1
    _assert_all_scoped(cap)


@pytest.mark.asyncio
async def test_frame_policy_for_brand_a_key_never_lists_brand_b_origins(
    pg, api, two_brands, capture_sql
):
    a, b, keys = await two_brands()

    with capture_sql() as cap:
        mine = await api.get(
            f"{B2B}/frame-policy",
            params={"key": keys["a_widget"].key, "origin": ORIGIN},
        )
        theirs = await api.get(
            f"{B2B}/frame-policy",
            params={"key": keys["a_widget"].key, "origin": ORIGIN_B},
        )

    assert mine.headers["X-Frame-Ancestors"] == ORIGIN
    assert theirs.status_code == 403
    _assert_all_scoped(cap)


# --- Admin: products and keys are per brand -----------------------------------


@pytest.mark.asyncio
async def test_admin_product_list_returns_only_that_brands_products(
    pg, admin, two_brands, make_product, capture_sql
):
    a, b, _ = await two_brands()
    await make_product(a, "SHARED-1", name="A shared")
    await make_product(a, "A-ONLY")
    await make_product(b, "SHARED-1", name="B shared")
    await make_product(b, "B-ONLY", tag_status="tagged")

    with capture_sql() as cap:
        listed = await admin.get("/admin/brands/brand-a/products")
        tagged = await admin.get(
            "/admin/brands/brand-a/products", params={"tag_status": "tagged"}
        )

    assert listed.status_code == 200
    assert sorted((p["sku"], p["name"]) for p in listed.json()) == [
        ("A-ONLY", "Product A-ONLY"),
        ("SHARED-1", "A shared"),
    ]
    assert tagged.json() == []
    _assert_all_scoped(cap)


@pytest.mark.asyncio
async def test_admin_product_patch_on_brand_a_never_touches_brand_b(
    pg, admin, fresh, two_brands, make_product, capture_sql
):
    from app.models.brand_product import BrandProduct

    a, b, _ = await two_brands()
    await make_product(a, "SHARED-1")
    await make_product(b, "SHARED-1")
    await make_product(b, "B-ONLY")

    with capture_sql() as cap:
        patched = await admin.patch(
            "/admin/brands/brand-a/products/SHARED-1", json={"category": "dress"}
        )
        foreign = await admin.patch(
            "/admin/brands/brand-a/products/B-ONLY", json={"category": "dress"}
        )

    assert patched.status_code == 200
    assert foreign.status_code == 404
    assert error_code(foreign) == "sku_not_found"
    b_products = await rows(fresh, BrandProduct, brand_id=b.id)
    assert {p.category for p in b_products} == {None}
    assert {p.tag_status for p in b_products} == {"pending"}
    _assert_all_scoped(cap)


@pytest.mark.asyncio
async def test_admin_cannot_revoke_brand_b_key_through_brand_a(
    pg, api, admin, two_brands, capture_sql
):
    a, b, keys = await two_brands()

    with capture_sql() as cap:
        response = await admin.delete(
            f"/admin/brands/brand-a/keys/{keys['b_server'].key_prefix}"
        )
        listed = await admin.get("/admin/brands/brand-a/keys")

    assert response.status_code == 404
    assert {k["key_prefix"] for k in listed.json()} == {
        keys["a_server"].key_prefix,
        keys["a_widget"].key_prefix,
    }
    still_works = await api.get(f"{B2B}/usage", headers=brand_key(keys["b_server"].key))
    assert still_works.status_code == 200
    _assert_all_scoped(cap)


# --- Service functions take the brand ----------------------------------------

# Functions that operate on brands themselves, or on one key already resolved.
_BRAND_LEVEL = {
    "get_brand_by_slug",
    "list_brands",
    "brands_with_feed",
    "brands_with_pending_tags",
    "create_brand",
    "update_brand",
    "delete_brand",
    "brand_out",
    "default_allowances",
}


def test_every_service_query_function_requires_the_brand():
    """Every public async function in the B2B services that touches a brand_*
    table takes ``brand`` or ``brand_id`` as a required parameter."""
    from app.services import (
        b2b_brand_service,
        b2b_insights_service,
        b2b_session_service,
        b2b_usage_service,
    )

    checked = []
    for module in (
        b2b_brand_service,
        b2b_insights_service,
        b2b_session_service,
        b2b_usage_service,
    ):
        for name, fn in inspect.getmembers(module, inspect.iscoroutinefunction):
            if fn.__module__ != module.__name__ or name.startswith("_"):
                continue
            params = inspect.signature(fn).parameters
            required = [
                p
                for p in params
                if params[p].default is inspect.Parameter.empty
                and params[p].kind
                in (
                    inspect.Parameter.POSITIONAL_ONLY,
                    inspect.Parameter.POSITIONAL_OR_KEYWORD,
                )
            ]
            if name in _BRAND_LEVEL:
                continue
            checked.append(name)
            assert {"brand", "brand_id"} & set(
                required
            ), f"{module.__name__}.{name} does not require brand/brand_id"

    assert {
        "consume",
        "get_usage",
        "record_event",
        "record_client_event",
        "delete_session",
        "create_session",
        "create_api_key",
        "list_api_keys",
        "revoke_api_key",
        "list_products",
        "patch_product",
        "get_product",
    } <= set(checked)
