"""
Claude calls for "Complete my look" (B2B Implementation Plan, sections 5.2,
5.3, 5.5 and 5.6).

- ``extract_filters``: shopper request text -> ``ShopperFilters`` or None.
  Optional by design: empty text skips the call, and any failure gives None so
  a match is never blocked.
- ``rank_candidates``: scanned item + compatible catalog products -> a short
  look note and 3-5 validated picks. Failures raise ``RankingUnavailable``
  (API) or ``RankingInsufficient`` (fewer than 3 valid picks); the caller
  falls back to deterministic tiers.
- ``advise_with_anchor`` (Phase 4): the shop product a shopper is looking at
  + the shopper's own recognised items (+ optional extra candidates) ->
  advice, one note per owned item used, and 0-3 validated extras. Failures
  raise ``StylingUnavailable`` (API) or ``StylingInsufficient`` (no usable
  advice); there is no deterministic fallback for written advice.

Prompt caching (5.6): ``system`` is two blocks, both ``cache_control:
ephemeral``: the static rules + vocabulary, then the brand frame + tone. The
per-request item, candidates and request go in ``messages``. Caching only
happens once the cumulative prefix (tools + system up to the breakpoint)
reaches the model's minimum (Claude docs, checked 2026-10-28: 1,024 tokens for
Sonnet 4.6 / 4.5, 4,096 for Haiku 4.5). The filter prompt on Haiku 4.5 is below
that and is simply not cached; nothing is padded.

Never logged: prompts, request text, catalog text, keys, tokens. Logs carry an
operation name, an error code and token counts only.
"""

import logging
import math
import re
from dataclasses import dataclass
from decimal import ROUND_DOWN, Decimal, InvalidOperation
from typing import Any, Dict, List, Mapping, NamedTuple, Optional, Sequence, Tuple

from app.b2b import vocabulary as v
from app.b2b.look_types import Garment, ShopperFilters
from app.core.config import get_settings
from app.prompts.b2b import filters as filter_prompt
from app.prompts.b2b import ranking as ranking_prompt
from app.prompts.b2b import style_with_owned as style_prompt
from app.prompts.b2b.tone import brand_frame, sanitize_untrusted

logger = logging.getLogger(__name__)

# No sampling parameters: anthropic 2.x messages.create takes no temperature.
FILTER_MAX_TOKENS = 300
RANKING_MAX_TOKENS = 700
STYLE_MAX_TOKENS = 900
NAME_MAX_CHARS = 80
LABEL_MAX_CHARS = 60
CLIENT_TIMEOUT_SECONDS = 30.0
CLIENT_MAX_RETRIES = 1

_EPHEMERAL = {"type": "ephemeral"}
# Double quotes delimit names and "|" separates fields: both become spaces.
_QUOTE_CHARS = str.maketrans({c: " " for c in '"“”„‟«»″`|'})
_MONEY_STEP = Decimal("0.01")

# Contact details the model must never pass on to a shopper: catalog text or a
# tone prompt could smuggle a link, address or number into a reason. Applied
# after sanitize_untrusted (NFKC), so full-width "＠" and "．" are caught too.
_URL_RE = re.compile(r"(?:https?://|www\.)\S+", re.IGNORECASE)
_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# A bare domain: dotted labels ending in an all-lowercase or all-uppercase TLD
# ("shop.example", "SHOP.COM"), so "look.Pair" (a missing space) is left alone.
_DOMAIN_RE = re.compile(
    r"(?<![\w@.-])(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+"
    r"(?:[a-z]{2,24}|[A-Z]{2,24})(?![\w-])(?:[/:?#]\S*)?"
)
# Seven or more digits, optionally separated: phone numbers, not prices.
_PHONE_RE = re.compile(r"(?<!\w)\+?\d(?:[\s().-]{0,2}\d){6,}(?!\w)")
_CONTACT_PATTERNS = (_URL_RE, _EMAIL_RE, _DOMAIN_RE, _PHONE_RE)
_GAP_RE = re.compile(r"\s{2,}")


class RankingError(Exception):
    """Base class: the caller falls back to deterministic tiers on any of these."""


class RankingUnavailable(RankingError):
    """The ranking call failed (API error, timeout, no client)."""


class RankingInsufficient(RankingError):
    """Fewer than ``MIN_PICKS`` valid picks (or no usable tool output)."""


