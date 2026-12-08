"""
Phase 5 gaps (B2B Implementation Plan, sections 3.3 and 4.3):

- POST /catalog/products: a brand's server pushes up to 500 products (upsert
  by SKU, like an import; nothing outside the call is touched). 10/hour per
  key, 413 over the cap, 409 while a sync or import runs, AI tagging after
  the response.
- tryon_bulky is read from every catalog source (import file, CSV/JSON/XML
  feed, push): true/false set it, "auto" clears it, absent keeps the stored
  value, and it never changes tag_status.
"""

from typing import Any, Dict, List

import pytest

from app.models.brand_catalog_sync import BrandCatalogSync
from app.models.brand_product import BrandProduct
from app.services import b2b_tagging_service, catalog_service

from .conftest import B2B, brand_key, error_code, rows

pytestmark = pytest.mark.asyncio

PUSH = f"{B2B}/catalog/products"


def product(sku: str, **fields: Any) -> Dict[str, Any]:
    values: Dict[str, Any] = {
        "sku": sku,
        "name": f"Product {sku}",
        "url": f"https://shop.example/p/{sku}",
        "image_url": f"https://cdn.shop.example/{sku}.jpg",
        "in_stock": True,
    }
    values.update(fields)
    return values


@pytest.fixture
def tag_calls(monkeypatch) -> List[int]:
    """Records the background tagging the push schedules (no AI call)."""
    calls: List[int] = []

    async def fake(factory, brand_id):
        calls.append(brand_id)

    monkeypatch.setattr(b2b_tagging_service, "tag_in_background", fake)
    return calls


@pytest.fixture
def shop(make_brand, make_key):
    async def factory(slug: str = "acme"):
        brand = await make_brand(slug, image_hosts=["cdn.shop.example"])
        key = await make_key(brand, "server")
        return brand, brand_key(key.key)

    return factory


async def _products(fresh, brand) -> Dict[str, BrandProduct]:
    await fresh.rollback()
    return {p.sku: p for p in await rows(fresh, BrandProduct, brand_id=brand.id)}


# --- POST /catalog/products ----------------------------------------------------


async def test_push_adds_then_is_idempotent(pg, api, fresh, shop, tag_calls):
    brand, headers = await shop()
    body = {
        "products": [product("TEE-1", price="29.90", currency="EUR"), product("JEAN-1")]
    }

    first = await api.post(PUSH, json=body, headers=headers)
    assert first.status_code == 200, first.text
    out = first.json()
    assert (out["added"], out["updated"], out["unchanged"]) == (2, 0, 0)
    assert out["tag_pending"] == 2 and out["skipped"] == 0
    assert tag_calls == [brand.id]

    again = await api.post(PUSH, json=body, headers=headers)
    assert again.status_code == 200, again.text
    assert (again.json()["unchanged"], again.json()["added"]) == (2, 0)

    syncs = await rows(fresh, BrandCatalogSync, brand_id=brand.id)
    assert {s.trigger for s in syncs} == {"server_api"}
    assert all(s.status == "succeeded" for s in syncs)
    products = await _products(fresh, brand)
    assert set(products) == {"TEE-1", "JEAN-1"}
    assert str(products["TEE-1"].price) == "29.90"
    assert products["TEE-1"].tag_status == "pending"


