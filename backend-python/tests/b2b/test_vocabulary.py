"""
B2B vocabulary and schema contract tests (plan sections 3.8, 4, 5.4, 5.9).

Pure unit tests: no database, no network.
"""

import inspect
import re
import typing

import pytest
from pydantic import BaseModel, ValidationError

from app.b2b import vocabulary as v
from app.schemas import b2b as s

# --- Constants ----------------------------------------------------------------


def test_category_list_matches_spec():
    assert v.CATEGORIES == (
        "top",
        "bottom",
        "dress",
        "jumpsuit",
        "outerwear",
        "knitwear",
        "shoes",
        "bag",
        "accessory",
        "swimwear",
    )


def test_colour_families_are_neutrals_chromatic_and_multi():
    assert len(v.COLOUR_FAMILIES) == 16
    assert set(v.COLOUR_FAMILIES) == set(v.NEUTRALS) | set(v.CHROMATIC) | {v.MULTI}
    assert not set(v.NEUTRALS) & set(v.CHROMATIC)


def test_wheel_covers_exactly_the_chromatic_families():
    assert len(v.WHEEL) == 7
    assert set(v.WHEEL) == set(v.CHROMATIC)
    assert v.WHEEL == ("red", "orange", "yellow", "green", "blue", "purple", "pink")
    for family in v.NEUTRALS + (v.MULTI,):
        assert family not in v.WHEEL_POSITION


@pytest.mark.parametrize(
    "a, b, expected",
    [
        ("red", "red", 0),
        ("red", "orange", 1),
        ("red", "pink", 1),  # wraps around
        ("red", "yellow", 2),
        ("red", "green", 3),
        ("orange", "purple", 3),
        ("red", "navy", None),
        ("multi", "red", None),
    ],
)
def test_wheel_distance(a, b, expected):
    assert v.wheel_distance(a, b) == expected


def test_other_vocabularies_match_spec():
    assert v.PATTERNS == (
        "solid",
        "stripe",
        "check",
        "floral",
        "graphic",
        "geometric",
        "dot",
        "animal",
        "abstract",
        "other_print",
    )
    assert v.PATTERN_SCALES == ("none", "small", "medium", "large")
    assert sorted(v.FORMALITY) == [1, 2, 3, 4, 5]
    assert v.SEASONS == ("spring", "summer", "autumn", "winter", "all")
    assert v.LANGUAGES == ("en", "zh", "fi", "fr", "es", "si", "ja", "ko")
    assert set(v.CLIENT_EVENT_TYPES) < set(v.EVENT_TYPES)


# --- Complement map -----------------------------------------------------------


def test_complement_map_covers_every_category():
    assert set(v.COMPLEMENT_MAP) == set(v.CATEGORIES)


@pytest.mark.parametrize("scanned", v.CATEGORIES)
def test_complement_targets_are_valid_unique_and_not_self(scanned):
    targets = v.COMPLEMENT_MAP[scanned]
    assert targets, scanned
    assert set(targets) <= set(v.CATEGORIES)
    assert len(targets) == len(set(targets))
    assert scanned not in targets


@pytest.mark.parametrize(
    "scanned, targets",
    [
        ("top", ("bottom", "outerwear", "shoes", "bag", "accessory")),
        ("knitwear", ("bottom", "outerwear", "shoes", "bag", "accessory")),
        ("bottom", ("top", "knitwear", "outerwear", "shoes", "bag")),
        ("dress", ("outerwear", "knitwear", "shoes", "bag", "accessory")),
        ("jumpsuit", ("outerwear", "knitwear", "shoes", "bag", "accessory")),
        ("outerwear", ("top", "bottom", "dress", "knitwear", "accessory")),
        ("shoes", ("dress", "top", "bottom", "outerwear")),
        ("bag", ("dress", "top", "bottom", "outerwear")),
        ("accessory", ("dress", "top", "bottom", "outerwear")),
        ("swimwear", ("accessory", "bag", "outerwear")),
    ],
)
def test_complement_map_rows_in_priority_order(scanned, targets):
    assert v.COMPLEMENT_MAP[scanned] == targets


def test_complement_map_is_read_only():
    with pytest.raises(TypeError):
        v.COMPLEMENT_MAP["top"] = ()  # type: ignore[index]


