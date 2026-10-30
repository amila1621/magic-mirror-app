"""Tests for brand_styling_service: recognise -> match (B2B Implementation Plan,
sections 4.1, 4.2, 5.3, 5.4, 3.7a and 8 "Match" / "Recognition token").

Database tests (real Postgres via TEST_DATABASE_URL) with fake AI clients: the
recognition, filter and ranking calls are monkeypatched on their modules, or a
FakeAnthropicClient is passed through ``client=``.
"""

import logging
import random
import time
from decimal import Decimal
from typing import Any, List, Optional

import jwt
import pytest

from app.b2b import vocabulary as v
from app.b2b.look_types import Garment, ShopperFilters, garment_from_token_item
from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import (
    MAX_RECOGNITION_TOKEN_BYTES,
    decode_recognition_token,
    encode_recognition_token,
)
from app.models.brand_event import BrandEvent
from app.models.brand_usage import BrandUsage
from app.schemas.b2b import MAX_RECOGNIZED_ITEMS
from app.services import b2b_ai_client
from app.services import brand_styling_service as svc
from app.services import compatibility_service as cs
from app.services import garment_recognition_service
from app.services.b2b_ai_client import RankedPick, RankingUnavailable, RankResult
from tests.b2b.conftest import TEST_SESSION_SECRET, rows, unscoped_statements
from tests.fakes.anthropic_fake import (
    FakeAnthropicClient,
    make_response,
    tool_use_block,
)

pytestmark = pytest.mark.asyncio

IMAGE = b"\xff\xd8\xff\xe0fake-jpeg\xff\xd9"
SINHALA_LABEL = "සුදු ලිනන් කමිසය දිගු අත් සහිත ගිම්හාන විලාසිතාව ඇඳුම් කට්ටලය"[:60]
CJK_LABEL = "白色亚麻长袖衬衫夏季休闲款式宽松版型纯棉面料舒适透气百搭单品" * 2


def garment(**overrides: Any) -> Garment:
    values = dict(
        label="white linen shirt",
        category="top",
        sub_type="shirt",
        main_colour="white",
        colour_families=("white",),
        pattern="solid",
        pattern_scale="none",
        formality=2,
        seasons=("summer",),
    )
    values.update(overrides)
    return Garment(**values)


# --- Fixtures -----------------------------------------------------------------


@pytest.fixture
def ctx(make_brand, make_session):
    """``brand, session = await ctx("acme", **brand_fields)``"""

    async def factory(slug: str = "acme", **fields: Any):
        brand = await make_brand(slug, **fields)
        created = await make_session(brand)
        return brand, created.session

    return factory


@pytest.fixture
def product(make_product):
    """In-stock, tagged product with neutral defaults."""

    async def factory(brand, sku: str, **fields: Any):
        values = dict(
            category="bottom",
            sub_type="jeans",
            main_colour="navy",
            colour_families=["navy"],
            pattern="solid",
            pattern_scale="none",
            formality=2,
            seasons=["summer"],
            in_stock=True,
            tag_status="tagged",
            price=Decimal("49.00"),
            currency="EUR",
        )
        values.update(fields)
        return await make_product(brand, sku, **values)

    return factory


@pytest.fixture
def fake_recognition(monkeypatch):
    """``calls = fake_recognition([garment(), ...])`` or an exception to raise.
    ``calls`` collects the kwargs of each call (``exclude`` only on a retry)."""

    def install(result):
        calls: List[dict] = []

        async def fake(image_jpeg, lang, *, client=None, **kwargs):
            calls.append(kwargs)
            if isinstance(result, BaseException):
                raise result
            return list(result)

        monkeypatch.setattr(garment_recognition_service, "recognize", fake)
        return calls

    return install


