"""
Catalog feed sync (B2B Implementation Plan, Phase 5, P5-01 / P5-06; section 8
"Phase 5 — Feeds").

- feed_fetch: https only, public addresses only (every redirect hop vetted
  again), size cap on decoded bytes, URL never in the reason or the logs.
- feed_parser: Google Shopping RSS and Atom, size variants collapsed, DTD /
  XXE / entity expansion refused.
- run_sync on real Postgres with the CSV, JSON and XML fixtures: idempotent
  re-sync, missing SKUs out of stock, a bad feed changes nothing, tag status
  reset on a content change.
- Routes: server key (202 + poll), admin (synchronous), portal, nightly cron.
"""

import gzip
import logging
import zlib
from pathlib import Path
from typing import Dict, List

import httpx
import pytest

from app.core.feed_fetch import FeedFetchFailed, fetch_feed
from app.services import catalog_service
from app.services.feed_parser import parse_google_xml

from .conftest import B2B, brand_key, error_code, rows

FIXTURES = Path(__file__).parent / "fixtures"
FEED_URL = "https://feeds.shop.example/catalog?token=SECRET-FEED-TOKEN"
PUBLIC_IP = "93.184.216.34"


def fixture_bytes(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def resolver_for(table: Dict[str, List[str]]):
    async def resolve(hostname: str):
        return table.get(hostname, [PUBLIC_IP])

    return resolve


# --- feed_fetch -----------------------------------------------------------------


def _streaming(handler):
    """Serve the handler's body as a network stream, as a real transport does
    (a Response built with content= has no raw stream left to read)."""

    def serve(request: httpx.Request) -> httpx.Response:
        response = handler(request)
        return httpx.Response(
            response.status_code,
            headers=response.headers,
            # The raw (still encoded) bytes; .content would be decoded.
            stream=httpx.ByteStream(b"".join(response.stream)),
        )

    return serve


async def _fetch(handler, url=FEED_URL, table=None, **kwargs) -> bytes:
    return await fetch_feed(
        url,
        resolver=resolver_for(table or {}),
        transport=httpx.MockTransport(_streaming(handler)),
        **kwargs,
    )


@pytest.mark.asyncio
async def test_fetch_ok_pins_address_and_keeps_host_header():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["host"] = request.url.host
        seen["host_header"] = request.headers["host"]
        return httpx.Response(200, content=b"sku,name\n")

    assert await _fetch(handler) == b"sku,name\n"
    assert seen == {"host": PUBLIC_IP, "host_header": "feeds.shop.example"}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "url,reason",
    [
        ("http://feeds.shop.example/feed.csv", "not_https"),
        ("https://user:pw@feeds.shop.example/feed.csv", "userinfo"),
        ("https://feeds.shop.example:8443/feed.csv", "port"),
        ("ftp://feeds.shop.example/feed.csv", "not_https"),
    ],
)
async def test_fetch_refuses_bad_urls_before_any_request(url, reason):
    def handler(request):  # pragma: no cover - must not be reached
        raise AssertionError("no request expected")

    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler, url=url)
    assert caught.value.reason == reason


@pytest.mark.asyncio
@pytest.mark.parametrize("address", ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1"])
async def test_fetch_refuses_private_addresses(address):
    def handler(request):  # pragma: no cover
        raise AssertionError("no request expected")

    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler, table={"feeds.shop.example": [address]})
    assert caught.value.reason == "non_public_address"


@pytest.mark.asyncio
async def test_fetch_follows_a_redirect_and_vets_the_new_host():
    calls = []

    def handler(request):
        calls.append(request.headers["host"])
        if request.headers["host"] == "feeds.shop.example":
            return httpx.Response(302, headers={"location": "https://cdn.feeds.example/f.xml"})
        return httpx.Response(200, content=b"<rss/>")

    assert await _fetch(handler) == b"<rss/>"
    assert calls == ["feeds.shop.example", "cdn.feeds.example"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "location,table,reason",
    [
        (
            "https://internal.example/f.xml",
            {"internal.example": ["10.1.2.3"]},
            "non_public_address",
        ),
        ("http://cdn.feeds.example/f.xml", {}, "not_https"),
    ],
)
async def test_fetch_refuses_a_redirect_to_a_private_or_http_target(location, table, reason):
    def handler(request):
        if request.headers["host"] == "feeds.shop.example":
            return httpx.Response(301, headers={"location": location})
        raise AssertionError("the redirect target must not be requested")

    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler, table=table)
    assert caught.value.reason == reason


