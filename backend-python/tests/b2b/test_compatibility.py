"""
Compatibility rules (plan section 5.4, user decisions in 3.7a; vocabulary.py
wins where the plan disagrees). Pure, table-driven: no database, no network.
"""

import itertools
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.b2b import vocabulary as v
from app.b2b.look_types import Garment, ShopperFilters
from app.services import compatibility_service as cs
from app.services.compatibility_service import (
    HARMONY_RANK,
    LOOK_CATEGORY_CAPS,
    OCCASION_FORMALITY,
    CandidateFilter,
    build_filter,
    harmony,
    merge_filters,
    passes,
    reason_key_for,
    sql_filter_params,
    tier,
)


def G(**overrides) -> Garment:
    values = dict(
        label="Scanned item",
        category="top",
        main_colour="navy",
        pattern="solid",
        pattern_scale="none",
    )
    values.update(overrides)
    return Garment(**values)


def P(**overrides) -> SimpleNamespace:
    values = dict(
        category="bottom",
        sub_type=None,
        main_colour=None,
        colour_families=[],
        pattern=None,
        pattern_scale=None,
        formality=None,
        seasons=[],
        collection=None,
        audience=None,
        fabric=None,
        price=None,
        occasions=[],
        in_stock=True,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


def ok(item: Garment, product: SimpleNamespace) -> bool:
    return passes(build_filter(item), product)


# --- Complement map -----------------------------------------------------------


@pytest.mark.parametrize("category", v.CATEGORIES)
def test_complement_map_row(category):
    """Every row: targets in priority order, each target passes, others fail."""
    item = G(category=category, sub_type=v.SUB_TYPES[category][0])
    f = build_filter(item)
    assert f.categories == v.COMPLEMENT_MAP[category]
    for target in f.categories:
        sub = None
        if target == category:  # SELF_COMPLEMENT: a different known sub-type
            sub = v.SUB_TYPES[category][1]
        assert passes(f, P(category=target, sub_type=sub)), target
    for other in set(v.CATEGORIES) - set(f.categories):
        assert not passes(f, P(category=other)), other


@pytest.mark.parametrize(
    "category", [c for c in v.CATEGORIES if c not in v.SELF_COMPLEMENT]
)
def test_same_category_never_returned_outside_self_complement(category):
    item = G(category=category, sub_type=v.SUB_TYPES[category][0])
    f = build_filter(item)
    assert category not in f.categories
    assert not passes(f, P(category=category, sub_type=v.SUB_TYPES[category][1]))


def test_uncategorised_product_fails():
    assert not ok(G(), P(category=None))


# --- SELF_COMPLEMENT ----------------------------------------------------------


@pytest.mark.parametrize(
    "scanned, product_sub, expected",
    [
        ("bikini_top", "bikini_bottom", True),
        ("bikini_bottom", "bikini_top", True),
        ("bikini_top", "bikini_top", False),  # same sub-type excluded
        ("bikini_top", None, False),  # unknown product sub-type excluded
        ("bikini_top", "trainers", False),  # another category's sub-type
    ],
)
def test_swimwear_self_complement(scanned, product_sub, expected):
    item = G(category="swimwear", sub_type=scanned)
    assert ok(item, P(category="swimwear", sub_type=product_sub)) is expected


@pytest.mark.parametrize("category", v.SELF_COMPLEMENT)
def test_self_complement_unknown_scanned_sub_type_excludes_same_category(category):
    f = build_filter(G(category=category, sub_type=None))
    assert category not in f.categories
    assert f.self_category is None
    assert not passes(f, P(category=category, sub_type=v.SUB_TYPES[category][1]))


@pytest.mark.parametrize("category", v.SELF_COMPLEMENT)
def test_self_complement_different_sub_type_passes(category):
    first, second = v.SUB_TYPES[category][:2]
    f = build_filter(G(category=category, sub_type=first))
    assert f.self_category == category
    assert first not in f.same_category_sub_types
    assert passes(f, P(category=category, sub_type=second))
    assert not passes(f, P(category=category, sub_type=first))


# --- Colour harmony -----------------------------------------------------------


@pytest.mark.parametrize(
    "neutral, chromatic", list(itertools.product(v.NEUTRALS, v.CHROMATIC))
)
def test_neutrals_pair_with_every_chromatic(neutral, chromatic):
    item, product = G(main_colour=neutral), P(main_colour=chromatic)
    assert ok(item, product)
    assert harmony(item, product) == cs.NEUTRAL
    item, product = G(main_colour=chromatic), P(main_colour=neutral)
    assert ok(item, product)
    assert harmony(item, product) == cs.NEUTRAL


@pytest.mark.parametrize(
    "metal, chromatic", list(itertools.product(v.METALLICS, v.CHROMATIC))
)
def test_metallics_pair_with_every_chromatic(metal, chromatic):
    item, product = G(main_colour=chromatic), P(main_colour=metal, category="bag")
    assert ok(item, product)
    assert harmony(item, product) == cs.METALLIC
    item, product = G(main_colour=metal), P(main_colour=chromatic)
    assert ok(item, product)
    assert harmony(item, product) == cs.METALLIC


def test_gold_with_silver_is_one_tier_below_a_single_metal():
    gold_top = G(main_colour="gold")
    silver = P(category="bag", main_colour="silver")
    gold = P(category="bag", main_colour="gold")
    assert ok(gold_top, silver)
    assert harmony(gold_top, silver) == cs.MIXED_METAL
    assert harmony(gold_top, gold) == cs.METALLIC
    assert HARMONY_RANK[cs.MIXED_METAL] == HARMONY_RANK[cs.METALLIC] + 1
    assert tier(gold_top, silver)[1] == tier(gold_top, gold)[1] + 1


def test_gold_detail_on_item_with_silver_product_is_mixed():
    item = G(main_colour="red", colour_families=("red", "gold"))
    assert harmony(item, P(category="bag", main_colour="silver")) == cs.MIXED_METAL


@pytest.mark.parametrize(
    "item_colour, product_colour, expected",
    [
        ("red", "red", cs.TONAL),
        ("burgundy", "red", cs.TONAL),  # shade on its parent's position
        ("teal", "light_blue", cs.TONAL),
        ("coral", "orange", cs.TONAL),
        ("lilac", "purple", cs.TONAL),
        ("black", "black", cs.TONAL),
        ("red", "pink", cs.ANALOGOUS),  # wheel wraps around
        ("red", "orange", cs.ANALOGOUS),
        ("teal", "green", cs.ANALOGOUS),
        ("red", "green", cs.COMPLEMENTARY),
        ("red", "blue", cs.COMPLEMENTARY),
        ("yellow", "purple", cs.COMPLEMENTARY),
    ],
)
def test_harmony_classes_pass(item_colour, product_colour, expected):
    item, product = G(main_colour=item_colour), P(main_colour=product_colour)
    assert ok(item, product)
    assert harmony(item, product) == expected


@pytest.mark.parametrize(
    "item_colour, product_colour",
    [
        ("red", "yellow"),
        ("red", "purple"),
        ("blue", "yellow"),
        ("green", "orange"),
        ("burgundy", "lilac"),
    ],
)
def test_distance_two_without_neutral_is_excluded(item_colour, product_colour):
    assert v.wheel_distance(item_colour, product_colour) == 2
    assert not ok(G(main_colour=item_colour), P(main_colour=product_colour))


def test_distance_two_with_neutral_on_item_is_contrast_ok():
    item = G(main_colour="red", colour_families=("red", "white"))
    product = P(main_colour="yellow")
    assert ok(item, product)
    assert harmony(item, product) == cs.CONTRAST_OK


def test_distance_two_with_neutral_on_product_is_contrast_ok():
    item, product = G(main_colour="red"), P(
        main_colour="yellow", colour_families=["black"]
    )
    assert ok(item, product)
    assert harmony(item, product) == cs.CONTRAST_OK


def test_clashing_main_with_a_harmonising_family_uses_the_family():
    item = G(main_colour="red")
    product = P(main_colour="yellow", colour_families=["yellow", "blue"])
    assert ok(item, product)
    assert harmony(item, product) == cs.COMPLEMENTARY


@pytest.mark.parametrize(
    "product_colour, expected",
    [
        ("red", True),
        ("white", True),
        ("black", True),
        ("gold", True),
        ("blue", False),  # complementary to red, but not in the print
        ("orange", False),  # analogous to red, but not in the print
    ],
)
def test_multi_harmonises_with_own_families_neutrals_and_metals(
    product_colour, expected
):
    item = G(
        main_colour="multi",
        colour_families=("multi", "red", "white"),
        pattern="floral",
        pattern_scale="large",
    )
    assert ok(item, P(main_colour=product_colour)) is expected


def test_empty_product_colours_pass_at_the_lowest_tier():
    item = G(main_colour="red")
    product = P()
    assert ok(item, product)
    assert harmony(item, product) == cs.EMPTY
    worst_passing = max(r for k, r in HARMONY_RANK.items() if k != cs.CLASH)
    assert HARMONY_RANK[cs.EMPTY] == worst_passing


def test_harmony_tier_order():
    order = [
        cs.TONAL,
        cs.ANALOGOUS,
        cs.COMPLEMENTARY,
        cs.METALLIC,
        cs.MIXED_METAL,
        cs.CONTRAST_OK,
        cs.EMPTY,
    ]
    ranks = [HARMONY_RANK[c] for c in order]
    assert ranks == sorted(ranks) and len(set(ranks)) == len(ranks)
    assert HARMONY_RANK[cs.NEUTRAL] == HARMONY_RANK[cs.TONAL]


# --- Print mixing -------------------------------------------------------------


@pytest.mark.parametrize(
    "item_scale, product_pattern, product_scale, product_fams, expected",
    [
        ("large", "stripe", "large", ["red"], False),  # two large prints
        ("large", "dot", "small", ["red", "white"], True),  # shares red
        ("large", "dot", "small", ["blue"], False),  # no shared family
        ("large", "dot", "medium", ["red"], False),  # large needs small
        ("small", "floral", "large", ["red"], True),
        ("small", "check", "medium", ["white"], True),  # shares a neutral
        ("small", "stripe", "small", ["red"], False),  # same scale
        ("medium", "stripe", "medium", ["red"], False),
        ("large", "stripe", None, ["red"], False),  # unknown scale
        ("large", "solid", "none", ["blue"], True),  # solids always mix
        ("large", None, None, ["blue"], True),  # untagged pattern passes
    ],
)
def test_print_mixing(
    item_scale, product_pattern, product_scale, product_fams, expected
):
    item = G(
        main_colour="red",
        colour_families=("red", "white"),
        pattern="floral",
        pattern_scale=item_scale,
    )
    product = P(
        pattern=product_pattern,
        pattern_scale=product_scale,
        colour_families=product_fams,
    )
    assert ok(item, product) is expected


def test_solid_item_accepts_a_large_print():
    item = G(main_colour="navy")
    assert ok(item, P(pattern="floral", pattern_scale="large", colour_families=["red"]))


def _striped_bikini_top(**overrides) -> Garment:
    values = dict(
        category="swimwear",
        sub_type="bikini_top",
        main_colour="navy",
        colour_families=("navy", "white"),
        pattern="stripe",
        pattern_scale="medium",
    )
    values.update(overrides)
    return G(**values)


@pytest.mark.parametrize(
    "item, product, expected",
    [
        (  # the matching bottom of a striped bikini set
            _striped_bikini_top(),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="navy",
                colour_families=["navy", "white"],
                pattern="stripe",
                pattern_scale="medium",
            ),
            True,
        ),
        (  # same print, no shared colour family: not a set
            _striped_bikini_top(),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="red",
                colour_families=["red", "yellow"],
                pattern="stripe",
                pattern_scale="medium",
            ),
            False,
        ),
        (  # same print at another scale still follows the mixing rule
            _striped_bikini_top(),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="navy",
                pattern="stripe",
                pattern_scale="small",
            ),
            True,
        ),
        (  # another print at the same scale is not a set
            _striped_bikini_top(),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="navy",
                pattern="dot",
                pattern_scale="medium",
            ),
            False,
        ),
        (  # same print, same sub-type: never a set
            _striped_bikini_top(),
            P(
                category="swimwear",
                sub_type="bikini_top",
                main_colour="navy",
                pattern="stripe",
                pattern_scale="medium",
            ),
            False,
        ),
        (  # same print, other category: the scale rule is unchanged
            _striped_bikini_top(),
            P(
                category="accessory",
                main_colour="navy",
                pattern="stripe",
                pattern_scale="medium",
            ),
            False,
        ),
        (  # same print as a non-SELF_COMPLEMENT category (top with bottom)
            G(
                category="top",
                sub_type="t_shirt",
                main_colour="navy",
                colour_families=("navy", "white"),
                pattern="stripe",
                pattern_scale="medium",
            ),
            P(
                category="bottom",
                main_colour="navy",
                colour_families=["navy", "white"],
                pattern="stripe",
                pattern_scale="medium",
            ),
            False,
        ),
        (  # floral pyjama pieces
            G(
                category="loungewear",
                sub_type="pyjamas",
                main_colour="pink",
                colour_families=("pink", "white"),
                pattern="floral",
                pattern_scale="small",
            ),
            P(
                category="loungewear",
                sub_type="robe",
                main_colour="pink",
                colour_families=["pink", "white"],
                pattern="floral",
                pattern_scale="small",
            ),
            True,
        ),
        (  # two large prints in one set are one coordinated print
            _striped_bikini_top(pattern_scale="large"),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="navy",
                pattern="stripe",
                pattern_scale="large",
            ),
            True,
        ),
        (  # two large prints across categories stay excluded
            _striped_bikini_top(pattern_scale="large"),
            P(
                category="accessory",
                main_colour="navy",
                pattern="stripe",
                pattern_scale="large",
            ),
            False,
        ),
        (  # scanned print of unknown scale cannot be checked: solids only
            _striped_bikini_top(pattern_scale="none"),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="navy",
                pattern="stripe",
                pattern_scale="none",
            ),
            False,
        ),
    ],
)
def test_matching_sets(item, product, expected):
    assert ok(item, product) is expected