async def test_push_updates_and_leaves_other_products_alone(
    pg, api, fresh, shop, make_product, tag_calls
):
    brand, headers = await shop()
    await make_product(brand, "OLD-1", in_stock=True)
    await api.post(PUSH, json={"products": [product("TEE-1")]}, headers=headers)

    response = await api.post(
        PUSH,
        json={"products": [product("TEE-1", name="Renamed tee", in_stock=False)]},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["updated"] == 1

    products = await _products(fresh, brand)
    assert products["TEE-1"].name == "Renamed tee"
    assert products["TEE-1"].in_stock is False
    assert products["OLD-1"].in_stock is True  # not a full sync


async def test_push_schedules_tagging_only_while_products_are_pending(
    api, pg, shop, tag_calls
):
    from sqlalchemy import update

    brand, headers = await shop()
    body = {"products": [product("TEE-1")]}
    await api.post(PUSH, json=body, headers=headers)
    assert tag_calls == [brand.id]

    # Unchanged but still pending (the tagger has not run yet): tag again.
    tag_calls.clear()
    await api.post(PUSH, json=body, headers=headers)
    assert tag_calls == [brand.id]

    # Tagged and unchanged: nothing to tag.
    await pg.execute(
        update(BrandProduct)
        .where(BrandProduct.brand_id == brand.id)
        .values(tag_status="tagged")
    )
    await pg.commit()
    tag_calls.clear()
    response = await api.post(PUSH, json=body, headers=headers)
    assert response.json()["tag_pending"] == 0
    assert tag_calls == []


async def test_push_over_the_cap_is_413(api, shop, tag_calls):
    _, headers = await shop()
    body = {"products": [product(f"P{i}") for i in range(501)]}
    response = await api.post(PUSH, json=body, headers=headers)
    assert response.status_code == 413
    assert error_code(response) == "too_many_products"
    assert tag_calls == []


async def test_push_of_exactly_the_cap_is_accepted(api, shop, tag_calls):
    _, headers = await shop()
    body = {"products": [product(f"P{i}") for i in range(500)]}
    response = await api.post(PUSH, json=body, headers=headers)
    assert response.status_code == 200, response.text
    assert response.json()["added"] == 500


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"products": []},
        {"products": "TEE-1"},
        [product("TEE-1")],
        {"products": [product("TEE-1", url="http://shop.example/p/tee-1")]},
        {"products": [product("TEE-1", image_url="http://cdn.shop.example/a.jpg")]},
        {"products": [product("TEE-1", category="top")]},  # tags are not taken
        {"products": [{k: v for k, v in product("TEE-1").items() if k != "in_stock"}]},
        {"products": [product("TEE-1"), product("TEE-1")]},
    ],
)
async def test_push_rejects_invalid_bodies(pg, api, fresh, shop, body, tag_calls):
    brand, headers = await shop()
    response = await api.post(PUSH, json=body, headers=headers)
    assert response.status_code == 422, response.text
    assert error_code(response) == "validation_error"
    assert await rows(fresh, BrandProduct, brand_id=brand.id) == []


async def test_push_error_text_never_echoes_values(api, shop, tag_calls):
    _, headers = await shop()
    secret = "https://cdn.shop.example/SECRET-VALUE.jpg?x=1 y"
    response = await api.post(
        PUSH, json={"products": [product("TEE-1", image_url=secret)]}, headers=headers
    )
    assert response.status_code == 422
    assert "SECRET-VALUE" not in response.text


async def test_push_needs_a_server_key(api, make_brand, make_key, tag_calls):
    brand = await make_brand()
    widget = await make_key(brand, "widget")
    revoked = await make_key(brand, "server", revoked=True)
    body = {"products": [product("TEE-1")]}

    assert (await api.post(PUSH, json=body)).status_code == 401
    assert (
        await api.post(PUSH, json=body, headers=brand_key(widget.key))
    ).status_code == 403
    assert (
        await api.post(PUSH, json=body, headers=brand_key(revoked.key))
    ).status_code == 401


async def test_push_auth_is_checked_before_the_body(api, tag_calls):
    response = await api.post(PUSH, json={"products": "not a list"})
    assert response.status_code == 401


async def test_push_is_scoped_to_the_key_brand(
    pg, api, fresh, shop, make_product, tag_calls
):
    mine, headers = await shop("mine")
    theirs, _ = await shop("theirs")
    await make_product(theirs, "TEE-1", name="Their tee")

    response = await api.post(
        PUSH, json={"products": [product("TEE-1", name="My tee")]}, headers=headers
    )
    assert response.status_code == 200, response.text
    assert response.json()["added"] == 1
    assert (await _products(fresh, theirs))["TEE-1"].name == "Their tee"
    assert (await _products(fresh, mine))["TEE-1"].name == "My tee"


async def test_push_while_a_sync_runs_is_409(api, pg, shop, tag_calls):
    from datetime import datetime, timezone

    brand, headers = await shop()
    pg.add(
        BrandCatalogSync(
            brand_id=brand.id,
            trigger="cron",
            status="running",
            started_at=datetime.now(timezone.utc),
        )
    )
    await pg.commit()
    response = await api.post(
        PUSH, json={"products": [product("TEE-1")]}, headers=headers
    )
    assert response.status_code == 409
    assert error_code(response) == "sync_running"


async def test_push_sync_row_is_readable_through_the_status_route(api, shop, tag_calls):
    _, headers = await shop()
    pushed = await api.post(PUSH, json={"products": [product("TEE-1")]}, headers=headers)
    sync_id = pushed.json()["sync_id"]
    status = await api.get(f"{B2B}/catalog/sync/{sync_id}", headers=headers)
    assert status.status_code == 200
    assert status.json()["counts"]["added"] == 1


async def test_push_is_rate_limited_per_key(api, shop, tag_calls):
    from app.core.limiter import limiter

    limiter.enabled = True  # the autouse no_rate_limit fixture restores it
    limiter.reset()
    try:
        _, headers = await shop()
        body = {"products": [product("TEE-1")]}
        codes = [
            (await api.post(PUSH, json=body, headers=headers)).status_code
            for _ in range(11)
        ]
    finally:
        limiter.reset()
        limiter.enabled = False
    assert codes[:10] == [200] * 10
    assert codes[10] == 429


