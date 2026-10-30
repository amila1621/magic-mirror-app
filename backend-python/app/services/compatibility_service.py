"""
Compatibility rules for "Complete my look" (B2B Implementation Plan, section 5.4,
with the user decisions in section 3.7a).

Where section 5.4 and ``app.b2b.vocabulary`` disagree, the vocabulary wins: the
complement map, self-complementing categories, colour groups, the harmony wheel,
collections, audiences and occasions are all read from there, never copied.

Flow:

1. ``build_filter(item)`` turns a scanned ``Garment`` into a ``CandidateFilter``.
2. ``merge_filters(base, shopper)`` narrows it with the shopper's request.
3. ``sql_filter_params(f)`` renders the parameters the SQL query (P2-04) binds;
   ``passes(f, product)`` is the Python twin of that query, rule for rule.
4. ``tier(item, product, occasion)`` orders candidates (internal only, never
   serialised); ``reason_key_for`` gives the fallback reason key.

Products are duck-typed on ``BrandProduct`` column names (``category``,
``sub_type``, ``main_colour``, ``colour_families``, ``pattern``,
``pattern_scale``, ``formality``, ``seasons``, ``collection``, ``audience``,
``fabric``, ``price``, ``occasions``, ``in_stock``), so tests can use plain
objects. Missing attributes count as NULL / empty.

Pure Python: no database, no I/O, no framework imports.
"""

import re
from dataclasses import dataclass, replace
from decimal import Decimal
from types import MappingProxyType
from typing import Any, Dict, FrozenSet, Iterable, Mapping, Optional, Tuple

from app.b2b import vocabulary as v
from app.b2b.look_types import Garment, ShopperFilters

# --- Constants ----------------------------------------------------------------

# Formality anchor (1..5, vocabulary.FORMALITY) an occasion implies. A stated
# occasion re-anchors the formality window to anchor +/- 1; it is never a hard
# filter on brand_products.occasions (user decision, section 3.7a).
#   1 lounge/sport:   sport, home
#   2 casual:         everyday, travel, outdoor, festival, holiday
#   3 smart casual:   date_night, work
#   4 dressy:         party, wedding_guest
#   5 formal/evening: formal
OCCASION_FORMALITY: Mapping[str, int] = MappingProxyType(
    {
        "sport": 1,
        "home": 1,
        "everyday": 2,
        "travel": 2,
        "outdoor": 2,
        "festival": 2,
        "holiday": 2,
        "date_night": 3,
        "work": 3,
        "party": 4,
        "wedding_guest": 4,
        "formal": 5,
    }
)

# Most pieces of one category a look may hold (user decision, section 3.7a):
# two accessories and two pieces of jewellery, one of everything else.
LOOK_CATEGORY_CAPS: Mapping[str, int] = MappingProxyType(
    {cat: (2 if cat in ("accessory", "jewellery") else 1) for cat in v.CATEGORIES}
)

# Pattern rules held by CandidateFilter.pattern_rule.
PATTERN_ANY = "any"  # scanned item is solid (or unknown): any pattern passes
PATTERN_MIX = "mix"  # scanned item is a print: solids, or a print that mixes
PATTERN_SOLID_ONLY = "solid_only"  # shopper asked to avoid prints
PATTERN_RULES: Tuple[str, ...] = (PATTERN_ANY, PATTERN_MIX, PATTERN_SOLID_ONLY)
# Scales a print can be checked at ("none" and NULL cannot).
_PRINT_SCALES: Tuple[str, ...] = ("small", "medium", "large")

# Harmony classes, best first. Several classes share one rank.
TONAL = "tonal"
NEUTRAL = "neutral"
ANALOGOUS = "analogous"
COMPLEMENTARY = "complementary"
METALLIC = "metallic"
MIXED_METAL = "mixed_metal"  # gold with silver: allowed, one tier lower
CONTRAST_OK = "contrast_ok"
EMPTY = "empty"  # the product has no colour tags
CLASH = "clash"  # never passes the filter; ranked last if it ever reaches tier()

