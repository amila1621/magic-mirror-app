"""
Product sizes (size advice plan, S1-01): size variants keep every size, its
variant SKU and its stock in brand_product_sizes.

- feed_parser: Google g:size / g:size_system on merged and single items;
  ``collapse_variant_rows`` on CSV/JSON-shaped rows.
- Feed sync (XML, CSV): sizes stored, re-sync unchanged, a stock change or a
  dropped size updates them, a row without sizes keeps them.
- File import (CSV variant rows, JSON ``sizes``) and the server push.
- Bad size data leaves stored sizes alone and is reported by row number.
"""

import json
from typing import Any, Dict, List

import pytest
from sqlalchemy import select

from app.models.brand_product import BrandProduct
from app.models.brand_product_size import BrandProductSize
from app.services import catalog_service
from app.services.feed_parser import collapse_variant_rows, parse_google_xml

from .conftest import B2B, brand_key, rows
from .test_feed_sync import FEED_URL, fake_fetch, fixture_bytes

CDN = "https://cdn.shop.example"


def _xml(*items: str) -> bytes:
    return (
        '<rss xmlns:g="http://base.google.com/ns/1.0"><channel>'
        + "".join(items)
        + "</channel></rss>"
    ).encode()


def _item(sku: str, size: str = "", stock: str = "in_stock", group: str = "G", **extra) -> str:
    parts = [
        f"<g:id>{sku}</g:id>",
        f"<g:item_group_id>{group}</g:item_group_id>" if group else "",
        "<g:title>Straight jeans</g:title>",
        "<g:link>https://shop.example/p/jean</g:link>",
        f"<g:image_link>{CDN}/jean.jpg</g:image_link>",
        f"<g:availability>{stock}</g:availability>",
        f"<g:size>{size}</g:size>" if size else "",
    ]
    parts += [f"<g:{k}>{v}</g:{k}>" for k, v in extra.items()]
    return "<item>" + "".join(parts) + "</item>"


async def _sizes(fresh, brand, sku: str) -> List[tuple]:
    await fresh.rollback()
    [product] = await rows(fresh, BrandProduct, brand_id=brand.id, sku=sku)
    result = await fresh.execute(
        select(BrandProductSize)
        .where(BrandProductSize.product_id == product.id)
        .order_by(BrandProductSize.sort_order)
    )
    out = []
    for size in result.scalars():
        assert size.brand_id == brand.id
        out.append((size.variant_sku, size.size_label, size.size_system, size.in_stock))
    return out


# --- feed_parser ----------------------------------------------------------------


def test_google_sizes_are_kept_in_feed_order():
    parsed = parse_google_xml(fixture_bytes("feed.xml"))
    by_sku = {row["sku"]: row for row, _raw, _skus in parsed}

    assert by_sku["JEAN-1-30"]["sizes"] == [
        {"variant_sku": "JEAN-1-32", "size_label": "32", "size_system": None, "in_stock": False},
        {"variant_sku": "JEAN-1-30", "size_label": "30", "size_system": None, "in_stock": True},
    ]
    assert "sizes" not in by_sku["TEE-1"]
    for row in by_sku.values():
        assert not {"item_group_id", "size", "size_system"} & set(row)


def test_a_single_item_with_a_size_gets_one_size():
    feed = _xml(_item("SOLO-M", "M", group="", size_system="EU"))
    [(row, _raw, skus)] = parse_google_xml(feed)
    assert skus == ["SOLO-M"]
    assert row["sizes"] == [
        {"variant_sku": "SOLO-M", "size_label": "M", "size_system": "EU", "in_stock": True}
    ]


def test_csv_rows_merge_only_with_a_size():
    rows_in: List[Dict[str, Any]] = [
        {"sku": "A-S", "item_group_id": "A", "image_url": "x", "size": "S", "in_stock": "false"},
        {"sku": "A-M", "item_group_id": "A", "image_url": "x", "size": "M", "in_stock": "true"},
        {"sku": "B-1", "item_group_id": "B", "image_url": "y"},
        {"sku": "B-2", "item_group_id": "B", "image_url": "y"},
    ]
    merged = collapse_variant_rows(rows_in, require_size=True)

    assert [(r["sku"], first) for r, _c, _s, first in merged] == [
        ("A-M", 0),
        ("B-1", 2),
        ("B-2", 3),
    ]
    a_row, _chosen, a_skus, _first = merged[0]
    assert a_row["in_stock"] is True
    assert a_skus == ["A-S", "A-M"]
    assert [s["size_label"] for s in a_row["sizes"]] == ["S", "M"]
    assert a_row["sizes"][0]["in_stock"] is False
    assert all("sizes" not in r for r, _c, _s, _f in merged[1:])