# --- Try-on mapping -----------------------------------------------------------


@pytest.mark.parametrize(
    "category, expected",
    [
        ("top", "tops"),
        ("knitwear", "tops"),
        ("outerwear", "tops"),
        ("bottom", "bottoms"),
        ("dress", "one-pieces"),
        ("jumpsuit", "one-pieces"),
        ("shoes", None),
        ("bag", None),
        ("accessory", None),
        ("swimwear", None),
        ("tops", "tops"),  # consumer plural is normalised first
        ("unknown", None),
        (None, None),
    ],
)
def test_tryon_category_for(category, expected):
    assert v.tryon_category_for(category) == expected


def test_tryon_values_are_in_vocabulary():
    assert set(v.TRYON_CATEGORY.values()) == set(v.TRYON_CATEGORIES)
    assert set(v.TRYON_CATEGORY) <= set(v.CATEGORIES)


# --- normalize_category -------------------------------------------------------


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("tops", "top"),
        ("bottoms", "bottom"),
        ("outerwear", "outerwear"),
        ("footwear", "shoes"),
        ("accessories", "accessory"),
        ("dresses", "dress"),
        ("dress", "dress"),
        ("bag", "bag"),
        ("bags", "bag"),
        ("hat", "accessory"),
        ("Hats", "accessory"),
        ("  T-Shirt ", "top"),
        ("jeans", "bottom"),
        ("skirt", "bottom"),
        ("sneakers", "shoes"),
        ("boot", "shoes"),
        ("cardigan", "knitwear"),
        ("sweaters", "knitwear"),
        ("jacket", "outerwear"),
        ("coats", "outerwear"),
        ("romper", "jumpsuit"),
        ("bikini", "swimwear"),
        ("tank_top", "top"),
        ("TOP", "top"),
        ("spaceship", None),
        ("", None),
        (None, None),
        (42, None),
    ],
)
def test_normalize_category(raw, expected):
    assert v.normalize_category(raw) == expected


@pytest.mark.parametrize("category", v.CATEGORIES)
def test_normalize_category_is_identity_on_vocabulary(category):
    assert v.normalize_category(category) == category


# --- colour_family ------------------------------------------------------------


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("black", "black"),
        ("White", "white"),
        ("off-white", "cream"),
        ("ivory", "cream"),
        ("gray", "grey"),
        ("charcoal", "grey"),
        ("silver", "grey"),
        ("tan", "beige"),
        ("khaki", "beige"),
        ("camel", "beige"),
        ("chocolate", "brown"),
        ("navy", "navy"),
        ("dark blue", "navy"),
        ("light blue", "blue"),
        ("teal", "blue"),
        ("denim", "denim"),
        ("burgundy", "red"),
        ("maroon", "red"),
        ("dark red", "red"),
        ("hot pink", "pink"),
        ("fuchsia", "pink"),
        ("coral", "orange"),
        ("rust", "orange"),
        ("mustard", "yellow"),
        ("gold", "yellow"),
        ("olive", "green"),
        ("dark green", "green"),
        ("forest green", "green"),
        ("pale sage", "green"),
        ("lavender", "purple"),
        ("plum", "purple"),
        ("multicolour", "multi"),
        ("Multi", "multi"),
        ("light grey", "grey"),
        ("dusty rose", "pink"),
        ("blues", "blue"),
        ("unobtainium", None),
        ("", None),
        (None, None),
    ],
)
def test_colour_family_names(raw, expected):
    assert v.colour_family(raw) == expected


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("#000000", "black"),
        ("#FFFFFF", "white"),
        ("#fff", "white"),
        ("#808080", "grey"),
        ("#000080", "navy"),
        ("#FF0000", "red"),
        ("#FFC0CB", "pink"),
        ("#FFA500", "orange"),
        ("#FFFF00", "yellow"),
        ("#008000", "green"),
        ("#0000FF", "blue"),
        ("#800080", "purple"),
        ("#D2B48C", "beige"),
        ("#5C4033", "brown"),
        ("FF0000", "red"),
        ("#GGGGGG", None),
    ],
)
def test_colour_family_hex(raw, expected):
    assert v.colour_family(raw) == expected


