"""
Fixed B2B vocabulary (B2B Implementation Plan, sections 3.8 and 5.4).

Every enum-like value used by brand products, recognition, ranking and the
B2B API lives here. The database stores these values as VARCHAR / TEXT[] and
checks them in code, so this module is the single source of truth.

The lists are shop-agnostic: they must fit any clothing retailer (fashion,
sportswear, lingerie, menswear, kidswear, department stores), not one brand.

Each vocabulary is declared once as a ``Literal`` type; the tuple constant is
derived from it with ``get_args`` so the type and the runtime list cannot
drift apart. Schemas import the ``Literal`` types; services and tests use the
tuples. Sub-types are the exception: they are grouped by category in
``SUB_TYPES`` and validated with ``normalize_sub_type``.

Pure Python: no database, no I/O, no framework imports.
"""

import colorsys
import re
from types import MappingProxyType
from typing import Dict, Iterable, List, Literal, Mapping, Optional, Tuple, get_args

# --- Garment vocabulary (section 3.8) -----------------------------------------

Category = Literal[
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
]
CATEGORIES: Tuple[str, ...] = get_args(Category)

# Second level, as a shop's own menu shows it ("Tops > Blouse"). Sub-type values
# are unique across categories, so a sub-type implies its category.
SUB_TYPES: Mapping[str, Tuple[str, ...]] = MappingProxyType(
    {
        "top": (
            "t_shirt",
            "shirt",
            "blouse",
            "tank_cami",
            "polo",
            "bodysuit",
            "crop_top",
            "tunic",
            "sweatshirt",
            "hoodie",
        ),
        "knitwear": ("jumper", "cardigan", "turtleneck", "knit_vest", "knit_top"),
        "bottom": (
            "jeans",
            "trousers",
            "tailored_trousers",
            "chinos",
            "joggers",
            "leggings",
            "shorts",
            "mini_skirt",
            "midi_skirt",
            "maxi_skirt",
        ),
        "dress": (
            "mini_dress",
            "midi_dress",
            "maxi_dress",
            "shirt_dress",
            "slip_dress",
            "knit_dress",
            "evening_gown",
            "saree",
        ),
        "jumpsuit": ("jumpsuit", "playsuit", "dungarees", "boilersuit"),
        "outerwear": (
            "coat",
            "trench",
            "puffer",
            "parka",
            "blazer",
            "leather_jacket",
            "denim_jacket",
            "bomber",
            "gilet",
            "raincoat",
        ),
        "suit_set": ("suit", "co_ord_set", "tracksuit", "waistcoat", "salwar_suit"),
        "activewear": (
            "sports_bra",
            "sports_leggings",
            "gym_top",
            "training_shorts",
            "track_jacket",
        ),
        "loungewear": ("pyjamas", "nightdress", "robe", "lounge_set"),
        "lingerie": ("bra", "briefs", "shapewear", "hosiery", "socks"),
        "swimwear": (
            "bikini_top",
            "bikini_bottom",
            "swimsuit",
            "swim_shorts",
            "cover_up",
        ),
        "shoes": (
            "trainers",
            "boots",
            "ankle_boots",
            "heels",
            "flats",
            "loafers",
            "sandals",
            "mules",
            "slippers",
        ),
        "bag": (
            "handbag",
            "tote",
            "crossbody",
            "shoulder_bag",
            "clutch",
            "backpack",
            "belt_bag",
        ),
        "jewellery": (
            "necklace",
            "earrings",
            "bracelet",
            "ring",
            "watch",
            "hair_accessory",
        ),
        "accessory": (
            "hat",
            "beanie",
            "scarf",
            "belt",
            "sunglasses",
            "gloves",
            "tie",
            "wallet",
        ),
    }
)
SUB_TYPE_CATEGORY: Mapping[str, str] = MappingProxyType(
    {sub: cat for cat, subs in SUB_TYPES.items() for sub in subs}
)