class RankedPick(NamedTuple):
    index: int  # position in the ``candidates`` sequence passed in
    reason: Optional[str]  # None when the model gave no usable reason


@dataclass(frozen=True)
class RankResult:
    look_note: str
    picks: Tuple[RankedPick, ...]


# --- Client -------------------------------------------------------------------

_client: Any = None


def _get_client() -> Any:
    """Shared AsyncAnthropic client, created on first use."""
    global _client
    if _client is None:
        from anthropic import AsyncAnthropic

        _client = AsyncAnthropic(
            api_key=get_settings().CLAUDE_API_KEY,
            timeout=CLIENT_TIMEOUT_SECONDS,
            max_retries=CLIENT_MAX_RETRIES,
        )
    return _client


def _error_code(exc: BaseException) -> str:
    status = getattr(exc, "status_code", None)
    return f"{type(exc).__name__}:{status}" if status else type(exc).__name__


def _log_usage(op: str, response: Any) -> None:
    usage = getattr(response, "usage", None)

    def count(name: str) -> int:
        value = getattr(usage, name, 0)
        return value if isinstance(value, int) else 0

    logger.info(
        "b2b_ai %s usage input=%d output=%d cache_write=%d cache_read=%d",
        op,
        count("input_tokens"),
        count("output_tokens"),
        count("cache_creation_input_tokens"),
        count("cache_read_input_tokens"),
    )


def _tool_input(response: Any, tool_name: str) -> Optional[Mapping[str, Any]]:
    for block in getattr(response, "content", None) or ():
        if (
            getattr(block, "type", None) == "tool_use"
            and getattr(block, "name", None) == tool_name
        ):
            data = getattr(block, "input", None)
            return data if isinstance(data, Mapping) else None
    return None


# --- Filters (5.2) --------------------------------------------------------------


def _norm_list(values: object, normalize) -> List[str]:
    if not isinstance(values, (list, tuple)):
        return []
    out: List[str] = []
    for value in values:
        found = normalize(value)
        if found and found not in out:
            out.append(found)
    return out


def _norm_price(value: object) -> Optional[Decimal]:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    if isinstance(value, float) and not math.isfinite(value):
        return None
    try:
        price = Decimal(str(value).strip()).quantize(_MONEY_STEP, rounding=ROUND_DOWN)
    except (InvalidOperation, ValueError):
        return None
    return price if price.is_finite() and price > 0 else None


def filters_from_tool_input(data: Mapping[str, Any]) -> ShopperFilters:
    """Normalise raw ``set_filters`` input; values outside the vocabulary are dropped."""
    exclude = _norm_list(data.get("colour_families_exclude"), v.colour_family)
    include = [
        c
        for c in _norm_list(data.get("colour_families_include"), v.colour_family)
        if c not in exclude
    ]
    avoid = data.get("avoid_prints")
    return ShopperFilters(
        occasion=v.normalize_occasion(data.get("occasion")),
        formality=v.normalize_formality(data.get("formality")),
        seasons=tuple(_norm_list(data.get("seasons"), v.normalize_season)),
        colour_families_include=tuple(include),
        colour_families_exclude=tuple(exclude),
        categories=tuple(_norm_list(data.get("categories"), v.normalize_category)),
        sub_types=tuple(_norm_list(data.get("sub_types"), v.normalize_sub_type)),
        materials_exclude=tuple(
            _norm_list(data.get("materials_exclude"), v.normalize_material)
        ),
        price_max=_norm_price(data.get("price_max")),
        avoid_prints=avoid if isinstance(avoid, bool) else None,
        audience=v.normalize_audience(data.get("audience")),
    )


