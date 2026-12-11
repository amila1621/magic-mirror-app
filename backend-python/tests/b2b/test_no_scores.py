"""No numeric scores leave the B2B API (B2B Implementation Plan, section 5.9 and
section 8 "No scores").

1. Every response model in app/schemas/b2b.py (and every model the B2B paths
   of the OpenAPI document reference) has no field named like a score, and
   its only numeric fields are the ones listed here: prices, counts, limits,
   analytics ratios, ids, TTLs and layout values. A new numeric field fails
   this test until it is added to the list on purpose.
2. Real /session, /config, /recognize, /match (JSON and image) and 409
   bodies contain no score-like key and no number outside those fields.
3. The recognition ``confidence`` (an internal enum) never leaves the server:
   not in a response, not in the recognition token. The internal tier and
   harmony classes are never serialised either.
"""

import inspect
import json
import re
import typing
from decimal import Decimal
from io import BytesIO
from typing import Any, Dict, Iterator, List, Set, Tuple

import jwt
import pytest
from PIL import Image
from pydantic import BaseModel

import app.schemas.b2b as schemas
from app.services import catalog_service
from app.services import compatibility_service as cs
from tests.b2b.conftest import B2B, ORIGIN, bearer, brand_key
from tests.b2b.scripted_claude import ScriptedClaude, garment_item

SCORE_LIKE = re.compile(
    r"score|rating|confidence|rank|tier|probab|quality|grade|certaint|likelihood"
    r"|percent|harmony",
    re.I,
)

# Numeric response fields allowed on purpose, per model.
ALLOWED_NUMERIC: Dict[str, Set[str]] = {
    "ErrorDetail": {"retry_after"},
    "Branding": {"radius"},
    "Allowance": {"limit"},
    "BrandConfig": {"min_age"},
    "SessionCreateResponse": {"expires_in"},
    "BBox": {"x", "y", "w", "h"},
    "RecognizeResponse": {"expires_in"},
    "MultipleItemsResponse": {"expires_in"},
    "ProductCard": {"price"},
    "ProductSummary": {"price"},
    # Size chart cells are centimetres from the brand's chart, not scores.
    "SizeChartSize": {"measurements"},
    "SizeChartOut": {"id"},
    "SizeChartUploadOut": {"id", "dropped_cells"},
    "CatalogSyncStarted": {"sync_id"},
    "CatalogSyncOut": {"sync_id"},
    "AdminSyncOut": {"sync_id"},
    "NightlySyncBrand": {"sync_id"},
    # Product counts of one tagging run, not scores.
    "TaggingRunOut": {"tagged", "failed", "pending"},
    "SyncCounts": {
        "added",
        "updated",
        "unchanged",
        "out_of_stock",
        "tag_pending",
        "tagged",
        "tag_failed",
    },
    "CatalogProductsUpsertResponse": {
        "sync_id",
        "added",
        "updated",
        "unchanged",
        "tag_pending",
        "skipped",
    },
    "FeatureAllowanceUsage": {"count", "limit", "overage"},
    "FeatureCountUsage": {"count"},
    "TopSku": {"shown", "clicked", "added"},
    "AnalyticsSummary": {
        "sessions",
        "widget_opens",
        "looks",
        "products_shown",
        "product_clicks",
        "add_to_cart",
        "tryons",
        "click_through_rate",
        "add_to_cart_rate",
    },
    "AdminBrandOut": {"id", "min_age"},
    # Admin catalog view: price and the formality tag (1..5 vocabulary value,
    # admin-only, never shown to shoppers).
    "AdminProductOut": {"price", "formality"},
    "TaggingPollResponse": {"collected"},
    "CleanupResponse": {
        "sessions_deleted",
        "events_deleted",
        "syncs_failed",
        "wardrobe_cells_deleted",
    },
    # Wardrobe Insights: counts of consented scans and their share of the
    # month's consented scans (a ratio of counts, not a score).
    "WardrobeItem": {"scans", "share"},
    "WardrobeTotal": {"scans", "share"},
    "WardrobePair": {"scans", "share"},
    "WardrobeReport": {"min_scans", "scans", "hidden_items", "hidden_pairs"},
}
# Numeric JSON keys a shopper-facing body may hold.
SHOPPER_NUMERIC_KEYS = {
    "expires_in",
    "min_age",
    "radius",
    "retry_after",
    "x",
    "y",
    "w",
    "h",
}
SHOPPER_MODELS = (
    "ErrorResponse",
    "BrandConfig",
    "SessionCreateResponse",
    "RecognizeResponse",
    "MultipleItemsResponse",
    "MatchResponse",
    "StyleResponse",
    "TryonConsentResponse",
    "InsightsConsentResponse",
    "TryonResponse",
    "ProductSummary",
)
# Internal-only words. ("tonal", "analogous", ... are fine: they are reason_key
# i18n keys, vocabulary.REASON_KEYS.)
INTERNAL_WORDS = (
    "confidence",
    "tier",
    "harmony",
    "clash",
    "contrast_ok",
    "mixed_metal",
)


