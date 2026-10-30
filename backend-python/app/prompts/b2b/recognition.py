"""
Garment recognition prompt and tool (B2B Implementation Plan, sections 5.1 and 5.6).

- ``RECOGNITION_SYSTEM_V1`` / ``static_system_text``: the static system block
  (rules plus the vocabulary reference). It is byte-stable so it can carry
  ``cache_control`` (section 5.6). Nothing per-request goes in it.
- ``label_language_text(lang)``: the per-request language instruction. It is a
  separate, uncached system block and applies to ``label`` only.
- ``RECORD_GARMENTS_TOOL``: the ``record_garments`` tool. Every enum is built
  from ``app.b2b.vocabulary`` tuples, never typed by hand.

The tool schema is written to fit Anthropic strict tool use (structured
outputs): no numeric bounds, no string lengths and no array sizes, because
strict mode rejects those keywords. The limits (at most 4 items, main item
first; label at most 4 words / 32 characters; 3 colour families; bbox of 4
numbers) are stated in the descriptions and enforced by
``garment_recognition_service`` after the call.

Only the fields the matcher uses are asked for: no fit, fabric or hex (fewer
output tokens, faster answers). ``exclude_text`` builds the per-request
"find other items" line; it goes in the user message, never the cached block.

Pure Python: no I/O, no framework imports.
"""

from functools import lru_cache
from types import MappingProxyType
from typing import Any, Dict, Iterable, List, Mapping

from app.b2b import vocabulary as v
from app.prompts.b2b.common import language_line, vocabulary_reference

TOOL_NAME = "record_garments"
MAX_ITEMS = 4
LABEL_MAX_WORDS = 4
LABEL_MAX_CHARS = 32  # shown to the shopper; Garment itself allows 60
MAX_COLOURS = 3  # colour_families per recognised item (Garment allows 4)
MAX_EXCLUDE_LINES = 12  # cap on already-found items listed in the user message
CONFIDENCE_LEVELS = ("high", "medium", "low")

# Section 5.1 text, cut to the fields the matcher uses, plus the main-first
# order and the audience rule (section 3.7a, user decision 2026-10-28).
_RULES = f"""You identify clothing items visible in a shopper's photo for a fashion retailer. Describe only garments, shoes, bags and accessories. Never describe the person's body, face, age, skin, or attractiveness. Use only the allowed values. If no garment is clearly visible return an empty list.

## How to record garments
- Call the {TOOL_NAME} tool exactly once with at most {MAX_ITEMS} items, one per distinct item. Pieces of a set (suit, tracksuit, bikini) may be separate items.
- Order: first the main item, the one the photo is about (the clear subject: most prominent, most central, largest); then the next most prominent. Prefer clothing, shoes and bags over small jewellery and accessories, unless jewellery is the subject (a close-up of a necklace: the necklace first).
- label: a short plain name of at most {LABEL_MAX_WORDS} words ({LABEL_MAX_CHARS} characters), for example "camel wool coat", "wide-leg jeans", "white trainers". No details, brand names, judgement words, or anything about the wearer.
- sub_type: only one of the chosen category's sub-types, and only when clear; otherwise leave it out.
- main_colour: the dominant colour family. colour_families: up to {MAX_COLOURS}, main first; "multi" only for multicolour prints, plus the print's main families.
- pattern_scale: "none" for solid; small, medium or large for any print.
- formality: 1 = lounge or sport, 2 = casual, 3 = smart casual, 4 = business or dressy, 5 = formal or evening.
- seasons: the weather the item suits; "all" for year-round items.
- bbox: [x, y, width, height] as fractions 0-1 of the image, x and y the top-left corner; leave it out when you cannot place the item.
- confidence: "high" clearly visible, "medium" partly hidden or blurred, "low" guessing. Do not record items you cannot see.

## Audience rule
- audience: judge it ONLY from the garment's own cut and styling, NEVER from the wearer's body, face or apparent gender.
- Leave audience out whenever it is not obvious from the garment itself. Use "unisex" only for items designed for everyone, and "kids" only for children's sizing and styling.

## Language
- Only the label is written in the shopper's language (see the language instruction). Every other field uses the exact allowed values below, in English, spelled exactly as shown.
"""


@lru_cache(maxsize=1)
def static_system_text() -> str:
    """The cached system block: rules plus the vocabulary reference (byte-stable)."""
    return _RULES + "\n" + vocabulary_reference()


RECOGNITION_SYSTEM_V1 = static_system_text()


def label_language_text(lang: object) -> str:
    """Per-request language instruction, limited to the ``label`` field."""
    return (
        f"Language for the label field: {language_line(lang)} "
        "This applies to label only; all other fields use the allowed values"
        " exactly as listed."
    )


RECOGNITION_USER_TEXT = (
    f"Record the clearly visible garments, shoes, bags and accessories in this"
    f" photo with the {TOOL_NAME} tool, main item first."
)