NeutralColourFamily = Literal[
    "black",
    "white",
    "cream",
    "grey",
    "beige",
    "camel",
    "brown",
    "navy",
    "denim",
    "olive",
]
ChromaticColourFamily = Literal[
    "red",
    "burgundy",
    "pink",
    "coral",
    "orange",
    "yellow",
    "green",
    "teal",
    "blue",
    "light_blue",
    "purple",
    "lilac",
]
MetallicColourFamily = Literal["gold", "silver"]
ColourFamily = Literal[
    "black",
    "white",
    "cream",
    "grey",
    "beige",
    "camel",
    "brown",
    "navy",
    "denim",
    "olive",
    "red",
    "burgundy",
    "pink",
    "coral",
    "orange",
    "yellow",
    "green",
    "teal",
    "blue",
    "light_blue",
    "purple",
    "lilac",
    "gold",
    "silver",
    "multi",
]
NEUTRALS: Tuple[str, ...] = get_args(NeutralColourFamily)
CHROMATIC: Tuple[str, ...] = get_args(ChromaticColourFamily)
# Metallics pair with most colours like neutrals, but are kept apart so ranking
# can treat a gold bag differently from a beige one.
METALLICS: Tuple[str, ...] = get_args(MetallicColourFamily)
# `multi` is only used for prints; it has no wheel position and is not a neutral.
MULTI = "multi"
COLOUR_FAMILIES: Tuple[str, ...] = get_args(ColourFamily)

# The 7-position harmony wheel, in order (section 5.4). Distance wraps around.
WHEEL: Tuple[str, ...] = ("red", "orange", "yellow", "green", "blue", "purple", "pink")
# Shades sit on their parent's position: burgundy is a red, teal a blue.
WHEEL_PARENT: Mapping[str, str] = MappingProxyType(
    {
        **{fam: fam for fam in WHEEL},
        "burgundy": "red",
        "coral": "orange",
        "teal": "blue",
        "light_blue": "blue",
        "lilac": "purple",
    }
)
WHEEL_POSITION: Mapping[str, int] = MappingProxyType(
    {fam: WHEEL.index(parent) for fam, parent in WHEEL_PARENT.items()}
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
    "paisley",
    "camouflage",
    "tie_dye",
    "colour_block",
    "other_print",
]
PATTERNS: Tuple[str, ...] = get_args(Pattern)

PatternScale = Literal["none", "small", "medium", "large"]
PATTERN_SCALES: Tuple[str, ...] = get_args(PatternScale)

# Stored in brand_products.fabric.
Material = Literal[
    "cotton",
    "linen",
    "denim",
    "wool",
    "cashmere",
    "knit",
    "silk",
    "satin",
    "chiffon",
    "lace",
    "velvet",
    "corduroy",
    "leather",
    "faux_leather",
    "suede",
    "jersey",
    "viscose",
    "synthetic",
    "sequin",
    "other",
]
MATERIALS: Tuple[str, ...] = get_args(Material)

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

# Weather seasons. A product's collection (SS26, AW26, ...) is a separate field.
Season = Literal["spring", "summer", "autumn", "winter", "all"]
SEASONS: Tuple[str, ...] = get_args(Season)

# Collection seasons as shops name their drops, stored with an optional
# two-digit year ("SS26", "AW25", "RS"), or "core" for continuing lines.
CollectionCode = Literal["SS", "AW", "PF", "RS", "HO"]
COLLECTION_CODES: Tuple[str, ...] = get_args(CollectionCode)
COLLECTION_CORE = "core"
COLLECTION_RE = re.compile(r"^(?:(SS|AW|PF|RS|HO)(\d{2})?|core)$")
COLLECTION_NAMES: Mapping[str, str] = MappingProxyType(
    {
        "SS": "spring/summer",
        "AW": "autumn/winter",
        "PF": "pre-fall",
        "RS": "resort/cruise",
        "HO": "holiday",
        COLLECTION_CORE: "core (all year)",
    }
)
# Weather seasons a collection implies, for products with no seasons of their own.
COLLECTION_SEASONS: Mapping[str, Tuple[str, ...]] = MappingProxyType(
    {
        "SS": ("spring", "summer"),
        "AW": ("autumn", "winter"),
        "PF": ("autumn",),
        "RS": ("summer",),
        "HO": ("winter",),
        COLLECTION_CORE: ("all",),
    }
)

Fit = Literal[
    "skinny", "slim", "regular", "relaxed", "oversized", "wide_leg", "cropped"
]
FITS: Tuple[str, ...] = get_args(Fit)

# Who a product is for. Matching never mixes women's and men's lines, and kids
# only match kids; unisex goes with women and men (see audience_compatible).
Audience = Literal["women", "men", "unisex", "kids"]
AUDIENCES: Tuple[str, ...] = get_args(Audience)

