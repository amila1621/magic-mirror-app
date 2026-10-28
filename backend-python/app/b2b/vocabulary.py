"""
Fixed B2B vocabulary (B2B Implementation Plan, sections 3.8 and 5.4).

Every enum-like value used by brand products, recognition, ranking and the
B2B API lives here. The database stores these values as VARCHAR / TEXT[] and
checks them in code, so this module is the single source of truth.

Each vocabulary is declared once as a ``Literal`` type; the tuple constant is
derived from it with ``get_args`` so the type and the runtime list cannot
drift apart. Schemas import the ``Literal`` types; services and tests use the
tuples.

Pure Python: no database, no I/O, no framework imports.
"""

import colorsys
import re
from types import MappingProxyType
from typing import Dict, Iterable, List, Literal, Mapping, Optional, Tuple, get_args

# --- Garment vocabulary (section 3.8) -----------------------------------------

Category = Literal[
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
]
CATEGORIES: Tuple[str, ...] = get_args(Category)

NeutralColourFamily = Literal[
    "black", "white", "cream", "grey", "beige", "brown", "navy", "denim"
]
ChromaticColourFamily = Literal[
    "red", "pink", "orange", "yellow", "green", "blue", "purple"
]
ColourFamily = Literal[
    "black",
    "white",
    "cream",
    "grey",
    "beige",
    "brown",
    "navy",
    "denim",
    "red",
    "pink",
    "orange",
    "yellow",
    "green",
    "blue",
    "purple",
    "multi",
]
NEUTRALS: Tuple[str, ...] = get_args(NeutralColourFamily)
CHROMATIC: Tuple[str, ...] = get_args(ChromaticColourFamily)
# `multi` is only used for prints; it has no wheel position and is not a neutral.
MULTI = "multi"
COLOUR_FAMILIES: Tuple[str, ...] = get_args(ColourFamily)

# The 7-position harmony wheel, in order (section 5.4). Distance wraps around.
WHEEL: Tuple[str, ...] = ("red", "orange", "yellow", "green", "blue", "purple", "pink")
WHEEL_POSITION: Mapping[str, int] = MappingProxyType(
    {fam: i for i, fam in enumerate(WHEEL)}
)

Pattern = Literal[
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
]
PATTERNS: Tuple[str, ...] = get_args(Pattern)

PatternScale = Literal["none", "small", "medium", "large"]
PATTERN_SCALES: Tuple[str, ...] = get_args(PatternScale)

FORMALITY_MIN = 1
FORMALITY_MAX = 5
FORMALITY: Mapping[int, str] = MappingProxyType(
    {
        1: "lounge or sport",
        2: "casual",
        3: "smart casual",
        4: "business or dressy",
        5: "formal or evening",
    }
)

Season = Literal["spring", "summer", "autumn", "winter", "all"]
SEASONS: Tuple[str, ...] = get_args(Season)

Fit = Literal["slim", "regular", "relaxed", "oversized"]
FITS: Tuple[str, ...] = get_args(Fit)

TryonCategory = Literal["tops", "bottoms", "one-pieces"]
TRYON_CATEGORIES: Tuple[str, ...] = get_args(TryonCategory)
# Categories missing from this map are not tryable (tryon_category = NULL).
TRYON_CATEGORY: Mapping[str, str] = MappingProxyType(
    {
        "top": "tops",
        "knitwear": "tops",
        "outerwear": "tops",
        "bottom": "bottoms",
        "dress": "one-pieces",
        "jumpsuit": "one-pieces",
    }
)

# Shopper occasions understood by request-to-filter extraction (section 5.2).
Occasion = Literal["everyday", "work", "party", "wedding", "travel", "outdoor"]
OCCASIONS: Tuple[str, ...] = get_args(Occasion)

# i18n keys for deterministic fallback reasons (section 5.3). The widget renders
# them as `widget.reasons.<key>`.
ReasonKey = Literal[
    "colour_match",
    "tonal",
    "analogous",
    "complementary",
    "neutral_base",
    "print_balance",
    "completes_look",
]
REASON_KEYS: Tuple[str, ...] = get_args(ReasonKey)