async def extract_filters(
    request_text: Optional[str], lang: Optional[str], *, client: Any = None
) -> Optional[ShopperFilters]:
    """
    Turn a shopper's request into filters. Returns None when the text is empty
    (no API call) or on any failure; never raises.
    """
    clean = sanitize_untrusted(
        request_text, filter_prompt.REQUEST_MAX_CHARS, keep_newlines=True
    )
    if not clean:
        return None
    try:
        settings = get_settings()
        response = await (client or _get_client()).messages.create(
            model=settings.b2b_filter_model,
            max_tokens=FILTER_MAX_TOKENS,
            system=[
                {
                    "type": "text",
                    "text": filter_prompt.FILTER_SYSTEM_PROMPT,
                    "cache_control": _EPHEMERAL,
                }
            ],
            tools=[filter_prompt.SET_FILTERS_TOOL],
            tool_choice={"type": "tool", "name": filter_prompt.FILTER_TOOL_NAME},
            messages=[
                {
                    "role": "user",
                    "content": filter_prompt.filter_user_message(clean, lang),
                }
            ],
        )
        _log_usage("filters", response)
        data = _tool_input(response, filter_prompt.FILTER_TOOL_NAME)
        if data is None:
            logger.warning("b2b_ai filters failed code=no_tool_output")
            return None
        return filters_from_tool_input(data)
    except Exception as exc:  # optional step: never block a match
        logger.warning("b2b_ai filters failed code=%s", _error_code(exc))
        return None


# --- Ranking (5.3) --------------------------------------------------------------


def _known(value: object, allowed: Sequence[str]) -> Optional[str]:
    return value if isinstance(value, str) and value in allowed else None


def _known_list(values: object, allowed: Sequence[str]) -> List[str]:
    if not isinstance(values, (list, tuple)):
        return []
    out: List[str] = []
    for value in values:
        if isinstance(value, str) and value in allowed and value not in out:
            out.append(value)
    return out


def _quoted(text: object, max_chars: int) -> str:
    clean = sanitize_untrusted(text, 4 * max_chars, strip_urls=True)
    clean = " ".join(clean.translate(_QUOTE_CHARS).split())[:max_chars].rstrip()
    return f'"{clean}"'


def _attribute_fields(obj: Any, *, with_occasions: bool) -> List[str]:
    """Vocabulary-checked attribute fields shared by item and candidate lines."""
    category = _known(getattr(obj, "category", None), v.CATEGORIES)
    sub_type = getattr(obj, "sub_type", None)
    sub_type = _known(sub_type, v.SUB_TYPES[category]) if category is not None else None
    families = _known_list(getattr(obj, "colour_families", None), v.COLOUR_FAMILIES)
    pattern = _known(getattr(obj, "pattern", None), v.PATTERNS)
    scale = _known(getattr(obj, "pattern_scale", None), v.PATTERN_SCALES)
    formality = v.normalize_formality(getattr(obj, "formality", None))
    seasons = _known_list(getattr(obj, "seasons", None), v.SEASONS)
    fields = [
        f"{category or '-'}/{sub_type or '-'}",
        "",  # name / label, filled by the caller
        f"main:{_known(getattr(obj, 'main_colour', None), v.COLOUR_FAMILIES) or '-'}"
        f" fam:{','.join(families) or '-'}",
        f"{pattern or '-'} {scale or '-'}",
        _known(getattr(obj, "fabric", None), v.MATERIALS) or "-",
        _known(getattr(obj, "fit", None), v.FITS) or "-",
        f"formality {formality if formality is not None else '-'}",
        ",".join(seasons) or "-",
    ]
    if with_occasions:
        occasions = _known_list(getattr(obj, "occasions", None), v.OCCASIONS)
        fields.append(f"occ:{','.join(occasions) or '-'}")
    return fields


def candidate_line(ref: str, product: Any) -> str:
    """Compact candidate line. Never includes URLs, prices, SKUs or descriptions."""
    fields = _attribute_fields(product, with_occasions=True)
    fields[1] = _quoted(getattr(product, "name", None), NAME_MAX_CHARS)
    return " | ".join([ref, *fields])


def item_line(item: Garment) -> str:
    fields = _attribute_fields(item, with_occasions=False)
    fields[1] = _quoted(item.label, LABEL_MAX_CHARS)
    return " | ".join(fields)


def ranking_user_message(
    item: Garment,
    lines: Sequence[str],
    *,
    occasion: Optional[str],
    request_text: Optional[str],
) -> str:
    parts = [
        f"<shopper_item>\n{item_line(item)}\n</shopper_item>",
        "<candidates>\n" + "\n".join(lines) + "\n</candidates>",
    ]
    occ = v.normalize_occasion(occasion) if occasion else None
    if occ:
        parts.append(f"Occasion: {occ}")
    clean = sanitize_untrusted(
        request_text, filter_prompt.REQUEST_MAX_CHARS, keep_newlines=True
    )
    if clean:
        parts.append(f"<shopper_request>\n{clean}\n</shopper_request>")
    parts.append(
        f"Pick {ranking_prompt.MIN_PICKS} to {ranking_prompt.MAX_PICKS} products"
        " with pick_products."
    )
    return "\n\n".join(parts)