@pytest.mark.asyncio
async def test_fetch_stops_after_max_redirects():
    def handler(request):
        return httpx.Response(302, headers={"location": "/again"})

    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler)
    assert caught.value.reason == "too_many_redirects"


@pytest.mark.asyncio
async def test_fetch_caps_decoded_size_so_a_gzip_bomb_fails():
    bomb = gzip.compress(b"a" * 200_000)
    assert len(bomb) < 1000

    def handler(request):
        return httpx.Response(200, content=bomb, headers={"content-encoding": "gzip"})

    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler, max_bytes=100_000)
    assert caught.value.reason == "too_large"


@pytest.mark.asyncio
async def test_fetch_decodes_gzip_and_deflate():
    feed = b"sku,name\n" * 1000

    def gzipped(request):
        return httpx.Response(
            200, content=gzip.compress(feed), headers={"content-encoding": "gzip"}
        )

    def deflated(request):
        return httpx.Response(
            200, content=zlib.compress(feed), headers={"content-encoding": "deflate"}
        )

    assert await _fetch(gzipped) == feed
    assert await _fetch(deflated) == feed


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "encoding,body,reason",
    [
        ("gzip, gzip", gzip.compress(gzip.compress(b"x")), "content_encoding"),
        ("br", b"x", "content_encoding"),
        ("gzip", gzip.compress(b"sku,name\n" * 100)[:-12], "truncated"),
        ("gzip", b"not gzip at all", "bad_encoding"),
        ("gzip", gzip.compress(b"a") + b"\0" * 100_000, "trailing_data"),
        ("gzip", gzip.compress(b"a") + gzip.compress(b"b"), "trailing_data"),
        ("identity", b"a" * 200_001, "too_large"),
    ],
    ids=["stacked", "brotli", "truncated", "not-gzip", "junk-after-end", "two-members", "raw-cap"],
)
async def test_fetch_refuses_stacked_unknown_or_broken_encodings(encoding, body, reason):
    def handler(request):
        return httpx.Response(200, content=body, headers={"content-encoding": encoding})

    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler, max_bytes=200_000)
    assert caught.value.reason == reason


@pytest.mark.asyncio
async def test_fetch_http_error_and_url_never_logged(caplog):
    def handler(request):
        return httpx.Response(404)

    caplog.set_level(logging.DEBUG)
    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler)
    assert caught.value.reason == "http_404"
    assert "SECRET-FEED-TOKEN" not in caplog.text
    assert "feeds.shop.example" not in caplog.text


@pytest.mark.asyncio
async def test_fetch_transport_error_keeps_only_the_class_name(caplog):
    def handler(request):
        raise httpx.ConnectError(f"cannot reach {request.url}")

    caplog.set_level(logging.DEBUG)
    with pytest.raises(FeedFetchFailed) as caught:
        await _fetch(handler)
    assert caught.value.reason == "ConnectError"
    assert "SECRET-FEED-TOKEN" not in caplog.text


# --- feed_parser ----------------------------------------------------------------