@pytest.mark.parametrize("family", v.COLOUR_FAMILIES)
def test_colour_family_is_identity_on_vocabulary(family):
    assert v.colour_family(family) == family


def test_every_synonym_maps_into_the_vocabulary():
    for name, family in v._COLOUR_SYNONYMS.items():
        assert family in v.COLOUR_FAMILIES, name
    for name, category in v._CATEGORY_SYNONYMS.items():
        assert category in v.CATEGORIES, name
    for name, pattern in v._PATTERN_SYNONYMS.items():
        assert pattern in v.PATTERNS, name
    for name, season in v._SEASON_SYNONYMS.items():
        assert season in v.SEASONS, name


def test_normalize_colour_families_dedupes_and_drops_unknown():
    assert v.normalize_colour_families(
        ["navy", "Navy", "nope", "#FF0000", "white"]
    ) == [
        "navy",
        "red",
        "white",
    ]
    assert v.normalize_colour_families([]) == []


# --- pattern, season, formality, language -------------------------------------


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("solid", "solid"),
        ("plain", "solid"),
        ("striped", "stripe"),
        ("Stripes", "stripe"),
        ("plaid", "check"),
        ("gingham", "check"),
        ("flowers", "floral"),
        ("logo", "graphic"),
        ("polka dots", "dot"),
        ("leopard", "animal"),
        ("tie-dye", "abstract"),
        ("paisley", "other_print"),
        ("print", "other_print"),
        ("other_print", "other_print"),
        ("velvet", None),
        (None, None),
    ],
)
def test_normalize_pattern(raw, expected):
    assert v.normalize_pattern(raw) == expected


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("none", "none"),
        ("small", "small"),
        ("bold", "large"),
        ("ditsy", "small"),
        ("x", None),
    ],
)
def test_normalize_pattern_scale(raw, expected):
    assert v.normalize_pattern_scale(raw) == expected


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("spring", "spring"),
        ("Summer", "summer"),
        ("fall", "autumn"),
        ("autumn", "autumn"),
        ("winter", "winter"),
        ("all", "all"),
        ("year-round", "all"),
        ("all seasons", "all"),
        ("monsoon", None),
        (None, None),
    ],
)
def test_normalize_season(raw, expected):
    assert v.normalize_season(raw) == expected


def test_normalize_seasons_list():
    assert v.normalize_seasons(["fall", "autumn", "summer", "monsoon"]) == [
        "autumn",
        "summer",
    ]
    assert v.normalize_seasons(None) == []


@pytest.mark.parametrize(
    "raw, expected",
    [
        (1, 1),
        (5, 5),
        ("3", 3),
        (0, None),
        (6, None),
        (True, None),
        (2.5, None),
        (None, None),
    ],
)
def test_normalize_formality(raw, expected):
    assert v.normalize_formality(raw) == expected


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("fi", "fi"),
        ("fi-FI", "fi"),
        ("zh_Hans", "zh"),
        ("EN", "en"),
        ("de", None),
        (None, None),
    ],
)
def test_normalize_language(raw, expected):
    assert v.normalize_language(raw) == expected


# --- Schema contract (section 5.9) --------------------------------------------

_FORBIDDEN_NAME = re.compile(r"score|rating|confidence", re.IGNORECASE)

# Numeric fields allowed in responses: prices, counts, limits, analytics counts
# and ratios, plus plumbing (ids, TTLs, bbox geometry, config numbers).
_NUMERIC_ALLOWED = {
    "price",
    "count",
    "limit",
    "overage",
    "expires_in",
    "retry_after",
    "min_age",
    "radius",
    "id",
    "sync_id",
    "x",
    "y",
    "w",
    "h",
    "formality",  # admin-only vocabulary tag (1-5), not a score
    "added",
    "updated",
    "unchanged",
    "out_of_stock",
    "tag_pending",
    "tagged",
    "tag_failed",
    "sessions",
    "widget_opens",
    "looks",
    "products_shown",
    "product_clicks",
    "add_to_cart",
    "tryons",
    "click_through_rate",
    "add_to_cart_rate",
    "shown",
    "clicked",
    "collected",
    "sessions_deleted",
    "events_deleted",
    "syncs_failed",
}


def _models():
    return [
        obj
        for _, obj in inspect.getmembers(s, inspect.isclass)
        if issubclass(obj, BaseModel) and obj.__module__ == s.__name__
    ]