# --- Complement map (section 5.4) ---------------------------------------------
# Scanned category -> target categories in priority order. Data only: the
# filter logic will live in compatibility_service (Phase 2).

COMPLEMENT_MAP: Mapping[str, Tuple[str, ...]] = MappingProxyType(
    {
        "top": ("bottom", "outerwear", "shoes", "bag", "accessory"),
        "knitwear": ("bottom", "outerwear", "shoes", "bag", "accessory"),
        "bottom": ("top", "knitwear", "outerwear", "shoes", "bag"),
        "dress": ("outerwear", "knitwear", "shoes", "bag", "accessory"),
        "jumpsuit": ("outerwear", "knitwear", "shoes", "bag", "accessory"),
        "outerwear": ("top", "bottom", "dress", "knitwear", "accessory"),
        "shoes": ("dress", "top", "bottom", "outerwear"),
        "bag": ("dress", "top", "bottom", "outerwear"),
        "accessory": ("dress", "top", "bottom", "outerwear"),
        # outerwear here means a cover-up
        "swimwear": ("accessory", "bag", "outerwear"),
    }
)

# --- Operational vocabulary (sections 3.1-3.7, 4) -----------------------------

Language = Literal["en", "zh", "fi", "fr", "es", "si", "ja", "ko"]
LANGUAGES: Tuple[str, ...] = get_args(Language)

BrandStatus = Literal["active", "paused", "offboarded"]
BRAND_STATUSES: Tuple[str, ...] = get_args(BrandStatus)

BrandPlan = Literal["pilot", "license", "small"]
BRAND_PLANS: Tuple[str, ...] = get_args(BrandPlan)

KeyKind = Literal["server", "widget"]
KEY_KINDS: Tuple[str, ...] = get_args(KeyKind)

FeedFormat = Literal["csv", "json", "google_xml"]
FEED_FORMATS: Tuple[str, ...] = get_args(FeedFormat)

TagStatus = Literal["pending", "tagged", "manual", "failed"]
TAG_STATUSES: Tuple[str, ...] = get_args(TagStatus)

SyncTrigger = Literal["admin", "server_api", "cron", "manual_import"]
SYNC_TRIGGERS: Tuple[str, ...] = get_args(SyncTrigger)

SyncStatus = Literal["running", "succeeded", "failed"]
SYNC_STATUSES: Tuple[str, ...] = get_args(SyncStatus)

UsageFeature = Literal["styling", "match", "tryon", "style_owned", "tagging"]
USAGE_FEATURES: Tuple[str, ...] = get_args(UsageFeature)

EventType = Literal[
    "session_started",
    "widget_opened",
    "item_scanned",
    "match_shown",
    "match_clicked",
    "add_to_cart",
    "tryon_started",
    "tryon_completed",
    "style_owned_shown",
    "feedback",
]
EVENT_TYPES: Tuple[str, ...] = get_args(EventType)

# The only event types a widget may post to /events; the rest are server-emitted.
ClientEventType = Literal["widget_opened", "match_clicked", "add_to_cart", "feedback"]
CLIENT_EVENT_TYPES: Tuple[str, ...] = get_args(ClientEventType)

FeedbackValue = Literal["up", "down"]
FEEDBACK_VALUES: Tuple[str, ...] = get_args(FeedbackValue)


# --- Normalisers --------------------------------------------------------------


def _key(value: object) -> str:
    """Lower-case, trim, and collapse separators so lookups are forgiving."""
    if not isinstance(value, str):
        return ""
    text = value.strip().lower().replace("_", " ")
    return re.sub(r"\s+", " ", text)


def _lookup(value: object, table: Mapping[str, str]) -> Optional[str]:
    """Exact lookup, then a naive singular (trailing 's') fallback."""
    key = _key(value)
    if not key:
        return None
    if key in table:
        return table[key]
    if key.endswith("s") and key[:-1] in table:
        return table[key[:-1]]
    return None


