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
        "knitwear",
        "bottom",
        "dress",
        "jumpsuit",
        "outerwear",
        "suit_set",
        "activewear",
        "loungewear",
        "lingerie",
        "swimwear",
        "shoes",
        "bag",
        "jewellery",
        "accessory",
    )
    assert all(len(c) <= 16 for c in v.CATEGORIES)  # brand_products.category


def test_every_category_has_sub_types_and_sub_types_are_unique():
    assert set(v.SUB_TYPES) == set(v.CATEGORIES)
    flat = [sub for subs in v.SUB_TYPES.values() for sub in subs]
    assert len(flat) == len(set(flat)) == len(v.SUB_TYPE_CATEGORY)
    for category, subs in v.SUB_TYPES.items():
        assert subs, category
        for sub in subs:
            assert v.SUB_TYPE_CATEGORY[sub] == category
            assert re.fullmatch(r"[a-z_]{2,48}", sub), sub


def test_colour_families_are_neutrals_chromatic_metallic_and_multi():
    assert len(v.COLOUR_FAMILIES) == 25
    assert set(v.COLOUR_FAMILIES) == (
        set(v.NEUTRALS) | set(v.CHROMATIC) | set(v.METALLICS) | {v.MULTI}
    )
    groups = (set(v.NEUTRALS), set(v.CHROMATIC), set(v.METALLICS))
    assert sum(len(g) for g in groups) == len(set().union(*groups))
    assert v.METALLICS == ("gold", "silver")
    assert all(len(f) <= 16 for f in v.COLOUR_FAMILIES)  # brand_products.main_colour


def test_wheel_places_every_chromatic_family_and_nothing_else():
    assert len(v.WHEEL) == 7
    assert set(v.WHEEL) <= set(v.CHROMATIC)
    assert v.WHEEL == ("red", "orange", "yellow", "green", "blue", "purple", "pink")
    assert set(v.WHEEL_POSITION) == set(v.CHROMATIC)
    assert set(v.WHEEL_PARENT.values()) <= set(v.WHEEL)
    for family in v.NEUTRALS + v.METALLICS + (v.MULTI,):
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
        ("burgundy", "red", 0),  # shades sit on their parent
        ("burgundy", "pink", 1),
        ("coral", "teal", 3),
        ("light_blue", "lilac", 1),
        ("gold", "red", None),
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
        "paisley",
        "camouflage",
        "tie_dye",
        "colour_block",
        "other_print",
    )
    assert all(len(p) <= 16 for p in v.PATTERNS)  # brand_products.pattern
    assert v.PATTERN_SCALES == ("none", "small", "medium", "large")
    assert sorted(v.FORMALITY) == [1, 2, 3, 4, 5]
    assert v.SEASONS == ("spring", "summer", "autumn", "winter", "all")
    assert v.COLLECTION_CODES == ("SS", "AW", "PF", "RS", "HO")
    assert v.AUDIENCES == ("women", "men", "unisex", "kids")
    assert v.FITS == (
        "skinny",
        "slim",
        "regular",
        "relaxed",
        "oversized",
        "wide_leg",
        "cropped",
    )
    assert len(v.OCCASIONS) == 12 and "wedding_guest" in v.OCCASIONS
    assert len(v.MATERIALS) == 20 and v.MATERIALS[-1] == "other"
    assert all(len(m) <= 32 for m in v.MATERIALS)  # brand_products.fabric
    assert all(len(f) <= 12 for f in v.FITS)  # brand_products.fit
    assert v.LANGUAGES == ("en", "zh", "fi", "fr", "es", "si", "ja", "ko")
    assert set(v.CLIENT_EVENT_TYPES) < set(v.EVENT_TYPES)


# --- Complement map -----------------------------------------------------------


def test_complement_map_covers_every_category():
    assert set(v.COMPLEMENT_MAP) == set(v.CATEGORIES)


@pytest.mark.parametrize("scanned", v.CATEGORIES)
def test_complement_targets_are_valid_unique_and_self_only_when_allowed(scanned):
    targets = v.COMPLEMENT_MAP[scanned]
    assert targets, scanned
    assert set(targets) <= set(v.CATEGORIES)
    assert len(targets) == len(set(targets))
    assert (scanned in targets) == (scanned in v.SELF_COMPLEMENT)