def _concrete(base):
    return [m for m in _models() if issubclass(m, base) and m is not base]


def _is_numeric(annotation) -> bool:
    if annotation in (int, float) or getattr(annotation, "__name__", "") == "Decimal":
        return True
    return any(_is_numeric(arg) for arg in typing.get_args(annotation))


def test_every_model_is_a_request_or_a_response():
    for model in _models():
        if model in (s.RequestModel, s.ResponseModel):
            continue
        is_request = issubclass(model, s.RequestModel)
        is_response = issubclass(model, s.ResponseModel)
        assert is_request != is_response, model.__name__


def test_response_models_have_no_score_like_fields():
    responses = _concrete(s.ResponseModel)
    assert len(responses) > 20
    for model in responses:
        for name, field in model.model_fields.items():
            for label in (name, field.alias or ""):
                assert not _FORBIDDEN_NAME.search(label), f"{model.__name__}.{label}"


def test_no_model_at_all_has_score_like_fields():
    for model in _models():
        for name in model.model_fields:
            assert not _FORBIDDEN_NAME.search(name), f"{model.__name__}.{name}"


def test_response_numeric_fields_are_allowlisted():
    for model in _concrete(s.ResponseModel):
        for name, field in model.model_fields.items():
            if _is_numeric(field.annotation):
                assert name in _NUMERIC_ALLOWED, f"{model.__name__}.{name}"


def test_admin_brand_out_has_no_raw_feed_url():
    assert "feed_url" not in s.AdminBrandOut.model_fields
    for model in _concrete(s.ResponseModel):
        assert "feed_url" not in model.model_fields, model.__name__


@pytest.mark.parametrize("model", _concrete(s.RequestModel), ids=lambda m: m.__name__)
def test_request_models_forbid_extra_fields(model):
    assert model.model_config.get("extra") == "forbid"
    with pytest.raises(ValidationError) as exc:
        model.model_validate({"__unexpected__": 1})
    assert any(e["type"] == "extra_forbidden" for e in exc.value.errors())


# --- Schema behaviour ---------------------------------------------------------


def _brand_row(**overrides):
    row = {
        "id": 1,
        "slug": "demo",
        "name": "Demo Brand",
        "status": "active",
        "plan": "pilot",
        "branding": {"primary": "#112233"},
        "enabled_features": {
            "complete_look": True,
            "style_owned": False,
            "tryon": False,
        },
        "allowances": {
            "styling": {"limit": 10000, "hard": False},
            "tryon": {"limit": 30, "hard": True},
        },
        "default_language": "en",
        "languages": ["en", "fi"],
        "allowed_origins": ["https://shop.example.com"],
        "image_hosts": ["cdn.example.com"],
        "feed_url": "https://user:pw@feeds.example.com/export.csv?token=SECRET",
        "feed_format": "csv",
        "consent_version": "2026-11",
        "min_age": 16,
        "created_at": "2026-10-28T00:00:00Z",
        "updated_at": "2026-10-28T00:00:00Z",
    }
    row.update(overrides)
    return row


def test_admin_brand_out_masks_feed_url_from_dict_and_object():
    out = s.AdminBrandOut.model_validate(_brand_row())
    assert out.feed_configured is True
    assert out.feed_host == "feeds.example.com"
    dumped = out.model_dump_json()
    assert "SECRET" not in dumped and "pw@" not in dumped and "export.csv" not in dumped

    class Row:
        pass

    row = Row()
    for key, value in _brand_row(feed_url=None).items():
        setattr(row, key, value)
    out = s.AdminBrandOut.model_validate(row)
    assert out.feed_configured is False
    assert out.feed_host is None


@pytest.mark.parametrize(
    "origin, ok",
    [
        ("https://shop.example.com", True),
        ("HTTPS://Shop.Example.com/", True),
        ("https://shop.example.com:8443", True),
        ("http://localhost:5173", True),
        ("app://marimekko", True),
        ("http://shop.example.com", False),
        ("https://shop.example.com/path", False),
        ("*", False),
        ("javascript:alert(1)", False),
    ],
)
def test_session_request_origin(origin, ok):
    payload = {"host_origin": origin}
    if ok:
        assert s.SessionCreateRequest(**payload).host_origin == origin.lower().rstrip(
            "/"
        )
    else:
        with pytest.raises(ValidationError):
            s.SessionCreateRequest(**payload)