def test_google_rss_maps_fields_and_collapses_sizes():
    parsed = parse_google_xml(fixture_bytes("feed.xml"))
    by_sku = {row["sku"]: (row, skus) for row, _raw, skus in parsed}
    assert list(by_sku) == ["TEE-1", "JEAN-1-30", "COAT-1"]

    tee, _ = by_sku["TEE-1"]
    assert tee == {
        "sku": "TEE-1",
        "name": "Organic tee",
        "url": "https://shop.example/p/tee-1",
        "image_url": "https://cdn.shop.example/tee-1.jpg",
        "image_urls": [
            "https://cdn.shop.example/tee-1.jpg",
            "https://cdn.shop.example/tee-1-back.jpg",
        ],
        "price": "29.90",
        "currency": "EUR",
        "in_stock": True,
        "description": "Soft cotton tee",
    }
    jeans, skus = by_sku["JEAN-1-30"]
    assert sorted(skus) == ["JEAN-1-30", "JEAN-1-32"]
    assert jeans["in_stock"] is True  # one size in stock
    assert by_sku["COAT-1"][0]["in_stock"] is False


def test_colours_of_one_group_stay_separate_products():
    feed = b"""<rss xmlns:g="http://base.google.com/ns/1.0"><channel>
      <item><g:id>D-RED-S</g:id><g:item_group_id>D</g:item_group_id>
        <g:image_link>https://cdn.x/red.jpg</g:image_link></item>
      <item><g:id>D-RED-M</g:id><g:item_group_id>D</g:item_group_id>
        <g:image_link>https://cdn.x/red.jpg</g:image_link></item>
      <item><g:id>D-BLUE-S</g:id><g:item_group_id>D</g:item_group_id>
        <g:image_link>https://cdn.x/blue.jpg</g:image_link></item>
    </channel></rss>"""
    assert [row["sku"] for row, _r, _s in parse_google_xml(feed)] == ["D-RED-M", "D-BLUE-S"]


def test_smallest_id_sorts_numerically_by_length_first():
    feed = b"""<rss xmlns:g="http://base.google.com/ns/1.0"><channel>
      <item><g:id>100</g:id><g:item_group_id>G</g:item_group_id>
        <g:image_link>https://cdn.x/a.jpg</g:image_link></item>
      <item><g:id>99</g:id><g:item_group_id>G</g:item_group_id>
        <g:image_link>https://cdn.x/a.jpg</g:image_link></item>
    </channel></rss>"""
    assert [row["sku"] for row, _r, _s in parse_google_xml(feed)] == ["99"]


def test_google_atom_feed_with_link_href():
    feed = b"""<feed xmlns="http://www.w3.org/2005/Atom" xmlns:g="http://base.google.com/ns/1.0">
      <title>Shop</title>
      <entry>
        <g:id>A-1</g:id><title>Atom tee</title>
        <link href="https://shop.example/p/a-1"/>
        <g:image_link>https://cdn.shop.example/a-1.jpg</g:image_link>
        <g:price>10 USD</g:price><g:availability>out of stock</g:availability>
      </entry>
    </feed>"""
    (row, _raw, _skus), = parse_google_xml(feed)
    assert row["url"] == "https://shop.example/p/a-1"
    assert row["name"] == "Atom tee"
    assert (row["price"], row["currency"], row["in_stock"]) == ("10", "USD", False)


@pytest.mark.parametrize(
    "feed",
    [
        # XXE: external entity
        b"""<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]>
        <rss><channel><item><title>&x;</title></item></channel></rss>""",
        # billion laughs
        b"""<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]>
        <rss><channel><item><title>&b;</title></item></channel></rss>""",
        b"not xml at all",
        b"<rss><channel></channel></rss>",
    ],
)
def test_bad_xml_is_refused(feed):
    with pytest.raises(Exception) as caught:
        parse_google_xml(feed)
    assert getattr(caught.value, "code", None) == "validation_error"
    assert "passwd" not in str(getattr(caught.value, "message", ""))


# --- run_sync on Postgres ---------------------------------------------------------


def fake_fetch(body: bytes):
    async def fetch(url: str) -> bytes:
        assert url == FEED_URL
        return body

    return fetch


@pytest.fixture
def feed_brand(make_brand):
    async def factory(slug="acme", feed_format="csv", **fields):
        return await make_brand(
            slug,
            feed_url=FEED_URL,
            feed_format=feed_format,
            image_hosts=["cdn.shop.example"],
            **fields,
        )

    return factory