class RankSpy:
    """Fake rank_candidates: records candidates; picks the first ``n`` or raises."""

    def __init__(self, n: int = 3, error: Optional[Exception] = None) -> None:
        self.n = n
        self.error = error
        self.candidates: List[Any] = []
        self.occasion: Optional[str] = None
        self.calls = 0

    async def __call__(self, item, candidates, **kwargs):
        self.calls += 1
        self.candidates = list(candidates)
        self.occasion = kwargs.get("occasion")
        if self.error is not None:
            raise self.error
        picks = tuple(
            RankedPick(index=i, reason=f"reason {i}")
            for i in range(min(self.n, len(candidates)))
        )
        return RankResult(look_note="A relaxed summer look.", picks=picks)


@pytest.fixture
def rank_spy(monkeypatch):
    def install(spy: Optional[RankSpy] = None) -> RankSpy:
        spy = spy or RankSpy()
        monkeypatch.setattr(b2b_ai_client, "rank_candidates", spy)
        return spy

    return install


@pytest.fixture
def shopper(monkeypatch):
    """``shopper(ShopperFilters(...))``: fake extract_filters result."""

    def install(filters: Optional[ShopperFilters]):
        async def fake(request_text, lang, *, client=None):
            return filters

        monkeypatch.setattr(b2b_ai_client, "extract_filters", fake)

    return install


def token_for(brand, session, items, **kwargs) -> str:
    token, _ = svc.encode_token_for(brand.id, session.public_id, "en", items, **kwargs)
    return token


async def match(db, session, brand, token, item_id="i1", **kwargs):
    kwargs.setdefault("request_text", None)
    kwargs.setdefault("lang", "en")
    return await svc.match_for_item(
        db, session, brand, recognition_token=token, item_id=item_id, **kwargs
    )


async def usage_count(db, brand, feature) -> int:
    found = await rows(db, BrandUsage, brand_id=brand.id, feature=feature)
    return sum(r.count for r in found)


# --- Recognize ----------------------------------------------------------------


async def test_recognize_items_token_usage_and_events(pg, fresh, ctx, fake_recognition):
    brand, session = await ctx()
    fake_recognition(
        [
            garment(hex="#FAFAFA", bbox=(0.1, 0.1, 0.5, 0.4)),
            garment(
                label="blue jeans",
                category="bottom",
                sub_type="jeans",
                main_colour="denim",
                colour_families=("denim", "blue"),
            ),
        ]
    )
    response = await svc.recognize(pg, session, brand, IMAGE, "en")

    assert [i.item_id for i in response.items] == ["i1", "i2"]
    assert response.multi_item is True
    assert response.expires_in == 600
    assert response.items[0].colours[0].hex == "#FAFAFA"
    assert response.items[0].approx_bbox.w == 0.5
    assert [c.family for c in response.items[1].colours] == ["denim", "blue"]

    claims = decode_recognition_token(
        response.recognition_token,
        brand_id=brand.id,
        session_public_id=session.public_id,
    )
    assert [i["id"] for i in claims.items] == ["i1", "i2"]
    assert "bbox" not in str(claims.items) and "hex" not in str(claims.items)

    assert await usage_count(fresh, brand, "styling") == 1
    events = await rows(fresh, BrandEvent, brand_id=brand.id, type="item_scanned")
    assert sorted(e.payload["category"] for e in events) == ["bottom", "top"]
    for e in events:
        assert set(e.payload) == {"category", "main_colour"}
        assert e.session_id == session.id


async def test_recognize_with_exclude_token_passes_its_garments(
    pg, fresh, ctx, fake_recognition
):
    brand, session = await ctx()
    jeans = garment(
        label="blue jeans",
        category="bottom",
        sub_type="jeans",
        main_colour="denim",
        colour_families=("denim", "blue"),
    )
    previous = token_for(brand, session, [garment(), jeans])
    calls = fake_recognition(
        [garment(label="black belt", category="accessory", sub_type="belt")]
    )

    response = await svc.recognize(
        pg, session, brand, IMAGE, "en", exclude_token=previous
    )

    excluded = calls[0]["exclude"]
    assert [g.label for g in excluded] == ["white linen shirt", "blue jeans"]
    assert [g.category for g in excluded] == ["top", "bottom"]
    assert [i.item_id for i in response.items] == ["i1"]
    assert response.recognition_token != previous
    assert await usage_count(fresh, brand, "styling") == 1