def response_models() -> List[type]:
    return [
        obj
        for obj in vars(schemas).values()
        if inspect.isclass(obj)
        and issubclass(obj, schemas.ResponseModel)
        and obj is not schemas.ResponseModel
    ]


def _leaves(annotation: Any) -> Iterator[Any]:
    origin = typing.get_origin(annotation)
    if origin is typing.Literal:
        return
    if origin is None:
        yield annotation
        return
    for arg in typing.get_args(annotation):
        if not isinstance(arg, (str, int, float)) or isinstance(arg, type):
            yield from _leaves(arg)


def is_numeric(annotation: Any) -> bool:
    return any(
        isinstance(t, type)
        and issubclass(t, (int, float, Decimal))
        and not issubclass(t, bool)
        for t in _leaves(annotation)
    )


def nested_models(annotation: Any) -> Iterator[type]:
    for t in _leaves(annotation):
        if isinstance(t, type) and issubclass(t, BaseModel):
            yield t


# --- 1. Schemas -----------------------------------------------------------------


def test_the_walk_sees_the_phase_2_models():
    names = {m.__name__ for m in response_models()}
    assert {
        "RecognizeResponse",
        "MatchResponse",
        "ProductCard",
        "RecognizedItem",
        "MultipleItemsResponse",
        "BrandConfig",
    } <= names


def test_numeric_detection_works():
    assert is_numeric(typing.Optional[int]) and is_numeric(Decimal)
    assert is_numeric(typing.List[float])
    assert not is_numeric(bool) and not is_numeric(typing.Literal["a", "b"])
    assert not is_numeric(typing.Optional[str])


@pytest.mark.parametrize("model", response_models(), ids=lambda m: m.__name__)
def test_no_score_like_field_names(model):
    assert [f for f in model.model_fields if SCORE_LIKE.search(f)] == []


@pytest.mark.parametrize("model", response_models(), ids=lambda m: m.__name__)
def test_numeric_fields_are_only_the_allowed_ones(model):
    numeric = {
        f for f, info in model.model_fields.items() if is_numeric(info.annotation)
    }
    assert numeric <= ALLOWED_NUMERIC.get(model.__name__, set())


@pytest.mark.parametrize("name", SHOPPER_MODELS)
def test_shopper_facing_models_have_no_numeric_quality_field(name):
    seen: Set[type] = set()
    stack = [getattr(schemas, name)]
    while stack:
        model = stack.pop()
        if model in seen:
            continue
        seen.add(model)
        for field, info in model.model_fields.items():
            if is_numeric(info.annotation):
                assert field in SHOPPER_NUMERIC_KEYS | {"price"}, (
                    model.__name__,
                    field,
                )
            stack.extend(nested_models(info.annotation))


def test_b2b_openapi_schemas_have_no_score_like_properties():
    from app.main import app

    spec = app.openapi()
    b2b_paths = {p: v for p, v in spec["paths"].items() if "/b2b/" in p}
    assert any(p.endswith("/b2b/match") for p in b2b_paths)
    refs = set(re.findall(r'"#/components/schemas/([^"]+)"', json.dumps(b2b_paths)))
    components = spec["components"]["schemas"]
    pending, seen = list(refs), set()
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        dumped = json.dumps(components[name])
        pending += re.findall(r'"#/components/schemas/([^"]+)"', dumped)
        for prop in components[name].get("properties", {}):
            assert not SCORE_LIKE.search(prop), (name, prop)
    assert {"MatchResponse", "ProductCard", "RecognizeResponse"} <= seen


# --- 2 and 3. Real responses ----------------------------------------------------


def score_like_keys(value: Any) -> List[str]:
    if isinstance(value, dict):
        found = [k for k in value if SCORE_LIKE.search(k)]
        for v in value.values():
            found.extend(score_like_keys(v))
        return found
    if isinstance(value, list):
        return [k for v in value for k in score_like_keys(v)]
    return []