@pytest.mark.parametrize("category", v.SELF_COMPLEMENT)
def test_matching_set_needs_a_known_scanned_sub_type(category):
    item = G(
        category=category,
        sub_type=None,
        main_colour="navy",
        colour_families=("navy",),
        pattern="stripe",
        pattern_scale="medium",
    )
    f = build_filter(item)
    assert f.set_pattern is None
    product = P(
        category=category,
        sub_type=v.SUB_TYPES[category][1],
        main_colour="navy",
        pattern="stripe",
        pattern_scale="medium",
    )
    assert not passes(f, product)


def test_matching_set_ranks_at_the_best_harmony_tier():
    item = _striped_bikini_top(main_colour="gold", colour_families=("gold",))
    bottom = P(
        category="swimwear",
        sub_type="bikini_bottom",
        main_colour="gold",
        pattern="stripe",
        pattern_scale="medium",
    )
    assert harmony(item, bottom) == "metallic"
    assert passes(build_filter(item), bottom)
    assert tier(item, bottom)[1] == HARMONY_RANK["tonal"]
    assert reason_key_for(item, bottom) == "print_balance"


def test_avoid_prints_drops_the_matching_set_print():
    f = merge_filters(
        build_filter(_striped_bikini_top()), ShopperFilters(avoid_prints=True)
    )
    bottom = P(
        category="swimwear",
        sub_type="bikini_bottom",
        main_colour="navy",
        pattern="stripe",
        pattern_scale="medium",
    )
    assert not passes(f, bottom)