def _invert(groups: Dict[str, Iterable[str]]) -> Dict[str, str]:
    """Synonym groups -> {lookup key: canonical}; keys pass through _key like inputs."""
    table: Dict[str, str] = {}
    for canonical, synonyms in groups.items():
        for name in (canonical, *synonyms):
            table[_key(name)] = canonical
    return table


# Consumer categories (tops, bottoms, footwear, ...) and common garment names.
_CATEGORY_SYNONYMS = _invert(
    {
        "top": (
            "tops",
            "t-shirt",
            "t shirt",
            "tee",
            "shirt",
            "blouse",
            "tank",
            "tank top",
            "camisole",
            "polo",
            "sweatshirt",
            "hoodie",
            "tunic",
            "bodysuit",
            "crop top",
        ),
        "bottom": (
            "bottoms",
            "pants",
            "trousers",
            "jeans",
            "skirt",
            "shorts",
            "leggings",
            "joggers",
            "chinos",
            "culottes",
        ),
        "dress": ("dresses", "gown", "sundress"),
        "jumpsuit": (
            "jumpsuits",
            "romper",
            "playsuit",
            "overalls",
            "dungarees",
            "boilersuit",
        ),
        "outerwear": (
            "jacket",
            "coat",
            "blazer",
            "parka",
            "trench",
            "trench coat",
            "raincoat",
            "anorak",
            "gilet",
            "puffer",
        ),
        "knitwear": (
            "knit",
            "knits",
            "sweater",
            "jumper",
            "cardigan",
            "pullover",
            "turtleneck",
        ),
        "shoes": (
            "shoe",
            "footwear",
            "sneaker",
            "trainer",
            "boot",
            "sandal",
            "heel",
            "loafer",
            "flats",
            "pumps",
            "mules",
            "slippers",
        ),
        "bag": (
            "bags",
            "handbag",
            "tote",
            "backpack",
            "clutch",
            "purse",
            "crossbody",
            "satchel",
        ),
        "accessory": (
            "accessories",
            "hat",
            "cap",
            "beanie",
            "scarf",
            "belt",
            "jewelry",
            "jewellery",
            "necklace",
            "earrings",
            "bracelet",
            "ring",
            "watch",
            "sunglasses",
            "gloves",
            "tie",
            "socks",
        ),
        "swimwear": ("swimsuit", "bikini", "swim", "swimming costume", "trunks"),
    }
)

_COLOUR_SYNONYMS = _invert(
    {
        "black": ("jet", "onyx", "ebony"),
        "white": ("snow", "optic white", "bright white"),
        "cream": (
            "ivory",
            "ecru",
            "off-white",
            "off white",
            "vanilla",
            "bone",
            "oatmeal",
        ),
        "grey": (
            "gray",
            "charcoal",
            "silver",
            "slate",
            "graphite",
            "ash",
            "heather",
            "anthracite",
        ),
        "beige": (
            "tan",
            "khaki",
            "sand",
            "taupe",
            "nude",
            "stone",
            "camel",
            "oat",
            "fawn",
        ),
        "brown": (
            "chocolate",
            "coffee",
            "mocha",
            "cognac",
            "chestnut",
            "espresso",
            "walnut",
        ),
        "navy": (
            "navy blue",
            "midnight",
            "midnight blue",
            "dark blue",
            "indigo",
            "ink",
        ),
        "denim": ("chambray", "jean", "indigo denim", "light denim", "dark denim"),
        "red": (
            "burgundy",
            "maroon",
            "wine",
            "crimson",
            "scarlet",
            "cherry",
            "oxblood",
            "bordeaux",
        ),
        "pink": (
            "hot pink",
            "rose",
            "blush",
            "fuchsia",
            "magenta",
            "salmon",
            "dusty pink",
        ),
        "orange": (
            "coral",
            "peach",
            "rust",
            "terracotta",
            "apricot",
            "tangerine",
            "burnt orange",
        ),
        "yellow": ("gold", "mustard", "lemon", "ochre", "saffron", "butter"),
        "green": (
            "olive",
            "forest green",
            "emerald",
            "sage",
            "mint",
            "lime",
            "khaki green",
        ),
        "blue": (
            "light blue",
            "sky blue",
            "baby blue",
            "powder blue",
            "cobalt",
            "royal blue",
            "teal",
            "turquoise",
            "cyan",
            "aqua",
            "petrol",
        ),
        "purple": (
            "lavender",
            "violet",
            "lilac",
            "plum",
            "mauve",
            "aubergine",
            "eggplant",
        ),
        "multi": (
            "multicolor",
            "multicolour",
            "multi-color",
            "multi-colour",
            "multicoloured",
            "multicolored",
            "print",
            "printed",
            "rainbow",
            "mixed",
        ),
    }
)