# --- Feed sync ------------------------------------------------------------------


@pytest.fixture
def feed_brand(make_brand):
    async def factory(slug="acme", feed_format="google_xml"):
        return await make_brand(
            slug, feed_url=FEED_URL, feed_format=feed_format, image_hosts=["cdn.shop.example"]
        )

    return factory


async def _sync(pg, session_factory, brand, body: bytes):
    sync = await catalog_service.start_sync(pg, brand, "admin")
    return await catalog_service.run_sync(
        session_factory, brand.id, sync.id, fetch=fake_fetch(body)
    )


@pytest.mark.asyncio
async def test_xml_sync_stores_sizes_and_resync_is_unchanged(
    pg, fresh, session_factory, feed_brand
):
    brand = await feed_brand()
    first = await _sync(pg, session_factory, brand, fixture_bytes("feed.xml"))
    assert first.status == "succeeded", first.error
    assert await _sizes(fresh, brand, "JEAN-1-30") == [
        ("JEAN-1-32", "32", None, False),
        ("JEAN-1-30", "30", None, True),
    ]

    second = await _sync(pg, session_factory, brand, fixture_bytes("feed.xml"))
    assert (second.counts["updated"], second.counts["unchanged"]) == (0, 3)


@pytest.mark.asyncio
async def test_size_stock_change_and_dropped_size_update_the_product(
    pg, fresh, session_factory, feed_brand
):
    brand = await feed_brand()
    feed = _xml(_item("J-S", "S"), _item("J-M", "M"), _item("J-L", "L"))
    await _sync(pg, session_factory, brand, feed)
    assert [s[0] for s in await _sizes(fresh, brand, "J-L")] == ["J-S", "J-M", "J-L"]

    changed = _xml(_item("J-S", "S", stock="out_of_stock"), _item("J-L", "L"))
    sync = await _sync(pg, session_factory, brand, changed)
    assert sync.status == "succeeded", sync.error
    assert sync.counts["updated"] == 1
    assert await _sizes(fresh, brand, "J-L") == [
        ("J-S", "S", None, False),
        ("J-L", "L", None, True),
    ]


@pytest.mark.asyncio
async def test_a_feed_without_sizes_keeps_stored_sizes(pg, fresh, session_factory, feed_brand):
    brand = await feed_brand()
    await _sync(pg, session_factory, brand, _xml(_item("K-S", "S"), _item("K-M", "M")))
    # Same group, no g:size: merged as before, sizes not touched.
    await _sync(pg, session_factory, brand, _xml(_item("K-S"), _item("K-M")))
    assert [s[1] for s in await _sizes(fresh, brand, "K-M")] == ["S", "M"]


@pytest.mark.asyncio
async def test_csv_feed_variant_rows_become_one_product_with_sizes(
    pg, fresh, session_factory, feed_brand
):
    brand = await feed_brand(feed_format="csv")
    body = (
        "sku,name,url,image_url,in_stock,item_group_id,size,size_system\n"
        f"D-38,Dress,https://shop.example/p/d,{CDN}/d.jpg,true,D,38,EU\n"
        f"D-40,Dress,https://shop.example/p/d,{CDN}/d.jpg,false,D,40,eu\n"
        f"T-1,Tee,https://shop.example/p/t,{CDN}/t.jpg,true,,,\n"
    ).encode()
    sync = await _sync(pg, session_factory, brand, body)
    assert sync.status == "succeeded", sync.error
    assert sync.counts["added"] == 2

    assert await _sizes(fresh, brand, "D-38") == [
        ("D-38", "38", "EU", True),
        ("D-40", "40", "EU", False),
    ]
    assert await _sizes(fresh, brand, "T-1") == []
    await fresh.rollback()
    assert {p.sku for p in await rows(fresh, BrandProduct, brand_id=brand.id)} == {"D-38", "T-1"}


# --- File import ----------------------------------------------------------------


async def _import(admin, products, slug="acme"):
    response = await admin.post(
        f"/admin/brands/{slug}/catalog/import",
        files={"file": ("c.json", json.dumps(products).encode(), "application/json")},
        data={"with_tags": "false"},
    )
    assert response.status_code == 200, response.text
    return response.json()