@pytest.mark.parametrize(
    "scanned, targets",
    [
        ("top", ("bottom", "outerwear", "shoes", "bag", "jewellery", "accessory")),
        ("knitwear", ("bottom", "outerwear", "shoes", "bag", "jewellery", "accessory")),
        ("bottom", ("top", "knitwear", "outerwear", "shoes", "bag")),
        ("dress", ("outerwear", "knitwear", "shoes", "bag", "jewellery", "accessory")),
        (
            "jumpsuit",
            ("outerwear", "knitwear", "shoes", "bag", "jewellery", "accessory"),
        ),
        ("outerwear", ("top", "bottom", "dress", "knitwear", "accessory")),
        ("suit_set", ("top", "shoes", "bag", "accessory", "jewellery")),
        ("activewear", ("activewear", "shoes", "outerwear", "bag", "accessory")),
        ("loungewear", ("loungewear", "knitwear", "shoes", "accessory")),
        ("lingerie", ("lingerie", "loungewear")),
        ("swimwear", ("swimwear", "accessory", "bag", "shoes", "jewellery")),
        ("shoes", ("dress", "top", "bottom", "outerwear")),
        ("bag", ("dress", "top", "bottom", "outerwear")),
        ("jewellery", ("dress", "top", "jumpsuit", "knitwear")),
        ("accessory", ("dress", "top", "bottom", "outerwear")),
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
        ("lingerie", None),
        ("jewellery", None),
        ("activewear", None),  # depends on the sub-type
        ("suit_set", "one-pieces"),
        ("loungewear", "one-pieces"),
        ("tops", "tops"),  # consumer plural is normalised first
        ("unknown", None),
        (None, None),
    ],
)
def test_tryon_category_for(category, expected):
    assert v.tryon_category_for(category) == expected


@pytest.mark.parametrize(
    "category, sub_type, expected",
    [
        ("activewear", "sports_bra", "tops"),
        ("activewear", "gym leggings", "bottoms"),
        ("activewear", "sports_leggings", "bottoms"),
        ("suit_set", "waistcoat", "tops"),
        ("suit_set", "suit", "one-pieces"),
        ("loungewear", "robe", "tops"),
        ("dress", "sari", None),  # drape not supported by try-on
        ("dress", "maxi_dress", "one-pieces"),
        ("top", "trainers", "tops"),  # sub-type of another category is ignored
        ("lingerie", "bra", None),
        ("swimwear", "bikini_top", None),
    ],
)
def test_tryon_category_for_sub_type(category, sub_type, expected):
    assert v.tryon_category_for(category, sub_type) == expected


def test_tryon_values_are_in_vocabulary():
    assert set(v.TRYON_CATEGORY.values()) == set(v.TRYON_CATEGORIES)
    assert set(v.TRYON_CATEGORY) <= set(v.CATEGORIES)
    assert set(v.TRYON_SUB_TYPE) <= set(v.SUB_TYPE_CATEGORY)
    assert set(v.TRYON_SUB_TYPE.values()) <= set(v.TRYON_CATEGORIES) | {None}
    for category in ("lingerie", "swimwear"):
        assert category not in v.TRYON_CATEGORY
        for sub in v.SUB_TYPES[category]:
            assert v.tryon_category_for(category, sub) is None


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
        ("kurta", "top"),
        ("Sports Bra", "activewear"),
        ("yoga pants", "activewear"),
        ("pyjamas", "loungewear"),
        ("sleepwear", "loungewear"),
        ("tights", "lingerie"),
        ("underwear", "lingerie"),
        ("co-ord", "suit_set"),
        ("Salwar Kameez", "suit_set"),
        ("saree", "dress"),
        ("earrings", "jewellery"),
        ("jewelry", "jewellery"),
        ("wallet", "accessory"),
        ("kaftan", "swimwear"),
        ("sweatshirt", "top"),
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


@pytest.mark.parametrize(
    "raw, category, expected",
    [
        ("Tee", None, "t_shirt"),
        ("sneakers", None, "trainers"),
        ("Chelsea Boots", None, "ankle_boots"),
        ("pencil skirt", None, "midi_skirt"),
        ("skirt", None, None),  # length unknown: category only
        ("bum bag", None, "belt_bag"),
        ("swim trunks", None, "swim_shorts"),
        ("tee", "top", "t_shirt"),
        ("tee", "tops", "t_shirt"),
        ("tee", "shoes", None),
        ("spaceship", None, None),
        (None, None, None),
    ],
)
def test_normalize_sub_type(raw, category, expected):
    assert v.normalize_sub_type(raw, category) == expected