# Shade words dropped before a second lookup ("dark green" -> "green").
_SHADE_WORDS = frozenset(
    {
        "light",
        "dark",
        "pale",
        "deep",
        "bright",
        "soft",
        "dusty",
        "muted",
        "pastel",
        "neon",
    }
)
_HEX_RE = re.compile(r"^#?([0-9a-f]{3}|[0-9a-f]{6})$")

_PATTERN_SYNONYMS = _invert(
    {
        "solid": (
            "plain",
            "none",
            "solid colour",
            "solid color",
            "block colour",
            "block color",
        ),
        "stripe": ("stripes", "striped", "pinstripe", "pinstriped", "breton"),
        "check": (
            "checks",
            "checked",
            "plaid",
            "tartan",
            "gingham",
            "houndstooth",
            "checkered",
        ),
        "floral": ("flower", "flowers", "flowered", "botanical"),
        "graphic": ("logo", "slogan", "text", "print graphic"),
        "geometric": ("geo", "chevron", "herringbone", "argyle"),
        "dot": ("dots", "polka dot", "polka dots", "spotted", "spots"),
        "animal": (
            "animal print",
            "leopard",
            "zebra",
            "snake",
            "snakeskin",
            "tiger",
            "cow",
        ),
        "abstract": ("abstract print", "brushstroke", "marble", "tie-dye", "tie dye"),
        "other_print": ("other", "print", "printed", "paisley", "camo", "camouflage"),
    }
)

_PATTERN_SCALE_SYNONYMS = _invert(
    {
        "none": ("solid",),
        "small": ("fine", "micro", "tiny", "ditsy"),
        "medium": ("mid", "regular"),
        "large": ("big", "bold", "oversized", "statement"),
    }
)

_SEASON_SYNONYMS = _invert(
    {
        "spring": (),
        "summer": (),
        "autumn": ("fall",),
        "winter": (),
        "all": (
            "all season",
            "all seasons",
            "all-season",
            "year round",
            "year-round",
            "any",
            "seasonless",
            "trans-seasonal",
            "transseasonal",
        ),
    }
)


def normalize_category(value: object) -> Optional[str]:
    """Map a consumer or free-text category to the singular vocabulary, else None."""
    return _lookup(value, _CATEGORY_SYNONYMS)


def colour_family(value: object) -> Optional[str]:
    """
    Map a colour name or a hex code (``#RRGGBB``/``#RGB``) to a colour family.

    Lookup order: exact name, name without shade words, last word, hex. Returns
    None when the value cannot be placed.
    """
    key = _key(value)
    if not key:
        return None
    found = _lookup(key, _COLOUR_SYNONYMS)
    if found:
        return found
    words = [w for w in key.split(" ") if w not in _SHADE_WORDS]
    if words:
        found = _lookup(" ".join(words), _COLOUR_SYNONYMS) or _lookup(
            words[-1], _COLOUR_SYNONYMS
        )
        if found:
            return found
    match = _HEX_RE.match(key)
    if match:
        return _family_from_hex(match.group(1))
    return None


