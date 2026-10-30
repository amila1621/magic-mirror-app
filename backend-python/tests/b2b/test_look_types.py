"""
Garment / ShopperFilters value types and recognition token items
(plan sections 4.1 and 5.1-5.4; vocabulary.py wins where the plan disagrees).

Pure unit tests: no database, no network. Token tests use the b2b_settings
fixture for the recognition secret.
"""

from dataclasses import FrozenInstanceError
from decimal import Decimal

import pytest

from app.b2b import vocabulary as v
from app.b2b.look_types import (
    Garment,
    ShopperFilters,
    garment_from_token_item,
    garment_to_token_item,
)
from app.core.b2b_tokens import (
    MAX_RECOGNITION_TOKEN_BYTES,
    RECOGNITION_ITEM_KEYS,
    decode_recognition_token,
    encode_recognition_token,
)

SID = "a" * 32


def _garment(**overrides):
    values = dict(
        label="Striped linen shirt",
        category="top",
        sub_type="shirt",
        main_colour="navy",
        colour_families=("navy", "white"),
        hex="#1F2A44",
        pattern="stripe",
        pattern_scale="small",
        formality=3,
        seasons=("spring", "summer"),
        fabric="linen",
        fit="relaxed",
        audience="women",
        bbox=(0.1, 0.2, 0.5, 0.4),
    )
    values.update(overrides)
    return Garment(**values)


def _item(**overrides):
    item = garment_to_token_item("i1", _garment())
    item.update(overrides)
    return item


# --- Garment ------------------------------------------------------------------


def test_valid_garment_normalises_lists_to_tuples_and_is_frozen():
    g = _garment(colour_families=["navy", "white", "navy"], seasons=["summer"])
    assert g.colour_families == ("navy", "white")
    assert g.seasons == ("summer",)
    assert hash(g)
    with pytest.raises(FrozenInstanceError):
        g.label = "x"  # type: ignore[misc]


def test_minimal_garment_has_empty_optionals():
    g = Garment(
        label="Bag",
        category="bag",
        main_colour="black",
        pattern="solid",
        pattern_scale="none",
    )
    assert (g.sub_type, g.formality, g.fabric, g.fit, g.audience, g.bbox) == (
        None,
        None,
        None,
        None,
        None,
        None,
    )
    assert g.colour_families == () and g.seasons == ()


@pytest.mark.parametrize(
    "overrides",
    [
        {"label": ""},
        {"label": "   "},
        {"label": None},
        {"label": "x" * 61},
        {"category": "tops"},
        {"category": None},
        {"sub_type": "jeans"},  # a bottom sub-type on a top
        {"sub_type": "tee"},  # a synonym, not a canonical value
        {"main_colour": "gray"},
        {"colour_families": ("navy", "mauve")},
        {"colour_families": ("navy", "white", "red", "blue", "green")},
        {"colour_families": "navy"},
        {"hex": "1F2A44"},
        {"hex": "#12345"},
        {"pattern": "stripes"},
        {"pattern_scale": "huge"},
        {"formality": 0},
        {"formality": 6},
        {"formality": True},
        {"formality": "3"},
        {"seasons": ("fall",)},
        {"fabric": "polyester"},
        {"fit": "loose"},
        {"audience": "ladies"},
        {"bbox": (0.1, 0.2, 0.5)},
        {"bbox": (0.1, 0.2, 1.5, 0.4)},
        {"bbox": (0.1, 0.2, 0.0, 0.4)},
        {"bbox": (0.1, 0.2, float("nan"), 0.4)},
        {"bbox": (0.1, 0.2, True, 0.4)},
    ],
)
def test_invalid_garment_raises(overrides):
    with pytest.raises(ValueError):
        _garment(**overrides)