@pytest.mark.parametrize("sub_type", list(v.SUB_TYPE_CATEGORY))
def test_sub_type_is_identity_and_implies_its_category(sub_type):
    assert v.normalize_sub_type(sub_type) == sub_type
    assert v.normalize_category(sub_type) == v.SUB_TYPE_CATEGORY[sub_type]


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
        ("silver", "silver"),
        ("tan", "beige"),
        ("khaki", "olive"),
        ("camel", "camel"),
        ("chocolate", "brown"),
        ("navy", "navy"),
        ("dark blue", "navy"),
        ("light blue", "light_blue"),
        ("teal", "teal"),
        ("denim", "denim"),
        ("burgundy", "burgundy"),
        ("maroon", "burgundy"),
        ("dark red", "red"),
        ("hot pink", "pink"),
        ("fuchsia", "pink"),
        ("coral", "coral"),
        ("rust", "orange"),
        ("mustard", "yellow"),
        ("gold", "gold"),
        ("olive", "olive"),
        ("dark green", "green"),
        ("forest green", "green"),
        ("pale sage", "green"),
        ("lavender", "lilac"),
        ("plum", "purple"),
        ("rose gold", "gold"),
        ("gunmetal", "silver"),
        ("pale blue", "light_blue"),
        ("sky blue", "light_blue"),
        ("tan", "beige"),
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
        ("#800000", "burgundy"),
        ("#008080", "teal"),
        ("#ADD8E6", "light_blue"),
        ("#FF7F50", "coral"),
        ("#808000", "olive"),
        ("#C8A2C8", "lilac"),
        ("FF0000", "red"),
        ("#GGGGGG", None),
        ("decade", None),  # a-f words are not hex without "#"
        ("bed", None),
        ("facade", None),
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
    for name, sub in v._SUB_TYPE_SYNONYMS.items():
        assert sub in v.SUB_TYPE_CATEGORY, name
    for name, material in v._MATERIAL_SYNONYMS.items():
        assert material in v.MATERIALS, name
    for name, fit in v._FIT_SYNONYMS.items():
        assert fit in v.FITS, name
    for name, audience in v._AUDIENCE_SYNONYMS.items():
        assert audience in v.AUDIENCES, name
    for name, occasion in v._OCCASION_SYNONYMS.items():
        assert occasion in v.OCCASIONS, name
    for name, code in v._COLLECTION_SYNONYMS.items():
        assert code in v.COLLECTION_CODES + (v.COLLECTION_CORE,), name


def test_synonym_tables_reject_a_name_under_two_canonicals():
    with pytest.raises(ValueError):
        v._invert({"a": ("x",), "b": ("x",)})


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
        ("tie-dye", "tie_dye"),
        ("paisley", "paisley"),
        ("print", "other_print"),
        ("camo", "camouflage"),
        ("colour block", "colour_block"),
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


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("SS26", "SS26"),
        ("ss 26", "SS26"),
        ("S/S26", "SS26"),
        ("Spring/Summer 2026", "SS26"),
        ("spring-summer 2026", "SS26"),
        ("2026 Autumn/Winter", "AW26"),
        ("FW25", "AW25"),
        ("Fall Winter 2025", "AW25"),
        ("aw2026", "AW26"),
        ("Pre-Fall 2026", "PF26"),
        ("Resort '27", "RS27"),
        ("Cruise 2027", "RS27"),
        ("Holiday 2025 collection", "HO25"),
        ("AW25/26", "AW25"),
        ("FW 2025-26", "AW25"),
        ("Fall/Winter 2025/2026", "AW25"),
        ("summer", "SS"),
        ("pre-fall", "PF"),
        ("core", "core"),
        ("Never out of stock", "core"),
        ("core 26", None),
        ("26", None),
        ("XX26", None),
        ("SS1999", None),
        ("2026 SS26", None),
        ("", None),
        (None, None),
    ],
)
def test_normalize_collection(raw, expected):
    assert v.normalize_collection(raw) == expected
    if expected:
        assert v.COLLECTION_RE.match(expected)
        assert len(expected) <= 8  # brand_products.collection


@pytest.mark.parametrize(
    "collection, expected",
    [
        ("SS26", ["spring", "summer"]),
        ("AW", ["autumn", "winter"]),
        ("PF26", ["autumn"]),
        ("RS27", ["summer"]),
        ("HO25", ["winter"]),
        ("core", ["all"]),
        ("Spring/Summer 2026", []),  # only normalised values
        (None, []),
    ],
)
def test_seasons_for_collection(collection, expected):
    assert v.seasons_for_collection(collection) == expected