async def _sync(pg, session_factory, brand, body: bytes, trigger="admin"):
    sync = await catalog_service.start_sync(pg, brand, trigger)
    return await catalog_service.run_sync(
        session_factory, brand.id, sync.id, fetch=fake_fetch(body)
    )


async def _products(fresh, brand) -> Dict[str, object]:
    from app.models.brand_product import BrandProduct

    await fresh.rollback()
    return {p.sku: p for p in await rows(fresh, BrandProduct, brand_id=brand.id)}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "fmt,name,skus",
    [
        ("csv", "feed.csv", {"TEE-1", "JEAN-1", "COAT-1"}),
        ("json", "feed.json", {"TEE-1", "JEAN-1", "COAT-1"}),
        ("google_xml", "feed.xml", {"TEE-1", "JEAN-1-30", "COAT-1"}),
    ],
)
async def test_sync_imports_each_format_and_resync_is_idempotent(
    pg, fresh, session_factory, feed_brand, fmt, name, skus
):
    brand = await feed_brand(feed_format=fmt)
    first = await _sync(pg, session_factory, brand, fixture_bytes(name))
    assert first.status == "succeeded", first.error
    assert first.trigger == "admin"
    assert first.counts["added"] == 3
    assert first.counts["out_of_stock"] == 1
    assert first.counts["tag_pending"] == 3

    products = await _products(fresh, brand)
    assert set(products) == skus
    assert products["COAT-1"].in_stock is False
    assert all(p.tag_status == "pending" for p in products.values())
    assert all(p.last_sync_id == first.id for p in products.values())

    second = await _sync(pg, session_factory, brand, fixture_bytes(name))
    assert second.status == "succeeded"
    assert (second.counts["added"], second.counts["updated"], second.counts["unchanged"]) == (
        0,
        0,
        3,
    )
    assert second.counts["missing"] == 0


@pytest.mark.asyncio
async def test_sync_marks_missing_skus_out_of_stock_only(
    pg, fresh, session_factory, feed_brand, make_product
):
    brand = await feed_brand()
    other = await feed_brand("other")
    await make_product(brand, "OLD-1", in_stock=True)
    await make_product(brand, "OLD-2", in_stock=False)
    await make_product(other, "OLD-1", in_stock=True)

    sync = await _sync(pg, session_factory, brand, fixture_bytes("feed.csv"))
    assert sync.status == "succeeded"
    assert sync.counts["missing"] == 1
    assert sync.counts["out_of_stock"] == 2  # COAT-1 from the feed + OLD-1

    products = await _products(fresh, brand)
    assert products["OLD-1"].in_stock is False
    assert products["OLD-1"].last_sync_id == sync.id
    assert (await _products(fresh, other))["OLD-1"].in_stock is True  # other brand untouched


@pytest.mark.asyncio
async def test_invalid_feed_row_does_not_sweep_its_existing_product(
    pg, fresh, session_factory, feed_brand, make_product
):
    brand = await feed_brand()
    await make_product(brand, "KEEP-1", in_stock=True)
    body = fixture_bytes("feed.csv") + b"KEEP-1,Broken row,not-a-url,also-bad,,,,\n"

    sync = await _sync(pg, session_factory, brand, body)
    assert sync.status == "succeeded"
    assert "4" in sync.error  # row number only
    assert (await _products(fresh, brand))["KEEP-1"].in_stock is True


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body,expected",
    [
        (b"", "The feed is empty"),
        (b"sku,name\n,\n", "no valid product rows"),
        (b"\xff\xfe\x00bad", "not UTF-8"),
    ],
)
async def test_bad_feed_fails_and_changes_nothing(
    pg, fresh, session_factory, feed_brand, make_product, body, expected
):
    brand = await feed_brand()
    await make_product(brand, "OLD-1", in_stock=True)

    sync = await _sync(pg, session_factory, brand, body)
    assert sync.status == "failed"
    assert expected in sync.error
    assert sync.finished_at is not None
    assert (await _products(fresh, brand))["OLD-1"].in_stock is True