HARMONY_RANK: Mapping[str, int] = MappingProxyType(
    {
        TONAL: 0,
        NEUTRAL: 0,
        ANALOGOUS: 1,
        COMPLEMENTARY: 2,
        METALLIC: 3,
        MIXED_METAL: 4,
        CONTRAST_OK: 5,
        EMPTY: 6,
        CLASH: 7,
    }
)

_ALL_COLOURS: FrozenSet[str] = frozenset(v.COLOUR_FAMILIES)
_SOFT: FrozenSet[str] = frozenset(v.NEUTRALS) | frozenset(v.METALLICS)
_BOTH_METALS: FrozenSet[str] = frozenset(("gold", "silver"))
# The SQL side reads the same code with substring(collection from <this>).
COLLECTION_CODE_RE = re.compile(r"^(SS|AW|PF|RS|HO|core)")


# --- Candidate filter ---------------------------------------------------------


@dataclass(frozen=True)
class CandidateFilter:
    """
    Hard rules a catalog product must meet to join a look. Empty tuples and
    None mean "no constraint" unless a field says otherwise.

    - ``categories``: target categories in complement priority order (never empty).
    - ``self_category`` / ``same_category_sub_types``: for SELF_COMPLEMENT
      categories, a product of the scanned category passes only with one of
      these (known, different) sub-types.
    - ``colour_families_allowed``: a product passes when any of its colours
      (``colour_families`` plus ``main_colour``) is in this set, or it has none.
    - ``pattern_rule`` with ``print_scales_allowed`` and ``print_share_families``:
      under ``mix`` a print passes only at an allowed scale and sharing a family.
    - ``set_pattern`` / ``set_pattern_scale``: matching sets (section 3.7a).
      Under ``mix``, a ``self_category`` product may also wear exactly this
      print at exactly this scale when it shares a family (bikini top and
      bottom in the same stripe). Set only for a SELF_COMPLEMENT print.
    - ``formality_range``: inclusive (low, high); NULL formality passes.
    - ``seasons`` / ``collection_codes``: weather seasons wanted, and the
      collection codes whose implied seasons overlap them.
    - ``audiences_allowed``: NULL audience passes.
    - ``occasion``: ranking boost only, never a hard filter.
    """

    categories: Tuple[str, ...]
    self_category: Optional[str] = None
    same_category_sub_types: Tuple[str, ...] = ()
    sub_types: Tuple[str, ...] = ()
    colour_families_allowed: Tuple[str, ...] = v.COLOUR_FAMILIES
    colour_families_exclude: Tuple[str, ...] = ()
    pattern_rule: str = PATTERN_ANY
    print_scales_allowed: Tuple[str, ...] = ()
    print_share_families: Tuple[str, ...] = ()
    set_pattern: Optional[str] = None
    set_pattern_scale: Optional[str] = None
    formality_range: Optional[Tuple[int, int]] = None
    seasons: Tuple[str, ...] = ()
    collection_codes: Tuple[str, ...] = ()
    audiences_allowed: Tuple[str, ...] = ()
    price_max: Optional[Decimal] = None
    materials_exclude: Tuple[str, ...] = ()
    occasion: Optional[str] = None

    def __post_init__(self) -> None:
        if not self.categories:
            raise ValueError("categories must not be empty")
        if self.pattern_rule not in PATTERN_RULES:
            raise ValueError(f"pattern_rule: {self.pattern_rule!r} is unknown")


# --- Small helpers ------------------------------------------------------------


def _ordered(values: Iterable[str], order: Iterable[str]) -> Tuple[str, ...]:
    """Members of ``values`` in the order of ``order``."""
    wanted = set(values)
    return tuple(x for x in order if x in wanted)


def _item_colours(item: Garment) -> FrozenSet[str]:
    return frozenset(item.colour_families) | {item.main_colour}


def _product_colours(product: Any) -> FrozenSet[str]:
    families = getattr(product, "colour_families", None) or ()
    main = getattr(product, "main_colour", None)
    colours = set(families)
    if main:
        colours.add(main)
    return frozenset(colours)


def _is_print(pattern: Optional[str]) -> bool:
    return pattern is not None and pattern != "solid"


def _formality_window(anchor: int) -> Tuple[int, int]:
    return (max(v.FORMALITY_MIN, anchor - 1), min(v.FORMALITY_MAX, anchor + 1))