def _family_from_hex(digits: str) -> str:
    if len(digits) == 3:
        digits = "".join(c * 2 for c in digits)
    r, g, b = (c / 255.0 for c in bytes.fromhex(digits))
    hue, light, sat = colorsys.rgb_to_hls(r, g, b)
    degrees = hue * 360.0
    if light < 0.12:
        return "black"
    if light > 0.93:
        return "white"
    if sat < 0.15:
        return "grey"
    # Hex is a coarse fallback: names are the primary path. Desaturated or dark
    # warm hues read as earth tones, dark yellow-greens as olive (green), and
    # dark blues as navy.
    if 15 <= degrees < 65 and (sat < 0.6 or (light < 0.35 and degrees < 50)):
        return _earth_tone(light)
    if 45 <= degrees < 75 and light < 0.3:
        return "green"
    if 200 <= degrees < 250 and light < 0.3:
        return "navy"
    return _hue_family(degrees, light)


def _earth_tone(light: float) -> str:
    if light < 0.45:
        return "brown"
    if light > 0.85:
        return "cream"
    return "beige"


def _hue_family(degrees: float, light: float) -> str:
    if degrees < 15 or degrees >= 345:
        return "pink" if light > 0.75 else "red"
    for upper, family in (
        (45, "orange"),
        (70, "yellow"),
        (170, "green"),
        (255, "blue"),
    ):
        if degrees < upper:
            return family
    if degrees < 290 or (degrees < 320 and light < 0.4):
        return "purple"
    return "pink"


def normalize_colour_families(values: Iterable[object]) -> List[str]:
    """Map many colour names to unique families, keeping first-seen order."""
    seen: List[str] = []
    for value in values or ():
        family = colour_family(value)
        if family and family not in seen:
            seen.append(family)
    return seen


def normalize_pattern(value: object) -> Optional[str]:
    """Map a free-text pattern to the vocabulary, else None."""
    return _lookup(value, _PATTERN_SYNONYMS)


def normalize_pattern_scale(value: object) -> Optional[str]:
    """Map a free-text pattern scale to the vocabulary, else None."""
    return _lookup(value, _PATTERN_SCALE_SYNONYMS)


def normalize_season(value: object) -> Optional[str]:
    """Map a free-text season ("fall", "year-round") to the vocabulary, else None."""
    return _lookup(value, _SEASON_SYNONYMS)


def normalize_seasons(values: Iterable[object]) -> List[str]:
    """Normalise a season list: unknowns dropped, duplicates removed, order kept."""
    seen: List[str] = []
    for value in values or ():
        season = normalize_season(value)
        if season and season not in seen:
            seen.append(season)
    return seen


def normalize_formality(value: object) -> Optional[int]:
    """Return an int formality in 1..5, else None. Booleans are rejected."""
    if isinstance(value, bool):
        return None
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value.strip())
    if isinstance(value, int) and FORMALITY_MIN <= value <= FORMALITY_MAX:
        return value
    return None


def normalize_language(value: object) -> Optional[str]:
    """Map a language tag ("fi", "fi-FI", "zh_Hans") to a supported language, else None."""
    key = _key(value)
    primary = re.split(r"[-_ ]", key, maxsplit=1)[0] if key else ""
    return primary if primary in LANGUAGES else None


def tryon_category_for(category: object) -> Optional[str]:
    """Derive the FASHN try-on category; None means the product is not tryable."""
    normalized = normalize_category(category)
    return TRYON_CATEGORY.get(normalized) if normalized else None


def is_neutral(family: object) -> bool:
    return family in NEUTRALS


def wheel_distance(family_a: str, family_b: str) -> Optional[int]:
    """Shortest distance on the 7-position wheel; None if either has no position."""
    pos_a = WHEEL_POSITION.get(family_a)
    pos_b = WHEEL_POSITION.get(family_b)
    if pos_a is None or pos_b is None:
        return None
    diff = abs(pos_a - pos_b)
    return min(diff, len(WHEEL) - diff)