async def test_recognize_without_exclude_token_sends_no_exclude(
    pg, ctx, fake_recognition
):
    brand, session = await ctx()
    calls = fake_recognition([garment()])
    await svc.recognize(pg, session, brand, IMAGE, "en")
    assert calls == [{}]


async def test_bad_exclude_token_is_refused_before_usage_is_counted(
    pg, fresh, ctx, make_session, fake_recognition
):
    brand, session = await ctx()
    other = (await make_session(brand)).session
    calls = fake_recognition([garment()])
    expired = token_for(brand, session, [garment()], now=int(time.time()) - 3600)
    cases = [
        ("x" * 40, 401, "recognition_invalid"),
        (expired, 401, "recognition_expired"),
        (token_for(brand, other, [garment()]), 403, "recognition_mismatch"),
    ]
    for token, status, code in cases:
        with pytest.raises(B2BError) as exc:
            await svc.recognize(pg, session, brand, IMAGE, "en", exclude_token=token)
        assert (exc.value.status_code, exc.value.code) == (status, code)
    assert calls == []
    assert await usage_count(fresh, brand, "styling") == 0


async def test_recognize_no_garment_422(pg, ctx, fake_recognition):
    brand, session = await ctx()
    fake_recognition([])
    with pytest.raises(B2BError) as exc:
        await svc.recognize(pg, session, brand, IMAGE, "en")
    assert (exc.value.status_code, exc.value.code) == (422, "no_garment")


async def test_recognize_unavailable_503(pg, ctx, fake_recognition):
    brand, session = await ctx()
    fake_recognition(garment_recognition_service.RecognitionUnavailable("down"))
    with pytest.raises(B2BError) as exc:
        await svc.recognize(pg, session, brand, IMAGE, "en")
    assert (exc.value.status_code, exc.value.code) == (503, "ai_unavailable")


async def test_feature_disabled_403(pg, ctx, fake_recognition):
    brand, session = await ctx(
        enabled_features={"complete_look": False, "style_owned": False, "tryon": False}
    )
    fake_recognition([garment()])
    with pytest.raises(B2BError) as exc:
        await svc.recognize(pg, session, brand, IMAGE, "en")
    assert (exc.value.status_code, exc.value.code) == (403, "feature_disabled")
    with pytest.raises(B2BError) as exc:
        await match(pg, session, brand, "x" * 40)
    assert exc.value.code == "feature_disabled"


def _heavy(label: str, index: int) -> Garment:
    """Every optional attribute at its longest."""
    return Garment(
        label=label,
        category="activewear",
        sub_type="sports_leggings",
        main_colour="light_blue",
        colour_families=("light_blue", "burgundy", "olive", "silver"),
        pattern="colour_block",
        pattern_scale="medium",
        formality=2,
        seasons=("spring", "summer", "autumn", "winter"),
        fabric="faux_leather",
        fit="oversized",
        audience="unisex",
        bbox=(0.1, 0.1, 0.2, 0.2),
        hex="#123456",
    )