def _collection_codes_for(seasons: Tuple[str, ...]) -> Tuple[str, ...]:
    """Collection codes (and core) whose implied seasons overlap ``seasons``."""
    if not seasons:
        return ()
    wanted = set(seasons)
    return tuple(
        code
        for code, implied in v.COLLECTION_SEASONS.items()
        if "all" in implied or wanted & set(implied)
    )


def _collection_code(collection: Optional[str]) -> Optional[str]:
    if not isinstance(collection, str):
        return None
    match = COLLECTION_CODE_RE.match(collection)
    return match.group(1) if match else None


def effective_seasons(product: Any) -> Tuple[str, ...]:
    """A product's own seasons, or the seasons its collection implies."""
    own = tuple(getattr(product, "seasons", None) or ())
    if own:
        return own
    return tuple(v.seasons_for_collection(getattr(product, "collection", None)))


# --- Colour harmony -----------------------------------------------------------


def _contrast_enabled(colours: Iterable[str]) -> bool:
    """A distance-2 pair is contrast_ok when a side also carries a neutral or metal."""
    return any(c in _SOFT for c in colours)


def _allowed_colours(item: Garment) -> Tuple[str, ...]:
    """Every colour family a product may carry to pass next to ``item``."""
    main = item.main_colour
    if main in _SOFT:
        return v.COLOUR_FAMILIES  # neutrals and metals pair with everything
    soft = set(_SOFT)
    if main == v.MULTI:
        # A print harmonises with its own families, neutrals and metallics.
        own = set(item.colour_families) - {v.MULTI}
        return _ordered(own | soft, v.COLOUR_FAMILIES)
    reference = {main} | (set(item.colour_families) & set(v.CHROMATIC))
    contrast = _contrast_enabled(item.colour_families)
    allowed = soft | reference
    for family in v.CHROMATIC:
        distance = min(v.wheel_distance(ref, family) for ref in reference)
        if distance in (0, 1, 3) or (distance == 2 and contrast):
            allowed.add(family)
    return _ordered(allowed, v.COLOUR_FAMILIES)


def _pair_class(a: str, b: str, contrast: bool) -> str:
    """Harmony of one item colour ``a`` with one product colour ``b``."""
    if a == b:
        return METALLIC if a in v.METALLICS else (TONAL if a != v.MULTI else CLASH)
    if a in v.NEUTRALS or b in v.NEUTRALS:
        return NEUTRAL
    if a in v.METALLICS or b in v.METALLICS:
        return MIXED_METAL if {a, b} == _BOTH_METALS else METALLIC
    distance = v.wheel_distance(a, b)
    if distance is None:  # multi on either side
        return CLASH
    if distance == 0:
        return TONAL  # shades: burgundy with red
    if distance == 1:
        return ANALOGOUS
    if distance >= 3:
        return COMPLEMENTARY
    return CONTRAST_OK if contrast else CLASH


def _class_for(item: Garment, colour: str, contrast: bool) -> str:
    main = item.main_colour
    if main == v.MULTI:
        own = set(item.colour_families) - {v.MULTI}
        if colour in own:
            return TONAL
        if colour in v.NEUTRALS:
            return NEUTRAL
        if colour in v.METALLICS:
            return METALLIC
        return CLASH
    if main in _SOFT:
        return _pair_class(main, colour, contrast)
    reference = {main} | (set(item.colour_families) & set(v.CHROMATIC))
    return min(
        (_pair_class(ref, colour, contrast) for ref in reference),
        key=HARMONY_RANK.__getitem__,
    )


def harmony(item: Garment, product: Any) -> str:
    """
    Harmony class of ``product`` next to ``item``. The product's main colour
    decides unless it clashes; then its best other family decides. Gold with
    silver anywhere in the pair turns ``metallic`` into ``mixed_metal``.
    """
    colours = _product_colours(product)
    if not colours:
        return EMPTY
    contrast = _contrast_enabled(item.colour_families) or _contrast_enabled(colours)
    main = getattr(product, "main_colour", None)
    result = _class_for(item, main, contrast) if main else CLASH
    if result == CLASH:
        result = min(
            (_class_for(item, c, contrast) for c in colours),
            key=HARMONY_RANK.__getitem__,
        )
    if result == METALLIC and _BOTH_METALS <= (_item_colours(item) | colours):
        result = MIXED_METAL
    return result


