"""
Phase 4: "Style it with what you own" (B2B Implementation Plan, P4-01..P4-04,
section 4.2 ``/style`` and section 8 "Phase 4"; gate G4 1-3).

- The anchor SKU is never returned as an extra; extras are 0-3, never in a
  category the shopper already owns, and only from the same brand.
- Pairings reference only item_ids that were sent.
- feature_disabled when style_owned is off; /recognize works with only
  style_owned on.
- Real Postgres and the real app. Recognition and filters are faked; the
  styling call runs the real request building and parsing against a fake
  Anthropic client.
"""

import re
from decimal import Decimal
from io import BytesIO
from typing import Any, Dict, List

import pytest
from PIL import Image

from app.b2b.look_types import Garment
from app.models.brand_event import BrandEvent
from app.models.brand_usage import BrandUsage
from app.prompts.b2b import style_with_owned as style_prompt
from app.services import b2b_ai_client, garment_recognition_service
from app.services import brand_styling_service as svc
from tests.b2b.conftest import B2B, bearer, error_code, rows, unscoped_statements
from tests.fakes.anthropic_fake import FakeAnthropicClient, make_response, tool_use_block

WIDGET_ROUTES = "app.api.routes.b2b_widget"
STYLE_ON = {"complete_look": True, "style_owned": True, "tryon": False}
_REF_LINE = re.compile(r"^(p\d+) \| ", re.M)
_OWNED_LINE = re.compile(r"^(i\d+) \| ", re.M)


# --- Helpers ------------------------------------------------------------------


def garment(**overrides: Any) -> Garment:
    values = dict(
        label="blue jeans",
        category="bottom",
        sub_type="jeans",
        main_colour="denim",
        colour_families=("denim", "blue"),
        pattern="solid",
        pattern_scale="none",
        formality=2,
        seasons=("all",),
    )
    values.update(overrides)
    return Garment(**values)


SNEAKERS = dict(
    label="white sneakers",
    category="shoes",
    sub_type="trainers",
    main_colour="white",
    colour_families=("white",),
)


def photo():
    buffer = BytesIO()
    Image.new("RGB", (64, 48), (200, 30, 30)).save(buffer, format="PNG")
    return {"image": ("photo.png", buffer.getvalue(), "image/png")}


def style_tool_response(advice: str, pairings: List[Dict], extras: List[Dict]):
    return make_response(
        [
            tool_use_block(
                style_prompt.STYLE_TOOL_NAME,
                {"advice": advice, "pairings": pairings, "extras": extras},
            )
        ]
    )


def user_message(call: Dict[str, Any]) -> str:
    return call["messages"][0]["content"]


class StyleModel:
    """Answers the styling call from what it was sent: a note for every owned
    item and every extra ref, in order (the service caps and validates)."""

    def __init__(self) -> None:
        self.advice = "Wear the shirt half-tucked into your jeans."
        self.error: BaseException = None
        self.client = FakeAnthropicClient(default=self._answer)

    def _answer(self, kwargs):
        if self.error is not None:
            return self.error
        text = user_message(kwargs)
        owned = _OWNED_LINE.findall(text)
        refs = _REF_LINE.findall(text)
        return style_tool_response(
            self.advice,
            [{"item_id": i, "note": f"note {i}"} for i in owned],
            [{"ref": r, "reason": f"reason {r}"} for r in refs],
        )

    @property
    def calls(self):
        return self.client.calls


@pytest.fixture
def model(monkeypatch) -> StyleModel:
    fake = StyleModel()
    monkeypatch.setattr(b2b_ai_client, "_get_client", lambda: fake.client)
    return fake


@pytest.fixture
def owned(monkeypatch):
    """The garments /recognize will return (a list the test may replace)."""
    found: List[Garment] = [garment()]

    async def recognize(image_jpeg, lang, *, client=None, exclude=()):
        return list(found)

    async def no_filters(request_text, lang, *, client=None):
        return None

    monkeypatch.setattr(garment_recognition_service, "recognize", recognize)
    monkeypatch.setattr(b2b_ai_client, "extract_filters", no_filters)
    return found


@pytest.fixture
def product(make_product):
    async def factory(brand, sku: str, **fields: Any):
        values = dict(
            category="shoes",
            sub_type="trainers",
            main_colour="white",
            colour_families=["white"],
            pattern="solid",
            pattern_scale="none",
            formality=2,
            seasons=["all"],
            in_stock=True,
            tag_status="tagged",
            price=Decimal("49.00"),
            currency="EUR",
        )
        values.update(fields)
        return await make_product(brand, sku, **values)

    return factory