async def test_push_audit_line_has_counts_but_no_key(api, shop, tag_calls, caplog):
    import logging

    brand, headers = await shop()
    with caplog.at_level(logging.INFO, logger="b2b_server_audit"):
        await api.post(PUSH, json={"products": [product("TEE-1")]}, headers=headers)
    lines = [r.getMessage() for r in caplog.records if r.name == "b2b_server_audit"]
    assert any("b2b_server_catalog_products" in line for line in lines)
    assert not any(headers["X-Brand-Key"] in line for line in lines)
    assert not any("cdn.shop.example" in line for line in lines)


# --- tryon_bulky through the push ------------------------------------------------


async def test_push_sets_keeps_and_clears_tryon_bulky(pg, api, fresh, shop, tag_calls):
    brand, headers = await shop()

    async def push(**fields):
        response = await api.post(
            PUSH, json={"products": [product("COAT-1", **fields)]}, headers=headers
        )
        assert response.status_code == 200, response.text
        return (await _products(fresh, brand))["COAT-1"]

    assert (await push(tryon_bulky=True)).tryon_bulky is True
    assert (await push()).tryon_bulky is True  # omitted: kept
    assert (await push(tryon_bulky=False)).tryon_bulky is False
    cleared = await push(tryon_bulky=None)  # null: back to derived
    assert cleared.tryon_bulky is None
    assert cleared.tag_status == "pending"


async def test_push_rejects_a_non_boolean_tryon_bulky(api, shop, tag_calls):
    _, headers = await shop()
    response = await api.post(
        PUSH, json={"products": [product("COAT-1", tryon_bulky="maybe")]}, headers=headers
    )
    assert response.status_code == 422


# --- tryon_bulky through imports and feeds -------------------------------------


@pytest.mark.parametrize(
    "value, expected",
    [
        (True, True),
        (False, False),
        ("true", True),
        (" Yes ", True),
        ("1", True),
        (1, True),
        ("FALSE", False),
        ("no", False),
        ("0", False),
        (0, False),
        ("auto", None),
        ("Default", None),
        ("maybe", catalog_service.BULKY_INVALID),
        (2, catalog_service.BULKY_INVALID),
        (["true"], catalog_service.BULKY_INVALID),
    ],
)
def test_parse_tryon_bulky(value, expected):
    assert catalog_service.parse_tryon_bulky(value) is expected


async def test_import_reads_tryon_bulky_without_touching_tag_status(
    pg, fresh, make_brand
):
    brand = await make_brand(image_hosts=["cdn.shop.example"])
    rows_in = [
        product("COAT-1", tryon_bulky="true"),
        product("TEE-1", tryon_bulky="no"),
        product("DRESS-1"),
    ]
    sync = await catalog_service.import_products(
        pg, brand, rows_in, "json", with_tags=False
    )
    assert sync.error is None
    products = await _products(fresh, brand)
    assert products["COAT-1"].tryon_bulky is True
    assert products["TEE-1"].tryon_bulky is False
    assert products["DRESS-1"].tryon_bulky is None
    assert {p.tag_status for p in products.values()} == {"pending"}

    # Same values again: nothing changed.
    sync = await catalog_service.import_products(
        pg, brand, rows_in, "json", with_tags=False
    )
    assert sync.counts["unchanged"] == 3


async def test_import_with_tags_keeps_tryon_bulky_out_of_the_tags(pg, fresh, make_brand):
    """A row whose only extra column is tryon_bulky has no tags: it stays
    pending for the AI tagger instead of becoming 'manual' with no category."""
    brand = await make_brand(image_hosts=["cdn.shop.example"])
    await catalog_service.import_products(
        pg, brand, [product("COAT-1", tryon_bulky=True)], "json", with_tags=True
    )
    coat = (await _products(fresh, brand))["COAT-1"]
    assert (coat.tryon_bulky, coat.tag_status) == (True, "pending")


async def test_import_without_the_column_keeps_an_admin_override(
    pg, fresh, make_brand, make_product
):
    brand = await make_brand(image_hosts=["cdn.shop.example"])
    await make_product(brand, "COAT-1", tryon_bulky=False)
    await catalog_service.import_products(
        pg, brand, [product("COAT-1", name="Wool coat")], "json", with_tags=False
    )
    coat = (await _products(fresh, brand))["COAT-1"]
    assert (coat.name, coat.tryon_bulky) == ("Wool coat", False)


