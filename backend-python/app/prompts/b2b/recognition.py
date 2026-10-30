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
strict mode rejects those keywords. The limits (at most 6 items, label at most
60 characters, 4 colour families, bbox of 4 numbers) are stated in the
descriptions and enforced by ``garment_recognition_service`` after the call.

Pure Python: no I/O, no framework imports.
"""

from functools import lru_cache
from types import MappingProxyType
from typing import Any, Dict, List, Mapping

from app.b2b import vocabulary as v
from app.b2b.look_types import LABEL_MAX_LENGTH, MAX_COLOUR_FAMILIES
from app.prompts.b2b.common import language_line, vocabulary_reference

TOOL_NAME = "record_garments"
MAX_ITEMS = 6
CONFIDENCE_LEVELS = ("high", "medium", "low")

# Section 5.1 text, plus the garment wording of ai_analysis_service (plain item
# names such as "white linen button-down shirt") and the audience rule
# (section 3.7a, user decision 2026-10-28).
_RULES = f"""You identify clothing items visible in a shopper's photo for a fashion retailer. Describe only garments, shoes, bags and accessories. Never describe the person's body, face, age, skin, or attractiveness. Use only the allowed values. If no garment is clearly visible return an empty list.

## How to record garments
- Call the {TOOL_NAME} tool exactly once. Record at most {MAX_ITEMS} items: the most visible, most complete garments first.
- One entry per distinct item. A matching set worn together (for example a suit, a tracksuit or a bikini) may be recorded as its separate pieces when each piece is clearly visible.
- label: the item name in plain words, the way a friend would say it, for example "white linen button-down shirt", "wide-leg trousers", "leather loafers", "white sneakers". At most {LABEL_MAX_LENGTH} characters. No brand names, no judgement words, nothing about the wearer.
- category and sub_type: the category that fits the item, and the sub-type only when it belongs to that category and is clear. Leave sub_type out when unsure.
- main_colour: the single dominant colour family. colour_families: up to {MAX_COLOUR_FAMILIES} families visible on the item, main colour first. Use "multi" only for prints with several colours, and then also list the print's main families.
- hex: the dominant colour as #RRGGBB when you can estimate it; otherwise leave it out.
- pattern and pattern_scale: "solid" always goes with scale "none"; any print uses small, medium or large.
- fabric and fit: only when they are clear from the photo; otherwise leave them out.
- formality: 1 = lounge or sport, 2 = casual, 3 = smart casual, 4 = business or dressy, 5 = formal or evening.
- seasons: the weather the item suits; use "all" for year-round items.
- bbox: [x, y, width, height] of the item as fractions of the image size, each between 0 and 1, with x and y the top-left corner. Leave it out when you cannot place the item.
- confidence: "high" when the item is clearly visible, "medium" when partly hidden or blurred, "low" when you are guessing. Do not record items you cannot see.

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
    f" photo with the {TOOL_NAME} tool."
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
                    f"Plain item name, at most {LABEL_MAX_LENGTH} characters,"
                    " in the shopper's language."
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
                "description": (
                    f"Up to {MAX_COLOUR_FAMILIES} families, main colour first."
                ),
            },
            "hex": {"type": "string", "description": "Dominant colour as #RRGGBB."},
            "pattern": _enum(v.PATTERNS),
            "pattern_scale": _enum(v.PATTERN_SCALES),
            "fabric": _enum(v.MATERIALS),
            "fit": _enum(v.FITS),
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
            f" shopper's photo, at most {MAX_ITEMS} items. Use an empty items"
            " list when no garment is clearly visible."
        ),
        "input_schema": {
            "type": "object",
            "additionalProperties": False,
            "required": ["items"],
            "properties": {
                "items": {
                    "type": "array",
                    "items": _build_item_schema(),
                    "description": f"At most {MAX_ITEMS} items.",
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
    "MAX_ITEMS",
    "RECOGNITION_SYSTEM_V1",
    "RECOGNITION_USER_TEXT",
    "RECORD_GARMENTS_TOOL",
    "TOOL_CHOICE",
    "TOOL_NAME",
    "label_language_text",
    "record_garments_tool",
    "static_system_text",
    "system_blocks",
]