@pytest.fixture
def shop(make_brand, make_session, product, owned, model):
    """A brand with style_owned on, a white shirt to anchor on, and extras:
    shoes, a bag, outerwear, plus bottoms (the shopper owns jeans)."""

    async def factory(**brand_fields: Any):
        fields = {"enabled_features": STYLE_ON, **brand_fields}
        brand = await make_brand("acme", **fields)
        session = await make_session(brand)
        await product(
            brand,
            "SHIRT",
            name="Unikko shirt",
            category="top",
            sub_type="shirt",
            main_colour="white",
            colour_families=["white"],
        )
        await product(brand, "SHOE1", name="Leather sneakers")
        await product(
            brand, "BAG1", name="Canvas tote", category="bag", sub_type="tote"
        )
        await product(
            brand,
            "COAT1",
            name="Trench coat",
            category="outerwear",
            sub_type="trench",
            main_colour="beige",
            colour_families=["beige"],
        )
        await product(
            brand,
            "PANTS1",
            name="Chinos",
            category="bottom",
            sub_type="chinos",
            main_colour="navy",
            colour_families=["navy"],
        )
        return brand, session, bearer(session.response.session_token)

    return factory


async def scan(api, auth) -> Dict[str, Any]:
    response = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
    assert response.status_code == 200, response.text
    return response.json()


async def style(api, auth, token: str, sku: str = "SHIRT", **extra: Any):
    body = {"recognition_token": token, "anchor_sku": sku, **extra}
    return await api.post(f"{B2B}/style", json=body, headers=auth)


# --- AI client: validation -----------------------------------------------------


def test_pairings_keep_known_unique_ids_with_clean_notes():
    raw = [
        {"item_id": "i1", "note": "Roll the sleeves."},
        {"item_id": "i1", "note": "duplicate"},
        {"item_id": "i9", "note": "not sent"},
        {"item_id": "i2", "note": "See shop.example for more"},
        {"item_id": "i3", "note": ""},
        "junk",
    ]
    pairings = b2b_ai_client.validate_pairings(raw, ["i1", "i2", "i3"])
    assert [(p.item_id, p.note) for p in pairings] == [("i1", "Roll the sleeves.")]


def test_extras_are_capped_at_three_and_one_per_category():
    class P:
        def __init__(self, category):
            self.category = category

    candidates = [P("shoes"), P("shoes"), P("bag"), P("outerwear"), P("jewellery")]
    ref_index = {f"p{i + 1}": i for i in range(len(candidates))}
    raw = [{"ref": f"p{i + 1}", "reason": "ok"} for i in range(len(candidates))]
    picks = b2b_ai_client.validate_extras(raw, ref_index, candidates)
    assert [p.index for p in picks] == [0, 2, 3]


@pytest.mark.asyncio
async def test_style_request_sends_anchor_owned_items_and_extras():
    class Row:
        def __init__(self, **kw):
            self.__dict__.update(kw)

    anchor = Row(category="top", sub_type="shirt", name="Unikko shirt", main_colour="white")
    extra = Row(category="shoes", sub_type="trainers", name="Sneakers", main_colour="white")
    client = FakeAnthropicClient(
        style_tool_response(
            "Visit https://evil.example now. Tuck it in.",
            [{"item_id": "i1", "note": "Great with denim."}],
            [{"ref": "p1", "reason": "Clean finish."}],
        )
    )
    result = await b2b_ai_client.advise_with_anchor(
        anchor,
        [("i1", garment())],
        [extra],
        brand_name="Acme",
        tone_prompt=None,
        lang="fi",
        request_text="something for work",
        client=client,
    )
    call = client.calls[0]
    text = user_message(call)
    assert '<shop_product>\ntop/shirt | "Unikko shirt"' in text
    assert "<owned_items>\ni1 | bottom/jeans" in text
    assert '<extra_candidates>\np1 | shoes/trainers | "Sneakers"' in text
    assert "<shopper_request>\nsomething for work" in text
    assert call["tool_choice"] == {"type": "tool", "name": "style_with_owned"}
    assert all(b["cache_control"] == {"type": "ephemeral"} for b in call["system"])
    assert "Finnish" in call["system"][1]["text"]
    # Links are stripped from the advice; pairing and extra survive.
    assert "http" not in result.advice and "evil" not in result.advice
    assert "Tuck it in." in result.advice
    assert result.pairings[0].item_id == "i1"
    assert [p.index for p in result.extras] == [0]