@pytest.mark.parametrize(
    "normalize, raw, expected",
    [
        (v.normalize_material, "Polyester", "synthetic"),
        (v.normalize_material, "merino", "wool"),
        (v.normalize_material, "vegan leather", "faux_leather"),
        (v.normalize_material, "Tencel", "viscose"),
        (v.normalize_material, "sequins", "sequin"),
        (v.normalize_material, "unobtainium", None),
        (v.normalize_fit, "loose", "relaxed"),
        (v.normalize_fit, "wide leg", "wide_leg"),
        (v.normalize_fit, "Boxy", "oversized"),
        (v.normalize_fit, "x", None),
        (v.normalize_audience, "Ladies", "women"),
        (v.normalize_audience, "men's", "men"),
        (v.normalize_audience, "Menswear", "men"),
        (v.normalize_audience, "girls", "kids"),
        (v.normalize_audience, "girl", "kids"),
        (v.normalize_audience, "boy", "kids"),
        (v.normalize_audience, "babies", "kids"),
        (v.normalize_audience, "gender neutral", "unisex"),
        (v.normalize_audience, "pets", None),
        (v.normalize_occasion, "office", "work"),
        (v.normalize_occasion, "black tie", "formal"),
        (v.normalize_occasion, "wedding", "wedding_guest"),
        (v.normalize_occasion, "beach", "holiday"),
        (v.normalize_occasion, "x", None),
    ],
)
def test_shop_tag_normalisers(normalize, raw, expected):
    assert normalize(raw) == expected


def test_normalize_occasions_list():
    assert v.normalize_occasions(["office", "work", "gym", "x"]) == ["work", "sport"]
    assert v.normalize_occasions(None) == []


@pytest.mark.parametrize(
    "a, b, ok",
    [
        ("women", "women", True),
        ("women", "men", False),
        ("women", "unisex", True),
        ("unisex", "men", True),
        ("kids", "kids", True),
        ("kids", "unisex", False),
        ("kids", "women", False),
        (None, "men", True),
        ("kids", None, True),
    ],
)
def test_audience_compatible(a, b, ok):
    assert v.audience_compatible(a, b) is ok
    assert v.audience_compatible(b, a) is ok


def test_neutral_and_metallic_helpers():
    assert v.is_neutral("olive") and v.is_neutral("camel")
    assert not v.is_neutral("gold") and v.is_metallic("gold")
    assert not v.is_metallic("grey")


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
    "skipped",  # CatalogProductsUpsertResponse: products not imported
    "failed",  # TaggingRunOut: products counted, not a score
    "pending",
    "measurements",  # size chart cells in cm, from the brand's chart
    "dropped_cells",  # size chart upload: values left out, a count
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
    # Wardrobe Insights: consented-scan counts and their share of the month.
    "wardrobe_cells_deleted",
    "scans",
    "share",
    "min_scans",
    "hidden_items",
    "hidden_pairs",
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
        ("app://demo-brand", True),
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
    assert patch.sub_type == "t_shirt"
    assert patch.seasons == ["summer"]
    patch = s.AdminProductPatch(
        category="bottom",
        sub_type="jeans",
        collection="Spring/Summer 2026",
        fabric="denim",
        audience="women",
        fit="wide_leg",
        occasions=["everyday", "everyday", "travel"],
    )
    assert patch.collection == "SS26"
    assert patch.occasions == ["everyday", "travel"]
    with pytest.raises(ValidationError):
        s.AdminProductPatch(sub_type="spaceship")
    with pytest.raises(ValidationError):
        s.AdminProductPatch(category="shoes", sub_type="jeans")
    with pytest.raises(ValidationError):
        s.AdminProductPatch(collection="sometime")
    with pytest.raises(ValidationError):
        s.AdminProductPatch(audience="ladies")  # API takes the vocabulary only
    with pytest.raises(ValidationError):
        s.AdminProductPatch(fabric="polyester")
    with pytest.raises(ValidationError):
        s.AdminProductPatch(occasions=["work", "space"])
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


@pytest.mark.parametrize(
    "category, sub_type, expected",
    [
        ("outerwear", None, True),
        ("outerwear", "blazer", True),
        ("jacket", "puffer jacket", True),
        ("knitwear", "cardigan", True),
        ("knitwear", "jumper", False),
        ("top", "hoodie", False),
        ("top", None, False),
        ("dress", None, False),
        ("bottom", None, False),
        (None, None, False),
        ("nonsense", None, False),
    ],
)
def test_tryon_bulky_for(category, sub_type, expected):
    from app.b2b.vocabulary import tryon_bulky_for

    assert tryon_bulky_for(category, sub_type) is expected
