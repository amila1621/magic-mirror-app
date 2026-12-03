"""
Admin brand, key and product routes (B2B Implementation Plan, section 4.4;
gate G1-3: a brand and its keys can be created, rotated and revoked, with
audit lines written).
"""

import json

import pytest

from .conftest import B2B, ORIGIN, brand_key, count_rows, error_code, rows

pytestmark = pytest.mark.asyncio

NEW_BRAND = {
    "slug": "nordic-wear",
    "name": "Nordic Wear",
    "plan": "pilot",
    "default_language": "fi",
    "languages": ["fi", "en"],
    "allowed_origins": ["https://Shop.Nordic.Example/"],
    "image_hosts": ["CDN.Nordic.Example"],
    "privacy_url": "https://nordic.example/privacy",
}
FEED_URL = "https://feeds.nordic.example/export.csv?token=feed-secret-123"


async def _create(admin, **overrides):
    response = await admin.post("/admin/brands", json={**NEW_BRAND, **overrides})
    assert response.status_code == 201, response.text
    return response.json()


async def _new_key(admin, kind, slug="nordic-wear", label=None):
    response = await admin.post(
        f"/admin/brands/{slug}/keys", json={"kind": kind, "label": label}
    )
    assert response.status_code == 201, response.text
    return response.json()


# --- Auth -----------------------------------------------------------------------


async def test_admin_routes_require_the_admin_key(pg, admin):
    wrong = await admin.get("/admin/brands", headers={"X-Admin-Key": "x" * 40})
    missing = await admin.get("/admin/brands", headers={"X-Admin-Key": ""})

    assert wrong.status_code == 403
    assert missing.status_code in (403, 422)


# --- Brands ---------------------------------------------------------------------


async def test_create_brand_returns_201_with_defaults_and_writes_audit_line(
    pg, admin, audit_log
):
    body = await _create(admin)

    assert body["slug"] == "nordic-wear"
    assert body["status"] == "active"
    assert body["allowed_origins"] == ["https://shop.nordic.example"]
    assert body["image_hosts"] == ["cdn.nordic.example"]
    assert body["languages"] == ["fi", "en"]
    assert body["enabled_features"] == {
        "complete_look": True,
        "style_owned": False,
        "tryon": False,
        "wardrobe_insights": False,
    }
    assert set(body["allowances"]) == {"styling", "tryon"}
    assert body["feed_configured"] is False
    assert "feed_url" not in body
    [record] = audit_log.records()
    assert record["action"] == "b2b_brand_create"
    assert record["detail"] == {"brand_id": body["id"], "slug": "nordic-wear"}


async def test_duplicate_slug_is_409_slug_taken(pg, admin):
    await _create(admin)

    response = await admin.post("/admin/brands", json={**NEW_BRAND, "name": "Other"})

    assert response.status_code == 409
    assert error_code(response) == "slug_taken"


@pytest.mark.parametrize(
    "overrides",
    [
        {"slug": "Upper"},
        {"slug": "-dash"},
        {"slug": ""},
        {"default_language": "ja"},  # not in languages
        {"allowed_origins": ["http://shop.example"]},
        {"privacy_url": "http://insecure.example"},
        {"plan": "enterprise"},
        {"unexpected": 1},
    ],
)
async def test_invalid_brand_create_is_422_validation_error(pg, admin, overrides):
    response = await admin.post("/admin/brands", json={**NEW_BRAND, **overrides})

    assert response.status_code == 422
    assert error_code(response) == "validation_error"


async def test_get_and_list_brands(pg, admin):
    await _create(admin)
    await _create(admin, slug="alpha", name="Alpha")

    listed = await admin.get("/admin/brands")
    one = await admin.get("/admin/brands/nordic-wear")
    missing = await admin.get("/admin/brands/nope")

    assert [b["slug"] for b in listed.json()] == ["alpha", "nordic-wear"]
    assert one.json()["name"] == "Nordic Wear"
    assert missing.status_code == 404
    assert error_code(missing) == "not_found"