def numeric_keys(value: Any, key: str = "") -> List[Tuple[str, Any]]:
    if isinstance(value, dict):
        return [x for k, v in value.items() for x in numeric_keys(v, k)]
    if isinstance(value, list):
        return [x for v in value for x in numeric_keys(v, key)]
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return [(key, value)]
    return []


def assert_no_scores(body: Any) -> None:
    assert score_like_keys(body) == []
    bad = [(k, v) for k, v in numeric_keys(body) if k not in SHOPPER_NUMERIC_KEYS]
    assert bad == []
    # Prices are JSON strings ("49.00"), never numbers.
    for product in body.get("products", []) if isinstance(body, dict) else []:
        assert product["price"] is None or isinstance(product["price"], str)
    dumped = json.dumps(body).lower()
    for word in INTERNAL_WORDS:
        assert f'"{word}"' not in dumped, word
    for value in ("high", "medium", "low"):
        assert f'": "{value}"' not in dumped


def photo() -> Dict[str, Any]:
    buffer = BytesIO()
    Image.new("RGB", (32, 32), (200, 10, 10)).save(buffer, format="JPEG")
    return {"image": ("p.jpg", buffer.getvalue(), "image/jpeg")}


@pytest.mark.asyncio
@pytest.mark.parametrize("ranking", ["all", "none"])
async def test_real_responses_carry_no_scores_and_no_confidence(
    pg, api, make_brand, make_key, monkeypatch, ranking
):
    claude = ScriptedClaude().install(monkeypatch)
    claude.ranking = ranking  # "none": the deterministic fallback path
    claude.filters = {"occasion": "party"}
    claude.garments = [
        garment_item(confidence="high", hex="#111111", bbox=[0.1, 0.2, 0.3, 0.4]),
        garment_item(
            label="gold clutch",
            category="bag",
            sub_type="clutch",
            main_colour="gold",
            colour_families=["gold"],
            confidence="medium",
        ),
        garment_item(label="faint scarf", category="accessory", confidence="low"),
    ]
    brand = await make_brand("acme")
    rows = [
        {
            "sku": f"S{n}",
            "name": f"Piece {n}",
            "url": f"https://shop.example/{n}",
            "image_url": f"https://shop.example/{n}.jpg",
            "price": 10 + n,
            "currency": "EUR",
            "category": cat,
            "main_colour": "black",
            "colour_families": ["black"],
            "pattern": "solid",
            "pattern_scale": "none",
            "formality": 4,
            "seasons": ["all"],
            "occasions": ["party"],
        }
        for n, cat in enumerate(
            ["outerwear", "knitwear", "shoes", "jewellery", "accessory"]
        )
    ]
    await catalog_service.import_products(pg, brand, rows, "json", with_tags=True)
    widget_key = await make_key(brand, "widget")

    session = await api.post(
        f"{B2B}/session",
        json={"host_origin": ORIGIN},
        headers=brand_key(widget_key.key),
    )
    assert session.status_code == 201, session.text
    assert_no_scores(session.json())
    auth = bearer(session.json()["session_token"])
    config = await api.get(f"{B2B}/config", headers=auth)
    assert_no_scores(config.json())

    recognized = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
    assert recognized.status_code == 200, recognized.text
    body = recognized.json()
    assert_no_scores(body)
    # Low confidence was dropped; high and medium are kept, the enum is not.
    assert [i["label"] for i in body["items"]] == ["black jersey dress", "gold clutch"]
    claims = jwt.decode(body["recognition_token"], options={"verify_signature": False})
    assert "conf" not in json.dumps(claims) and '"high"' not in json.dumps(claims)
    assert score_like_keys(claims) == []

    matched = await api.post(
        f"{B2B}/match",
        json={
            "recognition_token": body["recognition_token"],
            "item_id": "i1",
            "request_text": "for a party",
        },
        headers=auth,
    )
    assert matched.status_code == 200, matched.text
    assert len(matched.json()["products"]) >= 3
    assert_no_scores(matched.json())

    conflict = await api.post(f"{B2B}/match", files=photo(), headers=auth)
    assert conflict.status_code == 409
    assert_no_scores(conflict.json())

    claude.garments = claude.garments[:1]
    single = await api.post(f"{B2B}/match", files=photo(), headers=auth)
    assert single.status_code == 200, single.text
    assert_no_scores(single.json())


def test_internal_tier_is_a_plain_tuple_never_a_response_field():
    """tier() is an internal sort key: it is not on ProductCard or MatchResponse."""
    assert "tier" not in schemas.ProductCard.model_fields
    assert "tier" not in schemas.MatchResponse.model_fields
    assert all(isinstance(v, int) for v in cs.HARMONY_RANK.values())