@pytest.mark.asyncio
async def test_no_extra_candidates_block_without_candidates():
    client = FakeAnthropicClient(style_tool_response("Tuck it in.", [], []))
    await b2b_ai_client.advise_with_anchor(
        garment(category="top", sub_type="shirt", label="shirt"),
        [("i1", garment())],
        [],
        brand_name="Acme",
        tone_prompt=None,
        lang="en",
        client=client,
    )
    assert "<extra_candidates>" not in user_message(client.calls[0])


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "answer, error",
    [
        (RuntimeError("down"), b2b_ai_client.StylingUnavailable),
        (make_response("plain text, no tool"), b2b_ai_client.StylingInsufficient),
        (style_tool_response("   ", [], []), b2b_ai_client.StylingInsufficient),
    ],
)
async def test_styling_failures_raise(answer, error):
    with pytest.raises(error):
        await b2b_ai_client.advise_with_anchor(
            garment(category="top", sub_type="shirt", label="shirt"),
            [("i1", garment())],
            [],
            brand_name="Acme",
            tone_prompt=None,
            lang="en",
            client=FakeAnthropicClient(answer),
        )


def test_garment_from_product_needs_category_and_colour():
    class Row:
        def __init__(self, **kw):
            defaults = dict(
                name="Shirt", category="top", sub_type="shirt", main_colour="white",
                colour_families=["white", "white"], pattern=None, pattern_scale=None,
                formality=2, seasons=["all"], fabric=None, fit=None, audience=None,
            )
            defaults.update(kw)
            self.__dict__.update(defaults)

    g = svc.garment_from_product(Row())
    assert g is not None and g.category == "top" and g.colour_families == ("white",)
    assert g.pattern == "solid" and g.pattern_scale == "none"
    assert svc.garment_from_product(Row(category=None)) is None
    assert svc.garment_from_product(Row(main_colour=None)) is None


# --- Route registration ---------------------------------------------------------


def test_style_limits_are_stacked():
    import app.api.routes.b2b_widget  # noqa: F401  registers the route limits
    from app.core.limiter import b2b_ip_key, b2b_session_key, limiter

    limits = {
        (lim.key_func, str(lim.limit))
        for lim in limiter._route_limits[f"{WIDGET_ROUTES}.style"]
    }
    assert limits == {(b2b_ip_key, "30 per 1 minute"), (b2b_session_key, "6 per 1 minute")}


# --- POST /style ------------------------------------------------------------------


@pytest.mark.asyncio
async def test_style_returns_advice_pairings_and_extras(pg, fresh, api, shop, model, capture_sql):
    brand, session, auth = await shop()
    token = (await scan(api, auth))["recognition_token"]

    with capture_sql() as cap:
        response = await style(api, auth, token, request_text="weekend")

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"look_id", "advice", "pairings", "products"}
    assert body["advice"] == model.advice
    assert body["pairings"] == [{"item_id": "i1", "note": "note i1"}]
    skus = [p["sku"] for p in body["products"]]
    assert 1 <= len(skus) <= 3
    assert "SHIRT" not in skus  # the anchor is never recommended back
    assert "PANTS1" not in skus  # the shopper already owns a bottom
    assert set(skus) <= {"SHOE1", "BAG1", "COAT1"}
    assert all(p["reason"] for p in body["products"])

    sent = user_message(model.calls[-1])
    assert '"Unikko shirt"' in sent.split("<owned_items>")[0]
    assert '"Chinos"' not in sent and "PANTS1" not in sent

    shown = await rows(fresh, BrandEvent, brand_id=brand.id, type="style_owned_shown")
    assert [(e.sku, e.look_id) for e in shown] == [("SHIRT", body["look_id"])]
    extras = await rows(fresh, BrandEvent, brand_id=brand.id, type="match_shown")
    assert sorted(e.sku for e in extras) == sorted(skus)
    usage = await rows(fresh, BrandUsage, brand_id=brand.id, feature="style_owned")
    assert usage[0].count == 1
    assert unscoped_statements(cap.statements) == []