def _row(sku: str, **fields: Any) -> Dict[str, Any]:
    values = {
        "sku": sku,
        "name": f"Product {sku}",
        "url": f"https://shop.example/p/{sku}",
        "image_url": f"{CDN}/{sku}.jpg",
    }
    values.update(fields)
    return values


@pytest.mark.asyncio
async def test_json_sizes_list_and_bad_sizes_leave_stored_sizes(pg, admin, fresh, make_brand):
    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    good = [{"variant_sku": "P-S", "size_label": "S"}, {"variant_sku": "P-M", "size_label": "M"}]
    await _import(admin, [_row("P", sizes=good)])
    assert await _sizes(fresh, brand, "P") == [("P-S", "S", None, True), ("P-M", "M", None, True)]

    bad = [{"variant_sku": "P-S", "size_label": "S"}, {"variant_sku": "P-S", "size_label": "M"}]
    out = await _import(admin, [_row("Q"), _row("P", sizes=bad)])
    assert "invalid size data" in out["error"] and "2" in out["error"]
    assert [s[0] for s in await _sizes(fresh, brand, "P")] == ["P-S", "P-M"]

    await _import(admin, [_row("P")])  # no size data: kept
    assert len(await _sizes(fresh, brand, "P")) == 2


@pytest.mark.asyncio
async def test_csv_import_reports_a_bad_variant_group_by_its_first_row(
    pg, admin, fresh, make_brand
):
    await make_brand("acme", image_hosts=["cdn.shop.example"])
    # BAD-M is chosen (same length, sorts before BAD-S) and has no name, so
    # the merged product is skipped and reported under the group's first row.
    text = (
        "sku,name,url,image_url,item_group_id,size\n"
        f"OK-1,Tee,https://shop.example/p/ok,{CDN}/ok.jpg,,\n"
        f"BAD-S,Bad,https://shop.example/p/b,{CDN}/b.jpg,B,S\n"
        f"BAD-M,,https://shop.example/p/b,{CDN}/b.jpg,B,M\n"
        f"OK-2,Top,https://shop.example/p/ok2,{CDN}/ok2.jpg,,\n"
        ",,,,,\n"
    )
    response = await admin.post(
        "/admin/brands/acme/catalog/import",
        files={"file": ("c.csv", text.encode(), "text/csv")},
        data={"with_tags": "false"},
    )
    assert response.status_code == 200, response.text
    out = response.json()
    assert out["counts"]["added"] == 2, out
    assert "rows with a missing or invalid sku" in out["error"].lower()
    assert ": 2, 5" in out["error"]  # file data rows, not merged positions


# --- Server push ------------------------------------------------------------------


@pytest.mark.asyncio
async def test_server_push_takes_sizes(pg, api, fresh, make_brand, make_key, monkeypatch):
    from app.services import b2b_tagging_service

    async def no_tagging(factory, brand_id):
        return None

    monkeypatch.setattr(b2b_tagging_service, "tag_in_background", no_tagging)
    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    key = await make_key(brand, "server")
    body = {
        "products": [
            {
                **_row("S-1"),
                "in_stock": True,
                "sizes": [
                    {"variant_sku": "S-1-36", "size_label": "36", "size_system": "eu"},
                    {"variant_sku": "S-1-38", "size_label": "38", "in_stock": False},
                ],
            }
        ]
    }
    response = await api.post(f"{B2B}/catalog/products", json=body, headers=brand_key(key.key))
    assert response.status_code == 200, response.text
    assert await _sizes(fresh, brand, "S-1") == [
        ("S-1-36", "36", "EU", True),
        ("S-1-38", "38", None, False),
    ]

    too_many = {
        "products": [
            {
                **body["products"][0],
                "sizes": [{"variant_sku": f"V{i}", "size_label": str(i)} for i in range(51)],
            }
        ]
    }
    response = await api.post(f"{B2B}/catalog/products", json=too_many, headers=brand_key(key.key))
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_deleting_a_product_deletes_its_sizes(pg, admin, fresh, make_brand):
    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    await _import(admin, [_row("P", sizes=[{"variant_sku": "P-S", "size_label": "S"}])])
    await fresh.rollback()
    [product] = await rows(fresh, BrandProduct, brand_id=brand.id, sku="P")
    await fresh.delete(product)
    await fresh.commit()
    assert await rows(fresh, BrandProductSize, brand_id=brand.id) == []