@pytest.mark.parametrize(
    "visitor_id, ok",
    [("a" * 16, True), ("a" * 64, True), ("a" * 15, False), ("a" * 65, False)],
)
def test_session_request_visitor_id_length(visitor_id, ok):
    payload = {"host_origin": "https://shop.example.com", "visitor_id": visitor_id}
    if ok:
        s.SessionCreateRequest(**payload)
    else:
        with pytest.raises(ValidationError):
            s.SessionCreateRequest(**payload)


def test_session_request_language_is_lenient_then_normalised():
    req = s.SessionCreateRequest(
        host_origin="https://shop.example.com", language="fi-FI"
    )
    assert req.supported_language == "fi"
    req = s.SessionCreateRequest(host_origin="https://shop.example.com", language="de")
    assert req.supported_language is None


def test_match_request_limits():
    base = {"recognition_token": "x" * 40, "item_id": "i1"}
    s.MatchRequest(**base, request_text="r" * 300)
    with pytest.raises(ValidationError):
        s.MatchRequest(**base, request_text="r" * 301)
    with pytest.raises(ValidationError):
        s.MatchRequest(**{**base, "item_id": "i7"})


def _card(**overrides):
    card = {
        "sku": "A1",
        "name": "Tee",
        "url": "https://shop.example.com/a1",
        "image_url": "https://cdn.example.com/a1.jpg",
        "price": "49.00",
        "currency": "EUR",
        "reason": "Echoes the red in your print.",
        "tryon_available": True,
    }
    card.update(overrides)
    return card


def test_product_card_reason_rules():
    s.ProductCard(**_card())
    s.ProductCard(**_card(reason=None, reason_key="colour_match"))
    with pytest.raises(ValidationError):
        s.ProductCard(**_card(reason=None))
    with pytest.raises(ValidationError):
        s.ProductCard(**_card(reason="r" * 141))
    assert s.ProductCard(**_card()).model_dump(mode="json")["price"] == "49.00"


def test_match_response_empty_reason_consistency():
    look = {"look_id": "a" * 32, "item": {"item_id": "i1", "label": "Red tee"}}
    s.MatchResponse(**look, look_note="n" * 280, products=[_card()] * 3)
    s.MatchResponse(**look, products=[], empty_reason="no_candidates")
    with pytest.raises(ValidationError):
        s.MatchResponse(**look, products=[])
    with pytest.raises(ValidationError):
        s.MatchResponse(**look, products=[_card()], empty_reason="no_candidates")
    with pytest.raises(ValidationError):
        s.MatchResponse(**look, look_note="n" * 281, products=[_card()])


def _item(item_id="i1"):
    return {
        "item_id": item_id,
        "label": "Red floral top",
        "category": "top",
        "colours": [{"family": "red", "hex": "#CC0000"}],
        "pattern": "floral",
        "pattern_scale": "large",
        "approx_bbox": {"x": 0.1, "y": 0.2, "w": 0.5, "h": 0.4},
    }


def test_recognize_response_multi_item_flag_and_vocabulary():
    s.RecognizeResponse(recognition_token="t", multi_item=False, items=[_item()])
    s.RecognizeResponse(
        recognition_token="t", multi_item=True, items=[_item(), _item("i2")]
    )
    with pytest.raises(ValidationError):
        s.RecognizeResponse(recognition_token="t", multi_item=True, items=[_item()])
    with pytest.raises(ValidationError):
        s.RecognizeResponse(
            recognition_token="t",
            multi_item=False,
            items=[{**_item(), "category": "tops"}],
        )


def test_multiple_items_response_is_recognize_shape_plus_error():
    body = s.MultipleItemsResponse(
        recognition_token="t",
        multi_item=True,
        items=[_item(), _item("i2")],
        error={"code": "multiple_items", "message": "Pick one item."},
    ).model_dump()
    assert set(s.RecognizeResponse.model_fields) <= set(body)
    assert body["error"] == {
        "code": "multiple_items",
        "message": "Pick one item.",
        "retry_after": None,
    }