@pytest.mark.asyncio
async def test_fetch_failure_is_stored_without_the_url(
    pg, session_factory, feed_brand, caplog
):
    brand = await feed_brand()
    sync = await catalog_service.start_sync(pg, brand, "admin")

    async def failing(url):
        raise FeedFetchFailed("http_403")

    caplog.set_level(logging.DEBUG)
    result = await catalog_service.run_sync(session_factory, brand.id, sync.id, fetch=failing)
    assert result.status == "failed"
    assert result.error == "The feed could not be downloaded (http_403)"
    assert "SECRET-FEED-TOKEN" not in caplog.text


@pytest.mark.asyncio
async def test_unexpected_error_keeps_only_the_class_name(
    pg, session_factory, feed_brand, caplog
):
    brand = await feed_brand()
    sync = await catalog_service.start_sync(pg, brand, "admin")

    async def broken(url):
        raise RuntimeError(f"boom {url}")

    caplog.set_level(logging.DEBUG)
    result = await catalog_service.run_sync(session_factory, brand.id, sync.id, fetch=broken)
    assert result.status == "failed"
    assert result.error == "The sync failed with an internal error"
    assert "SECRET-FEED-TOKEN" not in caplog.text
    assert "RuntimeError" in caplog.text


@pytest.mark.asyncio
async def test_changed_content_sends_ai_tags_back_to_pending_but_keeps_manual(
    pg, fresh, session_factory, feed_brand, make_product
):
    brand = await feed_brand()
    await _sync(pg, session_factory, brand, fixture_bytes("feed.csv"))
    from app.models.brand_product import BrandProduct
    from sqlalchemy import update

    await pg.execute(
        update(BrandProduct)
        .where(BrandProduct.brand_id == brand.id, BrandProduct.sku == "TEE-1")
        .values(tag_status="tagged")
    )
    await pg.execute(
        update(BrandProduct)
        .where(BrandProduct.brand_id == brand.id, BrandProduct.sku == "JEAN-1")
        .values(tag_status="manual")
    )
    await pg.execute(
        update(BrandProduct)
        .where(BrandProduct.brand_id == brand.id, BrandProduct.sku == "COAT-1")
        .values(tag_status="tagged")
    )
    await pg.commit()

    changed = (
        fixture_bytes("feed.csv")
        .replace(b"Organic tee", b"Organic tee v2")
        .replace(b"Straight jeans", b"Straight jeans v2")
    )
    sync = await _sync(pg, session_factory, brand, changed)
    assert sync.counts["updated"] == 2

    products = await _products(fresh, brand)
    assert products["TEE-1"].tag_status == "pending"  # AI tags are stale
    assert products["JEAN-1"].tag_status == "manual"  # brand's own tags kept
    assert products["COAT-1"].tag_status == "tagged"  # unchanged content


@pytest.mark.asyncio
async def test_start_sync_needs_a_feed(pg, make_brand):
    brand = await make_brand()
    with pytest.raises(Exception) as caught:
        await catalog_service.start_sync(pg, brand, "admin")
    assert (caught.value.status_code, caught.value.code) == (412, "feed_not_configured")


@pytest.mark.asyncio
async def test_running_sync_blocks_a_second_sync_and_an_import(pg, feed_brand):
    brand = await feed_brand()
    await catalog_service.start_sync(pg, brand, "server_api")

    with pytest.raises(Exception) as caught:
        await catalog_service.start_sync(pg, brand, "admin")
    assert caught.value.code == "sync_running"
    await pg.rollback()
    await pg.refresh(brand)  # the rollback expired it

    with pytest.raises(Exception) as caught:
        await catalog_service.import_products(
            pg, brand, [{"sku": "X", "name": "X", "url": "https://s.example/x",
                         "image_url": "https://s.example/x.jpg"}], "json", False
        )
    assert caught.value.code == "sync_running"