async def test_import_auto_clears_and_invalid_is_reported(
    pg, fresh, make_brand, make_product
):
    brand = await make_brand(image_hosts=["cdn.shop.example"])
    await make_product(brand, "COAT-1", tryon_bulky=True)
    await make_product(brand, "TEE-1", tryon_bulky=False)
    sync = await catalog_service.import_products(
        pg,
        brand,
        [
            product("COAT-1", tryon_bulky="auto"),
            product("TEE-1", tryon_bulky="sometimes"),
        ],
        "json",
        with_tags=False,
    )
    products = await _products(fresh, brand)
    assert products["COAT-1"].tryon_bulky is None
    assert products["TEE-1"].tryon_bulky is False  # unchanged
    assert sync.counts["skipped"] == 0  # the row itself is imported
    assert "tryon_bulky" in sync.error and "2" in sync.error
    assert "sometimes" not in sync.error


async def test_csv_import_header_variants(pg, fresh, make_brand):
    brand = await make_brand(image_hosts=["cdn.shop.example"])
    text = (
        "sku,name,url,image_url,Tryon Bulky\n"
        "COAT-1,Coat,https://shop.example/p/c,https://cdn.shop.example/c.jpg,TRUE\n"
        "TEE-1,Tee,https://shop.example/p/t,https://cdn.shop.example/t.jpg,\n"
    )
    file_rows = catalog_service.parse_import_file(text.encode(), "csv")
    await catalog_service.import_products(pg, brand, file_rows, "csv", with_tags=False)
    products = await _products(fresh, brand)
    assert products["COAT-1"].tryon_bulky is True
    assert products["TEE-1"].tryon_bulky is None  # blank cell: absent


FEED_URL = "https://feeds.shop.example/catalog"


async def _feed_sync(pg, session_factory, brand, body: bytes):
    async def fetch(url: str) -> bytes:
        return body

    sync = await catalog_service.start_sync(pg, brand, "admin")
    return await catalog_service.run_sync(session_factory, brand.id, sync.id, fetch=fetch)


async def test_csv_feed_sync_reads_tryon_bulky(pg, fresh, session_factory, make_brand):
    brand = await make_brand(
        feed_url=FEED_URL, feed_format="csv", image_hosts=["cdn.shop.example"]
    )
    body = (
        "sku,name,url,image_url,in_stock,tryon_bulky\n"
        "COAT-1,Coat,https://shop.example/p/c,https://cdn.shop.example/c.jpg,true,yes\n"
        "TEE-1,Tee,https://shop.example/p/t,https://cdn.shop.example/t.jpg,true,false\n"
    ).encode()
    sync = await _feed_sync(pg, session_factory, brand, body)
    assert sync.status == "succeeded", sync.error
    products = await _products(fresh, brand)
    assert (products["COAT-1"].tryon_bulky, products["TEE-1"].tryon_bulky) == (
        True,
        False,
    )


async def test_json_feed_sync_reads_tryon_bulky(pg, fresh, session_factory, make_brand):
    import json

    brand = await make_brand(
        feed_url=FEED_URL, feed_format="json", image_hosts=["cdn.shop.example"]
    )
    body = json.dumps({"products": [product("COAT-1", tryon_bulky=True)]}).encode()
    sync = await _feed_sync(pg, session_factory, brand, body)
    assert sync.status == "succeeded", sync.error
    assert (await _products(fresh, brand))["COAT-1"].tryon_bulky is True


async def test_google_xml_feed_sync_reads_tryon_bulky(
    pg, fresh, session_factory, make_brand
):
    brand = await make_brand(
        feed_url=FEED_URL, feed_format="google_xml", image_hosts=["cdn.shop.example"]
    )
    body = b"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>
  <item>
    <g:id>COAT-1</g:id><title>Coat</title><link>https://shop.example/p/c</link>
    <g:image_link>https://cdn.shop.example/c.jpg</g:image_link>
    <g:availability>in_stock</g:availability><g:tryon_bulky>true</g:tryon_bulky>
  </item>
  <item>
    <g:id>TEE-1</g:id><title>Tee</title><link>https://shop.example/p/t</link>
    <g:image_link>https://cdn.shop.example/t.jpg</g:image_link>
    <g:availability>in_stock</g:availability><tryon_bulky>false</tryon_bulky>
  </item>
  <item>
    <g:id>DRESS-1</g:id><title>Dress</title><link>https://shop.example/p/d</link>
    <g:image_link>https://cdn.shop.example/d.jpg</g:image_link>
    <g:availability>in_stock</g:availability>
  </item>
</channel></rss>"""
    sync = await _feed_sync(pg, session_factory, brand, body)
    assert sync.status == "succeeded", sync.error
    products = await _products(fresh, brand)
    assert products["COAT-1"].tryon_bulky is True
    assert products["TEE-1"].tryon_bulky is False
    assert products["DRESS-1"].tryon_bulky is None
