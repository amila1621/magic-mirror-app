"""
Manual fit notes (size advice plan, S1-04).

- Schema: notes per widget language, invisible characters removed, empty
  notes dropped, at most 140 characters.
- Portal: viewers list, admins set and remove; an unknown or another
  brand's SKU is 404.
- Widget: /match cards carry the shift and the note in the shopper's
  language, else English; a product without a note has ``fit`` null and no
  card carries shift_steps or counts.
"""

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.models.brand_product import BrandProduct
from app.models.brand_product_fit import BrandProductFit
from app.schemas.b2b import ProductFitIn
from app.services import fit_note_service as svc
from tests.b2b.scripted_claude import garment_item

from .conftest import B2B, bearer, error_code
from .test_portal import PORTAL, make_user, signed_in  # noqa: F401  (fixture)
from .test_recognize_match import (
    claude,
    demo_shop,
    look,
    scan,
)  # noqa: F401  (fixtures)
from .test_size_chart_routes import portal_as  # noqa: F401  (fixture)

pytestmark = pytest.mark.asyncio


# --- Schema and card text -------------------------------------------------------


async def test_notes_are_cleaned_and_empty_ones_dropped():
    body = ProductFitIn(
        fit_shift="runs_small",
        notes={"en": "  Runs‮ small,\n size   up ", "fi": "   ", "ja": "​"},
    )

    assert body.notes == {"en": "Runs small, size up"}


@pytest.mark.parametrize(
    "notes",
    [{"de": "Fällt klein aus"}, {"en": "x" * 141}, {"en": 5}],
)
async def test_bad_notes_are_rejected(notes):
    with pytest.raises(ValidationError):
        ProductFitIn(fit_shift="runs_small", notes=notes)


async def test_unknown_shift_is_rejected():
    with pytest.raises(ValidationError):
        ProductFitIn(fit_shift="tiny")


async def test_card_fit_uses_the_language_then_english():
    fit = BrandProductFit(
        fit_shift="runs_large", notes={"en": "Roomy cut", "fi": "Väljä malli"}
    )

    assert svc.card_fit(fit, "fi").note == "Väljä malli"
    assert svc.card_fit(fit, "ja").note == "Roomy cut"
    assert svc.card_fit(fit, "ja").shift == "runs_large"
    assert (
        svc.card_fit(BrandProductFit(fit_shift=None, notes={"fi": "x"}), "en") is None
    )
    only_note = svc.card_fit(
        BrandProductFit(fit_shift=None, notes={"en": "Long"}), "fr"
    )
    assert (only_note.shift, only_note.note) == (None, "Long")
    assert svc.card_fit(None, "en") is None


# --- Portal ---------------------------------------------------------------------------


async def test_portal_sets_lists_and_removes_a_fit_note(
    api, pg, portal_as, make_product
):
    brand, headers = await portal_as("admin")
    await make_product(brand, "TEE-1", name="B tee")
    await make_product(brand, "TEE-2", name="A tee")

    put = await api.put(
        f"{PORTAL}/products/TEE-1/fit",
        json={
            "fit_shift": "runs_small",
            "notes": {"en": "Size up", "fi": "Valitse isompi"},
        },
        headers=headers,
    )
    assert put.status_code == 200, put.text
    assert put.json()["fit_shift"] == "runs_small"
    assert put.json()["source"] == "manual"
    assert "shift_steps" not in put.json()

    listed = await api.get(f"{PORTAL}/fit-notes", headers=headers)
    assert listed.status_code == 200
    rows = listed.json()
    assert [r["sku"] for r in rows] == ["TEE-2", "TEE-1"]  # by name
    assert rows[0]["fit_shift"] is None and rows[0]["notes"] == {}
    assert rows[1]["notes"] == {"en": "Size up", "fi": "Valitse isompi"}

    brand_id, tee = brand.id, await _pid(pg, brand, "TEE-1")
    stored = await svc.fits_for(pg, brand_id, [tee])
    assert [f.shift_steps for f in stored.values()] == [1]

    # Changing the shift replaces the whole note.
    again = await api.put(
        f"{PORTAL}/products/TEE-1/fit",
        json={"fit_shift": "runs_large"},
        headers=headers,
    )
    assert again.json()["notes"] == {}
    pg.expire_all()
    stored = await svc.fits_for(pg, brand_id, [tee])
    assert [f.shift_steps for f in stored.values()] == [-1]

    # Empty shift and no notes remove it.
    cleared = await api.put(f"{PORTAL}/products/TEE-1/fit", json={}, headers=headers)
    assert cleared.status_code == 200 and cleared.json()["source"] is None
    assert await svc.fits_for(pg, brand_id, [tee]) == {}

    await api.put(
        f"{PORTAL}/products/TEE-2/fit",
        json={"fit_shift": "true_to_size"},
        headers=headers,
    )
    gone = await api.delete(f"{PORTAL}/products/TEE-2/fit", headers=headers)
    assert gone.status_code == 204
    assert (
        await api.delete(f"{PORTAL}/products/TEE-2/fit", headers=headers)
    ).status_code == 204