def _quoted_label(value: object) -> str:
    """A label made safe to quote in the prompt: one line, no quotes, short."""
    text = " ".join(str(value or "").split())
    text = text.replace('"', "").replace("\\", "")
    return text[:LABEL_MAX_CHARS].strip()


def exclude_text(found: Iterable[Any]) -> str:
    """
    Per-request user-message line for a "find other items" retry.

    ``found`` holds garments already recognised (anything with ``label``,
    ``category``, ``sub_type`` and ``main_colour``). Never part of the cached
    system block. Returns "" when ``found`` is empty.
    """
    lines = []
    for garment in list(found)[:MAX_EXCLUDE_LINES]:
        kind = garment.category
        if getattr(garment, "sub_type", None):
            kind = f"{kind}/{garment.sub_type}"
        label = _quoted_label(getattr(garment, "label", ""))
        lines.append(f'- "{label}" ({kind}, {garment.main_colour})')
    if not lines:
        return ""
    return (
        "Already found in this photo (do NOT record these again):\n"
        + "\n".join(lines)
        + f"\nRecord only OTHER items visible in the photo, at most {MAX_ITEMS},"
        " main item first. If there are none, return an empty items list."
    )


# --- Tool schema --------------------------------------------------------------


def _enum(values) -> Dict[str, Any]:
    return {"type": "string", "enum": list(values)}


def _build_item_schema() -> Dict[str, Any]:
    return {
        "type": "object",
        "additionalProperties": False,
        "required": [
            "label",
            "category",
            "main_colour",
            "colour_families",
            "pattern",
            "pattern_scale",
            "formality",
            "seasons",
            "confidence",
        ],
        "properties": {
            "label": {
                "type": "string",
                "description": (
                    f"Short item name, at most {LABEL_MAX_WORDS} words"
                    f" ({LABEL_MAX_CHARS} characters), in the shopper's language."
                ),
            },
            "category": _enum(v.CATEGORIES),
            "sub_type": {
                **_enum(v.SUB_TYPE_CATEGORY),
                "description": "Only a sub-type of the chosen category.",
            },
            "main_colour": _enum(v.COLOUR_FAMILIES),
            "colour_families": {
                "type": "array",
                "items": _enum(v.COLOUR_FAMILIES),
                "description": (f"Up to {MAX_COLOURS} families, main colour first."),
            },
            "pattern": _enum(v.PATTERNS),
            "pattern_scale": _enum(v.PATTERN_SCALES),
            "formality": {
                "type": "integer",
                "enum": list(range(v.FORMALITY_MIN, v.FORMALITY_MAX + 1)),
            },
            "seasons": {"type": "array", "items": _enum(v.SEASONS)},
            "audience": {
                **_enum(v.AUDIENCES),
                "description": (
                    "Only from the garment's cut and styling, never from the"
                    " wearer. Omit when not obvious."
                ),
            },
            "bbox": {
                "type": "array",
                "items": {"type": "number"},
                "description": "[x, y, width, height] as fractions 0-1 of the image.",
            },
            "confidence": _enum(CONFIDENCE_LEVELS),
        },
    }


def _build_tool() -> Dict[str, Any]:
    return {
        "name": TOOL_NAME,
        "description": (
            "Record the garments, shoes, bags and accessories visible in the"
            f" shopper's photo, at most {MAX_ITEMS} items, main item first. Use an"
            " empty items list when no garment is clearly visible."
        ),
        "input_schema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["items"],
            "properties": {
                "items": {
                    "type": "array",
                    "items": _build_item_schema(),
                    "description": f"At most {MAX_ITEMS} items, main item first.",
                }
            },
        },
    }


def record_garments_tool(strict: bool) -> Dict[str, Any]:
    """A fresh copy of the tool definition, with ``strict`` set when asked."""
    tool = _build_tool()
    if strict:
        tool["strict"] = True
    return tool


RECORD_GARMENTS_TOOL: Mapping[str, Any] = MappingProxyType(_build_tool())

TOOL_CHOICE: Mapping[str, str] = MappingProxyType({"type": "tool", "name": TOOL_NAME})


def system_blocks(lang: object) -> List[Dict[str, Any]]:
    """System prompt as blocks: static rules (cached), then the label language."""
    return [
        {
            "type": "text",
            "text": static_system_text(),
            "cache_control": {"type": "ephemeral"},
        },
        {"type": "text", "text": label_language_text(lang)},
    ]


__all__ = [
    "CONFIDENCE_LEVELS",
    "LABEL_MAX_CHARS",
    "LABEL_MAX_WORDS",
    "MAX_COLOURS",
    "MAX_ITEMS",
    "RECOGNITION_SYSTEM_V1",
    "RECOGNITION_USER_TEXT",
    "RECORD_GARMENTS_TOOL",
    "TOOL_CHOICE",
    "TOOL_NAME",
    "exclude_text",
    "label_language_text",
    "record_garments_tool",
    "static_system_text",
    "system_blocks",
]
