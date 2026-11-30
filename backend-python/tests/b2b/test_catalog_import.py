"""
Manual catalog import (B2B Implementation Plan, task P2-06: re-import is
idempotent; tags supplied in the file set tag_status=manual).

POST /admin/brands/{slug}/catalog/import with JSON and CSV fixtures, plus the
service directly where the HTTP layer adds nothing.
"""

import json
from decimal import Decimal

import pytest

from .conftest import count_rows, error_code, rows

pytestmark = pytest.mark.asyncio

JSON_PRODUCTS = [
    {
        "sku": "TEE-1",
        "name": "Organic tee",
        "url": "https://shop.example/p/tee-1",
        "image_url": "https://cdn.shop.example/tee-1.jpg",
        "price": 29.9,
        "currency": "eur",
        "description": "Soft cotton tee",
        "category": "Tops",
        "sub_type": "Tee",
        "main_colour": "Navy Blue",
        "colour_families": ["navy", "white"],
        "pattern": "plain",
        "formality": 2,
        "seasons": ["summer", "spring"],
        "material": "polyester",
        "audience": "Ladies",
        "fit": "relaxed",
        "occasions": ["everyday"],
        "style_tags": ["Minimal", "basics"],
    },
    {
        "sku": "SNK-1",
        "name": "Court sneaker",
        "url": "https://shop.example/p/snk-1",
        "image_url": "https://cdn.shop.example/snk-1.jpg",
        "in_stock": False,
        "sub_type": "Sneakers",
        "collection": "FW25",
    },
    {
        "sku": "JEAN-1",
        "name": "Straight jeans",
        "url": "https://shop.example/p/jean-1",
        "image_url": "https://cdn.shop.example/jean-1.jpg",
    },
]

CSV_TEXT = (
    "sku,name,url,image_url,price,currency,in_stock,description,"
    "category,sub_type,colour_families,seasons,collection,fabric,audience\n"
    "DR-1,Linen dress,https://shop.example/p/dr-1,https://cdn.shop.example/dr-1.jpg,"
    "89.00,EUR,true,Summer linen,Dresses,,black|white,,SS26,linen,women\n"
    "SK-1,Pleated skirt,https://shop.example/p/sk-1,https://cdn.shop.example/sk-1.jpg,"
    ",,false,,,midi skirt,,,,,\n"
)


def _json_file(products, name="catalog.json"):
    return {"file": (name, json.dumps(products).encode(), "application/json")}


def _csv_file(text, name="catalog.csv"):
    return {"file": (name, text.encode("utf-8-sig"), "text/csv")}


async def _import(admin, files, slug="acme", with_tags=True, status=200):
    response = await admin.post(
        f"/admin/brands/{slug}/catalog/import",
        files=files,
        data={"with_tags": "true" if with_tags else "false"},
    )
    assert response.status_code == status, response.text
    return response.json()


async def _product(fresh, brand, sku):
    [product] = await rows(fresh, _model(), brand_id=brand.id, sku=sku)
    return product


def _model():
    from app.models.brand_product import BrandProduct

    return BrandProduct


# --- JSON and CSV ---------------------------------------------------------------


async def test_json_import_adds_products_and_records_a_sync(
    pg, admin, fresh, make_brand
):
    from app.models.brand_catalog_sync import BrandCatalogSync

    brand = await make_brand("acme")

    body = await _import(admin, _json_file(JSON_PRODUCTS))

    assert body["trigger"] == "manual_import"
    assert body["status"] == "succeeded"
    assert body["finished_at"] is not None
    assert body["error"] is None
    counts = body["counts"]
    assert (counts["added"], counts["updated"], counts["unchanged"]) == (3, 0, 0)
    assert counts["out_of_stock"] == 1
    assert counts["tagged"] == 2  # TEE-1 and SNK-1 carry tags
    assert counts["tag_pending"] == 1  # JEAN-1 has none
    [sync] = await rows(fresh, BrandCatalogSync, brand_id=brand.id)
    assert sync.id == body["sync_id"]
    assert sync.counts["skipped"] == 0

    tee = await _product(fresh, brand, "TEE-1")
    assert tee.price == Decimal("29.90")
    assert tee.currency == "EUR"
    assert tee.in_stock is True
    assert tee.tag_status == "manual"
    assert tee.last_sync_id == sync.id and tee.synced_at is not None
    assert tee.raw == JSON_PRODUCTS[0]
    jeans = await _product(fresh, brand, "JEAN-1")
    assert jeans.tag_status == "pending"
    assert jeans.category is None