TryonCategory = Literal["tops", "bottoms", "one-pieces"]
TRYON_CATEGORIES: Tuple[str, ...] = get_args(TryonCategory)
# Categories missing from this map are not tryable (tryon_category = NULL),
# unless the sub-type says otherwise (TRYON_SUB_TYPE).
TRYON_CATEGORY: Mapping[str, str] = MappingProxyType(
    {
        "top": "tops",
        "knitwear": "tops",
        "outerwear": "tops",
        "bottom": "bottoms",
        "dress": "one-pieces",
        "jumpsuit": "one-pieces",
        "suit_set": "one-pieces",
        "loungewear": "one-pieces",
    }
)
# Sub-type overrides of TRYON_CATEGORY; None means not tryable. Lingerie and
# swimwear are never tryable.
TRYON_SUB_TYPE: Mapping[str, Optional[str]] = MappingProxyType(
    {
        "saree": None,
        "waistcoat": "tops",
        "robe": "tops",
        "sports_bra": "tops",
        "gym_top": "tops",
        "track_jacket": "tops",
        "sports_leggings": "bottoms",
        "training_shorts": "bottoms",
    }
)

# Layered or bulky garments, sent to FASHN with segmentation_free=true: the
# garment is fitted over the photo without removing what the shopper wears,
# which keeps a coat's volume. Every other tryable garment is sent with
# segmentation_free=false, so FASHN removes the shopper's own clothes first and
# fits the new item to the body; otherwise a fitted top drawn over a baggy
# jacket keeps the jacket's shape. brand_products.tryon_bulky overrides this.
TRYON_BULKY_CATEGORIES: frozenset = frozenset({"outerwear"})
TRYON_BULKY_SUB_TYPES: frozenset = frozenset({"cardigan", "track_jacket", "robe"})

# Shopper occasions understood by request-to-filter extraction (section 5.2),
# also stored per product in brand_products.occasions.
Occasion = Literal[
    "everyday",
    "work",
    "party",
    "wedding_guest",
    "date_night",
    "holiday",
    "travel",
    "outdoor",
    "sport",
    "festival",
    "formal",
    "home",
]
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
        "top": ("bottom", "outerwear", "shoes", "bag", "jewellery", "accessory"),
        "knitwear": ("bottom", "outerwear", "shoes", "bag", "jewellery", "accessory"),
        "bottom": ("top", "knitwear", "outerwear", "shoes", "bag"),
        "dress": ("outerwear", "knitwear", "shoes", "bag", "jewellery", "accessory"),
        "jumpsuit": ("outerwear", "knitwear", "shoes", "bag", "jewellery", "accessory"),
        "outerwear": ("top", "bottom", "dress", "knitwear", "accessory"),
        "suit_set": ("top", "shoes", "bag", "accessory", "jewellery"),
        "activewear": ("activewear", "shoes", "outerwear", "bag", "accessory"),
        "loungewear": ("loungewear", "knitwear", "shoes", "accessory"),
        "lingerie": ("lingerie", "loungewear"),
        "swimwear": ("swimwear", "accessory", "bag", "shoes", "jewellery"),
        "shoes": ("dress", "top", "bottom", "outerwear"),
        "bag": ("dress", "top", "bottom", "outerwear"),
        "jewellery": ("dress", "top", "jumpsuit", "knitwear"),
        "accessory": ("dress", "top", "bottom", "outerwear"),
    }
)
# Categories whose pieces are bought together (bikini top + bottom, sports bra +
# leggings): they may target themselves, and the matcher must then pick a
# different sub-type.
SELF_COMPLEMENT: Tuple[str, ...] = ("activewear", "loungewear", "lingerie", "swimwear")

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
    """Synonym groups -> {lookup key: canonical}; keys pass through _key like inputs.
    A name listed under two canonicals is a bug in the table and raises."""
    table: Dict[str, str] = {}
    for canonical, synonyms in groups.items():
        for name in (canonical, *synonyms):
            key = _key(name)
            if table.get(key, canonical) != canonical:
                raise ValueError(
                    f"{name!r} maps to both {table[key]!r} and {canonical!r}"
                )
            table[key] = canonical
    return table