# --- Build and merge ----------------------------------------------------------


def _pattern_rule_for(item: Garment) -> Tuple[str, Tuple[str, ...], Tuple[str, ...]]:
    """
    Print mixing (section 5.4). A solid item accepts any pattern. A print
    accepts solids, or a print at a different scale that shares a colour
    family; if either print is large the other must be small (at most one
    large print per look). A print of unknown scale cannot be checked, so it
    accepts only solids.
    """
    if not _is_print(item.pattern):
        return PATTERN_ANY, (), ()
    scale = item.pattern_scale
    if scale == "large":
        scales: Tuple[str, ...] = ("small",)
    elif scale in ("small", "medium"):
        scales = tuple(s for s in _PRINT_SCALES if s != scale)
    else:
        scales = ()
    share = _ordered(_item_colours(item) - {v.MULTI}, v.COLOUR_FAMILIES)
    return PATTERN_MIX, scales, share


def build_filter(item: Garment) -> CandidateFilter:
    """The compatibility filter for products that complete a look around ``item``."""
    targets = v.COMPLEMENT_MAP[item.category]
    self_category: Optional[str] = None
    same_sub_types: Tuple[str, ...] = ()
    if item.category in targets:
        # SELF_COMPLEMENT: same category only with a known, different sub-type.
        if item.category in v.SELF_COMPLEMENT and item.sub_type is not None:
            self_category = item.category
            same_sub_types = tuple(
                s for s in v.SUB_TYPES[item.category] if s != item.sub_type
            )
        else:
            targets = tuple(c for c in targets if c != item.category)
    rule, scales, share = _pattern_rule_for(item)
    # Matching sets: the other piece of a set may wear the very same print.
    # Only with a known scale; same category is already gated on sub_type.
    is_set_print = (
        self_category is not None
        and rule == PATTERN_MIX
        and item.pattern_scale in _PRINT_SCALES
    )
    seasons = () if "all" in item.seasons else tuple(item.seasons)
    # An unknown item audience allows every adult line but not kids: kids'
    # products only complete a garment recognised as kids'.
    audiences = (
        tuple(a for a in v.AUDIENCES if a != "kids")
        if item.audience is None
        else tuple(a for a in v.AUDIENCES if v.audience_compatible(item.audience, a))
    )
    return CandidateFilter(
        categories=targets,
        self_category=self_category,
        same_category_sub_types=same_sub_types,
        colour_families_allowed=_allowed_colours(item),
        pattern_rule=rule,
        print_scales_allowed=scales,
        print_share_families=share,
        set_pattern=item.pattern if is_set_print else None,
        set_pattern_scale=item.pattern_scale if is_set_print else None,
        formality_range=(
            _formality_window(item.formality) if item.formality is not None else None
        ),
        seasons=seasons,
        collection_codes=_collection_codes_for(seasons),
        audiences_allowed=audiences,
    )


def _narrow(base: Tuple[str, ...], wanted: Tuple[str, ...]) -> Tuple[str, ...]:
    """Intersection in base order; an empty intersection keeps base."""
    narrowed = tuple(x for x in base if x in set(wanted))
    return narrowed or base


def _merge_sub_types(base: CandidateFilter, wanted: Tuple[str, ...]) -> Tuple[str, ...]:
    reachable = tuple(
        s
        for s in wanted
        if v.SUB_TYPE_CATEGORY[s] in base.categories
        and (
            v.SUB_TYPE_CATEGORY[s] != base.self_category
            or s in base.same_category_sub_types
        )
    )
    if base.sub_types:
        return _narrow(base.sub_types, reachable)
    return reachable


def _merge_seasons(base: Tuple[str, ...], wanted: Tuple[str, ...]) -> Tuple[str, ...]:
    if not wanted or "all" in wanted:
        return base
    if not base:
        return wanted  # from "any season" to the shopper's: a narrowing
    return _narrow(base, wanted)


