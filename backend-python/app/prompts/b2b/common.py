"""
Shared B2B prompt parts (B2B Implementation Plan, sections 5.1, 5.5 and 5.6).

- ``B2B_LANGUAGE_LINES`` / ``language_line``: one instruction per widget
  language, in the style of ``chat_service.LANGUAGE_INSTRUCTIONS``.
- ``vocabulary_reference``: the allowed values from ``app.b2b.vocabulary``
  rendered as a text block for the static, cached system prompt.

The vocabulary block is generated from ``app.b2b.vocabulary`` and never typed
by hand, so it cannot drift from the validators. It must be byte-stable across
calls and processes (prompt caching only hits on identical prefixes): it only
iterates tuples and insertion-ordered mappings, never sets, and contains no
timestamps or other per-call values.

Pure Python: no I/O, no framework imports.
"""

from functools import lru_cache
from types import MappingProxyType
from typing import Iterable, Mapping

from app.b2b import vocabulary as v

DEFAULT_LANGUAGE = "en"

B2B_LANGUAGE_LINES: Mapping[str, str] = MappingProxyType(
    {
        "en": "Write all text fields in English.",
        "zh": "Write all text fields in Simplified Chinese (简体中文).",
        "fi": "Write all text fields in Finnish (suomi).",
        "fr": "Write all text fields in French (français).",
        "es": "Write all text fields in Spanish (español).",
        "si": (
            "Write all text fields in a natural Sinhala style used by modern Sri "
            "Lankan people in everyday conversation. Construct sentences and "
            "grammar in Sinhala, but keep English words for fashion, style, and "
            "garment terms where Sinhala speakers would naturally use English in "
            "real life (e.g. 'outfit', 'style', 'casual', 'formal', 'dress', "
            "'jeans', 'accessories', 'color'). Do NOT use rare formal Sinhala "
            "words that nobody uses in daily life."
        ),
        "ja": "Write all text fields in Japanese (日本語).",
        "ko": "Write all text fields in Korean (한국어).",
    }
)


def language_line(lang: object) -> str:
    """Return the language instruction for ``lang``; unknown or empty -> English."""
    code = v.normalize_language(lang) if lang is not None else None
    return B2B_LANGUAGE_LINES.get(code or "", B2B_LANGUAGE_LINES[DEFAULT_LANGUAGE])


def _join(values: Iterable[object]) -> str:
    return ", ".join(str(value) for value in values)


@lru_cache(maxsize=1)
def vocabulary_reference() -> str:
    """Return the allowed-values block for B2B system prompts (byte-stable)."""
    lines = [
        "## Allowed values",
        "Use only these exact values, spelled exactly as shown, in structured"
        " fields. Never invent new values.",
        "",
        "### Categories and their sub-types",
    ]
    for category in v.CATEGORIES:
        lines.append(f"- {category}: {_join(v.SUB_TYPES.get(category, ()))}")

    lines += [
        "",
        "### Colour families",
        f"- neutral: {_join(v.NEUTRALS)}",
        f"- chromatic: {_join(v.CHROMATIC)}",
        f"- metallic: {_join(v.METALLICS)}",
        f"- multi: {v.MULTI} (prints with several colours; also list the print's"
        " main colour families)",
        "",
        "### Patterns",
        f"- {_join(v.PATTERNS)}",
        "",
        "### Pattern scales",
        f"- {_join(v.PATTERN_SCALES)} (none = solid)",
        "",
        "### Materials",
        f"- {_join(v.MATERIALS)}",
        "",
        "### Fits",
        f"- {_join(v.FITS)}",
        "",
        "### Audiences",
        f"- {_join(v.AUDIENCES)}",
        "",
        f"### Formality ({v.FORMALITY_MIN} to {v.FORMALITY_MAX})",
    ]
    for level in range(v.FORMALITY_MIN, v.FORMALITY_MAX + 1):
        lines.append(f"- {level}: {v.FORMALITY[level]}")

    lines += [
        "",
        "### Seasons (weather)",
        f"- {_join(v.SEASONS)} (all = wearable all year)",
        "",
        "### Collection codes (a shop's drop, optionally with a two-digit year,"
        " e.g. SS26)",
    ]
    for code in (*v.COLLECTION_CODES, v.COLLECTION_CORE):
        lines.append(
            f"- {code}: {v.COLLECTION_NAMES[code]}"
            f" (seasons: {_join(v.COLLECTION_SEASONS[code])})"
        )

    lines += [
        "",
        "### Occasions",
        f"- {_join(v.OCCASIONS)}",
    ]
    return "\n".join(lines) + "\n"