_SUB_TYPE_SYNONYMS = _invert(
    {
        # top
        "t_shirt": ("t-shirt", "tshirt", "tee", "long sleeve tee", "graphic tee"),
        "shirt": (
            "button-up",
            "button-down",
            "oxford shirt",
            "flannel shirt",
            "overshirt",
        ),
        "blouse": (),
        "tank_cami": ("tank", "tank top", "vest top", "camisole", "cami", "singlet"),
        "polo": ("polo shirt",),
        "bodysuit": ("body",),
        "crop_top": ("crop", "cropped top"),
        "tunic": ("kurta", "kurti"),
        "sweatshirt": ("crewneck sweatshirt", "sweat"),
        "hoodie": ("hoody", "hooded sweatshirt", "zip hoodie"),
        # knitwear
        "jumper": ("sweater", "pullover", "knit sweater"),
        "cardigan": ("cardi",),
        "turtleneck": ("roll neck", "rollneck", "polo neck", "mock neck"),
        "knit_vest": ("sweater vest", "knitted vest", "tank top knit"),
        "knit_top": ("knitted top", "fine knit top"),
        # bottom
        "jeans": ("skinny jeans", "denim jeans"),
        "trousers": (
            "pants",
            "slacks",
            "cargo pants",
            "cargo trousers",
            "wide leg trousers",
        ),
        "tailored_trousers": (
            "suit trousers",
            "dress pants",
            "tailored pants",
            "formal trousers",
        ),
        "chinos": ("chino", "khakis"),
        "joggers": ("sweatpants", "track pants", "trackpants", "jogging bottoms"),
        "leggings": ("jeggings",),
        "shorts": ("denim shorts", "bermuda shorts", "bermudas"),
        "mini_skirt": ("miniskirt", "skort"),
        "midi_skirt": ("pencil skirt", "a-line skirt", "pleated skirt"),
        "maxi_skirt": ("long skirt",),
        # dress
        "mini_dress": (),
        "midi_dress": (),
        "maxi_dress": ("long dress",),
        "shirt_dress": ("shirtdress",),
        "slip_dress": ("slip",),
        "knit_dress": ("jumper dress", "sweater dress"),
        "evening_gown": ("gown", "ball gown", "evening dress"),
        "saree": ("sari", "osari", "lehenga"),
        # jumpsuit
        "jumpsuit": ("all-in-one",),
        "playsuit": ("romper",),
        "dungarees": ("overalls",),
        "boilersuit": ("boiler suit", "coveralls"),
        # outerwear
        "coat": ("overcoat", "wool coat", "peacoat", "pea coat"),
        "trench": ("trench coat", "mac"),
        "puffer": ("puffer jacket", "down jacket", "quilted jacket", "padded jacket"),
        "parka": ("anorak",),
        "blazer": ("sport coat", "suit jacket"),
        "leather_jacket": ("biker jacket", "moto jacket"),
        "denim_jacket": ("jean jacket", "trucker jacket"),
        "bomber": ("bomber jacket", "varsity jacket"),
        "gilet": ("puffer vest", "body warmer", "bodywarmer"),
        "raincoat": ("rain jacket", "waterproof jacket"),
        # suit_set
        "suit": (
            "two-piece suit",
            "three-piece suit",
            "trouser suit",
            "pantsuit",
            "tuxedo",
        ),
        "co_ord_set": ("co-ord", "coord", "co-ords", "matching set", "two-piece set"),
        "tracksuit": ("track suit",),
        "waistcoat": ("suit vest",),
        "salwar_suit": ("salwar kameez", "shalwar kameez", "churidar", "kurta set"),
        # activewear
        "sports_bra": ("sport bra",),
        "sports_leggings": (
            "gym leggings",
            "yoga pants",
            "running tights",
            "workout leggings",
        ),
        "gym_top": ("training top", "workout top", "running top", "sports top"),
        "training_shorts": (
            "running shorts",
            "gym shorts",
            "cycling shorts",
            "bike shorts",
        ),
        "track_jacket": ("training jacket", "running jacket", "track top"),
        # loungewear
        "pyjamas": ("pajamas", "pjs", "pyjama set", "pajama set"),
        "nightdress": ("nightie", "nightgown", "nightshirt"),
        "robe": ("dressing gown", "bathrobe", "kimono robe"),
        "lounge_set": ("lounge pants", "loungewear set"),
        # lingerie
        "bra": ("bralette", "push-up bra"),
        "briefs": ("knickers", "panties", "thong", "boxers", "boxer briefs"),
        "shapewear": ("corset", "bodyshaper"),
        "hosiery": ("tights", "stockings", "pantyhose"),
        "socks": ("sock",),
        # swimwear
        "bikini_top": ("bikini bra", "triangle bikini top", "bandeau bikini"),
        "bikini_bottom": ("bikini briefs", "bikini bottoms", "bikini pants"),
        "swimsuit": (
            "one-piece swimsuit",
            "bathing suit",
            "swimming costume",
            "swim suit",
        ),
        "swim_shorts": ("board shorts", "swim trunks", "trunks"),
        "cover_up": ("kaftan", "caftan", "sarong", "beach dress", "beach cover-up"),
        # shoes
        "trainers": ("trainer", "sneakers", "sneaker", "running shoes"),
        "boots": ("boot", "knee boots", "knee-high boots"),
        "ankle_boots": ("ankle boot", "chelsea boots", "booties"),
        "heels": ("heel", "pumps", "stilettos", "court shoes", "high heels", "wedges"),
        "flats": ("ballet flats", "ballerinas", "flat shoes"),
        "loafers": ("loafer", "moccasins", "brogues", "oxfords", "derby shoes"),
        "sandals": ("sandal", "flip flops", "flip-flops", "slides", "espadrilles"),
        "mules": ("mule", "clogs"),
        "slippers": ("slipper",),
        # bag
        "handbag": ("hand bag", "top handle bag"),
        "tote": ("tote bag", "shopper"),
        "crossbody": ("crossbody bag", "cross-body", "messenger bag", "sling bag"),
        "shoulder_bag": ("hobo bag", "baguette bag"),
        "clutch": ("clutch bag", "evening bag"),
        "backpack": ("rucksack",),
        "belt_bag": ("bum bag", "fanny pack", "waist bag"),
        # jewellery
        "necklace": ("pendant", "chain", "choker"),
        "earrings": ("earring", "studs", "hoops"),
        "bracelet": ("bangle", "cuff"),
        "ring": (),
        "watch": ("wristwatch",),
        "hair_accessory": (
            "hair clip",
            "scrunchie",
            "headband",
            "hair band",
            "hairpin",
        ),
        # accessory
        "hat": ("cap", "baseball cap", "fedora", "sun hat", "bucket hat", "beret"),
        "beanie": ("knit hat", "woolly hat"),
        "scarf": ("shawl", "stole", "wrap", "pashmina", "bandana"),
        "belt": (),
        "sunglasses": ("shades", "sunnies"),
        "gloves": ("mittens",),
        "tie": ("bow tie", "necktie"),
        "wallet": ("card holder", "cardholder", "coin purse"),
    }
)