@pytest.mark.parametrize(
    "payload, ok",
    [
        ({"type": "widget_opened"}, True),
        ({"type": "feedback", "value": "up", "look_id": "b" * 32}, True),
        ({"type": "feedback"}, False),
        ({"type": "widget_opened", "value": "down"}, False),
        ({"type": "add_to_cart", "sku": "A1", "look_id": "b" * 32}, True),
        ({"type": "add_to_cart"}, False),
        ({"type": "match_shown", "sku": "A1"}, False),  # server-emitted
        ({"type": "session_started"}, False),
    ],
)
def test_event_request(payload, ok):
    if ok:
        s.EventCreateRequest(**payload)
    else:
        with pytest.raises(ValidationError):
            s.EventCreateRequest(**payload)


def test_error_envelope_shape():
    body = s.ErrorResponse(error={"code": "quota_exceeded", "message": "Limit reached"})
    assert body.model_dump() == {
        "error": {
            "code": "quota_exceeded",
            "message": "Limit reached",
            "retry_after": None,
        }
    }
    with pytest.raises(ValidationError):
        s.ErrorResponse(error={"code": "Not-Snake", "message": "x"})


def test_analytics_query_range():
    s.AnalyticsSummaryQuery.model_validate(
        {"from": "2026-01-01", "to": "2026-04-02"}
    )  # 92 days
    with pytest.raises(ValidationError):
        s.AnalyticsSummaryQuery.model_validate(
            {"from": "2026-01-01", "to": "2026-04-03"}
        )
    with pytest.raises(ValidationError):
        s.AnalyticsSummaryQuery.model_validate(
            {"from": "2026-02-01", "to": "2026-01-01"}
        )


@pytest.mark.parametrize(
    "period, ok", [("2026-11", True), ("2026-13", False), ("26-11", False)]
)
def test_usage_period(period, ok):
    if ok:
        s.UsageQuery(period=period)
    else:
        with pytest.raises(ValidationError):
            s.UsageQuery(period=period)


def test_admin_brand_create_rules():
    brand = s.AdminBrandCreate(
        slug="demo-brand",
        name="Demo",
        languages=["en", "fi", "en"],
        allowed_origins=["HTTPS://Shop.Example.com/"],
        image_hosts=["CDN.example.com"],
    )
    assert brand.languages == ["en", "fi"]
    assert brand.allowed_origins == ["https://shop.example.com"]
    assert brand.image_hosts == ["cdn.example.com"]
    with pytest.raises(ValidationError):
        s.AdminBrandCreate(slug="Demo Brand", name="Demo")
    with pytest.raises(ValidationError):
        s.AdminBrandCreate(
            slug="demo", name="Demo", default_language="fi", languages=["en"]
        )


def test_admin_brand_patch_limits():
    s.AdminBrandPatch(
        tone_prompt="t" * 4000, feed_url="https://feeds.example.com/x.csv"
    )
    with pytest.raises(ValidationError):
        s.AdminBrandPatch(tone_prompt="t" * 4001)
    with pytest.raises(ValidationError):
        s.AdminBrandPatch(branding={"font_family": "x;}</style><script>"})
    with pytest.raises(ValidationError):
        s.AdminBrandPatch(enabled_features={"tryon": True, "chat": True})


def test_admin_product_patch_vocabulary():
    patch = s.AdminProductPatch(sub_type="T-Shirt", seasons=["summer", "summer"])
    assert patch.sub_type == "t-shirt"
    assert patch.seasons == ["summer"]
    with pytest.raises(ValidationError):
        s.AdminProductPatch(category="tops")
    with pytest.raises(ValidationError):
        s.AdminProductPatch(formality=6)
    with pytest.raises(ValidationError):
        s.AdminProductPatch(style_tags=[f"t{i}" for i in range(9)])


def test_product_in_price_precision():
    base = {
        "sku": "A1",
        "name": "Tee",
        "url": "https://x/a",
        "image_url": "https://x/a.jpg",
    }
    s.ProductIn(**base, in_stock=True, price="12.50", currency="EUR")
    with pytest.raises(ValidationError):
        s.ProductIn(**base, in_stock=True, price="12.505")
    with pytest.raises(ValidationError):
        s.ProductIn(**base, price="12.50")  # in_stock is required