# --- Formality ----------------------------------------------------------------


@pytest.mark.parametrize(
    "anchor, product_formality, expected",
    [
        (3, 1, False),
        (3, 2, True),
        (3, 3, True),
        (3, 4, True),
        (3, 5, False),
        (1, 2, True),
        (1, 3, False),
        (5, 4, True),
        (5, 3, False),
        (3, None, True),  # NULL passes, ranked lower
    ],
)
def test_formality_plus_minus_one(anchor, product_formality, expected):
    assert ok(G(formality=anchor), P(formality=product_formality)) is expected


def test_null_formality_sorts_last():
    item = G(formality=3)
    assert tier(item, P(formality=None)) > tier(item, P(formality=3))


def test_unknown_item_formality_has_no_window():
    assert build_filter(G()).formality_range is None
    assert ok(G(), P(formality=5))


# --- Seasons ------------------------------------------------------------------


@pytest.mark.parametrize(
    "seasons, collection, expected",
    [
        (["summer"], None, True),
        (["all"], None, True),
        ([], None, True),  # empty passes
        ([], "AW25", False),  # autumn/winter collection vs summer
        ([], "SS26", True),
        ([], "RS", True),
        ([], "HO25", False),
        ([], "core", True),  # core is all year
        (["winter"], "SS26", False),  # own seasons win over the collection
        (["winter", "summer"], "AW25", True),
    ],
)
def test_seasons(seasons, collection, expected):
    item = G(seasons=("summer",))
    assert ok(item, P(seasons=seasons, collection=collection)) is expected


