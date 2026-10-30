"""
Value types for "Complete my look" (B2B Implementation Plan, sections 4.1, 5.1-5.4).

``Garment`` is one recognised item; ``ShopperFilters`` is what a shopper's free
text narrows a match to. Both validate against ``app.b2b.vocabulary`` in
``__post_init__``, so an instance always holds canonical vocabulary values.
Normalising free text (synonyms, hex codes) is the caller's job: use the
``normalize_*`` helpers in ``vocabulary`` first.

``garment_to_token_item`` / ``garment_from_token_item`` convert a Garment to
and from a recognition token item (short keys, ``RECOGNITION_ITEM_KEYS``). The
token item never holds ``bbox`` or ``hex``.

Pure Python: no database, no I/O, no framework imports.
"""

import math
import re
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Dict, Iterable, Mapping, Optional, Tuple

from app.b2b import vocabulary as v

LABEL_MAX_LENGTH = 60  # record_garments schema, section 5.1
MAX_COLOUR_FAMILIES = 4
_HEX_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")

BBox = Tuple[float, float, float, float]


# --- Validation helpers -------------------------------------------------------


def _is_member(value: object, allowed: Tuple[str, ...]) -> bool:
    # isinstance first: an unhashable or non-str value is never a member.
    return isinstance(value, str) and value in allowed


def _require(name: str, value: object, allowed: Tuple[str, ...]) -> None:
    if not _is_member(value, allowed):
        raise ValueError(f"{name}: {value!r} is not in the vocabulary")


def _require_optional(name: str, value: object, allowed: Tuple[str, ...]) -> None:
    if value is not None:
        _require(name, value, allowed)


def _valid_formality(value: object) -> bool:
    return (
        isinstance(value, int)
        and not isinstance(value, bool)
        and v.FORMALITY_MIN <= value <= v.FORMALITY_MAX
    )


def _unique_tuple(name: str, values: object, allowed: Tuple[str, ...]) -> tuple:
    """Validate every value and return them as a duplicate-free tuple, order kept."""
    if values is None:
        return ()
    if isinstance(values, (str, bytes)) or not isinstance(values, Iterable):
        raise ValueError(f"{name} must be a list of values")
    out = []
    for value in values:
        _require(name, value, allowed)
        if value not in out:
            out.append(value)
    return tuple(out)


def _check_label(label: object) -> None:
    if not isinstance(label, str) or not label.strip():
        raise ValueError("label must be a non-empty string")
    if len(label) > LABEL_MAX_LENGTH:
        raise ValueError(f"label is longer than {LABEL_MAX_LENGTH} characters")


def _check_bbox(bbox: object) -> Optional[BBox]:
    if bbox is None:
        return None
    if isinstance(bbox, (str, bytes)) or not isinstance(bbox, Iterable):
        raise ValueError("bbox must be (x, y, w, h)")
    parts = tuple(bbox)
    if len(parts) != 4 or not all(
        isinstance(p, (int, float)) and not isinstance(p, bool) and math.isfinite(p)
        for p in parts
    ):
        raise ValueError("bbox must be four finite numbers (x, y, w, h)")
    if not all(0.0 <= p <= 1.0 for p in parts):
        raise ValueError("bbox values must be normalised to 0..1")
    if parts[2] <= 0 or parts[3] <= 0:
        raise ValueError("bbox width and height must be positive")
    return tuple(float(p) for p in parts)  # type: ignore[return-value]


# --- Garment ------------------------------------------------------------------


@dataclass(frozen=True)
class Garment:
    """One recognised garment. Lists are stored as tuples so instances hash."""

    label: str
    category: v.Category
    main_colour: v.ColourFamily
    pattern: v.Pattern
    pattern_scale: v.PatternScale
    sub_type: Optional[str] = None
    colour_families: Tuple[v.ColourFamily, ...] = ()
    hex: Optional[str] = None
    formality: Optional[int] = None
    seasons: Tuple[v.Season, ...] = ()
    fabric: Optional[v.Material] = None
    fit: Optional[v.Fit] = None
    audience: Optional[v.Audience] = None
    bbox: Optional[BBox] = None

    def __post_init__(self) -> None:
        _check_label(self.label)
        _require("category", self.category, v.CATEGORIES)
        if self.sub_type is not None and not _is_member(
            self.sub_type, v.SUB_TYPES[self.category]
        ):
            raise ValueError(
                f"sub_type: {self.sub_type!r} is not a {self.category} sub-type"
            )
        _require("main_colour", self.main_colour, v.COLOUR_FAMILIES)
        families = _unique_tuple(
            "colour_families", self.colour_families, v.COLOUR_FAMILIES
        )
        if len(families) > MAX_COLOUR_FAMILIES:
            raise ValueError(
                f"colour_families holds more than {MAX_COLOUR_FAMILIES} values"
            )
        if self.hex is not None and not (
            isinstance(self.hex, str) and _HEX_RE.match(self.hex)
        ):
            raise ValueError("hex must look like #RRGGBB")
        _require("pattern", self.pattern, v.PATTERNS)
        _require("pattern_scale", self.pattern_scale, v.PATTERN_SCALES)
        if self.formality is not None and not _valid_formality(self.formality):
            raise ValueError(
                f"formality must be an int in {v.FORMALITY_MIN}..{v.FORMALITY_MAX}"
            )
        seasons = _unique_tuple("seasons", self.seasons, v.SEASONS)
        _require_optional("fabric", self.fabric, v.MATERIALS)
        _require_optional("fit", self.fit, v.FITS)
        _require_optional("audience", self.audience, v.AUDIENCES)
        bbox = _check_bbox(self.bbox)
        # Frozen dataclass: normalised containers are set through object.__setattr__.
        object.__setattr__(self, "colour_families", families)
        object.__setattr__(self, "seasons", seasons)
        object.__setattr__(self, "bbox", bbox)