async def test_csv_import_with_bom_and_pipe_lists(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")

    body = await _import(admin, _csv_file(CSV_TEXT))

    assert body["counts"]["added"] == 2
    assert body["counts"]["out_of_stock"] == 1
    dress = await _product(fresh, brand, "DR-1")
    assert dress.category == "dress"
    assert dress.colour_families == ["black", "white"]
    assert dress.collection == "SS26"
    assert dress.seasons == ["spring", "summer"]
    assert dress.fabric == "linen"
    assert dress.audience == "women"
    assert dress.tryon_category == "one-pieces"
    assert dress.price == Decimal("89.00")
    assert dress.tag_status == "manual"
    assert dress.raw["sku"] == "DR-1"
    skirt = await _product(fresh, brand, "SK-1")
    assert skirt.in_stock is False
    assert skirt.price is None and skirt.description is None
    assert (skirt.category, skirt.sub_type) == ("bottom", "midi_skirt")
    assert skirt.tryon_category == "bottoms"


@pytest.mark.parametrize(
    "files",
    [
        lambda: _json_file(JSON_PRODUCTS),
        lambda: _csv_file(CSV_TEXT),
    ],
    ids=["json", "csv"],
)
async def test_reimport_is_idempotent(pg, admin, fresh, make_brand, files):
    brand = await make_brand("acme")
    first = await _import(admin, files())

    second = await _import(admin, files())

    n = first["counts"]["added"]
    assert n > 0
    assert second["counts"]["added"] == 0
    assert second["counts"]["updated"] == 0
    assert second["counts"]["unchanged"] == n
    assert await count_rows(fresh, "brand_products", brand.id) == n
    assert second["sync_id"] != first["sync_id"]


async def test_changed_row_is_updated_and_products_not_in_file_are_untouched(
    pg, admin, fresh, make_brand, make_product
):
    brand = await make_brand("acme")
    await make_product(brand, "OLD-1", in_stock=True, category="bag")
    await _import(admin, _json_file(JSON_PRODUCTS))
    changed = [dict(JSON_PRODUCTS[2], price=10)] + JSON_PRODUCTS[:2]

    body = await _import(admin, _json_file(changed))

    assert (body["counts"]["updated"], body["counts"]["unchanged"]) == (1, 2)
    old = await _product(fresh, brand, "OLD-1")
    assert (old.in_stock, old.category, old.last_sync_id) == (True, "bag", None)


async def test_import_without_tags_keeps_existing_tags(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")
    await _import(admin, _json_file(JSON_PRODUCTS))
    renamed = [dict(JSON_PRODUCTS[0], name="Organic tee v2", category="Shoes")]

    body = await _import(admin, _json_file(renamed), with_tags=False)

    assert body["counts"]["updated"] == 1
    tee = await _product(fresh, brand, "TEE-1")
    assert tee.name == "Organic tee v2"
    assert (tee.category, tee.tag_status) == ("top", "manual")


async def test_new_products_without_tags_flag_are_pending(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")

    await _import(admin, _json_file(JSON_PRODUCTS), with_tags=False)

    tee = await _product(fresh, brand, "TEE-1")
    assert tee.tag_status == "pending"
    assert tee.category is None and tee.audience is None


# --- Normalisation and derivations ---------------------------------------------


async def test_shop_words_are_normalised(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")

    await _import(admin, _json_file(JSON_PRODUCTS))

    tee = await _product(fresh, brand, "TEE-1")
    assert (tee.category, tee.sub_type) == ("top", "t_shirt")
    assert tee.main_colour == "navy"
    assert tee.pattern == "solid"
    assert tee.fabric == "synthetic"  # "polyester" under the "material" key
    assert tee.audience == "women"  # "Ladies"
    assert tee.style_tags == ["minimal", "basics"]
    assert tee.tryon_category == "tops"
    sneaker = await _product(fresh, brand, "SNK-1")
    assert (sneaker.category, sneaker.sub_type) == ("shoes", "trainers")
    assert sneaker.collection == "AW25"  # "FW25"


async def test_collection_fills_empty_seasons_only(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")

    await _import(admin, _json_file(JSON_PRODUCTS))

    sneaker = await _product(fresh, brand, "SNK-1")
    assert sneaker.seasons == ["autumn", "winter"]
    tee = await _product(fresh, brand, "TEE-1")
    assert tee.seasons == ["summer", "spring"]  # supplied seasons win


async def test_sub_type_gives_category_and_tryon(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")
    product = dict(JSON_PRODUCTS[2], sub_type="Jeans")

    await _import(admin, _json_file([product]))

    jeans = await _product(fresh, brand, "JEAN-1")
    assert (jeans.category, jeans.sub_type) == ("bottom", "jeans")
    assert jeans.tryon_category == "bottoms"
    assert jeans.tag_status == "manual"


async def test_supplied_tryon_category_is_kept(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")
    product = dict(JSON_PRODUCTS[2], category="dress", tryon_category="one_piece")

    await _import(admin, _json_file([product]))

    assert (await _product(fresh, brand, "JEAN-1")).tryon_category == "one-pieces"


async def test_invalid_tag_drops_only_that_field_and_leaves_row_pending(
    pg, admin, fresh, make_brand
):
    brand = await make_brand("acme")
    product = dict(
        JSON_PRODUCTS[2], category="Bottoms", pattern="zebra-ish swirl", fit="slim"
    )

    body = await _import(admin, _json_file([product]))

    jeans = await _product(fresh, brand, "JEAN-1")
    assert jeans.pattern is None
    assert (jeans.category, jeans.fit) == ("bottom", "slim")
    assert jeans.tag_status == "pending"
    assert body["counts"]["tag_pending"] == 1 and body["counts"]["tagged"] == 0
    assert body["error"] == "Rows with an unrecognised tag value, left pending: 1"
    assert "zebra" not in json.dumps(body)


async def test_sub_type_from_another_category_is_invalid(pg, admin, fresh, make_brand):
    brand = await make_brand("acme")
    product = dict(JSON_PRODUCTS[2], category="dress", sub_type="jeans")

    await _import(admin, _json_file([product]))

    jeans = await _product(fresh, brand, "JEAN-1")
    assert (jeans.category, jeans.sub_type) == ("dress", None)
    assert jeans.tag_status == "pending"


# --- Skipped rows ---------------------------------------------------------------


async def test_rows_missing_a_required_field_are_skipped_by_number(
    pg, admin, fresh, make_brand
):
    from app.models.brand_catalog_sync import BrandCatalogSync

    brand = await make_brand("acme")
    no_sku = {k: v for k, v in JSON_PRODUCTS[0].items() if k != "sku"}
    bad_url = dict(JSON_PRODUCTS[1], sku="SECRET-SKU-9", url="javascript:alert(1)")
    duplicate = dict(JSON_PRODUCTS[2], name="Other name")
    products = [no_sku, JSON_PRODUCTS[2], bad_url, duplicate, "not an object"]

    body = await _import(admin, _json_file(products))

    assert body["counts"]["added"] == 1
    assert await count_rows(fresh, "brand_products", brand.id) == 1
    assert "1, 3, 5" in body["error"]
    assert "earlier sku: 4" in body["error"]
    for value in ("SECRET-SKU-9", "javascript", "Organic", "Other name"):
        assert value not in body["error"]
    [sync] = await rows(fresh, BrandCatalogSync, brand_id=brand.id)
    assert sync.counts["skipped"] == 4


async def test_csv_row_without_sku_is_skipped(pg, admin, fresh, make_brand):
    await make_brand("acme")
    text = CSV_TEXT + ",No sku,https://shop.example/p/x,https://cdn.shop.example/x.jpg"

    body = await _import(admin, _csv_file(text))

    assert body["counts"]["added"] == 2
    assert body["error"].endswith(": 3")


# --- Tenancy, audit, limits -----------------------------------------------------


async def test_same_sku_in_two_brands_does_not_collide(pg, admin, fresh, make_brand):
    acme = await make_brand("acme")
    other = await make_brand("other")
    await _import(admin, _json_file(JSON_PRODUCTS), slug="acme")
    renamed = [dict(JSON_PRODUCTS[0], name="Other brand tee")]

    body = await _import(admin, _json_file(renamed), slug="other")

    assert body["counts"]["added"] == 1
    assert (await _product(fresh, acme, "TEE-1")).name == "Organic tee"
    assert (await _product(fresh, other, "TEE-1")).name == "Other brand tee"
    assert await count_rows(fresh, "brand_products", acme.id) == 3
    assert await count_rows(fresh, "brand_products", other.id) == 1


async def test_audit_line_has_counts_but_no_values(pg, admin, make_brand, audit_log):
    brand = await make_brand("acme")

    body = await _import(admin, _json_file(JSON_PRODUCTS))

    [record] = audit_log.records()
    assert record["action"] == "b2b_catalog_import"
    detail = record["detail"]
    assert detail["brand_id"] == brand.id and detail["slug"] == "acme"
    assert detail["sync_id"] == body["sync_id"]
    assert (detail["source"], detail["with_tags"]) == ("json", True)
    assert detail["counts"]["added"] == 3
    line = "\n".join(audit_log.lines())
    for value in ("TEE-1", "Organic", "shop.example", "Ladies", "polyester"):
        assert value not in line


async def test_oversize_file_is_413(pg, admin, make_brand, fresh):
    from app.schemas.b2b import MAX_IMPORT_FILE_BYTES

    brand = await make_brand("acme")
    blob = b"[" + b" " * MAX_IMPORT_FILE_BYTES + b"]"

    response = await admin.post(
        "/admin/brands/acme/catalog/import",
        files={"file": ("big.json", blob, "application/json")},
    )

    assert response.status_code == 413
    assert error_code(response) == "too_many_products"
    assert await count_rows(fresh, "brand_catalog_syncs", brand.id) == 0


async def test_too_many_rows_is_413(pg, admin, make_brand, monkeypatch):
    from app.services import catalog_service

    await make_brand("acme")
    monkeypatch.setattr(catalog_service, "MAX_IMPORT_ROWS", 2)

    response = await admin.post(
        "/admin/brands/acme/catalog/import", files=_json_file(JSON_PRODUCTS)
    )

    assert response.status_code == 413
    assert error_code(response) == "too_many_products"


@pytest.mark.parametrize(
    "files, status, code",
    [
        ({"file": ("catalog.xml", b"<x/>", "application/xml")}, 415, None),
        ({"file": ("catalog.json", b"{not json", "application/json")}, 422, None),
        ({"file": ("catalog.json", b'{"items": []}', "application/json")}, 422, None),
        ({"file": ("catalog.json", b"[]", "application/json")}, 422, None),
        ({"file": ("catalog.csv", b"\xff\xfe\x00bad", "text/csv")}, 422, None),
        ({"file": ("catalog.csv", b"", "text/csv")}, 422, None),
    ],
    ids=["xml", "bad-json", "wrong-shape", "empty-list", "not-utf8", "empty-csv"],
)
async def test_bad_files_are_rejected(pg, admin, make_brand, files, status, code):
    await make_brand("acme")

    response = await admin.post("/admin/brands/acme/catalog/import", files=files)

    assert response.status_code == status
    expected = "unsupported_media_type" if status == 415 else "validation_error"
    assert error_code(response) == expected


async def test_unknown_brand_is_404(pg, admin):
    response = await admin.post(
        "/admin/brands/nope/catalog/import", files=_json_file(JSON_PRODUCTS)
    )

    assert response.status_code == 404
    assert error_code(response) == "not_found"


async def test_import_requires_the_admin_key(pg, admin, make_brand):
    await make_brand("acme")

    response = await admin.post(
        "/admin/brands/acme/catalog/import",
        files=_json_file(JSON_PRODUCTS),
        headers={"X-Admin-Key": "x" * 40},
    )

    assert response.status_code == 403


async def test_running_sync_lock_gives_409(pg, admin, make_brand, session_factory):
    from sqlalchemy import text

    brand = await make_brand("acme")
    async with session_factory() as holder:
        await holder.execute(
            text("SELECT pg_advisory_lock(hashtext('b2b_sync'), :b)"), {"b": brand.id}
        )
        try:
            response = await admin.post(
                "/admin/brands/acme/catalog/import", files=_json_file(JSON_PRODUCTS)
            )
        finally:
            await holder.execute(
                text("SELECT pg_advisory_unlock(hashtext('b2b_sync'), :b)"),
                {"b": brand.id},
            )

    assert response.status_code == 409
    assert error_code(response) == "sync_running"


async def test_service_rejects_more_than_the_row_cap(pg, make_brand):
    from app.core.b2b_errors import B2BError
    from app.services import catalog_service

    brand = await make_brand("acme")
    too_many = [JSON_PRODUCTS[2]] * (catalog_service.MAX_IMPORT_ROWS + 1)

    with pytest.raises(B2BError) as exc:
        await catalog_service.import_products(pg, brand, too_many, "json", False)

    assert exc.value.status_code == 413


# --- Hardening (security review L3, L5) -------------------------------------------


async def test_deeply_nested_json_is_422_not_a_crash(pg, admin, make_brand):
    await make_brand("acme")
    deep = b"[" * 200_000 + b"]" * 200_000

    response = await admin.post(
        "/admin/brands/acme/catalog/import",
        files={"file": ("catalog.json", deep, "application/json")},
    )

    assert response.status_code == 422, response.text
    assert error_code(response) == "validation_error"


async def test_parse_import_file_maps_recursion_error_to_422():
    from app.core.b2b_errors import B2BError
    from app.services import catalog_service

    with pytest.raises(B2BError) as caught:
        catalog_service.parse_import_file(b"[" * 200_000, "json")

    assert (caught.value.status_code, caught.value.code) == (422, "validation_error")


@pytest.mark.parametrize(
    "field, value",
    [
        ("image_url", "http://cdn.shop.example/tee-1.jpg"),
        ("image_url", "http://localhost.evil.example/x.jpg"),
        ("image_url", "data:image/png;base64,AAAA"),
        ("url", "http://shop.example/p/tee-1"),
        ("url", "javascript:alert(1)"),
    ],
)
async def test_plain_http_urls_are_skipped(pg, admin, fresh, make_brand, field, value):
    brand = await make_brand("acme")
    row = dict(JSON_PRODUCTS[2], **{field: value})

    body = await _import(admin, _json_file([row]))

    assert body["counts"]["added"] == 0
    assert "1" in body["error"]
    assert await count_rows(fresh, "brand_products", brand.id) == 0


async def test_loopback_http_image_url_is_allowed_for_local_development():
    from app.schemas.b2b import AdminCatalogImportRow

    row = AdminCatalogImportRow.model_validate(
        dict(JSON_PRODUCTS[2], image_url="http://localhost:5173/demo-products/x.svg")
    )

    assert row.image_url.startswith("http://localhost:5173/")


async def test_control_and_bidi_characters_are_stripped_from_text(
    pg, admin, fresh, make_brand
):
    brand = await make_brand("acme")
    row = dict(
        JSON_PRODUCTS[2],
        name="Straight‮ sdrawkcab​ jeans\x07\tblue",
        description="Line one\r\nLine⁦ two﻿\x1b[31m",
    )

    await _import(admin, _json_file([row]))

    product = await _product(fresh, brand, "JEAN-1")
    assert product.name == "Straight sdrawkcab jeans blue"
    assert product.description == "Line one\nLine two[31m"


async def test_zero_width_joiners_are_kept_for_sinhala():
    from app.schemas.b2b import AdminCatalogImportRow

    name = "ශ්‍රී lanka shirt"  # ZWJ forms the "shri" conjunct
    row = AdminCatalogImportRow.model_validate(dict(JSON_PRODUCTS[2], name=name))

    assert row.name == name


async def test_image_hosts_outside_the_brand_list_are_counted_as_a_warning(
    pg, admin, fresh, make_brand
):
    from app.models.brand_catalog_sync import BrandCatalogSync

    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    other = dict(
        JSON_PRODUCTS[2], sku="JEAN-2", image_url="https://elsewhere.example/j.jpg"
    )

    body = await _import(admin, _json_file([JSON_PRODUCTS[2], other]))

    assert body["counts"]["added"] == 2  # a warning, not a skip
    assert body["error"] is None
    [sync] = await rows(fresh, BrandCatalogSync, brand_id=brand.id)
    assert sync.counts["image_host_unlisted"] == 1


@pytest.mark.parametrize(
    "field, value",
    [
        ("sku", "A\x00B"),
        ("name", "Tee\x00"),
        ("url", "https://shop.example/\x00x"),
        ("style_tags", ["min\x00imal"]),
    ],
)
async def test_rows_with_a_nul_character_are_skipped_not_a_500(
    pg, admin, fresh, make_brand, field, value
):
    brand = await make_brand("acme")
    row = dict(JSON_PRODUCTS[0], **{field: value})

    body = await _import(admin, _json_file([row, JSON_PRODUCTS[2]]))

    assert body["counts"]["added"] == 1
    assert "1" in body["error"]
    assert await count_rows(fresh, "brand_products", brand.id) == 1


# --- Try-on image gallery (migration 019) -------------------------------------

_GALLERY_PRODUCT = {
    "sku": "DRESS-1",
    "name": "Wrap dress",
    "url": "https://shop.example/p/dress-1",
    # The feed leads with the back view; selection must move to the front one.
    "image_url": "https://cdn.shop.example/dress-1_back.jpg",
    "image_urls": [
        "https://cdn.shop.example/dress-1_back.jpg",
        "https://cdn.shop.example/dress-1_front.jpg",
        "https://cdn.shop.example/dress-1_detail.jpg",
    ],
}


async def test_import_stores_the_gallery_and_picks_the_front_image(
    pg, admin, fresh, make_brand
):
    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])

    await _import(admin, _json_file([_GALLERY_PRODUCT]))

    product = await _product(fresh, brand, "DRESS-1")
    assert product.image_urls == _GALLERY_PRODUCT["image_urls"]
    assert product.image_url == "https://cdn.shop.example/dress-1_front.jpg"


async def test_a_single_image_feed_keeps_working(pg, admin, fresh, make_brand):
    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])

    await _import(admin, _json_file([JSON_PRODUCTS[2]]))  # image_url only, no gallery

    product = await _product(fresh, brand, "JEAN-1")
    assert product.image_urls == [JSON_PRODUCTS[2]["image_url"]]
    assert product.image_url == JSON_PRODUCTS[2]["image_url"]


async def test_gallery_images_from_unlisted_hosts_are_dropped(
    pg, admin, fresh, make_brand
):
    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    product = {
        "sku": "DRESS-2",
        "name": "Shift dress",
        "url": "https://shop.example/p/dress-2",
        "image_url": "https://cdn.shop.example/dress-2_front.jpg",
        "image_urls": [
            "https://cdn.shop.example/dress-2_front.jpg",
            "https://elsewhere.example/dress-2_front.jpg",  # unlisted -> dropped
            "https://cdn.shop.example/dress-2_back.jpg",
        ],
    }

    await _import(admin, _json_file([product]))

    stored = await _product(fresh, brand, "DRESS-2")
    assert stored.image_urls == [
        "https://cdn.shop.example/dress-2_front.jpg",
        "https://cdn.shop.example/dress-2_back.jpg",
    ]


async def test_a_locked_image_is_kept_across_reimport(pg, admin, fresh, make_brand):
    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    await _import(admin, _json_file([_GALLERY_PRODUCT]))

    # An admin pins the back image, as patch_product does.
    product = await _product(fresh, brand, "DRESS-1")
    product.image_url = "https://cdn.shop.example/dress-1_back.jpg"
    product.tryon_image_locked = True
    await fresh.commit()

    # Re-importing the same feed must not re-run selection over the pinned image.
    await _import(admin, _json_file([_GALLERY_PRODUCT]))

    product = await _product(fresh, brand, "DRESS-1")
    assert product.image_url == "https://cdn.shop.example/dress-1_back.jpg"
    assert product.tryon_image_locked is True


async def test_patch_pins_a_gallery_image_and_locks_it(pg, admin, fresh, make_brand):
    from app.schemas.b2b import AdminProductPatch
    from app.services import b2b_brand_service

    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    await _import(admin, _json_file([_GALLERY_PRODUCT]))

    product, fields = await b2b_brand_service.patch_product(
        fresh,
        brand,
        "DRESS-1",
        AdminProductPatch(image_url="https://cdn.shop.example/dress-1_detail.jpg"),
    )

    assert product.image_url == "https://cdn.shop.example/dress-1_detail.jpg"
    assert product.tryon_image_locked is True
    assert "image_url" in fields


async def test_patch_rejects_an_image_not_in_the_gallery(pg, admin, fresh, make_brand):
    from app.core.b2b_errors import B2BError
    from app.schemas.b2b import AdminProductPatch
    from app.services import b2b_brand_service

    brand = await make_brand("acme", image_hosts=["cdn.shop.example"])
    await _import(admin, _json_file([_GALLERY_PRODUCT]))

    with pytest.raises(B2BError) as exc:
        await b2b_brand_service.patch_product(
            fresh,
            brand,
            "DRESS-1",
            AdminProductPatch(image_url="https://cdn.shop.example/not-there.jpg"),
        )
    assert exc.value.code == "validation_error"


async def test_csv_style_pipe_separated_gallery_is_split():
    from app.schemas.b2b import AdminCatalogImportRow

    row = AdminCatalogImportRow.model_validate(
        {
            "sku": "P1",
            "name": "Tee",
            "url": "https://shop.example/p1",
            "image_url": "https://cdn.shop.example/p1_front.jpg",
            "image_urls": (
                "https://cdn.shop.example/p1_front.jpg"
                "|https://cdn.shop.example/p1_back.jpg"
            ),
        }
    )

    assert row.image_urls == [
        "https://cdn.shop.example/p1_front.jpg",
        "https://cdn.shop.example/p1_back.jpg",
    ]