def _merge_audiences(base: CandidateFilter, audience: Optional[str]) -> Tuple[str, ...]:
    if audience is None:
        return base.audiences_allowed
    compatible = tuple(a for a in v.AUDIENCES if v.audience_compatible(audience, a))
    if not base.audiences_allowed:
        return compatible  # item audience unknown
    if not set(base.audiences_allowed) & {audience}:
        return base.audiences_allowed  # incompatible with the item: ignored
    return _narrow(base.audiences_allowed, compatible)


def _merge_colours(
    base: CandidateFilter, include: Tuple[str, ...], exclude: Tuple[str, ...]
) -> Tuple[Tuple[str, ...], Tuple[str, ...]]:
    allowed = _narrow(base.colour_families_allowed, include)
    excluded = _ordered(
        set(base.colour_families_exclude) | set(exclude), v.COLOUR_FAMILIES
    )
    if not set(allowed) - set(excluded):
        excluded = base.colour_families_exclude  # would exclude everything
    return allowed, excluded


def _merge_formality(
    base: CandidateFilter, shopper: ShopperFilters
) -> Optional[Tuple[int, int]]:
    # The one widening exception (section 5.2): a stated formality, else the
    # occasion's, replaces the scanned item's anchor. Still +/- 1.
    if shopper.formality is not None:
        return _formality_window(shopper.formality)
    if shopper.occasion is not None:
        return _formality_window(OCCASION_FORMALITY[shopper.occasion])
    return base.formality_range


def merge_filters(
    base: CandidateFilter, shopper: Optional[ShopperFilters]
) -> CandidateFilter:
    """
    Narrow ``base`` with the shopper's request. Every shopper filter applies by
    intersection and an empty intersection keeps the base value, so the result
    never admits a product ``base`` rejects, with one exception: an occasion or
    explicit formality re-anchors the formality window. The occasion itself
    only boosts ranking.
    """
    if shopper is None:
        return base
    allowed, excluded = _merge_colours(
        base, shopper.colour_families_include, shopper.colour_families_exclude
    )
    seasons = _merge_seasons(base.seasons, shopper.seasons)
    price_max = base.price_max
    if shopper.price_max is not None:
        price_max = min(p for p in (base.price_max, shopper.price_max) if p is not None)
    pattern_rule = base.pattern_rule
    if shopper.avoid_prints:
        pattern_rule = PATTERN_SOLID_ONLY
    return replace(
        base,
        categories=_narrow(base.categories, shopper.categories),
        sub_types=_merge_sub_types(base, shopper.sub_types),
        colour_families_allowed=allowed,
        colour_families_exclude=excluded,
        pattern_rule=pattern_rule,
        formality_range=_merge_formality(base, shopper),
        seasons=seasons,
        collection_codes=_collection_codes_for(seasons),
        audiences_allowed=_merge_audiences(base, shopper.audience),
        price_max=price_max,
        materials_exclude=_ordered(
            set(base.materials_exclude) | set(shopper.materials_exclude), v.MATERIALS
        ),
        occasion=shopper.occasion or base.occasion,
    )


# --- SQL parameters and the Python twin ---------------------------------------