def test_item_without_seasons_or_all_season_has_no_season_filter():
    for item in (G(), G(seasons=("all",))):
        f = build_filter(item)
        assert f.seasons == () and f.collection_codes == ()
        assert passes(f, P(collection="AW25"))


def test_effective_seasons():
    assert cs.effective_seasons(P(collection="AW25")) == ("autumn", "winter")
    assert cs.effective_seasons(P(seasons=["summer"], collection="AW25")) == ("summer",)
    assert cs.effective_seasons(P()) == ()


# --- Audience -----------------------------------------------------------------

_AUDIENCE_MATRIX = {
    # item audience -> product audiences that pass (None product always passes)
    "women": {"women", "unisex"},
    "men": {"men", "unisex"},
    "unisex": {"women", "men", "unisex"},
    "kids": {"kids"},
    None: {"women", "men", "unisex"},  # unknown item: adult lines only
}


@pytest.mark.parametrize(
    "item_aud, product_aud",
    list(itertools.product(list(_AUDIENCE_MATRIX), [*v.AUDIENCES, None])),
)
def test_audience_matrix(item_aud, product_aud):
    expected = product_aud is None or product_aud in _AUDIENCE_MATRIX[item_aud]
    assert ok(G(audience=item_aud), P(audience=product_aud)) is expected


