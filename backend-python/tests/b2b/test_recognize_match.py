"""End-to-end "Complete my look" on a real database (B2B Implementation Plan,
section 8 "Phase 2" Match, with the decisions in 3.7a).

The neutral demo catalog (seed_data/b2b/demo_brand_products.json, loaded with
the seed script's own loader and a test image base) is imported through
``catalog_service.import_products``. Each test drives the real app over HTTP:
POST /recognize with a photo, then POST /match with the recognition token
(or image-mode /match). Only Claude is faked, by ``ScriptedClaude``, which
answers the recognition, filter and ranking tool calls, so every parser and
filter in between is the production code.

Contract tests of the routes live in test_recognize_match_routes.py and unit
tests of the rules in test_compatibility.py; this file checks realistic looks.
"""

import importlib.util
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Optional

import pytest
from PIL import Image

from app.services import catalog_service
from tests.b2b.conftest import B2B, bearer, error_code
from tests.b2b.scripted_claude import ScriptedClaude, garment_item

pytestmark = pytest.mark.asyncio

BACKEND = Path(__file__).resolve().parents[2]
SEED_SCRIPT = BACKEND / "scripts" / "b2b" / "seed_demo_brand.py"
IMAGE_BASE = "https://cdn.test/demo/"

# Demo catalog names used below (seed_data/b2b/demo_brand_products.json).
LINEN_SHIRT = "Demo Linen Shirt"
FLORAL_BLOUSE = "Demo Small Floral Blouse"
FLORAL_DRESS = "Demo Large Floral Midi Dress"
TROUSERS = "Demo Wide-Leg Tailored Trousers"
MIDI_SKIRT = "Demo Pleated Midi Skirt"
CARDIGAN = "Demo Merino Cardigan"
COAT = "Demo Wool Coat"
ANKLE_BOOTS = "Demo Leather Ankle Boots"
TRAINERS = "Demo White Trainers"
CLUTCH = "Demo Gold Evening Clutch"
TOTE = "Demo Canvas Tote"
EARRINGS = "Demo Silver Hoop Earrings"
BIKINI_BOTTOM = "Demo Striped Bikini Bottom"
MENS_SHIRT = "Demo Oxford Shirt (Men)"


# --- Fixtures -----------------------------------------------------------------


def _demo_rows(image_base: str = IMAGE_BASE) -> List[Dict[str, Any]]:
    spec = importlib.util.spec_from_file_location("seed_demo_brand", SEED_SCRIPT)
    seed = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(seed)
    _, rows = seed.load_products(seed.DEFAULT_PRODUCTS, image_base)
    return rows


def photo() -> Dict[str, Any]:
    buffer = BytesIO()
    Image.new("RGB", (64, 48), (20, 20, 20)).save(buffer, format="JPEG")
    return {"image": ("look.jpg", buffer.getvalue(), "image/jpeg")}


@pytest.fixture
def claude(monkeypatch) -> ScriptedClaude:
    return ScriptedClaude().install(monkeypatch)


@pytest.fixture
def demo_shop(pg, make_brand, make_session):
    """``brand, auth = await demo_shop("demo-brand", **brand_fields)``: a brand
    with the demo catalog imported and a widget session."""

    async def factory(slug: str = "demo-brand", image_base: str = IMAGE_BASE, **kw):
        brand = await make_brand(slug, **kw)
        sync = await catalog_service.import_products(
            pg, brand, _demo_rows(image_base), "json", with_tags=True
        )
        assert sync.status == "succeeded"
        assert sync.counts["added"] == 18 and sync.counts["skipped"] == 0
        created = await make_session(brand)
        return brand, bearer(created.response.session_token)

    return factory


async def scan(api, auth) -> Dict[str, Any]:
    response = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
    assert response.status_code == 200, response.text
    return response.json()