async def _pid(pg, brand, sku):
    return (
        await pg.execute(
            select(BrandProduct.id).where(
                BrandProduct.brand_id == brand.id, BrandProduct.sku == sku
            )
        )
    ).scalar_one()


async def test_viewer_reads_only_and_other_brands_are_404(
    api, portal_as, make_brand, make_product, make_user
):
    brand, viewer = await portal_as("viewer")
    await make_product(brand, "OWN-1")
    other = await make_brand("other")
    await make_product(other, "THEIRS-1")

    assert (await api.get(f"{PORTAL}/fit-notes", headers=viewer)).status_code == 200
    put = await api.put(
        f"{PORTAL}/products/OWN-1/fit", json={"fit_shift": "runs_small"}, headers=viewer
    )
    assert put.status_code == 403
    assert (
        await api.delete(f"{PORTAL}/products/OWN-1/fit", headers=viewer)
    ).status_code == 403

    admin_user = await make_user(brand, "admin")
    admin = bearer((await signed_in(api, admin_user))["access_token"])
    for sku in ("THEIRS-1", "NOPE"):
        r = await api.put(
            f"{PORTAL}/products/{sku}/fit",
            json={"fit_shift": "runs_small"},
            headers=admin,
        )
        assert r.status_code == 404 and error_code(r) == "sku_not_found"
        r = await api.delete(f"{PORTAL}/products/{sku}/fit", headers=admin)
        assert r.status_code == 404


# --- Widget cards ---------------------------------------------------------------------


async def test_match_cards_carry_the_fit_note_in_the_shopper_language(
    pg, api, demo_shop, claude
):
    """Tops have English and Finnish notes, everything else only English,
    except the first product shown, which has none. Asked in Finnish."""
    brand, auth = await demo_shop(languages=["en", "fi"])
    skirt = garment_item(
        label="pleated skirt",
        category="bottom",
        sub_type="skirt",
        main_colour="black",
        colour_families=["black"],
        formality=3,
        seasons=["summer"],
        audience="women",
    )
    first = await look(api, auth, claude, skirt)
    assert first["products"] and all(c["fit"] is None for c in first["products"])

    products = {
        p.sku: p
        for p in (
            await pg.execute(
                select(BrandProduct).where(BrandProduct.brand_id == brand.id)
            )
        ).scalars()
    }
    bare = first["products"][0]["sku"]
    for sku, p in products.items():
        if sku == bare:
            continue
        notes = {"en": "Runs small"}
        if p.category == "top":
            notes["fi"] = "Pieni koko"
        await svc.set_fit(
            pg, brand, sku, ProductFitIn(fit_shift="runs_small", notes=notes)
        )

    claude.garments = [skirt]
    recognized = await scan(api, auth)
    response = await api.post(
        f"{B2B}/match",
        json={
            "recognition_token": recognized["recognition_token"],
            "item_id": "i1",
            "language": "fi",
        },
        headers=auth,
    )
    assert response.status_code == 200, response.text
    cards = response.json()["products"]
    assert bare in {c["sku"] for c in cards}
    assert any(products[c["sku"]].category == "top" for c in cards)
    assert any(products[c["sku"]].category != "top" and c["sku"] != bare for c in cards)
    for card in cards:
        if card["sku"] == bare:
            assert card["fit"] is None
            continue
        assert card["fit"] == {
            "shift": "runs_small",
            "note": (
                "Pieni koko"
                if products[card["sku"]].category == "top"
                else "Runs small"
            ),
        }


async def test_a_note_survives_a_catalog_reimport(pg, make_brand):
    """Imports update products in place, so the fit row (cascading on the
    product id) is kept."""
    from app.services import catalog_service

    from .test_recognize_match import _demo_rows

    brand = await make_brand("reimport")
    rows = _demo_rows()
    await catalog_service.import_products(pg, brand, rows, "json", with_tags=True)
    sku = rows[0]["sku"]
    await svc.set_fit(pg, brand, sku, ProductFitIn(fit_shift="runs_large"))
    brand_id, pid = brand.id, await _pid(pg, brand, sku)

    sync = await catalog_service.import_products(
        pg, brand, rows, "json", with_tags=True
    )

    assert sync.status == "succeeded"
    assert await _pid(pg, brand, sku) == pid
    assert [
        f.fit_shift for f in (await svc.fits_for(pg, brand_id, [pid])).values()
    ] == ["runs_large"]