def ranking_system(brand_name: object, tone_prompt: object, lang: object) -> list:
    """The two cached system blocks (section 5.6)."""
    return [
        {
            "type": "text",
            "text": ranking_prompt.RANKING_SYSTEM_PROMPT,
            "cache_control": _EPHEMERAL,
        },
        {
            "type": "text",
            "text": brand_frame(brand_name, tone_prompt, lang),
            "cache_control": _EPHEMERAL,
        },
    ]


def strip_contacts(text: str) -> Tuple[str, bool]:
    """``text`` without URLs, emails, bare domains and phone numbers, and
    whether anything was removed."""
    found = False
    for pattern in _CONTACT_PATTERNS:
        text, n = pattern.subn(" ", text)
        found = found or n > 0
    if found:
        text = _GAP_RE.sub(" ", text).strip()
    return text, found


def _clip_public(text: object, max_chars: int) -> Tuple[str, bool]:
    """Model text shown to shoppers: sanitised, contact details stripped,
    clipped to ``max_chars``. Also returns whether anything was stripped."""
    plain = sanitize_untrusted(text, 10 * max_chars)
    clean = sanitize_untrusted(text, 10 * max_chars, strip_urls=True)
    clean, found = strip_contacts(clean)
    found = found or _URL_RE.search(plain) is not None
    if len(clean) > max_chars:
        clean = clean[: max_chars - 1].rstrip() + "…"
    return clean, found


def _clip_reason(text: object) -> Optional[str]:
    """A pick's reason, or None (the caller falls back to its reason_key) when
    it is empty or held a link, address or number: a reason with a hole in
    it reads worse than the stock one."""
    clean, stripped = _clip_public(text, ranking_prompt.REASON_MAX_CHARS)
    return None if stripped or not clean else clean


def validate_picks(
    raw_picks: object, ref_index: Mapping[str, int], candidates: Sequence[Any]
) -> Tuple[RankedPick, ...]:
    """Drop unknown and duplicate refs, apply per-category caps, keep at most 5."""
    if not isinstance(raw_picks, (list, tuple)):
        return ()
    picks: List[RankedPick] = []
    seen: set = set()
    per_category: Dict[Optional[str], int] = {}
    for raw in raw_picks:
        if len(picks) >= ranking_prompt.MAX_PICKS:
            break
        if not isinstance(raw, Mapping):
            continue
        ref = raw.get("ref")
        index = ref_index.get(ref) if isinstance(ref, str) else None
        if index is None or index in seen:
            continue
        category = getattr(candidates[index], "category", None)
        cap = ranking_prompt.CATEGORY_CAPS.get(
            category, ranking_prompt.DEFAULT_CATEGORY_CAP
        )
        if per_category.get(category, 0) >= cap:
            continue
        seen.add(index)
        per_category[category] = per_category.get(category, 0) + 1
        picks.append(RankedPick(index=index, reason=_clip_reason(raw.get("reason"))))
    return tuple(picks)


