"""
Garment recognition from a shopper's photo (B2B Implementation Plan, section 5.1).

``recognize(image_jpeg, lang, exclude=())`` sends one JPEG to the recognition
model with the forced ``record_garments`` tool and returns canonical ``Garment``
values, main item first (the order the model gives):

- every value goes through the ``app.b2b.vocabulary`` normalisers;
- an unknown category drops the item; a sub-type of another category drops
  only the sub-type; ``low`` confidence items are dropped; at most 4 items;
- only the fields the matcher uses are asked for; ``fit``, ``fabric`` and
  ``hex`` are always None on the result;
- bbox values are clamped to 0..1, or dropped when they are not a box;
- the label is cut to 32 characters (at a word boundary when possible) and
  colour families to 3. ``confidence`` never leaves this module.

"Find other items": with ``exclude`` the user message (never the cached system
block) lists the garments already found and asks for other ones only; any
returned item with the same category, sub_type and main_colour as an excluded
one is dropped. An empty list is a valid answer then.

Strict tool use: the pinned SDK (``anthropic==2.3.0``) has ``strict`` on the GA
``ToolParam``, and the model capabilities API exposes ``structured_outputs``,
supported by Sonnet 4.5+/4.6 and Haiku 4.5. ``STRICT_TOOLS`` is therefore on and
the schema avoids keywords strict mode rejects. The output is still validated
with Pydantic and normalised, and a malformed answer is retried once.

Prompt caching: the static system block carries ``cache_control``. It is not
padded to reach the model's minimum cacheable length (see ``CACHE_MIN_TOKENS``);
below that minimum the request simply is not cached. Only the cache token
counts are logged. Image bytes, base64, prompts and keys are never logged.
"""

import asyncio
import base64
import logging
import math
from typing import Any, FrozenSet, List, Optional, Sequence, Tuple

from pydantic import BaseModel, ConfigDict, ValidationError

from app.b2b import vocabulary as v
from app.b2b.look_types import Garment
from app.core.config import get_settings
from app.prompts.b2b import recognition as prompt

logger = logging.getLogger(__name__)

# Sized for 4 terse items (live: 4 items ~ 300-350 output tokens). No
# temperature: anthropic 2.x messages.create takes none.
MAX_TOKENS = 500
MAX_ATTEMPTS = 2  # one call plus one retry
RETRY_DELAY_SECONDS = 0.5
CLIENT_TIMEOUT_SECONDS = 30.0
STRICT_TOOLS = True

# Minimum cacheable prompt length per model (Anthropic prompt caching docs).
# A shorter prefix is processed without caching; we never pad to reach it.
CACHE_MIN_TOKENS = {
    "claude-opus-4-6": 4096,
    "claude-opus-4-5": 4096,
    "claude-haiku-4-5": 4096,
    "claude-sonnet-4-6": 2048,
    "claude-sonnet-4-5": 1024,
    "claude-opus-4-1": 1024,
    "claude-opus-4": 1024,
    "claude-sonnet-4": 1024,
}

# 4xx errors a retry cannot fix (bad request, auth, permission, not found, size).
_NO_RETRY_STATUS = frozenset({400, 401, 403, 404, 413, 422})
_BBOX_TOLERANCE = 0.05  # small overshoot is clamped; more means not a 0..1 box


class RecognitionUnavailable(Exception):
    """The recognition model could not be reached or gave no usable answer."""


class _MalformedOutput(Exception):
    """The response had no valid ``record_garments`` tool input."""


# --- Raw tool output (validated before normalising) ---------------------------


class _RawItem(BaseModel):
    """One item as the model returned it. Values are normalised afterwards, so
    the types are lenient; unknown keys are ignored."""

    model_config = ConfigDict(extra="ignore")

    label: Any = None
    category: Any = None
    sub_type: Any = None
    main_colour: Any = None
    colour_families: Any = None
    pattern: Any = None
    pattern_scale: Any = None
    formality: Any = None
    seasons: Any = None
    audience: Any = None
    bbox: Any = None
    confidence: Any = None


class _RawOutput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    items: List[dict]


# --- Client -------------------------------------------------------------------

_client = None


def _default_client():
    """Module-level AsyncAnthropic, built once from settings."""
    global _client
    if _client is None:
        from anthropic import AsyncAnthropic

        settings = get_settings()
        # SDK retries off: recognize() retries once itself.
        _client = AsyncAnthropic(
            api_key=settings.CLAUDE_API_KEY,
            max_retries=0,
            timeout=CLIENT_TIMEOUT_SECONDS,
        )
    return _client