# Category-level words with no sub-type of their own ("skirt" is a bottom, but
# which length is unknown). Every sub-type name and synonym is added below.
_CATEGORY_ONLY_SYNONYMS = _invert(
    {
        "top": ("tops",),
        "knitwear": ("knit", "knits", "knitted"),
        "bottom": ("bottoms", "skirt"),
        "dress": ("dresses", "sundress", "frock", "cocktail dress", "party dress"),
        "jumpsuit": ("jumpsuits",),
        "outerwear": ("jacket", "outer"),
        "suit_set": ("suits", "set", "two-piece"),
        "activewear": (
            "sportswear",
            "athleisure",
            "gym wear",
            "workout",
            "active",
            "sport",
        ),
        "loungewear": ("sleepwear", "nightwear", "lounge", "homewear"),
        "lingerie": ("underwear", "intimates", "undies"),
        "swimwear": ("swim", "beachwear", "swimming", "bikini", "bikinis"),
        "shoes": ("shoe", "footwear"),
        "bag": ("bags", "purse"),
        "jewellery": ("jewelry", "jewels", "fine jewellery", "costume jewellery"),
        "accessory": ("accessories",),
    }
)
_CATEGORY_SYNONYMS: Dict[str, str] = {
    **{key: SUB_TYPE_CATEGORY[sub] for key, sub in _SUB_TYPE_SYNONYMS.items()},
    **_CATEGORY_ONLY_SYNONYMS,
}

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
            "slate",
            "graphite",
            "ash",
            "heather",
            "anthracite",
        ),
        "beige": ("tan", "sand", "taupe", "nude", "stone", "oat", "fawn", "biscuit"),
        "camel": ("caramel", "toffee", "butterscotch"),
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
        "olive": (
            "khaki",
            "khaki green",
            "olive green",
            "army green",
            "military green",
            "moss",
        ),
        "red": ("crimson", "scarlet", "cherry", "tomato", "poppy"),
        "burgundy": ("maroon", "wine", "oxblood", "bordeaux", "merlot", "claret"),
        "pink": ("hot pink", "rose", "blush", "fuchsia", "magenta", "dusty pink"),
        "coral": ("salmon", "watermelon"),
        "orange": (
            "peach",
            "rust",
            "terracotta",
            "apricot",
            "tangerine",
            "burnt orange",
        ),
        "yellow": ("mustard", "lemon", "ochre", "saffron", "butter"),
        "green": ("forest green", "emerald", "sage", "mint", "lime", "bottle green"),
        "teal": ("petrol", "peacock", "turquoise", "aqua", "cyan"),
        "blue": ("cobalt", "royal blue", "electric blue", "azure"),
        "light_blue": ("sky blue", "baby blue", "powder blue", "pale blue", "ice blue"),
        "purple": ("violet", "plum", "mauve", "aubergine", "eggplant"),
        "lilac": ("lavender", "wisteria", "pastel purple"),
        "gold": ("golden", "metallic gold", "rose gold", "brass", "bronze"),
        "silver": ("metallic silver", "chrome", "pewter", "gunmetal", "platinum"),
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
        "abstract": ("abstract print", "brushstroke", "marble"),
        "paisley": (),
        "camouflage": ("camo",),
        "tie_dye": ("tie-dye", "tiedye", "batik"),
        "colour_block": (
            "colour block",
            "color block",
            "colorblock",
            "colourblock",
            "color-block",
        ),
        "other_print": ("other", "print", "printed"),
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