@pytest.mark.asyncio
async def test_a_stale_running_sync_does_not_block(pg, feed_brand):
    from datetime import datetime, timedelta, timezone

    from app.models.brand_catalog_sync import BrandCatalogSync

    brand = await feed_brand()
    pg.add(
        BrandCatalogSync(
            brand_id=brand.id,
            trigger="cron",
            status="running",
            started_at=datetime.now(timezone.utc) - timedelta(hours=2),
        )
    )
    await pg.commit()
    sync = await catalog_service.start_sync(pg, brand, "admin")
    assert sync.status == "running"


# --- Routes ----------------------------------------------------------------------


@pytest.fixture
def patch_fetch(monkeypatch):
    def apply(body: bytes):
        monkeypatch.setattr(catalog_service, "fetch_feed", fake_fetch(body))

    return apply


@pytest.mark.asyncio
async def test_server_sync_returns_202_then_status(api, feed_brand, make_key, patch_fetch):
    brand = await feed_brand()
    key = await make_key(brand, "server")
    patch_fetch(fixture_bytes("feed.csv"))

    started = await api.post(f"{B2B}/catalog/sync", json={}, headers=brand_key(key.key))
    assert started.status_code == 202, started.text
    body = started.json()
    assert body["status"] == "running"

    # ASGITransport runs the background task before the call returns.
    status = await api.get(
        f"{B2B}/catalog/sync/{body['sync_id']}", headers=brand_key(key.key)
    )
    assert status.status_code == 200
    out = status.json()
    assert out["status"] == "succeeded"
    assert out["counts"]["added"] == 3
    assert "trigger" not in out
    assert "SECRET" not in status.text


@pytest.mark.asyncio
async def test_server_sync_without_body_and_without_feed(api, make_brand, make_key):
    brand = await make_brand()
    key = await make_key(brand, "server")
    response = await api.post(f"{B2B}/catalog/sync", headers=brand_key(key.key))
    assert response.status_code == 412
    assert error_code(response) == "feed_not_configured"


@pytest.mark.asyncio
async def test_server_sync_status_of_another_brand_is_404(
    api, pg, session_factory, feed_brand, make_key
):
    mine = await feed_brand()
    theirs = await feed_brand("theirs")
    key = await make_key(mine, "server")
    sync = await _sync(pg, session_factory, theirs, fixture_bytes("feed.csv"))

    response = await api.get(f"{B2B}/catalog/sync/{sync.id}", headers=brand_key(key.key))
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_server_sync_refuses_a_widget_key(api, feed_brand, make_key):
    brand = await feed_brand()
    key = await make_key(brand, "widget")
    response = await api.post(f"{B2B}/catalog/sync", json={}, headers=brand_key(key.key))
    assert response.status_code in (401, 403)


@pytest.mark.asyncio
async def test_admin_sync_is_synchronous(admin, feed_brand, patch_fetch):
    await feed_brand(feed_format="google_xml")
    patch_fetch(fixture_bytes("feed.xml"))

    response = await admin.post("/admin/brands/acme/catalog/sync")
    assert response.status_code == 200, response.text
    out = response.json()
    assert (out["status"], out["trigger"]) == ("succeeded", "admin")
    assert out["counts"]["added"] == 3


@pytest.mark.asyncio
async def test_admin_sync_requires_the_admin_key(admin, feed_brand):
    await feed_brand()
    response = await admin.post(
        "/admin/brands/acme/catalog/sync", headers={"X-Admin-Key": "wrong"}
    )
    assert response.status_code in (401, 403)


@pytest.mark.asyncio
async def test_nightly_sync_runs_every_active_brand_and_survives_a_failure(
    admin, feed_brand, make_brand, monkeypatch
):
    await feed_brand("good")
    await feed_brand("broken", feed_format="json")
    await feed_brand("paused", status="paused")
    await make_brand("nofeed")

    async def fetch(url):
        return fixture_bytes("feed.csv")

    monkeypatch.setattr(catalog_service, "fetch_feed", fetch)
    response = await admin.post("/admin/b2b/cron/nightly-sync")
    assert response.status_code == 200, response.text
    by_slug = {b["slug"]: b for b in response.json()["brands"]}
    assert set(by_slug) == {"good", "broken"}
    assert by_slug["good"]["status"] == "succeeded"
    assert by_slug["good"]["counts"]["added"] == 3
    assert by_slug["broken"]["status"] == "failed"  # CSV body for a JSON feed