@pytest.mark.parametrize("label", [SINHALA_LABEL, CJK_LABEL[:60]])
@pytest.mark.parametrize("heavy", [False, True])
async def test_long_non_latin_labels_fit_2kb(pg, ctx, fake_recognition, label, heavy):
    """Recognition may answer 6 items; the scan keeps the first 4 and the token
    fits 2 KB. The token still shrinks 6 such items (the response-model
    ceiling) below 2 KB."""
    brand, session = await ctx()
    garments = [
        (
            _heavy(label, i)
            if heavy
            else garment(label=label, colour_families=("white", "beige"))
        )
        for i in range(6)
    ]
    fake_recognition(garments)
    response = await svc.recognize(pg, session, brand, IMAGE, "si")

    token = response.recognition_token
    assert len(token.encode("ascii")) <= MAX_RECOGNITION_TOKEN_BYTES
    assert len(response.items) == MAX_RECOGNIZED_ITEMS == 4
    assert all(
        item.label == label for item in response.items
    )  # response keeps full labels
    claims = decode_recognition_token(
        token, brand_id=brand.id, session_public_id=session.public_id
    )
    assert len(claims.items) == 4
    for raw in claims.items:
        rebuilt = garment_from_token_item(raw)
        assert rebuilt is not None
        assert label.startswith(rebuilt.label)

    six, _ = svc.encode_token_for(brand.id, session.public_id, "si", garments)
    assert len(six.encode("ascii")) <= MAX_RECOGNITION_TOKEN_BYTES
    six_claims = decode_recognition_token(
        six, brand_id=brand.id, session_public_id=session.public_id
    )
    assert len(six_claims.items) == 6
    for raw in six_claims.items:
        assert len(garment_from_token_item(raw).label) < len(label)


async def test_shorten_label_drops_dangling_marks():
    # "ශ්‍රී" = sha + virama + ZWJ + ra + ii: cutting after the ZWJ must not leave it.
    assert svc.shorten_label("ශ්‍රී ලංකා", 3) == "ශ"
    assert svc.shorten_label("short", 10) == "short"
    assert svc.shorten_label("abcdef", 0) == "a"


# --- Match: candidates --------------------------------------------------------


async def test_only_in_stock_products_of_same_brand(
    pg, fresh, ctx, product, rank_spy, shopper
):
    brand, session = await ctx("acme")
    other, _ = await ctx("other")
    await product(brand, "a-jeans")
    await product(brand, "a-shoes", category="shoes", sub_type="trainers")
    await product(brand, "a-bag", category="bag", sub_type="tote")
    await product(brand, "a-gone", in_stock=False)
    await product(other, "b-jeans")
    await product(other, "b-shoes", category="shoes", sub_type="trainers")
    shopper(None)
    spy = rank_spy()

    result = await match(pg, session, brand, token_for(brand, session, [garment()]))

    seen = {p.sku for p in spy.candidates}
    assert seen == {"a-jeans", "a-shoes", "a-bag"}
    assert all(p.brand_id == brand.id and p.in_stock for p in spy.candidates)
    assert {c.sku for c in result.products} <= seen
    assert result.look_note == "A relaxed summer look."
    assert all(c.reason and c.reason_key is None for c in result.products)
    assert len(result.look_id) == 32
    assert result.item.item_id == "i1" and result.item.label == "white linen shirt"
    assert await usage_count(fresh, brand, "match") == 1


async def test_same_category_excluded(pg, ctx, product, rank_spy, shopper):
    brand, session = await ctx()
    await product(brand, "tee", category="top", sub_type="t_shirt")
    await product(brand, "blouse", category="top", sub_type="blouse")
    await product(brand, "jeans")
    shopper(None)
    spy = rank_spy()
    await match(pg, session, brand, token_for(brand, session, [garment()]))
    assert {p.sku for p in spy.candidates} == {"jeans"}


async def test_self_complement_needs_other_sub_type(
    pg, ctx, product, rank_spy, shopper
):
    brand, session = await ctx()
    await product(brand, "top2", category="swimwear", sub_type="bikini_top")
    await product(brand, "bottom", category="swimwear", sub_type="bikini_bottom")
    await product(brand, "untyped", category="swimwear", sub_type=None)
    await product(brand, "hat", category="accessory", sub_type="hat")
    shopper(None)
    spy = rank_spy()
    item = garment(category="swimwear", sub_type="bikini_top", label="bikini top")
    await match(pg, session, brand, token_for(brand, session, [item]))
    assert {p.sku for p in spy.candidates} == {"bottom", "hat"}