# --- Public API ---------------------------------------------------------------


async def recognize(
    image_jpeg: bytes,
    lang: str,
    *,
    exclude: Sequence[Garment] = (),
    client=None,
) -> List[Garment]:
    """
    Recognise the garments in a JPEG photo.

    Returns up to 4 canonical ``Garment`` values, main item first ([] when none
    is clearly visible). With ``exclude`` (garments already found in this
    photo) only other garments are returned, possibly none. Raises
    ``RecognitionUnavailable`` when the API fails twice, fails with an error a
    retry cannot fix, or answers without a valid tool call twice.
    """
    if not isinstance(image_jpeg, (bytes, bytearray)) or not image_jpeg:
        raise ValueError("image_jpeg must be non-empty bytes")
    exclude = tuple(exclude or ())

    user_text = [{"type": "text", "text": prompt.RECOGNITION_USER_TEXT}]
    other_text = prompt.exclude_text(exclude)
    if other_text:
        user_text.append({"type": "text", "text": other_text})

    client = client or _default_client()
    model = get_settings().b2b_recognition_model
    request = {
        "model": model,
        "max_tokens": MAX_TOKENS,
        "system": prompt.system_blocks(lang),
        "tools": [prompt.record_garments_tool(strict=STRICT_TOOLS)],
        "tool_choice": dict(prompt.TOOL_CHOICE),
        "messages": [
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": "image/jpeg",
                            "data": base64.b64encode(bytes(image_jpeg)).decode("ascii"),
                        },
                    },
                    *user_text,
                ],
            }
        ],
    }
    try:
        raw_items = await _call_with_retry(client, request)
    finally:
        # Release the base64 copy of the image as soon as the call is done.
        request.clear()

    garments = _normalise_items(raw_items, _keys(exclude))
    logger.info(
        "b2b recognition: model=%s excluded=%d returned=%d kept=%d",
        model,
        len(exclude),
        len(raw_items),
        len(garments),
    )
    return garments


# --- Call and retry -----------------------------------------------------------


async def _call_with_retry(client, request: dict) -> List[dict]:
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            response = await client.messages.create(**request)
            _log_usage(response)
            return _tool_items(response)
        except _MalformedOutput as exc:
            reason = str(exc)
            retryable = True
        except Exception as exc:  # SDK errors; never log the message body
            status = getattr(exc, "status_code", None)
            reason = f"{type(exc).__name__} status={status}"
            retryable = status not in _NO_RETRY_STATUS
        if not retryable or attempt == MAX_ATTEMPTS:
            logger.error(
                "b2b recognition failed (attempt %d/%d): %s",
                attempt,
                MAX_ATTEMPTS,
                reason,
            )
            raise RecognitionUnavailable("garment recognition is unavailable")
        logger.warning(
            "b2b recognition attempt %d/%d failed, retrying: %s",
            attempt,
            MAX_ATTEMPTS,
            reason,
        )
        await asyncio.sleep(RETRY_DELAY_SECONDS)
    raise RecognitionUnavailable("garment recognition is unavailable")  # unreachable


def _log_usage(response: Any) -> None:
    usage = getattr(response, "usage", None)
    logger.info(
        "b2b recognition cache: cache_creation_input_tokens=%s"
        " cache_read_input_tokens=%s",
        getattr(usage, "cache_creation_input_tokens", None),
        getattr(usage, "cache_read_input_tokens", None),
    )


def _tool_items(response: Any) -> List[dict]:
    """The ``items`` list from the record_garments call, validated."""
    if getattr(response, "stop_reason", None) == "refusal":
        # The model declined this photo; treat it as "no garment visible".
        return []
    for block in getattr(response, "content", None) or ():
        if (
            getattr(block, "type", None) == "tool_use"
            and getattr(block, "name", None) == prompt.TOOL_NAME
        ):
            try:
                return _RawOutput.model_validate(getattr(block, "input", None)).items
            except ValidationError as exc:
                raise _MalformedOutput(
                    f"invalid tool input ({exc.error_count()} errors)"
                ) from None
    raise _MalformedOutput(
        f"no {prompt.TOOL_NAME} call (stop_reason={getattr(response, 'stop_reason', None)})"
    )


# --- Normalising --------------------------------------------------------------