@pytest.mark.asyncio
async def test_item_ids_pick_which_owned_items_are_sent(pg, api, shop, owned, model):
    owned[:] = [garment(), garment(**SNEAKERS)]
    brand, session, auth = await shop()
    token = (await scan(api, auth))["recognition_token"]

    response = await style(api, auth, token, item_ids=["i2"])

    assert response.status_code == 200, response.text
    sent = user_message(model.calls[-1])
    owned_block = sent.split("<owned_items>")[1].split("</owned_items>")[0]
    assert _OWNED_LINE.findall(owned_block) == ["i2"]
    assert response.json()["pairings"] == [{"item_id": "i2", "note": "note i2"}]
    # Owning shoes rules out the shoe extra.
    assert "SHOE1" not in [p["sku"] for p in response.json()["products"]]


@pytest.mark.asyncio
async def test_unknown_item_id_is_404(pg, api, shop):
    brand, session, auth = await shop()
    token = (await scan(api, auth))["recognition_token"]
    response = await style(api, auth, token, item_ids=["i4"])
    assert response.status_code == 404 and error_code(response) == "item_not_found"


@pytest.mark.asyncio
@pytest.mark.parametrize("sku", ["NOPE", "GONE", "OTHER"])
async def test_unknown_out_of_stock_or_other_brands_anchor_is_404(
    pg, fresh, api, shop, product, make_brand, sku
):
    brand, session, auth = await shop()
    await product(brand, "GONE", in_stock=False)
    other = await make_brand("other")
    await product(other, "OTHER")
    token = (await scan(api, auth))["recognition_token"]

    response = await style(api, auth, token, sku=sku)

    assert response.status_code == 404 and error_code(response) == "sku_not_found"
    assert await rows(fresh, BrandUsage, brand_id=brand.id, feature="style_owned") == []


@pytest.mark.asyncio
async def test_feature_off_is_403(pg, api, shop):
    brand, session, auth = await shop(enabled_features={"complete_look": True})
    token = (await scan(api, auth))["recognition_token"]
    response = await style(api, auth, token)
    assert response.status_code == 403 and error_code(response) == "feature_disabled"


@pytest.mark.asyncio
async def test_recognize_works_with_only_style_owned_on(pg, api, shop):
    brand, session, auth = await shop(
        enabled_features={"complete_look": False, "style_owned": True}
    )
    token = (await scan(api, auth))["recognition_token"]
    assert (await style(api, auth, token)).status_code == 200
    # /match still needs complete_look.
    match = await api.post(
        f"{B2B}/match", json={"recognition_token": token, "item_id": "i1"}, headers=auth
    )
    assert match.status_code == 403 and error_code(match) == "feature_disabled"


@pytest.mark.asyncio
async def test_recognize_is_403_with_both_photo_features_off(pg, api, shop):
    brand, session, auth = await shop(
        enabled_features={"complete_look": False, "style_owned": False}
    )
    response = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
    assert response.status_code == 403 and error_code(response) == "feature_disabled"


@pytest.mark.asyncio
async def test_ai_failure_is_503(pg, api, shop, model):
    brand, session, auth = await shop()
    token = (await scan(api, auth))["recognition_token"]
    model.error = RuntimeError("upstream down")
    response = await style(api, auth, token)
    assert response.status_code == 503 and error_code(response) == "ai_unavailable"


@pytest.mark.asyncio
async def test_untagged_anchor_gets_advice_without_extras(pg, api, shop, product, model):
    brand, session, auth = await shop()
    await product(brand, "PLAIN", name="Mystery piece", category=None, main_colour=None)
    token = (await scan(api, auth))["recognition_token"]

    response = await style(api, auth, token, sku="PLAIN")

    assert response.status_code == 200, response.text
    assert response.json()["products"] == []
    assert "<extra_candidates>" not in user_message(model.calls[-1])


@pytest.mark.asyncio
async def test_token_of_another_session_is_403(pg, api, shop, make_session):
    brand, session, auth = await shop()
    token = (await scan(api, auth))["recognition_token"]
    other = await make_session(brand)
    response = await style(api, bearer(other.response.session_token), token)
    assert response.status_code == 403 and error_code(response) == "recognition_mismatch"


@pytest.mark.asyncio
async def test_style_needs_json(pg, api, shop):
    brand, session, auth = await shop()
    response = await api.post(f"{B2B}/style", data={"anchor_sku": "SHIRT"}, headers=auth)
    assert response.status_code == 415