def sql_filter_params(f: CandidateFilter) -> Dict[str, Any]:
    """
    Bind parameters for the candidate query (P2-04). Plain lists and scalars;
    None or an empty list means the clause is skipped. ``passes()`` implements
    the same predicates, one per key, and is the reference for the SQL:

    - always: ``in_stock`` and ``category = ANY(:categories)``
    - ``self_category``: ``category <> :self_category``
      ``OR sub_type = ANY(:same_category_sub_types)``
    - ``sub_types``: ``sub_type = ANY(:sub_types)``
    - ``colour_families_allowed``: product colours are ``colour_families`` plus
      ``main_colour``; none at all passes, else they must overlap
    - ``colour_families_exclude``: product colours must not overlap
    - ``pattern_rule``: ``any`` no clause; ``solid_only`` pattern NULL or solid;
      ``mix`` pattern NULL or solid, or
      ``pattern_scale = ANY(:print_scales_allowed)`` and colours overlap
      ``print_share_families``, or (matching set) ``category = :self_category``
      and ``pattern = :set_pattern`` and ``pattern_scale = :set_pattern_scale``
      and colours overlap ``print_share_families``
    - ``formality_min/max``: NULL or BETWEEN
    - ``seasons`` (skipped when empty): a product with its own seasons needs
      ``seasons && :seasons OR 'all' = ANY(seasons)``; a product with none
      passes when its collection code (``substring(collection from
      :collection_code_pattern)``) is NULL or ``= ANY(:collection_codes)``
    - ``audiences_allowed``: NULL or ``= ANY``
    - ``price_max``: ``price IS NOT NULL AND price <= :price_max``
    - ``materials_exclude``: ``fabric IS NULL OR NOT fabric = ANY``
    """
    low, high = f.formality_range if f.formality_range else (None, None)
    return {
        "categories": list(f.categories),
        "self_category": f.self_category,
        "same_category_sub_types": list(f.same_category_sub_types),
        "sub_types": list(f.sub_types),
        "colour_families_allowed": list(f.colour_families_allowed),
        "colour_families_exclude": list(f.colour_families_exclude),
        "pattern_rule": f.pattern_rule,
        "print_scales_allowed": list(f.print_scales_allowed),
        "print_share_families": list(f.print_share_families),
        "set_pattern": f.set_pattern,
        "set_pattern_scale": f.set_pattern_scale,
        "formality_min": low,
        "formality_max": high,
        "seasons": list(f.seasons),
        "collection_codes": list(f.collection_codes),
        "collection_code_pattern": COLLECTION_CODE_RE.pattern,
        "audiences_allowed": list(f.audiences_allowed),
        "price_max": f.price_max,
        "materials_exclude": list(f.materials_exclude),
    }


def _category_ok(f: CandidateFilter, product: Any) -> bool:
    category = getattr(product, "category", None)
    sub_type = getattr(product, "sub_type", None)
    if category not in f.categories:
        return False
    if category == f.self_category and sub_type not in f.same_category_sub_types:
        return False
    return not f.sub_types or sub_type in f.sub_types


def _colours_ok(f: CandidateFilter, colours: FrozenSet[str]) -> bool:
    if colours & set(f.colour_families_exclude):
        return False
    return not colours or bool(colours & set(f.colour_families_allowed))


def _pattern_ok(f: CandidateFilter, product: Any, colours: FrozenSet[str]) -> bool:
    if f.pattern_rule == PATTERN_ANY:
        return True
    if not _is_print(getattr(product, "pattern", None)):
        return True
    if f.pattern_rule == PATTERN_SOLID_ONLY:
        return False
    if not colours & set(f.print_share_families):
        return False
    scale = getattr(product, "pattern_scale", None)
    if scale in f.print_scales_allowed:
        return True
    return (
        f.set_pattern is not None
        and getattr(product, "category", None) == f.self_category
        and getattr(product, "pattern", None) == f.set_pattern
        and scale == f.set_pattern_scale
    )


def _formality_ok(f: CandidateFilter, product: Any) -> bool:
    formality = getattr(product, "formality", None)
    if f.formality_range is None or formality is None:
        return True
    low, high = f.formality_range
    return low <= formality <= high


def _seasons_ok(f: CandidateFilter, product: Any) -> bool:
    if not f.seasons:
        return True
    own = getattr(product, "seasons", None) or ()
    if own:
        return "all" in own or bool(set(own) & set(f.seasons))
    code = _collection_code(getattr(product, "collection", None))
    return code is None or code in f.collection_codes


def _scalars_ok(f: CandidateFilter, product: Any) -> bool:
    audience = getattr(product, "audience", None)
    if f.audiences_allowed and audience is not None:
        if audience not in f.audiences_allowed:
            return False
    fabric = getattr(product, "fabric", None)
    if fabric is not None and fabric in f.materials_exclude:
        return False
    if f.price_max is not None:
        price = getattr(product, "price", None)
        if price is None or Decimal(price) > f.price_max:
            return False
    return True