_Key = Tuple[str, Optional[str], str]


def _key(garment: Any) -> _Key:
    return (garment.category, garment.sub_type, garment.main_colour)


def _keys(garments: Sequence[Any]) -> FrozenSet[_Key]:
    return frozenset(_key(g) for g in garments)


def _normalise_items(
    raw_items: Sequence[dict], excluded: FrozenSet[_Key] = frozenset()
) -> List[Garment]:
    """Canonical garments in the model's order (main first), without repeats
    of ``excluded`` items, at most ``MAX_ITEMS``."""
    garments: List[Garment] = []
    for raw in raw_items:
        if len(garments) == prompt.MAX_ITEMS:
            break
        garment = _to_garment(raw)
        if garment is not None and _key(garment) not in excluded:
            garments.append(garment)
    return garments


def _to_garment(raw: object) -> Optional[Garment]:
    try:
        item = _RawItem.model_validate(raw)
    except ValidationError:
        return None

    confidence = (
        item.confidence.strip().lower() if isinstance(item.confidence, str) else None
    )
    if confidence not in ("high", "medium"):
        return None  # "low", missing or unknown: not confident enough to show

    category = v.normalize_category(item.category)
    if category is None:
        return None
    sub_type = v.normalize_sub_type(item.sub_type, category)

    families = v.normalize_colour_families(_as_list(item.colour_families))
    main = v.colour_family(item.main_colour) or (families[0] if families else None)
    if main is None:
        return None
    if main in families:
        families.remove(main)
    families = [main, *families][: prompt.MAX_COLOURS]

    pattern, pattern_scale = _pattern(item.pattern, item.pattern_scale)

    try:
        return Garment(
            label=_label(item.label, category, sub_type),
            category=category,
            sub_type=sub_type,
            main_colour=main,
            colour_families=tuple(families),
            hex=None,
            pattern=pattern,
            pattern_scale=pattern_scale,
            formality=v.normalize_formality(item.formality),
            seasons=tuple(v.normalize_seasons(_as_list(item.seasons))),
            fabric=None,
            fit=None,
            audience=v.normalize_audience(item.audience),
            bbox=_bbox(item.bbox),
        )
    except ValueError:
        return None


def _as_list(value: object) -> list:
    if isinstance(value, str):
        return [value]
    if isinstance(value, (list, tuple)):
        return list(value)
    return []


def _label(value: object, category: str, sub_type: Optional[str]) -> str:
    """One line, at most ``LABEL_MAX_CHARS``; a long label is cut at the last
    word boundary when there is one (no half words for the shopper)."""
    text = " ".join(value.split()) if isinstance(value, str) else ""
    if not text:
        text = (sub_type or category).replace("_", " ")
    limit = prompt.LABEL_MAX_CHARS
    if len(text) <= limit:
        return text
    cut = text[:limit]
    if text[limit] != " " and " " in cut:
        cut = cut[: cut.rindex(" ")]
    return cut.rstrip()


def _pattern(pattern_value: object, scale_value: object) -> Tuple[str, str]:
    """Canonical (pattern, scale). An unknown pattern is an unnamed print unless
    the scale says solid; solid always has scale ``none``."""
    pattern = v.normalize_pattern(pattern_value)
    scale = v.normalize_pattern_scale(scale_value)
    if pattern is None:
        pattern = "solid" if scale == "none" else "other_print"
    if pattern == "solid":
        return pattern, "none"
    if scale in (None, "none"):
        scale = "medium"
    return pattern, scale


def _bbox(value: object) -> Optional[Tuple[float, float, float, float]]:
    """(x, y, w, h) clamped to 0..1, or None when it is not a usable box."""
    if not isinstance(value, (list, tuple)) or len(value) != 4:
        return None
    parts = []
    for p in value:
        if isinstance(p, bool) or not isinstance(p, (int, float)):
            return None
        p = float(p)
        if not math.isfinite(p) or p < -_BBOX_TOLERANCE or p > 1 + _BBOX_TOLERANCE:
            return None  # e.g. pixel coordinates
        parts.append(min(max(p, 0.0), 1.0))
    x, y, w, h = parts
    w, h = min(w, 1.0 - x), min(h, 1.0 - y)
    if w <= 0 or h <= 0:
        return None
    return (x, y, w, h)


__all__ = [
    "CACHE_MIN_TOKENS",
    "RecognitionUnavailable",
    "STRICT_TOOLS",
    "recognize",
]