async def test_audience_never_mixes_women_and_men(pg, ctx, product, rank_spy, shopper):
    brand, session = await ctx()
    await product(brand, "w", audience="women")
    await product(brand, "m", audience="men")
    await product(brand, "u", audience="unisex")
    await product(brand, "k", audience="kids")
    await product(brand, "n", audience=None)
    shopper(None)
    spy = rank_spy()
    item = garment(audience="women")
    await match(pg, session, brand, token_for(brand, session, [item]))
    assert {p.sku for p in spy.candidates} == {"w", "u", "n"}


async def test_occasion_boosts_but_does_not_filter(pg, ctx, product, rank_spy, shopper):
    brand, session = await ctx()
    await product(brand, "plain", formality=4)
    await product(brand, "party", formality=4, occasions=["party"])
    await product(brand, "other-occ", formality=4, occasions=["work"])
    shopper(ShopperFilters(occasion="party"))
    spy = rank_spy(RankSpy(n=1))
    item = garment(formality=4)
    await match(
        pg,
        session,
        brand,
        token_for(brand, session, [item]),
        request_text="for a party",
    )
    skus = [p.sku for p in spy.candidates]
    assert set(skus) == {"plain", "party", "other-occ"}
    assert skus[0] == "party"
    assert spy.occasion == "party"


async def test_sql_matches_python_passes(pg, ctx, make_product):
    """The SQL twin agrees with compatibility_service.passes on random products."""
    brand, _ = await ctx()
    rng = random.Random(20261028)
    products = []
    categories = list(v.CATEGORIES)
    for n in range(160):
        cat = rng.choice(categories)
        products.append(
            await make_product(
                brand,
                f"p{n}",
                category=cat,
                sub_type=rng.choice((None, *v.SUB_TYPES[cat])),
                main_colour=rng.choice((None, *v.COLOUR_FAMILIES)),
                colour_families=rng.sample(list(v.COLOUR_FAMILIES), rng.randint(0, 3)),
                pattern=rng.choice((None, *v.PATTERNS)),
                pattern_scale=rng.choice((None, *v.PATTERN_SCALES)),
                formality=rng.choice((None, 1, 2, 3, 4, 5)),
                seasons=rng.sample(list(v.SEASONS), rng.randint(0, 2)),
                collection=rng.choice((None, "SS26", "AW25", "core", "PF", "XX1")),
                audience=rng.choice((None, *v.AUDIENCES)),
                fabric=rng.choice((None, "linen", "wool", "leather")),
                price=rng.choice((None, Decimal("20.00"), Decimal("90.00"))),
                in_stock=rng.random() > 0.15,
            )
        )
    # Swimwear around the printed set item below, so the matching-set branch
    # (same pattern and scale inside a SELF_COMPLEMENT category) is exercised.
    for n in range(24):
        products.append(
            await make_product(
                brand,
                f"set{n}",
                category="swimwear",
                sub_type=rng.choice((None, *v.SUB_TYPES["swimwear"])),
                main_colour=rng.choice(("navy", "white", "red")),
                colour_families=rng.sample(["navy", "white", "red"], rng.randint(1, 2)),
                pattern=rng.choice(("stripe", "stripe", "floral", "solid")),
                pattern_scale=rng.choice(
                    ("medium", "medium", "small", "large", "none")
                ),
                audience=rng.choice((None, "women")),
            )
        )
    items = [
        garment(),
        garment(
            category="dress",
            sub_type=None,
            main_colour="multi",
            colour_families=("multi", "red", "white"),
            pattern="floral",
            pattern_scale="large",
            formality=3,
            seasons=("spring",),
            audience="women",
        ),
        garment(
            category="swimwear",
            sub_type="bikini_top",
            main_colour="red",
            colour_families=("red",),
        ),
        garment(
            category="swimwear",
            sub_type="bikini_top",
            main_colour="navy",
            colour_families=("navy", "white"),
            pattern="stripe",
            pattern_scale="medium",
        ),
        garment(
            category="bottom",
            sub_type="jeans",
            main_colour="green",
            pattern="stripe",
            pattern_scale="small",
            seasons=(),
        ),
    ]
    shoppers = [
        None,
        ShopperFilters(
            colour_families_exclude=("black",),
            price_max=Decimal("50"),
            materials_exclude=("wool",),
            avoid_prints=True,
            seasons=("winter",),
            occasion="work",
        ),
    ]
    for item in items:
        for sf in shoppers:
            f = cs.merge_filters(cs.build_filter(item), sf)
            got = await svc.load_candidates(pg, brand.id, f, 10_000)
            expected = {p.sku for p in products if cs.passes(f, p)}
            assert {p.sku for p in got} == expected, (item.category, sf)
    printed_set = cs.build_filter(items[3])
    assert any(
        p.sku.startswith("set")
        and (p.pattern, p.pattern_scale) == ("stripe", "medium")
        and cs.passes(printed_set, p)
        for p in products
    ), "the seed must produce at least one matching-set candidate"