@pytest.mark.asyncio
async def test_nightly_sync_reports_a_busy_brand_and_syncs_the_rest(
    admin, pg, feed_brand, monkeypatch
):
    from datetime import datetime, timedelta, timezone

    from app.models.brand_catalog_sync import BrandCatalogSync

    await feed_brand("first")
    busy = await feed_brand("busy")
    await feed_brand("last")
    pg.add(
        BrandCatalogSync(
            brand_id=busy.id,
            trigger="server_api",
            status="running",
            started_at=datetime.now(timezone.utc) - timedelta(minutes=1),
        )
    )
    await pg.commit()

    async def fetch(url):
        return fixture_bytes("feed.csv")

    monkeypatch.setattr(catalog_service, "fetch_feed", fetch)
    response = await admin.post("/admin/b2b/cron/nightly-sync")
    assert response.status_code == 200, response.text
    statuses = [(b["slug"], b["status"]) for b in response.json()["brands"]]
    assert statuses == [("first", "succeeded"), ("busy", "sync_running"), ("last", "succeeded")]


@pytest.mark.asyncio
async def test_nightly_sync_skips_brands_when_the_budget_is_used(
    admin, feed_brand, monkeypatch
):
    from admin_api.routes import b2b_cron

    await feed_brand("only")
    monkeypatch.setattr(b2b_cron, "NIGHTLY_SYNC_BUDGET", 10.0)  # below the minimum slot
    response = await admin.post("/admin/b2b/cron/nightly-sync")
    assert response.json()["brands"] == [
        {"slug": "only", "status": "skipped", "sync_id": None, "counts": None}
    ]


@pytest.mark.asyncio
async def test_nightly_sync_requires_the_admin_key(admin):
    response = await admin.post(
        "/admin/b2b/cron/nightly-sync", headers={"X-Admin-Key": "wrong"}
    )
    assert response.status_code in (401, 403)


@pytest.mark.asyncio
async def test_portal_admin_can_sync_and_viewer_cannot(
    api, pg, feed_brand, patch_fetch, monkeypatch
):
    from passlib.context import CryptContext

    from app.models.brand_user import BrandUser
    from app.services import b2b_portal_service

    portal = f"{B2B}/portal"
    brand = await feed_brand()
    hasher = CryptContext(schemes=["bcrypt"], bcrypt__rounds=4)
    monkeypatch.setattr(b2b_portal_service, "pwd_context", hasher)
    tokens = {}
    for role in ("admin", "viewer"):
        user = BrandUser(
            brand_id=brand.id,
            email=f"{role}@acme.example",
            role=role,
            status="active",
            password_hash=hasher.hash("correct horse battery staple"),
        )
        pg.add(user)
        await pg.commit()
        login = await api.post(
            f"{portal}/auth/login",
            json={"email": user.email, "password": "correct horse battery staple"},
        )
        assert login.status_code == 200, login.text
        tokens[role] = {"Authorization": f"Bearer {login.json()['access_token']}"}

    patch_fetch(fixture_bytes("feed.csv"))
    denied = await api.post(f"{portal}/catalog/sync", headers=tokens["viewer"])
    assert denied.status_code == 403

    started = await api.post(f"{portal}/catalog/sync", headers=tokens["admin"])
    assert started.status_code == 202, started.text
    status = await api.get(
        f"{portal}/catalog/sync/{started.json()['sync_id']}", headers=tokens["viewer"]
    )
    assert status.status_code == 200
    assert status.json()["status"] == "succeeded"
    assert status.json()["trigger"] == "admin"