def test_every_category_accepts_its_own_sub_types_only():
    for category, subs in v.SUB_TYPES.items():
        for sub in subs:
            assert _garment(category=category, sub_type=sub).sub_type == sub
        other = next(s for c, ss in v.SUB_TYPES.items() if c != category for s in ss)
        with pytest.raises(ValueError):
            _garment(category=category, sub_type=other)


# --- ShopperFilters -----------------------------------------------------------


def test_empty_filters_are_valid():
    f = ShopperFilters()
    assert f.occasion is None and f.price_max is None and f.categories == ()


def test_full_filters_are_valid_and_normalised():
    f = ShopperFilters(
        occasion="wedding_guest",
        formality=4,
        seasons=["summer"],
        colour_families_include=["pink", "gold"],
        colour_families_exclude=["black"],
        categories=["dress", "shoes"],
        sub_types=["heels", "midi_dress"],
        materials_exclude=["synthetic"],
        price_max=Decimal("150.00"),
        avoid_prints=True,
        audience="women",
    )
    assert f.categories == ("dress", "shoes")
    assert f.price_max == Decimal("150.00")


def test_integer_price_is_converted_to_decimal():
    assert ShopperFilters(price_max=100).price_max == Decimal(100)


@pytest.mark.parametrize(
    "overrides",
    [
        {"occasion": "wedding"},  # plan 5.2 value; vocabulary says wedding_guest
        {"formality": 9},
        {"seasons": ("fall",)},
        {"colour_families_include": ("mauve",)},
        {"colour_families_exclude": ("gray",)},
        {"categories": ("tops",)},
        {"sub_types": ("tee",)},
        {"materials_exclude": ("polyester",)},
        {"price_max": 99.5},
        {"price_max": Decimal("0")},
        {"price_max": Decimal("-1")},
        {"price_max": Decimal("NaN")},
        {"price_max": True},
        {"avoid_prints": "yes"},
        {"audience": "girls"},
    ],
)
def test_invalid_filters_raise(overrides):
    with pytest.raises(ValueError):
        ShopperFilters(**overrides)


# --- Token items --------------------------------------------------------------


def test_token_item_uses_only_token_keys_and_omits_bbox_and_hex():
    item = garment_to_token_item("i1", _garment())
    assert set(item) <= RECOGNITION_ITEM_KEYS
    assert item == {
        "id": "i1",
        "cat": "top",
        "sub": "shirt",
        "main": "navy",
        "fam": ["navy", "white"],
        "pat": "stripe",
        "ps": "small",
        "fo": 3,
        "sea": ["spring", "summer"],
        "fab": "linen",
        "fit": "relaxed",
        "aud": "women",
        "lbl": "Striped linen shirt",
    }


def test_token_item_omits_empty_optionals():
    g = Garment(
        label="Bag",
        category="bag",
        main_colour="black",
        pattern="solid",
        pattern_scale="none",
    )
    assert garment_to_token_item("i2", g) == {
        "id": "i2",
        "cat": "bag",
        "main": "black",
        "pat": "solid",
        "ps": "none",
        "lbl": "Bag",
    }


def test_token_item_needs_an_id():
    with pytest.raises(ValueError):
        garment_to_token_item("", _garment())


def test_round_trip_through_the_recognition_token(b2b_settings):
    garments = [
        _garment(),
        Garment(
            label="Bag",
            category="bag",
            main_colour="camel",
            pattern="solid",
            pattern_scale="none",
        ),
    ]
    items = [garment_to_token_item(f"i{n}", g) for n, g in enumerate(garments, 1)]
    token, _ = encode_recognition_token(7, SID, "en", items)
    claims = decode_recognition_token(token, brand_id=7, session_public_id=SID)

    rebuilt = [garment_from_token_item(i) for i in claims.items]
    # bbox and hex do not travel in the token; everything else does.
    expected = [Garment(**{**g.__dict__, "bbox": None, "hex": None}) for g in garments]
    assert rebuilt == expected
    assert claims.item("i2")["main"] == "camel"