def test_shopper_audience_only_when_item_unknown_or_compatible():
    unknown = build_filter(G())
    merged = merge_filters(unknown, ShopperFilters(audience="men"))
    assert not passes(merged, P(audience="women"))
    assert passes(merged, P(audience="unisex"))
    women = build_filter(G(audience="women"))
    ignored = merge_filters(women, ShopperFilters(audience="men"))
    assert ignored.audiences_allowed == women.audiences_allowed


# --- Merge --------------------------------------------------------------------

_CORPUS = [
    P(
        category=cat,
        main_colour=colour,
        pattern=pat,
        pattern_scale=scale,
        formality=fo,
        seasons=seasons,
        audience=aud,
        fabric=fab,
        price=price,
    )
    for cat, colour, pat, scale, fo, seasons, aud, fab, price in itertools.product(
        ("bottom", "shoes", "bag", "dress"),
        ("black", "red", "blue", "yellow", None),
        ("solid", "stripe"),
        ("small",),
        (2, 3, None),
        ([], ["winter"]),
        ("women", None),
        ("wool", None),
        (Decimal("40"), Decimal("120"), None),
    )
]

_NARROWING_SHOPPERS = [
    ShopperFilters(categories=("shoes", "bag")),
    ShopperFilters(categories=("dress",)),  # empty intersection: base kept
    ShopperFilters(colour_families_include=("black",)),
    ShopperFilters(colour_families_exclude=("black",)),
    ShopperFilters(seasons=("winter",)),
    ShopperFilters(seasons=("all",)),
    ShopperFilters(price_max=Decimal("50")),
    ShopperFilters(avoid_prints=True),
    ShopperFilters(materials_exclude=("wool",)),
    ShopperFilters(audience="men"),
    ShopperFilters(sub_types=("trainers",)),
    ShopperFilters(
        categories=("bottom",),
        colour_families_include=("red", "blue"),
        price_max=Decimal("100"),
        avoid_prints=True,
    ),
]