async def test_patch_masks_feed_url_and_audit_has_field_names_not_values(
    pg, admin, audit_log
):
    await _create(admin)
    tone = "Warm, Nordic, understated. SECRET-TONE-MARKER"

    response = await admin.patch(
        "/admin/brands/nordic-wear",
        json={"feed_url": FEED_URL, "feed_format": "csv", "tone_prompt": tone},
    )

    assert response.status_code == 200
    body = response.json()
    assert "feed_url" not in body
    assert body["feed_configured"] is True
    assert body["feed_host"] == "feeds.nordic.example"
    assert "feed-secret-123" not in response.text
    assert "export.csv" not in response.text
    for path in ("/admin/brands/nordic-wear", "/admin/brands"):
        again = await admin.get(path)
        assert "feed-secret-123" not in again.text
        assert "feeds.nordic.example/export" not in again.text
    lines = "\n".join(audit_log.lines())
    update = [r for r in audit_log.records() if r["action"] == "b2b_brand_update"]
    assert update[0]["detail"]["fields"] == ["feed_format", "feed_url", "tone_prompt"]
    assert FEED_URL not in lines
    assert "feed-secret-123" not in lines
    assert "feeds.nordic.example" not in lines
    assert "SECRET-TONE-MARKER" not in lines


async def test_patch_status_paused_blocks_keys(pg, admin, api):
    await _create(admin, allowed_origins=[ORIGIN])
    server = await _new_key(admin, "server")

    await admin.patch("/admin/brands/nordic-wear", json={"status": "paused"})
    response = await api.get(f"{B2B}/usage", headers=brand_key(server["key"]))

    assert response.status_code == 403
    assert error_code(response) == "brand_inactive"


@pytest.mark.parametrize("field", ["name", "status", "languages", "allowed_origins"])
async def test_patch_null_on_not_null_field_is_422(pg, admin, field):
    await _create(admin)

    response = await admin.patch("/admin/brands/nordic-wear", json={field: None})

    assert response.status_code == 422
    assert error_code(response) == "validation_error"


async def test_patch_default_language_outside_languages_is_422(pg, admin):
    await _create(admin)

    response = await admin.patch(
        "/admin/brands/nordic-wear", json={"default_language": "ko"}
    )

    assert response.status_code == 422


# --- Keys -----------------------------------------------------------------------


async def test_create_key_returns_full_key_once_and_list_never_does(
    pg, admin, audit_log
):
    from app.core.b2b_tokens import parse_brand_key

    await _create(admin)

    server = await _new_key(admin, "server", label="prod server")
    widget = await _new_key(admin, "widget")

    assert set(server) == {"key", "key_prefix", "kind"}
    assert parse_brand_key(server["key"]).kind == "server"
    assert parse_brand_key(widget["key"]).kind == "widget"
    assert parse_brand_key(server["key"]).key_prefix == server["key_prefix"]
    listed = await admin.get("/admin/brands/nordic-wear/keys")
    assert listed.status_code == 200
    assert {k["key_prefix"] for k in listed.json()} == {
        server["key_prefix"],
        widget["key_prefix"],
    }
    for item in listed.json():
        assert "key" not in item and "key_hash" not in item
    brand = await admin.get("/admin/brands/nordic-wear")
    for text in (listed.text, brand.text, "\n".join(audit_log.lines())):
        assert server["key"] not in text
        assert widget["key"] not in text
        assert "mm_srv_" not in text and "mm_pub_" not in text
    creates = [r for r in audit_log.records() if r["action"] == "b2b_key_create"]
    assert [(r["detail"]["kind"], r["detail"]["key_prefix"]) for r in creates] == [
        ("server", server["key_prefix"]),
        ("widget", widget["key_prefix"]),
    ]


async def test_stored_key_is_only_its_sha256(pg, admin, fresh):
    import hashlib

    from app.models.brand_api_key import BrandApiKey

    await _create(admin)
    server = await _new_key(admin, "server")

    [row] = await rows(fresh, BrandApiKey, key_prefix=server["key_prefix"])

    assert row.key_hash == hashlib.sha256(server["key"].encode()).hexdigest()
    assert server["key"] not in (row.key_prefix, row.key_hash, row.label or "")


async def test_invalid_key_kind_is_422(pg, admin):
    await _create(admin)

    response = await admin.post("/admin/brands/nordic-wear/keys", json={"kind": "root"})

    assert response.status_code == 422


async def test_key_rotation_create_new_then_revoke_old(pg, admin, api, audit_log):
    await _create(admin)
    old = await _new_key(admin, "server")
    new = await _new_key(admin, "server")

    revoked = await admin.delete(f"/admin/brands/nordic-wear/keys/{old['key_prefix']}")

    assert revoked.status_code == 204
    old_use = await api.get(f"{B2B}/usage", headers=brand_key(old["key"]))
    new_use = await api.get(f"{B2B}/usage", headers=brand_key(new["key"]))
    assert old_use.status_code == 401
    assert error_code(old_use) == "invalid_key"
    assert new_use.status_code == 200
    listed = {
        k["key_prefix"]: k
        for k in (await admin.get("/admin/brands/nordic-wear/keys")).json()
    }
    assert listed[old["key_prefix"]]["revoked_at"] is not None
    assert listed[new["key_prefix"]]["revoked_at"] is None
    assert audit_log.actions() == [
        "b2b_brand_create",
        "b2b_key_create",
        "b2b_key_create",
        "b2b_key_revoke",
    ]