_MATERIAL_SYNONYMS = _invert(
    {
        "cotton": (
            "organic cotton",
            "cotton blend",
            "poplin",
            "canvas",
            "twill",
            "seersucker",
            "muslin",
        ),
        "linen": ("flax", "linen blend", "ramie"),
        "denim": ("chambray",),
        "wool": (
            "merino",
            "lambswool",
            "alpaca",
            "mohair",
            "tweed",
            "boiled wool",
            "felt",
            "wool blend",
            "angora",
        ),
        "cashmere": (),
        "knit": ("knitted", "crochet", "rib knit", "ribbed", "cable knit"),
        "silk": ("mulberry silk", "silk blend", "crepe de chine"),
        "satin": ("sateen", "charmeuse"),
        "chiffon": ("georgette", "organza", "tulle", "voile", "sheer"),
        "lace": ("broderie", "broderie anglaise", "eyelet"),
        "velvet": ("velour", "crushed velvet"),
        "corduroy": ("cord", "needlecord"),
        "leather": ("genuine leather", "patent leather", "nappa"),
        "faux_leather": (
            "vegan leather",
            "pu",
            "pu leather",
            "pleather",
            "leatherette",
        ),
        "suede": ("faux suede", "nubuck"),
        "jersey": ("cotton jersey", "interlock", "ponte", "stretch jersey"),
        "viscose": ("rayon", "lyocell", "tencel", "modal", "cupro", "bamboo"),
        "synthetic": (
            "polyester",
            "nylon",
            "polyamide",
            "acrylic",
            "elastane",
            "spandex",
            "lycra",
            "fleece",
            "recycled polyester",
            "neoprene",
            "scuba",
        ),
        "sequin": (
            "sequins",
            "sequinned",
            "sequined",
            "beaded",
            "embellished",
            "glitter",
        ),
        "other": (),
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

# Collection labels after the year is removed; "-" is read as a space.
_COLLECTION_SYNONYMS = _invert(
    {
        "SS": ("s/s", "spring/summer", "spring summer", "spring", "summer", "sp/su"),
        "AW": (
            "a/w",
            "fw",
            "f/w",
            "fall/winter",
            "fall winter",
            "autumn/winter",
            "autumn winter",
            "autumn",
            "fall",
            "winter",
        ),
        "PF": ("pre fall", "prefall", "pre autumn"),
        "RS": ("resort", "cruise", "pre spring"),
        "HO": ("holiday", "festive"),
        COLLECTION_CORE: (
            "permanent",
            "continuity",
            "never out of stock",
            "nos",
            "essentials",
            "basics",
            "carryover",
            "carry over",
        ),
    }
)
_COLLECTION_YEAR_RE = re.compile(
    r"^(?:(?P<pre>\d{4}|\d{2})\s*)?(?P<label>.*?)\s*'?(?P<post>\d{4}|\d{2})?$"
)

_FIT_SYNONYMS = _invert(
    {
        "skinny": ("super skinny", "skinny fit"),
        "slim": ("slim fit", "fitted", "tailored"),
        "regular": ("regular fit", "classic", "standard", "straight", "straight leg"),
        "relaxed": ("relaxed fit", "loose", "loose fit", "boyfriend", "mom fit"),
        "oversized": ("oversize", "boxy"),
        "wide_leg": ("wide leg", "wide", "flared", "flare", "palazzo", "bootcut"),
        "cropped": ("crop", "cropped fit", "ankle length"),
    }
)

_AUDIENCE_SYNONYMS = _invert(
    {
        "women": (
            "woman",
            "womens",
            "women's",
            "ladies",
            "lady",
            "female",
            "her",
            "womenswear",
        ),
        "men": ("man", "mens", "men's", "male", "gents", "him", "menswear"),
        "unisex": (
            "gender neutral",
            "gender-neutral",
            "all genders",
            "genderless",
            "everyone",
        ),
        "kids": (
            "kid",
            "children",
            "child",
            "childrens",
            "children's",
            "boy",
            "boys",
            "girl",
            "girls",
            "baby",
            "babies",
            "junior",
            "toddler",
        ),
    }
)

_OCCASION_SYNONYMS = _invert(
    {
        "everyday": ("casual", "daily", "weekend", "day"),
        "work": ("office", "business", "workwear", "interview"),
        "party": ("night out", "clubbing", "cocktail"),
        "wedding_guest": ("wedding", "wedding guest"),
        "date_night": ("date",),
        "holiday": ("vacation", "beach", "resort wear"),
        "travel": ("airport", "commute"),
        "outdoor": ("outdoors", "hiking", "camping"),
        "sport": ("gym", "workout", "running", "yoga", "training", "sports"),
        "festival": ("concert",),
        "formal": ("black tie", "gala", "evening", "prom"),
        "home": ("lounge", "at home", "sleep"),
    }
)


def normalize_category(value: object) -> Optional[str]:
    """Map a consumer, shop or free-text category ("Tops", "sneakers",
    "jewelry") to the singular vocabulary, else None."""
    return _lookup(value, _CATEGORY_SYNONYMS)


def normalize_sub_type(value: object, category: object = None) -> Optional[str]:
    """Map a garment name to its sub-type ("tee" -> "t_shirt"), else None.
    With ``category``, a sub-type from another category also gives None."""
    sub_type = _lookup(value, _SUB_TYPE_SYNONYMS)
    if sub_type is None or category is None:
        return sub_type
    return (
        sub_type
        if SUB_TYPE_CATEGORY[sub_type] == normalize_category(category)
        else None
    )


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
    # Without "#", only six characters with a digit count as hex ("bed" is not).
    if match and (key.startswith("#") or (len(key) == 6 and re.search(r"\d", key))):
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
    # Hex is a coarse fallback: names are the primary path, and metallics or
    # camel cannot be told from a hex at all. Desaturated or dark warm hues read
    # as earth tones, dark yellow-greens as olive, and dark blues as navy.
    if 15 <= degrees < 65 and (sat < 0.6 or (light < 0.35 and degrees < 50)):
        return _earth_tone(light)
    if 45 <= degrees < 75 and light < 0.3:
        return "olive"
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
        if light > 0.75:
            return "pink"
        return "burgundy" if light < 0.3 else "red"
    if degrees < 25 and light > 0.6:
        return "coral"
    if degrees < 45:
        return "orange"
    if degrees < 70:
        return "yellow"
    if degrees < 165:
        return "green"
    if degrees < 255:
        if light > 0.7:
            return "light_blue"
        return "teal" if degrees < 195 else "blue"
    if degrees < 320 and light > 0.7:
        return "lilac"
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


def normalize_material(value: object) -> Optional[str]:
    """Map a fabric name ("polyester", "merino") to a material, else None."""
    return _lookup(value, _MATERIAL_SYNONYMS)


def normalize_season(value: object) -> Optional[str]:
    """Map a free-text season ("fall", "year-round") to the vocabulary, else None."""
    return _lookup(value, _SEASON_SYNONYMS)


def normalize_seasons(values: Iterable[object]) -> List[str]:
    """Normalise a season list: unknowns dropped, duplicates removed, order kept."""
    return _normalize_list(values, normalize_season)


def normalize_collection(value: object) -> Optional[str]:
    """
    Map a collection label to ``<code><yy>``, ``<code>`` or ``core``:
    "Spring/Summer 2026" -> "SS26", "FW25" -> "AW25", "Resort '27" -> "RS27",
    "pre-fall" -> "PF", "never out of stock" -> "core". Else None.
    """
    key = _key(value).replace("-", " ")
    key = re.sub(r"\s*collection$", "", key)
    # Cross-year labels keep the first year: "AW25/26", "FW 2025-26" -> 25.
    key = re.sub(r"(\d{2}|\d{4})\s*[/ ]\s*(\d{2}|\d{4})$", r"\1", key)
    if not key:
        return None
    match = _COLLECTION_YEAR_RE.match(key)
    if not match or (match["pre"] and match["post"]):
        return None
    year = match["pre"] or match["post"]
    code = _COLLECTION_SYNONYMS.get(match["label"].strip())
    if code is None:
        return None
    if code == COLLECTION_CORE:
        return code if year is None else None
    if year is None:
        return code
    if len(year) == 4:
        if not year.startswith("20"):
            return None
        year = year[2:]
    return f"{code}{year}"


def seasons_for_collection(collection: object) -> List[str]:
    """Weather seasons a normalised collection implies; [] when unknown."""
    if not isinstance(collection, str) or not COLLECTION_RE.match(collection):
        return []
    code = collection if collection == COLLECTION_CORE else collection[:2]
    return list(COLLECTION_SEASONS[code])


def normalize_fit(value: object) -> Optional[str]:
    """Map a free-text fit ("loose", "wide leg") to the vocabulary, else None."""
    return _lookup(value, _FIT_SYNONYMS)


def normalize_audience(value: object) -> Optional[str]:
    """Map a department or gender label ("Ladies", "menswear") to an audience, else None."""
    return _lookup(value, _AUDIENCE_SYNONYMS)


def normalize_occasion(value: object) -> Optional[str]:
    """Map a free-text occasion ("office", "black tie") to the vocabulary, else None."""
    return _lookup(value, _OCCASION_SYNONYMS)


def normalize_occasions(values: Iterable[object]) -> List[str]:
    """Normalise an occasion list: unknowns dropped, duplicates removed, order kept."""
    return _normalize_list(values, normalize_occasion)


def _normalize_list(values: Iterable[object], normalize) -> List[str]:
    seen: List[str] = []
    for value in values or ():
        found = normalize(value)
        if found and found not in seen:
            seen.append(found)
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


def tryon_category_for(category: object, sub_type: object = None) -> Optional[str]:
    """Derive the FASHN try-on category; None means the product is not tryable.
    A known sub-type of the same category can override the category default."""
    normalized = normalize_category(category)
    if not normalized:
        return None
    sub = normalize_sub_type(sub_type, normalized) if sub_type is not None else None
    if sub in TRYON_SUB_TYPE:
        return TRYON_SUB_TYPE[sub]
    return TRYON_CATEGORY.get(normalized)


def tryon_bulky_for(category: object, sub_type: object = None) -> bool:
    """True when the garment is layered or bulky (see TRYON_BULKY_CATEGORIES):
    FASHN then fits it without removing the shopper's own clothes."""
    normalized = normalize_category(category)
    if not normalized:
        return False
    if normalized in TRYON_BULKY_CATEGORIES:
        return True
    sub = normalize_sub_type(sub_type, normalized) if sub_type is not None else None
    return sub in TRYON_BULKY_SUB_TYPES


def is_neutral(family: object) -> bool:
    return family in NEUTRALS


def is_metallic(family: object) -> bool:
    return family in METALLICS


def audience_compatible(a: object, b: object) -> bool:
    """True when two products can share a look. Unknown (None) matches anything;
    unisex matches women and men; kids only match kids."""
    if a is None or b is None or a == b:
        return True
    return "unisex" in (a, b) and "kids" not in (a, b)


def wheel_distance(family_a: str, family_b: str) -> Optional[int]:
    """Shortest distance on the 7-position wheel; None if either has no position.
    Shades use their parent's position (burgundy = red)."""
    pos_a = WHEEL_POSITION.get(family_a)
    pos_b = WHEEL_POSITION.get(family_b)
    if pos_a is None or pos_b is None:
        return None
    diff = abs(pos_a - pos_b)
    return min(diff, len(WHEEL) - diff)