@pytest.mark.parametrize("shopper", _NARROWING_SHOPPERS)
def test_merge_never_widens(shopper):
    item = G(main_colour="navy", formality=2, seasons=("summer",), audience="women")
    base = build_filter(item)
    merged = merge_filters(base, shopper)
    for product in _CORPUS:
        if passes(merged, product):
            assert passes(base, product), product


def test_merge_empty_intersection_keeps_base():
    base = build_filter(G())
    assert merge_filters(base, ShopperFilters(categories=("dress",))) == base
    assert merge_filters(base, None) is base


def test_merge_exclude_that_empties_the_palette_is_dropped():
    base = build_filter(
        G(
            main_colour="multi",
            colour_families=("multi",),
            pattern="floral",
            pattern_scale="small",
        )
    )
    everything = tuple(base.colour_families_allowed)
    merged = merge_filters(base, ShopperFilters(colour_families_exclude=everything))
    assert merged.colour_families_exclude == ()


def test_merge_price_takes_the_lower_cap_and_drops_unpriced():
    merged = merge_filters(build_filter(G()), ShopperFilters(price_max=Decimal("50")))
    assert passes(merged, P(price=Decimal("50")))
    assert not passes(merged, P(price=Decimal("50.01")))
    assert not passes(merged, P(price=None))
    again = merge_filters(merged, ShopperFilters(price_max=Decimal("80")))
    assert again.price_max == Decimal("50")


def test_merge_sub_types_outside_targets_are_ignored():
    base = build_filter(G())
    assert merge_filters(base, ShopperFilters(sub_types=("blouse",))).sub_types == ()
    merged = merge_filters(base, ShopperFilters(sub_types=("trainers",)))
    assert passes(merged, P(category="shoes", sub_type="trainers"))
    assert not passes(merged, P(category="bottom", sub_type="jeans"))


@pytest.mark.parametrize(
    "shopper, expected_range",
    [
        (ShopperFilters(occasion="formal"), (4, 5)),
        (ShopperFilters(occasion="sport"), (1, 2)),
        (ShopperFilters(occasion="work"), (2, 4)),
        (ShopperFilters(formality=4), (3, 5)),
        (ShopperFilters(occasion="sport", formality=4), (3, 5)),  # explicit wins
        (ShopperFilters(colour_families_include=("black",)), (1, 3)),  # base kept
    ],
)
def test_occasion_or_formality_reanchors_formality(shopper, expected_range):
    merged = merge_filters(build_filter(G(formality=2)), shopper)
    assert merged.formality_range == expected_range


def test_occasion_boosts_but_does_not_filter():
    item = G(formality=4)
    merged = merge_filters(build_filter(item), ShopperFilters(occasion="party"))
    plain = P(formality=4, occasions=[])
    party = P(formality=4, occasions=["party"])
    work = P(formality=4, occasions=["work"])
    assert passes(merged, plain) and passes(merged, party) and passes(merged, work)
    assert tier(item, party, "party") < tier(item, plain, "party")
    assert tier(item, party, "party") < tier(item, work, "party")
    assert tier(item, plain) == tier(item, party)  # no occasion, no boost


# --- Tier ---------------------------------------------------------------------


def test_tier_complement_priority_comes_first():
    item = G(main_colour="red")
    bottom_clashy = P(category="bottom", main_colour="red", colour_families=["black"])
    shoes_tonal = P(category="shoes", main_colour="red")
    assert tier(item, bottom_clashy) < tier(item, shoes_tonal)
    targets = v.COMPLEMENT_MAP["top"]
    assert tier(item, P(category="bag"))[0] == targets.index("bag")


def test_tier_is_an_internal_int_tuple():
    t = tier(G(), P())
    assert isinstance(t, tuple) and len(t) == 4
    assert all(isinstance(x, int) for x in t)


# --- Reasons ------------------------------------------------------------------