async def test_revoke_is_idempotent_and_keeps_first_revoked_at(
    pg, admin, fresh, audit_log
):
    from app.models.brand_api_key import BrandApiKey

    await _create(admin)
    key = await _new_key(admin, "widget")
    path = f"/admin/brands/nordic-wear/keys/{key['key_prefix']}"

    first = await admin.delete(path)
    [row] = await rows(fresh, BrandApiKey, key_prefix=key["key_prefix"])
    first_revoked_at = row.revoked_at
    second = await admin.delete(path)

    assert first.status_code == second.status_code == 204
    [row] = await rows(fresh, BrandApiKey, key_prefix=key["key_prefix"])
    assert row.revoked_at == first_revoked_at
    revokes = [r for r in audit_log.records() if r["action"] == "b2b_key_revoke"]
    assert [r["detail"]["already_revoked"] for r in revokes] == [False, True]


async def test_revoke_unknown_prefix_is_404(pg, admin):
    await _create(admin)

    response = await admin.delete("/admin/brands/nordic-wear/keys/zzzzzzzz")

    assert response.status_code == 404


async def test_admin_routes_work_while_b2b_api_is_disabled(
    pg, admin, b2b_settings, monkeypatch
):
    monkeypatch.setattr(b2b_settings, "B2B_ENABLED", False)

    await _create(admin)
    key = await _new_key(admin, "server")

    assert key["key"].startswith("mm_srv_")


# --- Products -------------------------------------------------------------------