async def rank_candidates(
    item: Garment,
    candidates: Sequence[Any],
    *,
    brand_name: str,
    tone_prompt: Optional[str],
    lang: Optional[str],
    request_text: Optional[str] = None,
    occasion: Optional[str] = None,
    client: Any = None,
) -> RankResult:
    """
    Ask the ranking model for 3-5 picks among ``candidates`` (duck-typed
    BrandProduct rows, already compatibility-filtered). Only the first
    ``B2B_CANDIDATE_LIMIT`` are sent; refs are ``p1..pN`` in sequence order.

    Raises RankingUnavailable on API failure, RankingInsufficient when fewer
    than 3 valid picks remain.
    """
    settings = get_settings()
    shown = list(candidates)[: max(0, settings.B2B_CANDIDATE_LIMIT)]
    if len(shown) < ranking_prompt.MIN_PICKS:
        raise RankingInsufficient("too_few_candidates")
    ref_index = {f"p{i + 1}": i for i in range(len(shown))}
    lines = [candidate_line(ref, shown[i]) for ref, i in ref_index.items()]

    try:
        response = await (client or _get_client()).messages.create(
            model=settings.b2b_ranking_model,
            max_tokens=RANKING_MAX_TOKENS,
            system=ranking_system(brand_name, tone_prompt, lang),
            tools=[ranking_prompt.PICK_PRODUCTS_TOOL],
            tool_choice={"type": "tool", "name": ranking_prompt.PICK_TOOL_NAME},
            messages=[
                {
                    "role": "user",
                    "content": ranking_user_message(
                        item, lines, occasion=occasion, request_text=request_text
                    ),
                }
            ],
        )
    except Exception as exc:
        code = _error_code(exc)
        logger.warning("b2b_ai ranking failed code=%s", code)
        raise RankingUnavailable(code) from None

    _log_usage("ranking", response)
    data = _tool_input(response, ranking_prompt.PICK_TOOL_NAME)
    if data is None:
        logger.warning("b2b_ai ranking failed code=no_tool_output")
        raise RankingInsufficient("no_tool_output")
    picks = validate_picks(data.get("picks"), ref_index, shown)
    if len(picks) < ranking_prompt.MIN_PICKS:
        logger.info("b2b_ai ranking insufficient valid_picks=%d", len(picks))
        raise RankingInsufficient("too_few_valid_picks")
    return RankResult(
        look_note=_clip_public(
            data.get("look_note"), ranking_prompt.LOOK_NOTE_MAX_CHARS
        )[0],
        picks=picks,
    )


# --- Style with what you own (Phase 4) -----------------------------------------


class StylingError(Exception):
    """Base class: the caller answers 503 ai_unavailable on any of these."""


class StylingUnavailable(StylingError):
    """The styling call failed (API error, timeout, no client)."""


class StylingInsufficient(StylingError):
    """No usable tool output or no advice left after cleaning."""


class StylePairing(NamedTuple):
    item_id: str
    note: str


@dataclass(frozen=True)
class StyleAdvice:
    advice: str
    pairings: Tuple[StylePairing, ...]
    extras: Tuple[RankedPick, ...]


def owned_line(item_id: str, item: Garment) -> str:
    return " | ".join([item_id, item_line(item)])


def anchor_line(product: Any) -> str:
    """The shop product as one line: category, name and tags (no ref, SKU,
    URL, price or description)."""
    fields = _attribute_fields(product, with_occasions=True)
    fields[1] = _quoted(getattr(product, "name", None), NAME_MAX_CHARS)
    return " | ".join(fields)


def style_user_message(
    anchor: Any,
    owned: Sequence[Tuple[str, Garment]],
    extra_lines: Sequence[str],
    *,
    occasion: Optional[str],
    request_text: Optional[str],
) -> str:
    parts = [
        f"<shop_product>\n{anchor_line(anchor)}\n</shop_product>",
        "<owned_items>\n"
        + "\n".join(owned_line(item_id, g) for item_id, g in owned)
        + "\n</owned_items>",
    ]
    if extra_lines:
        parts.append(
            "<extra_candidates>\n" + "\n".join(extra_lines) + "\n</extra_candidates>"
        )
    occ = v.normalize_occasion(occasion) if occasion else None
    if occ:
        parts.append(f"Occasion: {occ}")
    clean = sanitize_untrusted(
        request_text, filter_prompt.REQUEST_MAX_CHARS, keep_newlines=True
    )
    if clean:
        parts.append(f"<shopper_request>\n{clean}\n</shopper_request>")
    parts.append(
        f"Style the shop product with {style_prompt.STYLE_TOOL_NAME}"
        f" (0 to {style_prompt.MAX_EXTRAS} extras)."
    )
    return "\n\n".join(parts)


def style_system(brand_name: object, tone_prompt: object, lang: object) -> list:
    """The two cached system blocks (section 5.6)."""
    return [
        {
            "type": "text",
            "text": style_prompt.STYLE_SYSTEM_PROMPT,
            "cache_control": _EPHEMERAL,
        },
        {
            "type": "text",
            "text": brand_frame(brand_name, tone_prompt, lang),
            "cache_control": _EPHEMERAL,
        },
    ]


def _clip_note(text: object, max_chars: int) -> Optional[str]:
    """Like ``_clip_reason``: None when empty or when contact details had to
    be removed."""
    clean, stripped = _clip_public(text, max_chars)
    return None if stripped or not clean else clean