@pytest.mark.parametrize(
    "item, product, expected",
    [
        (G(main_colour="red"), P(main_colour="burgundy"), "tonal"),
        (G(main_colour="red"), P(main_colour="black"), "neutral_base"),
        (G(main_colour="red"), P(main_colour="pink"), "analogous"),
        (G(main_colour="red"), P(main_colour="green"), "complementary"),
        (G(main_colour="red"), P(main_colour="gold"), "colour_match"),
        (G(main_colour="red"), P(), "completes_look"),
        (
            G(
                main_colour="red",
                colour_families=("red", "white"),
                pattern="floral",
                pattern_scale="large",
            ),
            P(pattern="dot", pattern_scale="small", colour_families=["red"]),
            "print_balance",
        ),
        (
            G(
                main_colour="red",
                colour_families=("red", "white"),
                pattern="stripe",
                pattern_scale="small",
            ),
            P(pattern="solid", main_colour="red"),
            "print_balance",
        ),
        (
            _striped_bikini_top(),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="navy",
                pattern="stripe",
                pattern_scale="medium",
            ),
            "print_balance",
        ),
        (  # a solid set of a metallic colour still reads as tonal
            _striped_bikini_top(
                main_colour="gold",
                colour_families=("gold",),
                pattern="solid",
                pattern_scale="none",
            ),
            P(
                category="swimwear",
                sub_type="bikini_bottom",
                main_colour="gold",
                pattern="solid",
                pattern_scale="none",
            ),
            "tonal",
        ),
    ],
)
def test_reason_key_for(item, product, expected):
    key = reason_key_for(item, product)
    assert key == expected
    assert key in v.REASON_KEYS


# --- Constants and SQL parameters ---------------------------------------------


def test_occasion_formality_covers_every_occasion():
    assert set(OCCASION_FORMALITY) == set(v.OCCASIONS)
    assert all(
        v.FORMALITY_MIN <= f <= v.FORMALITY_MAX for f in OCCASION_FORMALITY.values()
    )
    assert OCCASION_FORMALITY["formal"] == 5 and OCCASION_FORMALITY["sport"] == 1


def test_look_category_caps():
    assert set(LOOK_CATEGORY_CAPS) == set(v.CATEGORIES)
    assert LOOK_CATEGORY_CAPS["accessory"] == 2
    assert LOOK_CATEGORY_CAPS["jewellery"] == 2
    others = {
        c: n
        for c, n in LOOK_CATEGORY_CAPS.items()
        if c not in ("accessory", "jewellery")
    }
    assert set(others.values()) == {1}


def test_out_of_stock_fails():
    assert not ok(G(), P(in_stock=False))


def test_sql_filter_params_are_plain_and_mirror_the_filter():
    item = G(
        category="swimwear",
        sub_type="bikini_top",
        main_colour="red",
        colour_families=("red", "white"),
        pattern="floral",
        pattern_scale="large",
        formality=2,
        seasons=("summer",),
        audience="women",
    )
    f = merge_filters(build_filter(item), ShopperFilters(price_max=Decimal("90")))
    params = sql_filter_params(f)
    allowed_types = (list, str, int, Decimal, type(None))
    assert all(isinstance(val, allowed_types) for val in params.values())
    assert params["categories"] == list(f.categories)
    assert params["self_category"] == "swimwear"
    assert "bikini_top" not in params["same_category_sub_types"]
    assert (params["formality_min"], params["formality_max"]) == (1, 3)
    assert params["print_scales_allowed"] == ["small"]
    assert params["seasons"] == ["summer"]
    assert set(params["collection_codes"]) == {"SS", "RS", "core"}
    assert params["audiences_allowed"] == ["women", "unisex"]
    assert params["price_max"] == Decimal("90")
    assert not any("SELECT" in str(val).upper() for val in params.values())


def test_candidate_filter_is_frozen_and_validated():
    f = build_filter(G())
    with pytest.raises(Exception):
        f.categories = ()  # type: ignore[misc]
    with pytest.raises(ValueError):
        CandidateFilter(categories=())
    with pytest.raises(ValueError):
        CandidateFilter(categories=("top",), pattern_rule="nope")