async def test_product_patch_sets_manual_status_and_derives_tryon_category(
    pg, admin, make_brand, make_product, audit_log
):
    brand = await make_brand("shopco")
    await make_product(brand, "TOP-1")

    response = await admin.patch(
        "/admin/brands/shopco/products/TOP-1",
        json={"category": "knitwear", "colour_families": ["navy", "navy"]},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["tag_status"] == "manual"
    assert body["tryon_category"] == "tops"
    assert body["colour_families"] == ["navy"]
    [record] = audit_log.records()
    assert record["action"] == "b2b_product_patch"
    assert record["detail"]["fields"] == [
        "category",
        "colour_families",
        "tryon_category",
    ]


async def test_product_patch_sets_and_clears_tryon_bulky(
    pg, admin, make_brand, make_product
):
    brand = await make_brand("shopco")
    await make_product(brand, "TOP-1")

    response = await admin.patch(
        "/admin/brands/shopco/products/TOP-1", json={"tryon_bulky": True}
    )
    assert response.status_code == 200, response.text
    assert response.json()["tryon_bulky"] is True

    response = await admin.patch(
        "/admin/brands/shopco/products/TOP-1", json={"tryon_bulky": None}
    )
    assert response.status_code == 200, response.text
    assert response.json()["tryon_bulky"] is None


async def test_product_patch_shop_tags_sub_type_sets_category_and_tryon(
    pg, admin, make_brand, make_product
):
    brand = await make_brand("shopco")
    await make_product(brand, "ACT-1")

    response = await admin.patch(
        "/admin/brands/shopco/products/ACT-1",
        json={
            "sub_type": "gym leggings",
            "collection": "Spring/Summer 2026",
            "audience": "women",
            "fit": "skinny",
            "fabric": "synthetic",
            "occasions": ["sport", "everyday"],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["sub_type"] == "sports_leggings"
    assert body["category"] == "activewear"
    assert body["tryon_category"] == "bottoms"
    assert body["collection"] == "SS26"
    assert (body["audience"], body["fit"], body["fabric"]) == (
        "women",
        "skinny",
        "synthetic",
    )
    assert body["occasions"] == ["sport", "everyday"]

    # A new category the old sub-type does not belong to clears the sub-type.
    response = await admin.patch(
        "/admin/brands/shopco/products/ACT-1", json={"category": "lingerie"}
    )
    body = response.json()
    assert (body["category"], body["sub_type"], body["tryon_category"]) == (
        "lingerie",
        None,
        None,
    )

    response = await admin.patch(
        "/admin/brands/shopco/products/ACT-1",
        json={"category": "shoes", "sub_type": "jeans"},
    )
    assert response.status_code == 422


async def test_product_patch_sub_type_moves_category_and_null_category_clears_sub_type(
    pg, admin, make_brand, make_product
):
    brand = await make_brand("shopco")
    await make_product(brand, "P-1")
    url = "/admin/brands/shopco/products/P-1"

    body = (await admin.patch(url, json={"sub_type": "maxi_dress"})).json()
    assert (body["category"], body["sub_type"]) == ("dress", "maxi_dress")

    # A sub-type of another category moves the product to that category.
    body = (await admin.patch(url, json={"sub_type": "jeans"})).json()
    assert (body["category"], body["sub_type"], body["tryon_category"]) == (
        "bottom",
        "jeans",
        "bottoms",
    )

    # A null category with a sub-type still lands in the sub-type's category.
    body = (await admin.patch(url, json={"category": None, "sub_type": "tee"})).json()
    assert (body["category"], body["sub_type"]) == ("top", "t_shirt")

    # A null category alone leaves no orphan sub-type behind.
    body = (await admin.patch(url, json={"category": None})).json()
    assert (body["category"], body["sub_type"], body["tryon_category"]) == (
        None,
        None,
        None,
    )


async def test_product_list_filters_by_tag_status_and_limit(
    pg, admin, make_brand, make_product
):
    brand = await make_brand("shopco")
    for sku in ("A", "B", "C"):
        await make_product(brand, sku)
    await make_product(brand, "D", tag_status="failed")

    failed = await admin.get(
        "/admin/brands/shopco/products", params={"tag_status": "failed"}
    )
    limited = await admin.get("/admin/brands/shopco/products", params={"limit": 2})
    bad = await admin.get(
        "/admin/brands/shopco/products", params={"tag_status": "bogus"}
    )

    assert [p["sku"] for p in failed.json()] == ["D"]
    assert [p["sku"] for p in limited.json()] == ["A", "B"]
    assert bad.status_code == 422


# --- Delete ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "query", ["", "?confirm=", "?confirm=other", "?confirm=NORDIC-WEAR"]
)
async def test_delete_brand_needs_confirm_equal_to_the_slug(pg, admin, fresh, query):
    from app.models.brand import Brand

    await _create(admin)

    response = await admin.delete(f"/admin/brands/nordic-wear{query}")

    assert response.status_code == 422
    assert len(await rows(fresh, Brand, slug="nordic-wear")) == 1


async def test_delete_brand_cascades_to_all_brand_data_only(
    pg,
    admin,
    fresh,
    make_brand,
    make_key,
    make_session,
    make_product,
    audit_log,
):
    from datetime import datetime, timezone

    from app.models.brand import Brand
    from app.models.brand_catalog_sync import BrandCatalogSync
    from app.services.b2b_usage_service import consume

    doomed = await make_brand("doomed")
    kept = await make_brand("kept")
    for brand in (doomed, kept):
        await make_key(brand, "server")
        await make_key(brand, "widget")
        await make_session(brand)
        await make_product(brand, "SKU-1")
        await consume(pg, brand, "styling")
        pg.add(
            BrandCatalogSync(
                brand_id=brand.id,
                trigger="admin",
                status="succeeded",
                started_at=datetime.now(timezone.utc),
            )
        )
    await pg.commit()
    tables = (
        "brand_api_keys",
        "brand_products",
        "brand_sessions",
        "brand_events",
        "brand_usage",
        "brand_catalog_syncs",
    )
    assert all([await count_rows(fresh, t, doomed.id) for t in tables])

    response = await admin.delete("/admin/brands/doomed?confirm=doomed")

    assert response.status_code == 204
    assert await rows(fresh, Brand, slug="doomed") == []
    for table in tables:
        assert await count_rows(fresh, table, doomed.id) == 0, table
        assert await count_rows(fresh, table, kept.id) > 0, table
    [record] = [r for r in audit_log.records() if r["action"] == "b2b_brand_delete"]
    assert record["detail"] == {"brand_id": doomed.id, "slug": "doomed"}
    again = await admin.delete("/admin/brands/doomed?confirm=doomed")
    assert again.status_code == 404


async def test_audit_lines_are_valid_json_and_never_contain_secrets(
    pg, admin, audit_log
):
    await _create(admin)
    key = await _new_key(admin, "server")
    await admin.patch("/admin/brands/nordic-wear", json={"feed_url": FEED_URL})
    await admin.delete(f"/admin/brands/nordic-wear/keys/{key['key_prefix']}")
    await admin.delete("/admin/brands/nordic-wear?confirm=nordic-wear")

    lines = audit_log.lines()

    assert len(lines) == 5
    for line in lines:
        record = json.loads(line)
        assert set(record) == {"ts", "action", "target_user_id", "detail"}
        assert key["key"] not in line
        assert "mm_srv_" not in line
        assert "feed-secret-123" not in line