# --- Shopper filters ----------------------------------------------------------


@dataclass(frozen=True)
class ShopperFilters:
    """Filters from a shopper's request text (section 5.2). All optional: None
    or an empty tuple means "no constraint". They only narrow a match."""

    occasion: Optional[v.Occasion] = None
    formality: Optional[int] = None
    seasons: Tuple[v.Season, ...] = ()
    colour_families_include: Tuple[v.ColourFamily, ...] = ()
    colour_families_exclude: Tuple[v.ColourFamily, ...] = ()
    categories: Tuple[v.Category, ...] = ()
    sub_types: Tuple[str, ...] = ()
    materials_exclude: Tuple[v.Material, ...] = ()
    price_max: Optional[Decimal] = None
    avoid_prints: Optional[bool] = None
    audience: Optional[v.Audience] = None

    def __post_init__(self) -> None:
        _require_optional("occasion", self.occasion, v.OCCASIONS)
        if self.formality is not None and not _valid_formality(self.formality):
            raise ValueError(
                f"formality must be an int in {v.FORMALITY_MIN}..{v.FORMALITY_MAX}"
            )
        tuples = {
            "seasons": v.SEASONS,
            "colour_families_include": v.COLOUR_FAMILIES,
            "colour_families_exclude": v.COLOUR_FAMILIES,
            "categories": v.CATEGORIES,
            "sub_types": tuple(v.SUB_TYPE_CATEGORY),
            "materials_exclude": v.MATERIALS,
        }
        for name, allowed in tuples.items():
            object.__setattr__(
                self, name, _unique_tuple(name, getattr(self, name), allowed)
            )
        object.__setattr__(self, "price_max", _check_price(self.price_max))
        if self.avoid_prints is not None and not isinstance(self.avoid_prints, bool):
            raise ValueError("avoid_prints must be a bool")
        _require_optional("audience", self.audience, v.AUDIENCES)


def _check_price(price: object) -> Optional[Decimal]:
    """Decimal (or int) > 0. Floats are refused: money never goes through float."""
    if price is None:
        return None
    if isinstance(price, int) and not isinstance(price, bool):
        price = Decimal(price)
    if not isinstance(price, Decimal) or not price.is_finite() or price <= 0:
        raise ValueError("price_max must be a positive Decimal")
    return price


# --- Recognition token items --------------------------------------------------


def garment_to_token_item(item_id: str, g: Garment) -> Dict[str, Any]:
    """Compact recognition token item (``RECOGNITION_ITEM_KEYS``). Empty values
    are omitted; ``bbox`` and ``hex`` never enter the token."""
    if not isinstance(item_id, str) or not item_id:
        raise ValueError("item_id must be a non-empty string")
    item: Dict[str, Any] = {
        "id": item_id,
        "cat": g.category,
        "sub": g.sub_type,
        "main": g.main_colour,
        "fam": list(g.colour_families),
        "pat": g.pattern,
        "ps": g.pattern_scale,
        "fo": g.formality,
        "sea": list(g.seasons),
        "fab": g.fabric,
        "fit": g.fit,
        "aud": g.audience,
        "lbl": g.label,
    }
    return {k: val for k, val in item.items() if val is not None and val != []}


def garment_from_token_item(d: Mapping[str, Any]) -> Optional[Garment]:
    """
    Rebuild a Garment from a decoded token item, re-validating every value.

    Missing or invalid required values (lbl, cat, main, pat, ps) give None.
    Unknown optional values are dropped: a sub-type of another category, an
    unknown fabric, fit or audience, a bad formality, and unknown colour
    families or seasons. Colour families are capped at four.
    """
    if not isinstance(d, Mapping):
        return None
    label, category = d.get("lbl"), d.get("cat")
    if not _is_member(category, v.CATEGORIES):
        return None
    sub_type = d.get("sub")
    fo = d.get("fo")
    try:
        return Garment(
            label=label,  # type: ignore[arg-type]
            category=category,  # type: ignore[arg-type]
            sub_type=sub_type if _is_member(sub_type, v.SUB_TYPES[category]) else None,
            main_colour=d.get("main"),  # type: ignore[arg-type]
            colour_families=_known(d.get("fam"), v.COLOUR_FAMILIES)[
                :MAX_COLOUR_FAMILIES
            ],
            pattern=d.get("pat"),  # type: ignore[arg-type]
            pattern_scale=d.get("ps"),  # type: ignore[arg-type]
            formality=fo if _valid_formality(fo) else None,
            seasons=_known(d.get("sea"), v.SEASONS),
            fabric=_known_or_none(d.get("fab"), v.MATERIALS),
            fit=_known_or_none(d.get("fit"), v.FITS),
            audience=_known_or_none(d.get("aud"), v.AUDIENCES),
        )
    except ValueError:
        # Only required fields can still fail here; optional ones were filtered.
        return None


def _known(values: object, allowed: Tuple[str, ...]) -> tuple:
    """Known values from a list, duplicates removed; anything else gives ()."""
    if not isinstance(values, (list, tuple)):
        return ()
    out = []
    for value in values:
        if _is_member(value, allowed) and value not in out:
            out.append(value)
    return tuple(out)


def _known_or_none(value: object, allowed: Tuple[str, ...]) -> Optional[str]:
    return value if _is_member(value, allowed) else None  # type: ignore[return-value]


__all__ = [
    "BBox",
    "Garment",
    "LABEL_MAX_LENGTH",
    "MAX_COLOUR_FAMILIES",
    "ShopperFilters",
    "garment_from_token_item",
    "garment_to_token_item",
]