async def test_round_robin_across_categories(
    pg, ctx, product, rank_spy, shopper, monkeypatch
):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "B2B_CANDIDATE_LIMIT", 4)
    brand, session = await ctx()
    for n in range(10):
        await product(brand, f"jeans{n}")
    await product(brand, "shoe", category="shoes", sub_type="trainers")
    await product(brand, "bag", category="bag", sub_type="tote")
    shopper(None)
    spy = rank_spy()
    await match(pg, session, brand, token_for(brand, session, [garment()]))
    assert [p.category for p in spy.candidates] == ["bottom", "shoes", "bag", "bottom"]


# --- Match: ranking and fallback ----------------------------------------------


def _pick_response(picks, look_note="Nice."):
    return make_response(
        [tool_use_block("pick_products", {"look_note": look_note, "picks": picks})]
    )


async def test_unknown_refs_dropped_with_real_ranker(pg, ctx, product):
    brand, session = await ctx()
    await product(brand, "jeans")
    await product(brand, "shoe", category="shoes", sub_type="trainers")
    await product(brand, "bag", category="bag", sub_type="tote")
    client = FakeAnthropicClient(
        _pick_response(
            [
                {"ref": "p99", "reason": "ghost"},
                {"ref": "p1", "reason": "r1"},
                {"ref": "p1", "reason": "dup"},
                {"ref": "p2", "reason": "r2"},
                {"ref": "p3", "reason": "r3"},
            ]
        )
    )
    result = await match(
        pg, session, brand, token_for(brand, session, [garment()]), client=client
    )
    assert len(result.products) == 3
    assert len({c.sku for c in result.products}) == 3
    assert [c.reason for c in result.products] == ["r1", "r2", "r3"]


async def test_fallback_on_ranking_error(pg, fresh, ctx, product, rank_spy, shopper):
    brand, session = await ctx()
    await product(
        brand,
        "bag",
        category="bag",
        sub_type="tote",
        main_colour="black",
        colour_families=["black"],
    )
    await product(brand, "shoe", category="shoes", sub_type="trainers")
    await product(brand, "jeans")
    await product(brand, "jeans2", main_colour=None, colour_families=[])
    await product(
        brand,
        "coat",
        category="outerwear",
        sub_type="trench",
        main_colour="beige",
        colour_families=["beige"],
    )
    shopper(None)
    rank_spy(RankSpy(error=RankingUnavailable("x")))
    result = await match(pg, session, brand, token_for(brand, session, [garment()]))

    # best tier per target category, in priority order (bottom, outerwear, shoes, bag)
    assert [c.sku for c in result.products] == ["jeans", "coat", "shoe", "bag"]
    assert result.look_note is None
    for card in result.products:
        assert card.reason is None
        assert card.reason_key in v.REASON_KEYS
    events = await rows(fresh, BrandEvent, brand_id=brand.id, type="match_shown")
    assert sorted(e.sku for e in events) == sorted(c.sku for c in result.products)
    assert {e.look_id for e in events} == {result.look_id}
    assert all(e.payload is None and e.session_id == session.id for e in events)