def test_unknown_optional_values_are_dropped():
    g = garment_from_token_item(
        _item(
            fab="polyester",
            fit="loose",
            aud="martians",
            fo=9,
            fam=["navy", "mauve", "white", "navy"],
            sea=["fall", "summer", 3],
        )
    )
    assert g is not None
    assert (g.fabric, g.fit, g.audience, g.formality) == (None, None, None, None)
    assert g.colour_families == ("navy", "white")
    assert g.seasons == ("summer",)


def test_wrongly_typed_optional_values_are_dropped():
    g = garment_from_token_item(
        _item(fo=True, fam="navy", sea={"summer": 1}, fab=["linen"], sub={"x": 1})
    )
    assert g is not None
    assert g.formality is None and g.colour_families == () and g.seasons == ()
    assert g.fabric is None and g.sub_type is None


def test_more_than_four_colour_families_are_capped():
    g = garment_from_token_item(_item(fam=["navy", "white", "red", "blue", "green"]))
    assert g.colour_families == ("navy", "white", "red", "blue")


def test_sub_type_of_another_category_is_dropped_not_the_item():
    g = garment_from_token_item(_item(cat="top", sub="jeans"))
    assert g is not None
    assert g.category == "top" and g.sub_type is None
    assert g.label == "Striped linen shirt"


def test_missing_optional_keys_are_tolerated():
    g = garment_from_token_item(
        {
            "id": "i1",
            "cat": "dress",
            "main": "red",
            "pat": "floral",
            "ps": "large",
            "lbl": "Dress",
        }
    )
    assert g == Garment(
        label="Dress",
        category="dress",
        main_colour="red",
        pattern="floral",
        pattern_scale="large",
    )


@pytest.mark.parametrize("key", ["lbl", "cat", "main", "pat", "ps"])
def test_missing_required_value_gives_none(key):
    item = _item()
    del item[key]
    assert garment_from_token_item(item) is None


@pytest.mark.parametrize(
    "overrides",
    [
        {"cat": "tops"},
        {"cat": ["top"]},
        {"main": "gray"},
        {"pat": "stripes"},
        {"ps": "huge"},
        {"lbl": ""},
        {"lbl": 42},
        {"lbl": "x" * 61},
    ],
)
def test_invalid_required_value_gives_none(overrides):
    assert garment_from_token_item(_item(**overrides)) is None


@pytest.mark.parametrize("value", [None, [], "top", 3])
def test_non_mapping_gives_none(value):
    assert garment_from_token_item(value) is None


# --- Token size ---------------------------------------------------------------


def _six_items(label):
    g = _garment(label=label, colour_families=("navy", "white", "red", "cream"))
    return [garment_to_token_item(f"i{n}", g) for n in range(1, 7)]


def test_six_items_with_short_english_labels_fit_in_2kb(b2b_settings):
    token, _ = encode_recognition_token(7, SID, "en", _six_items("Striped shirt"))
    assert len(token) <= MAX_RECOGNITION_TOKEN_BYTES


def test_six_items_with_60_char_sinhala_labels_exceed_2kb(b2b_settings):
    """
    Current behaviour, pinned on purpose: JSON escapes each Sinhala character as
    \\uXXXX (6 bytes) before base64, so six full-length (60-char) Sinhala labels
    alone are about 1.8 KB of JSON (about 2.4 KB after base64). With the other
    item fields the token is about 4 KB and encode_recognition_token raises
    ValueError.

    P2-04 (the /recognize route) must shorten labels before encoding (for
    example a per-item byte budget for ``lbl``) so a six-item Sinhala result
    still yields a token. Update this test when it does.
    """
    label = ("නිල් ඉරි සහිත ලිනන් කමිසය " * 3)[:60]
    assert len(label) == 60
    with pytest.raises(ValueError, match="2 KB"):
        encode_recognition_token(7, SID, "si", _six_items(label))