def validate_pairings(
    raw_pairings: object, item_ids: Sequence[str]
) -> Tuple[StylePairing, ...]:
    """Known, unique item ids with a usable note, in the model's order."""
    if not isinstance(raw_pairings, (list, tuple)):
        return ()
    allowed = set(item_ids)
    out: List[StylePairing] = []
    seen: set = set()
    for raw in raw_pairings:
        if len(out) >= style_prompt.MAX_PAIRINGS:
            break
        if not isinstance(raw, Mapping):
            continue
        item_id = raw.get("item_id")
        if not isinstance(item_id, str) or item_id not in allowed or item_id in seen:
            continue
        note = _clip_note(raw.get("note"), style_prompt.PAIRING_NOTE_MAX_CHARS)
        if note is None:
            continue
        seen.add(item_id)
        out.append(StylePairing(item_id=item_id, note=note))
    return tuple(out)


def validate_extras(
    raw_extras: object, ref_index: Mapping[str, int], candidates: Sequence[Any]
) -> Tuple[RankedPick, ...]:
    """Known, unique refs, one per category (accessories and jewellery up to
    their look caps), at most ``MAX_EXTRAS``."""
    picks = validate_picks(raw_extras, ref_index, candidates)
    return picks[: style_prompt.MAX_EXTRAS]


async def advise_with_anchor(
    anchor: Any,
    owned: Sequence[Tuple[str, Garment]],
    candidates: Sequence[Any],
    *,
    brand_name: str,
    tone_prompt: Optional[str],
    lang: Optional[str],
    request_text: Optional[str] = None,
    occasion: Optional[str] = None,
    client: Any = None,
) -> StyleAdvice:
    """
    Advice for wearing ``anchor`` (a duck-typed BrandProduct row) with the
    shopper's ``owned`` items ((item_id, Garment) pairs), plus 0-3 extras
    among ``candidates`` (already compatibility-filtered; refs ``p1..pN``,
    only the first ``B2B_CANDIDATE_LIMIT`` are sent).

    Raises StylingUnavailable on API failure, StylingInsufficient when no
    tool output or no advice is left after cleaning.
    """
    if not owned:
        raise StylingInsufficient("no_owned_items")
    settings = get_settings()
    shown = list(candidates)[: max(0, settings.B2B_CANDIDATE_LIMIT)]
    ref_index = {f"p{i + 1}": i for i in range(len(shown))}
    lines = [candidate_line(ref, shown[i]) for ref, i in ref_index.items()]

    try:
        response = await (client or _get_client()).messages.create(
            model=settings.b2b_ranking_model,
            max_tokens=STYLE_MAX_TOKENS,
            system=style_system(brand_name, tone_prompt, lang),
            tools=[style_prompt.STYLE_TOOL],
            tool_choice={"type": "tool", "name": style_prompt.STYLE_TOOL_NAME},
            messages=[
                {
                    "role": "user",
                    "content": style_user_message(
                        anchor,
                        owned,
                        lines,
                        occasion=occasion,
                        request_text=request_text,
                    ),
                }
            ],
        )
    except Exception as exc:
        code = _error_code(exc)
        logger.warning("b2b_ai styling failed code=%s", code)
        raise StylingUnavailable(code) from None

    _log_usage("styling", response)
    data = _tool_input(response, style_prompt.STYLE_TOOL_NAME)
    if data is None:
        logger.warning("b2b_ai styling failed code=no_tool_output")
        raise StylingInsufficient("no_tool_output")
    advice, _ = _clip_public(data.get("advice"), style_prompt.ADVICE_MAX_CHARS)
    if not advice:
        logger.warning("b2b_ai styling failed code=empty_advice")
        raise StylingInsufficient("empty_advice")
    return StyleAdvice(
        advice=advice,
        pairings=validate_pairings(data.get("pairings"), [i for i, _ in owned]),
        extras=validate_extras(data.get("extras"), ref_index, shown),
    )


__all__ = [
    "RankResult",
    "RankedPick",
    "RankingError",
    "RankingInsufficient",
    "RankingUnavailable",
    "candidate_line",
    "extract_filters",
    "filters_from_tool_input",
    "rank_candidates",
    "ranking_system",
    "StyleAdvice",
    "StylePairing",
    "StylingError",
    "StylingInsufficient",
    "StylingUnavailable",
    "advise_with_anchor",
    "validate_extras",
    "validate_pairings",
    "validate_picks",
]