async def test_fallback_caps_two_accessories_two_jewellery(
    pg, ctx, product, rank_spy, shopper
):
    brand, session = await ctx()
    for n in range(3):
        await product(brand, f"acc{n}", category="accessory", sub_type="scarf")
        await product(brand, f"jew{n}", category="jewellery", sub_type="necklace")
    shopper(None)
    rank_spy(RankSpy(error=RankingUnavailable("x")))
    item = garment(category="dress", sub_type=None, label="dress", formality=2)
    result = await match(pg, session, brand, token_for(brand, session, [item]))
    cats = [c.sku[:3] for c in result.products]
    assert cats.count("acc") == 2 and cats.count("jew") == 2
    assert len(result.products) == 4


async def test_ranker_caps_accessories(pg, ctx, product):
    brand, session = await ctx()
    for n in range(3):
        await product(brand, f"acc{n}", category="accessory", sub_type="scarf")
    await product(brand, "coat", category="outerwear", sub_type="trench")
    client = FakeAnthropicClient(
        _pick_response([{"ref": f"p{i}", "reason": f"r{i}"} for i in range(1, 5)])
    )
    item = garment(category="dress", sub_type=None, label="dress")
    result = await match(
        pg, session, brand, token_for(brand, session, [item]), client=client
    )
    skus = [c.sku for c in result.products]
    assert sum(s.startswith("acc") for s in skus) <= 2
    assert "coat" in skus


async def test_empty_catalog(pg, fresh, ctx, rank_spy, shopper):
    brand, session = await ctx()
    shopper(None)
    spy = rank_spy()
    result = await match(pg, session, brand, token_for(brand, session, [garment()]))
    assert result.empty_reason == "no_candidates"
    assert result.products == []
    assert spy.calls == 0
    assert await usage_count(fresh, brand, "match") == 1
    assert await rows(fresh, BrandEvent, brand_id=brand.id, type="match_shown") == []


async def test_tryon_available(pg, ctx, product, rank_spy, shopper):
    shopper(None)
    rank_spy()
    for tryon_on in (True, False):
        brand, session = await ctx(
            f"b{int(tryon_on)}",
            enabled_features={
                "complete_look": True,
                "style_owned": False,
                "tryon": tryon_on,
            },
        )
        await product(brand, "jeans", tryon_category="bottoms")
        await product(brand, "shoe", category="shoes", sub_type="trainers")
        result = await match(pg, session, brand, token_for(brand, session, [garment()]))
        by_sku = {c.sku: c.tryon_available for c in result.products}
        assert by_sku == {"jeans": tryon_on, "shoe": False}


async def test_image_mode_garments(pg, ctx, product, rank_spy, shopper):
    brand, session = await ctx()
    await product(brand, "jeans")
    shopper(None)
    rank_spy()
    result = await svc.match_for_item(
        pg,
        session,
        brand,
        garments=[garment()],
        item_id="i1",
        request_text=None,
        lang="en",
    )
    assert [c.sku for c in result.products] == ["jeans"]
    with pytest.raises(B2BError) as exc:
        await svc.match_for_item(
            pg,
            session,
            brand,
            garments=[garment()],
            item_id="i2",
            request_text=None,
            lang="en",
        )
    assert exc.value.code == "item_not_found"


# --- Token checks -------------------------------------------------------------


async def _expect(coro, status, code):
    with pytest.raises(B2BError) as exc:
        await coro
    assert (exc.value.status_code, exc.value.code) == (status, code)