def passes(f: CandidateFilter, product: Any) -> bool:
    """True when ``product`` meets every rule of ``f`` (twin of the SQL query)."""
    if not getattr(product, "in_stock", True):
        return False
    colours = _product_colours(product)
    return (
        _category_ok(f, product)
        and _colours_ok(f, colours)
        and _pattern_ok(f, product, colours)
        and _formality_ok(f, product)
        and _seasons_ok(f, product)
        and _scalars_ok(f, product)
    )


# --- Ordering and reasons -----------------------------------------------------


def tier(
    item: Garment, product: Any, occasion: Optional[str] = None
) -> Tuple[int, int, int, int]:
    """
    Internal sort key, lower is better; never serialised (section 5.9):
    (complement priority, harmony rank, occasion boost, NULL formality last).
    The occasion boost is 0 when the product lists the shopper's occasion (or
    no occasion was given) and 1 otherwise.
    """
    targets = v.COMPLEMENT_MAP[item.category]
    category = getattr(product, "category", None)
    priority = targets.index(category) if category in targets else len(targets)
    occasions = getattr(product, "occasions", None) or ()
    boost = 0 if occasion is None or occasion in occasions else 1
    no_formality = 1 if getattr(product, "formality", None) is None else 0
    rank = (
        0 if _is_matching_set(item, product) else HARMONY_RANK[harmony(item, product)]
    )
    return (priority, rank, boost, no_formality)


def _is_matching_set(item: Garment, product: Any) -> bool:
    """
    The other piece of a coordinated set (section 3.7a): a SELF_COMPLEMENT
    item and a product of its category with a known, different sub-type,
    the same pattern (and, for a print, the same known scale) and at least
    one shared colour family. Ranked at the best harmony tier.
    """
    if item.category not in v.SELF_COMPLEMENT or item.sub_type is None:
        return False
    if getattr(product, "category", None) != item.category:
        return False
    sub_type = getattr(product, "sub_type", None)
    if sub_type is None or sub_type == item.sub_type:
        return False
    if item.pattern is None or getattr(product, "pattern", None) != item.pattern:
        return False
    if _is_print(item.pattern) and (
        item.pattern_scale not in _PRINT_SCALES
        or getattr(product, "pattern_scale", None) != item.pattern_scale
    ):
        return False
    return bool((_item_colours(item) & _product_colours(product)) - {v.MULTI})


_REASON_FOR_HARMONY: Mapping[str, str] = MappingProxyType(
    {
        TONAL: "tonal",
        NEUTRAL: "neutral_base",
        ANALOGOUS: "analogous",
        COMPLEMENTARY: "complementary",
        METALLIC: "colour_match",
        MIXED_METAL: "colour_match",
        CONTRAST_OK: "completes_look",
        EMPTY: "completes_look",
        CLASH: "completes_look",
    }
)


def reason_key_for(item: Garment, product: Any) -> str:
    """One of ``vocabulary.REASON_KEYS`` for a deterministic fallback pick.
    Two prints, or a solid picking up a print's colour, give ``print_balance``;
    a solid matching set gives ``tonal``."""
    colours = _product_colours(product)
    item_print = _is_print(item.pattern)
    if not item_print and _is_matching_set(item, product):
        return "tonal"
    product_print = _is_print(getattr(product, "pattern", None))
    if item_print and product_print:
        return "print_balance"
    shared = (_item_colours(item) & colours) - _SOFT - {v.MULTI}
    if (item_print or product_print) and shared:
        return "print_balance"
    return _REASON_FOR_HARMONY[harmony(item, product)]


__all__ = [
    "ANALOGOUS",
    "CLASH",
    "COLLECTION_CODE_RE",
    "COMPLEMENTARY",
    "CONTRAST_OK",
    "CandidateFilter",
    "EMPTY",
    "HARMONY_RANK",
    "LOOK_CATEGORY_CAPS",
    "METALLIC",
    "MIXED_METAL",
    "NEUTRAL",
    "OCCASION_FORMALITY",
    "PATTERN_ANY",
    "PATTERN_MIX",
    "PATTERN_RULES",
    "PATTERN_SOLID_ONLY",
    "TONAL",
    "build_filter",
    "effective_seasons",
    "harmony",
    "merge_filters",
    "passes",
    "reason_key_for",
    "sql_filter_params",
    "tier",
]