async def look(
    api,
    auth,
    claude: ScriptedClaude,
    item: Dict[str, Any],
    request_text: Optional[str] = None,
    filters: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Scan one item, then match it; returns the /match body."""
    claude.garments = [item]
    claude.filters = filters
    claude.candidates = []
    recognized = await scan(api, auth)
    body: Dict[str, Any] = {
        "recognition_token": recognized["recognition_token"],
        "item_id": "i1",
    }
    if request_text:
        body["request_text"] = request_text
    response = await api.post(f"{B2B}/match", json=body, headers=auth)
    assert response.status_code == 200, response.text
    return response.json()


def names(match_body: Dict[str, Any]) -> List[str]:
    return [p["name"] for p in match_body["products"]]


def skus(match_body: Dict[str, Any]) -> List[str]:
    return [p["sku"] for p in match_body["products"]]


# --- The seeded catalog ---------------------------------------------------------


async def test_demo_catalog_imports_with_the_test_image_base(pg, fresh, demo_shop):
    from app.models.brand_product import BrandProduct
    from tests.b2b.conftest import rows

    brand, _ = await demo_shop()

    products = await rows(fresh, BrandProduct, brand_id=brand.id)
    assert len(products) == 18
    assert all(p.image_url.startswith(IMAGE_BASE) for p in products)
    assert all(p.in_stock and p.tag_status == "manual" for p in products)
    cardigan = next(p for p in products if p.name == CARDIGAN)
    # The import derives weather seasons from the AW25 collection.
    assert cardigan.collection == "AW25"
    assert sorted(cardigan.seasons) == ["autumn", "winter"]


# --- Audience -------------------------------------------------------------------


async def test_womens_skirt_brings_womens_tops_and_never_the_mens_shirt(
    pg, api, demo_shop, claude
):
    _, auth = await demo_shop()
    skirt = garment_item(
        label="beige pleated skirt",
        category="bottom",
        sub_type="midi_skirt",
        main_colour="beige",
        colour_families=["beige"],
        formality=3,
        seasons=["all"],
        audience="women",
    )

    body = await look(api, auth, claude, skirt)

    assert MENS_SHIRT not in claude.candidate_names()
    assert MENS_SHIRT not in names(body)
    assert {LINEN_SHIRT, FLORAL_BLOUSE} & set(claude.candidate_names())
    assert 3 <= len(body["products"]) <= 5


async def test_mens_shirt_is_a_candidate_when_the_audience_is_unknown(
    pg, api, demo_shop, claude
):
    """Control for the test above: the audience is what keeps it out."""
    _, auth = await demo_shop()
    skirt = garment_item(
        label="beige trousers",
        category="bottom",
        sub_type="trousers",
        main_colour="beige",
        colour_families=["beige"],
        formality=3,
        seasons=["all"],
        audience=None,
    )

    await look(api, auth, claude, skirt)

    assert MENS_SHIRT in claude.candidate_names()


async def test_womens_blouse_scan_shows_no_mens_item(pg, api, demo_shop, claude):
    _, auth = await demo_shop()
    blouse = garment_item(
        label="white blouse",
        category="top",
        sub_type="blouse",
        main_colour="white",
        colour_families=["white"],
        formality=3,
        seasons=["summer"],
        audience="women",
    )

    body = await look(api, auth, claude, blouse)

    assert MENS_SHIRT not in names(body)
    assert all(c["category"] != "top" for c in claude.candidates)
    assert body["products"], body


# --- Swimwear self-complement -------------------------------------------------


async def test_bikini_top_is_completed_by_the_bikini_bottom(pg, api, demo_shop, claude):
    _, auth = await demo_shop()
    top = garment_item(
        label="navy bikini top",
        category="swimwear",
        sub_type="bikini_top",
        main_colour="navy",
        colour_families=["navy"],
        formality=1,
        seasons=["summer"],
    )

    body = await look(api, auth, claude, top)

    assert BIKINI_BOTTOM in names(body)
    assert "Demo Striped Bikini Top" not in claude.candidate_names()
    swim = [c for c in claude.candidates if c["category"] == "swimwear"]
    assert [c["sub_type"] for c in swim] == ["bikini_bottom"]


@pytest.mark.xfail(
    strict=True,
    reason=(
        "BUG P2-11-1: a scanned print only mixes with prints of a DIFFERENT "
        "scale (compatibility_service._pattern_rule_for), so the matching "
        "bottom of a printed bikini set (same stripe, same scale, same "
        "colours) is filtered out, although 3.7a split bikini_top / "
        "bikini_bottom precisely so the two can be matched."
    ),
)
async def test_striped_bikini_top_is_completed_by_its_matching_striped_bottom(
    pg, api, demo_shop, claude
):
    _, auth = await demo_shop()
    top = garment_item(
        label="navy striped bikini top",
        category="swimwear",
        sub_type="bikini_top",
        main_colour="navy",
        colour_families=["navy", "white"],
        pattern="stripe",
        pattern_scale="medium",
        formality=1,
        seasons=["summer"],
    )

    body = await look(api, auth, claude, top)

    assert BIKINI_BOTTOM in names(body)


# --- Dressy looks, metals -----------------------------------------------------


async def test_evening_dress_gets_the_gold_clutch(pg, api, demo_shop, claude):
    _, auth = await demo_shop()
    dress = garment_item(label="black evening dress", formality=4)

    body = await look(api, auth, claude, dress)

    assert CLUTCH in names(body)
    assert TOTE not in claude.candidate_names()  # formality 2: outside 3..5
    assert TRAINERS not in claude.candidate_names()
    # Gold and silver may share a look (one tier lower), 3.7a.
    assert EARRINGS in claude.candidate_names()
    clutch = next(p for p in body["products"] if p["name"] == CLUTCH)
    assert clutch["url"].startswith("https://demo.example/products/")
    assert clutch["image_url"] == f"{IMAGE_BASE}demo-011.svg"
    assert clutch["price"] == "75.00" and clutch["currency"] == "EUR"


async def test_gold_clutch_scan_brings_a_dress(pg, api, demo_shop, claude):
    _, auth = await demo_shop()
    clutch = garment_item(
        label="gold clutch",
        category="bag",
        sub_type="clutch",
        main_colour="gold",
        colour_families=["gold"],
        formality=4,
    )

    body = await look(api, auth, claude, clutch)

    assert FLORAL_DRESS in names(body)
    assert all(c["category"] != "bag" for c in claude.candidates)


# --- Seasons and collections ----------------------------------------------------


async def test_aw25_cardigan_is_excluded_for_a_summer_request(
    pg, api, demo_shop, claude
):
    _, auth = await demo_shop()
    dress = garment_item(
        label="cream day dress",
        main_colour="cream",
        colour_families=["cream"],
        formality=2,
    )

    summer = await look(
        api, auth, claude, dress, "something for summer", {"seasons": ["summer"]}
    )
    assert CARDIGAN not in claude.candidate_names()
    assert CARDIGAN not in names(summer)
    assert COAT not in claude.candidate_names()

    any_season = await look(api, auth, claude, dress)
    assert CARDIGAN in claude.candidate_names()
    assert any_season["products"]


async def test_a_summer_scan_excludes_the_aw25_cardigan_without_any_request(
    pg, api, demo_shop, claude
):
    _, auth = await demo_shop()
    dress = garment_item(
        label="sundress",
        seasons=["summer"],
        formality=2,
        main_colour="cream",
        colour_families=["cream"],
    )

    await look(api, auth, claude, dress)

    assert CARDIGAN not in claude.candidate_names()


# --- Occasion ---------------------------------------------------------------------


async def _add_party_bottom(pg, brand) -> None:
    """A second women's bottom, imported after the demo ones (so later in id
    order), that only differs from the trousers by its 'party' occasion."""
    row = {
        "sku": "demo-x01",
        "name": "Demo Navy Satin Party Trousers",
        "url": "https://demo.example/products/demo-x01",
        "image_url": f"{IMAGE_BASE}demo-x01.svg",
        "price": 95.0,
        "currency": "EUR",
        "category": "bottom",
        "sub_type": "trousers",
        "main_colour": "navy",
        "colour_families": ["navy"],
        "pattern": "solid",
        "pattern_scale": "none",
        "formality": 4,
        "seasons": ["all"],
        "fabric": "satin",
        "audience": "women",
        "occasions": ["party"],
    }
    await catalog_service.import_products(pg, brand, [row], "json", with_tags=True)


BLACK_TOP = dict(
    label="black silk top",
    category="top",
    sub_type="blouse",
    main_colour="black",
    colour_families=["black"],
    formality=4,
    seasons=["all"],
    audience="women",
)


@pytest.mark.parametrize("ranking", ["all", "none"])
async def test_party_occasion_puts_party_products_first(
    pg, api, demo_shop, claude, ranking
):
    """The occasion boosts (ranker order and the deterministic fallback); it
    does not filter: the non-party trousers stay a candidate."""
    brand, auth = await demo_shop()
    await _add_party_bottom(pg, brand)
    claude.ranking = ranking

    plain = await look(api, auth, claude, garment_item(**BLACK_TOP))
    plain_bottoms = [c["name"] for c in claude.candidates if c["category"] == "bottom"]
    party = await look(
        api,
        auth,
        claude,
        garment_item(**BLACK_TOP),
        "for a party",
        {"occasion": "party"},
    )
    party_bottoms = [c["name"] for c in claude.candidates if c["category"] == "bottom"]

    assert plain_bottoms[0] == TROUSERS
    assert party_bottoms[0] == "Demo Navy Satin Party Trousers"
    assert TROUSERS in party_bottoms
    bottoms_shown = [p["name"] for p in party["products"] if p["name"] in party_bottoms]
    assert bottoms_shown == ["Demo Navy Satin Party Trousers"]
    assert plain["products"] and party["products"]
    if ranking == "all":
        rank_prompt = claude.calls[-1]["messages"][0]["content"]
        assert "Occasion: party" in rank_prompt
    else:
        assert all(p["reason"] is None and p["reason_key"] for p in party["products"])


# --- Materials --------------------------------------------------------------------


async def test_no_leather_request_removes_leather_but_keeps_faux_leather(
    pg, api, demo_shop, claude
):
    _, auth = await demo_shop()
    dress = garment_item(label="black dress", formality=3)

    with_leather = await look(api, auth, claude, dress)
    assert ANKLE_BOOTS in claude.candidate_names()

    no_leather = await look(
        api,
        auth,
        claude,
        dress,
        "no leather please",
        {"materials_exclude": ["leather"]},
    )
    assert ANKLE_BOOTS not in claude.candidate_names()
    assert ANKLE_BOOTS not in names(no_leather)
    assert with_leather["products"] and no_leather["products"]


# --- Tenancy ----------------------------------------------------------------------


async def test_two_brands_with_the_same_skus_never_see_each_other(
    pg, api, demo_shop, claude
):
    brand_a, auth_a = await demo_shop("brand-a")
    brand_b, auth_b = await demo_shop("brand-b", image_base="https://cdn-b.test/")
    dress = garment_item(label="black evening dress", formality=4)

    look_a = await look(api, auth_a, claude, dress)
    look_b = await look(api, auth_b, claude, dress)

    assert look_a["products"] and look_b["products"]
    assert all(p["image_url"].startswith(IMAGE_BASE) for p in look_a["products"])
    assert all(
        p["image_url"].startswith("https://cdn-b.test/") for p in look_b["products"]
    )

    # A token from brand A's scan is refused on brand B's session.
    claude.garments = [dress]
    token_a = (await scan(api, auth_a))["recognition_token"]
    crossed = await api.post(
        f"{B2B}/match",
        json={"recognition_token": token_a, "item_id": "i1"},
        headers=auth_b,
    )
    assert crossed.status_code == 403
    assert error_code(crossed) == "recognition_mismatch"


async def test_out_of_stock_demo_products_disappear_from_looks(
    pg, api, demo_shop, claude
):
    brand, auth = await demo_shop()
    rows = _demo_rows()
    clutch_row = next(r for r in rows if r["name"] == CLUTCH)
    await catalog_service.import_products(
        pg, brand, [{**clutch_row, "in_stock": False}], "json", with_tags=True
    )

    await look(
        api, auth, claude, garment_item(label="black evening dress", formality=4)
    )

    assert CLUTCH not in claude.candidate_names()


# --- Quota ------------------------------------------------------------------------


async def test_styling_allowance_is_enforced_at_the_brand_hard_limit(
    pg, api, demo_shop, claude
):
    _, auth = await demo_shop(
        allowances={
            "styling": {"limit": 2, "hard": True},
            "tryon": {"limit": 0, "hard": True},
        }
    )
    claude.garments = [garment_item(formality=4)]

    first = await scan(api, auth)
    await scan(api, auth)
    recognitions_before = claude.tools_called().count("record_garments")
    third = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
    image_match = await api.post(f"{B2B}/match", files=photo(), headers=auth)

    for blocked in (third, image_match):
        assert blocked.status_code == 429, blocked.text
        assert error_code(blocked) == "quota_exceeded"
        assert blocked.json()["error"]["retry_after"] >= 1
    # Refused before the AI is called.
    assert claude.tools_called().count("record_garments") == recognitions_before

    # Matching an item already scanned is counted as `match`, which has no
    # allowance (plan 4.3 /usage: match:{count}), so it still works.
    follow_up = await api.post(
        f"{B2B}/match",
        json={"recognition_token": first["recognition_token"], "item_id": "i1"},
        headers=auth,
    )
    assert follow_up.status_code == 200, follow_up.text


async def test_soft_styling_allowance_only_counts_overage(pg, api, demo_shop, claude):
    _, auth = await demo_shop(
        allowances={
            "styling": {"limit": 1, "hard": False},
            "tryon": {"limit": 0, "hard": True},
        }
    )
    for _ in range(3):
        await scan(api, auth)