async def test_token_tamper_expiry_and_mismatch(
    pg, ctx, make_session, rank_spy, shopper
):
    brand, session = await ctx("acme")
    other_brand, other_session = await ctx("other")
    second_session = (await make_session(brand)).session
    shopper(None)
    rank_spy()
    token = token_for(brand, session, [garment()])

    head, body, sig = token.split(".")
    tampered = ".".join([head, body[:-2] + ("AA" if body[-2:] != "AA" else "BB"), sig])
    await _expect(match(pg, session, brand, tampered), 401, "recognition_invalid")

    forged = jwt.encode(
        jwt.decode(token, options={"verify_signature": False}),
        TEST_SESSION_SECRET,
        algorithm="HS256",
    )
    await _expect(match(pg, session, brand, forged), 401, "recognition_invalid")

    expired = token_for(brand, session, [garment()], now=int(time.time()) - 3600)
    await _expect(match(pg, session, brand, expired), 401, "recognition_expired")

    await _expect(
        match(pg, other_session, other_brand, token), 403, "recognition_mismatch"
    )
    await _expect(match(pg, second_session, brand, token), 403, "recognition_mismatch")
    await _expect(match(pg, session, brand, token, item_id="i2"), 404, "item_not_found")


async def test_sixth_reuse_is_429(pg, fresh, ctx, product, rank_spy, shopper):
    brand, session = await ctx()
    await product(brand, "jeans")
    shopper(None)
    rank_spy()
    token = token_for(brand, session, [garment()])
    for _ in range(5):
        await match(pg, session, brand, token)
    await _expect(match(pg, session, brand, token), 429, "match_limit")
    assert await usage_count(fresh, brand, "match") == 5
    # A new scan gets a fresh budget.
    await match(pg, session, brand, token_for(brand, session, [garment()]))


async def test_reuse_counter_fails_open(monkeypatch, caplog):
    from types import SimpleNamespace

    class Broken:
        def hit(self, *args, **kwargs):
            raise ConnectionError("redis down")

    monkeypatch.setattr(svc, "limiter", SimpleNamespace(limiter=Broken()))
    with caplog.at_level(logging.WARNING):
        assert svc.hit_recognition_reuse("jti", 5, 600) is True
    assert "ConnectionError" in caplog.text


# --- Tenant isolation and logging ---------------------------------------------


async def test_every_query_is_brand_scoped_and_nothing_sensitive_logged(
    pg, ctx, product, fake_recognition, rank_spy, shopper, capture_sql, caplog
):
    brand, session = await ctx()
    await product(brand, "jeans")
    await product(brand, "shoe", category="shoes", sub_type="trainers")
    shopper(ShopperFilters(occasion="work"))
    rank_spy(RankSpy(error=RankingUnavailable("x")))
    fake_recognition([garment(label="secret label text")])
    request_text = "something for my secret meeting"
    with caplog.at_level(logging.DEBUG), capture_sql() as cap:
        recognized = await svc.recognize(pg, session, brand, IMAGE, "en")
        await match(
            pg,
            session,
            brand,
            recognized.recognition_token,
            request_text=request_text,
        )
    assert cap.brand_scoped()
    assert unscoped_statements(cap.statements) == []
    candidate_sql = [s for s, _ in cap.statements if "row_number" in s.lower()]
    assert candidate_sql and "brand_id" in candidate_sql[0]
    assert "in_stock" in candidate_sql[0]
    logged = caplog.text
    assert recognized.recognition_token not in logged
    assert request_text not in logged
    assert "secret label text" not in logged
    assert "fake-jpeg" not in logged


async def test_encode_token_for_still_signs_recognition_tokens():
    # Guard: the token helper uses the recognition secret, not the session one.
    token, jti = encode_recognition_token(
        1, "s" * 32, "en", [{"id": "i1", "cat": "top"}]
    )
    with pytest.raises(jwt.InvalidSignatureError):
        jwt.decode(token, TEST_SESSION_SECRET, algorithms=["HS256"])


def test_one_audience_look_never_mixes_women_and_men():
    from types import SimpleNamespace as P

    women, men = P(audience="women"), P(audience="men")
    unisex, untagged = P(audience="unisex"), P(audience=None)
    assert svc.one_audience_look([men, women, unisex, untagged]) == [
        men,
        unisex,
        untagged,
    ]
    assert svc.one_audience_look([unisex, women, men]) == [unisex, women]
    assert svc.one_audience_look([unisex, untagged]) == [unisex, untagged]
