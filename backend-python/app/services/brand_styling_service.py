"""
"Complete my look" orchestration (B2B Implementation Plan, sections 4.1, 4.2,
5.1-5.4, with the user decisions in section 3.7a).

``recognize``
    Shopper photo -> garments (``garment_recognition_service``, at most
    ``MAX_RECOGNIZED_ITEMS``, main first) -> a signed recognition token plus
    the ``/recognize`` 200 body. Counts one ``styling`` unit and writes one
    ``item_scanned`` event per item (no payload: garment attributes are not
    stored). "Find
    other items": with ``exclude_token`` (the previous scan's token of the
    same photo, verified like a /match token) the garments it holds are
    passed to recognition as ``exclude``; the answer is a normal scan with a
    new token (ids from i1 again).

``match_for_item``
    One scanned item (from a recognition token, or from garments recognised
    in the same request for image-mode ``/match``) -> compatible in-stock
    products of the same brand -> AI ranking, or a deterministic fallback ->
    the ``/match`` 200 body. Counts one ``match`` unit and writes one
    ``match_shown`` event per product shown.

Candidate query: ``compatibility_service.sql_filter_params`` rendered as
SQLAlchemy expressions, one clause per key, always inside
``brand_id = :bid AND in_stock``. Rows are spread across the target
categories with ``row_number() OVER (PARTITION BY category)`` so one large
category cannot crowd the others out of the ``4 x B2B_CANDIDATE_LIMIT`` rows.
``compatibility_service.passes`` re-checks every row in Python.

Reuse cap: at most ``B2B_MATCHES_PER_RECOGNITION`` matches per token ``jti``
within the token lifetime, counted in the shared slowapi limiter storage
(Redis in production). Unlike route limits it is enforced even while the
limiter is disabled, because it is a per-token contract, not a throttle. If
the storage fails the match is allowed and a warning is logged. (The plan
names a raw Redis ``INCR b2b:rt:<jti>``; the limiter storage gives the same
behaviour without a second Redis client, under a ``b2b:rt`` namespace.)

``style_with_owned`` (Phase 4)
    "Style it with what you own": the shop product the shopper is looking at
    (``anchor_sku``, in stock, this brand) + their own items from a
    recognition token -> AI advice, one note per owned item used, and 0-3
    extra products. Extras come from the same candidate query as /match,
    built from the anchor's tags, minus the anchor itself and the categories
    the shopper already owns. Counts one ``style_owned`` unit and writes one
    ``style_owned_shown`` event (anchor SKU) plus one ``match_shown`` per
    extra. No deterministic fallback: an AI failure is 503 ai_unavailable.
    /recognize is allowed when ``complete_look`` or ``style_owned`` is on.

Never logged: images, prompts, request text, labels, keys or tokens. Logs
carry brand ids, counts and error class names only.
"""

import logging
import math
import unicodedata
import uuid
from dataclasses import dataclass, replace
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from limits import parse
from sqlalchemy import and_, func, not_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.b2b.look_types import (
    LABEL_MAX_LENGTH,
    MAX_COLOUR_FAMILIES,
    Garment,
    garment_from_token_item,
    garment_to_token_item,
)
from app.core.b2b_errors import B2BError
from app.core.b2b_tokens import (
    TokenExpired,
    TokenInvalid,
    TokenMismatch,
    decode_recognition_token,
    encode_recognition_token,
)
from app.core.config import get_settings
from app.core.limiter import limiter
from app.models.brand import DEFAULT_ENABLED_FEATURES, Brand
from app.models.brand_product import BrandProduct
from app.models.brand_session import BrandSession
from app.schemas.b2b import (
    MAX_RECOGNIZED_ITEMS,
    BBox,
    ColourOut,
    FitNoteOut,
    MatchItemRef,
    MatchResponse,
    Pairing,
    ProductCard,
    RecognizedItem,
    RecognizeResponse,
    StyleResponse,
)
from app.services import (
    b2b_ai_client,
    b2b_insights_service,
    compatibility_service,
    fit_note_service,
    garment_recognition_service,
)
from app.services.b2b_session_service import pick_language, record_event
from app.services.b2b_usage_service import check_available, consume
from app.services.compatibility_service import (
    LOOK_CATEGORY_CAPS,
    PATTERN_MIX,
    PATTERN_SOLID_ONLY,
    CandidateFilter,
)

logger = logging.getLogger(__name__)

FEATURE = "complete_look"
FEATURE_STYLE_OWNED = "style_owned"
MAX_STYLE_EXTRAS = 3
MAX_LOOK_PICKS = 5
# Candidate rows fetched from SQL, as a multiple of B2B_CANDIDATE_LIMIT.
SQL_ROW_FACTOR = 4
# Label lengths tried, in order, when a token would exceed 2 KB.
_LABEL_STEPS: Tuple[int, ...] = (40, 24, 16, 12, 8)
_LAST_RESORT_LABEL_STEPS: Tuple[int, ...] = (4, 2, 1)
_ALL_SEASONS = frozenset(("spring", "summer", "autumn", "winter"))
_REUSE_NAMESPACE = "b2b:rt"


# --- Feature flag -------------------------------------------------------------


def _features(brand: Brand) -> Dict[str, Any]:
    return {**DEFAULT_ENABLED_FEATURES, **(brand.enabled_features or {})}


def require_complete_look(brand: Brand) -> None:
    if not _features(brand).get(FEATURE):
        raise B2BError(
            403, "feature_disabled", "Complete my look is not enabled for this brand"
        )


def require_style_owned(brand: Brand) -> None:
    if not _features(brand).get(FEATURE_STYLE_OWNED):
        raise B2BError(
            403,
            "feature_disabled",
            "Style it with what you own is not enabled for this brand",
        )


def require_photo_feature(brand: Brand) -> None:
    """/recognize serves both photo features: one of them must be on."""
    features = _features(brand)
    if not (features.get(FEATURE) or features.get(FEATURE_STYLE_OWNED)):
        raise B2BError(
            403, "feature_disabled", "Photo styling is not enabled for this brand"
        )


async def check_photo_allowed(
    db: AsyncSession, brand: Brand, *, with_match: bool = False
) -> None:
    """Checks a photo route runs BEFORE it reads or decodes the photo, so a
    brand with complete_look off or an exhausted hard allowance never costs a
    decode: 403 feature_disabled, 429 quota_exceeded. Nothing is counted
    here; ``recognize_with_garments`` / ``match_for_item`` still consume the
    units atomically. ``with_match`` also checks the ``match`` allowance
    (image-mode /match recognises and matches in one call), which needs
    complete_look; a plain /recognize needs complete_look or style_owned."""
    if with_match:
        require_complete_look(brand)
    else:
        require_photo_feature(brand)
    await check_available(db, brand, "styling")
    if with_match:
        await check_available(db, brand, "match")


def _tryon_enabled(brand: Brand) -> bool:
    return bool(_features(brand).get("tryon"))


# --- Recognition --------------------------------------------------------------


@dataclass(frozen=True)
class Recognition:
    """The /recognize body plus the garments behind it (for image-mode /match)."""

    response: RecognizeResponse
    garments: Tuple[Garment, ...]


def _item_id(index: int) -> str:
    return f"i{index + 1}"


def _colours_out(g: Garment) -> List[ColourOut]:
    families = list(dict.fromkeys([g.main_colour, *g.colour_families]))[:4]
    return [
        ColourOut(family=f, hex=g.hex if f == g.main_colour else None) for f in families
    ]


def _recognized_item(item_id: str, g: Garment) -> RecognizedItem:
    bbox = None
    if g.bbox is not None:
        x, y, w, h = g.bbox
        bbox = BBox(x=x, y=y, w=w, h=h)
    return RecognizedItem(
        item_id=item_id,
        label=g.label,
        category=g.category,
        sub_type=g.sub_type,
        colours=_colours_out(g),
        pattern=g.pattern,
        pattern_scale=g.pattern_scale,
        approx_bbox=bbox,
    )


def shorten_label(label: str, max_chars: int) -> str:
    """Cut ``label`` to ``max_chars`` characters without leaving a dangling
    combining mark, virama or joiner (Sinhala, Devanagari, ...). Never empty."""
    if len(label) <= max_chars:
        return label
    cut = label[: max(1, max_chars)].rstrip()
    while len(cut) > 1 and unicodedata.category(cut[-1])[0] in ("M", "C", "Z"):
        cut = cut[:-1].rstrip()
    return cut or label[:1]


def _token_items(
    garments: Sequence[Garment],
    *,
    label_max: Optional[int],
    drop: Tuple[str, ...] = (),
    max_families: Optional[int] = None,
    collapse_seasons: bool = False,
) -> List[Dict[str, Any]]:
    items = []
    for index, g in enumerate(garments):
        item = garment_to_token_item(_item_id(index), g)
        if label_max is not None:
            item["lbl"] = shorten_label(item["lbl"], label_max)
        for key in drop:
            item.pop(key, None)
        if max_families is not None and "fam" in item:
            item["fam"] = item["fam"][:max_families]
        if collapse_seasons and _ALL_SEASONS <= set(item.get("sea", ())):
            item["sea"] = ["all"]  # equivalent for the compatibility filter
        items.append(item)
    return items


def _token_attempts(garments: Sequence[Garment]):
    """Token item lists from fullest to smallest. Only the TOKEN shrinks: the
    /recognize response keeps full labels. Lossless steps come first."""
    yield _token_items(garments, label_max=None)
    for n in _LABEL_STEPS:
        yield _token_items(garments, label_max=n, collapse_seasons=True)
    smallest = _LABEL_STEPS[-1]
    yield _token_items(
        garments, label_max=smallest, drop=("fit",), collapse_seasons=True
    )
    yield _token_items(
        garments, label_max=smallest, drop=("fit", "fab"), collapse_seasons=True
    )
    for n in _LAST_RESORT_LABEL_STEPS:
        yield _token_items(
            garments,
            label_max=n,
            drop=("fit", "fab"),
            max_families=2,
            collapse_seasons=True,
        )


def encode_token_for(
    brand_id: int,
    session_public_id: str,
    lang: str,
    garments: Sequence[Garment],
    *,
    now: Optional[int] = None,
) -> Optional[Tuple[str, str]]:
    """(token, jti) for ``garments`` within 2 KB, or None if even the smallest
    form does not fit."""
    for items in _token_attempts(garments):
        try:
            return encode_recognition_token(
                brand_id, session_public_id, lang, items, now=now
            )
        except ValueError:
            continue
    return None


def _encode_fitting(
    brand: Brand, session: BrandSession, lang: str, garments: List[Garment]
) -> Tuple[str, List[Garment]]:
    """Encode the token; as a last resort drop trailing items (from the
    response too, so every item_id shown is in the token)."""
    while garments:
        encoded = encode_token_for(brand.id, session.public_id, lang, garments)
        if encoded is not None:
            return encoded[0], garments
        logger.warning(
            "B2B recognition token too large brand_id=%s items=%d; dropping one",
            brand.id,
            len(garments),
        )
        garments = garments[:-1]
    raise B2BError(422, "no_garment", "No garment could be recognised in the photo")


def _excluded_garments(
    brand: Brand, session: BrandSession, exclude_token: Optional[str]
) -> Tuple[Garment, ...]:
    """The garments of a previous scan's token (same brand and session, not
    expired); () without a token. Errors as for a /match token."""
    if exclude_token is None:
        return ()
    claims = _decode(exclude_token, brand, session)
    found = (garment_from_token_item(raw) for raw in claims.items)
    return tuple(g for g in found if g is not None)


async def recognize_with_garments(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    image_jpeg: bytes,
    lang: Optional[str],
    *,
    exclude_token: Optional[str] = None,
    client: Any = None,
) -> Recognition:
    """``recognize`` that also returns the garments (image-mode /match)."""
    require_photo_feature(brand)
    language = pick_language(brand, lang)
    # Verified before the unit is consumed: a bad token costs no allowance.
    excluded = _excluded_garments(brand, session, exclude_token)
    await consume(db, brand, "styling")
    # ``exclude`` is only sent on a retry, so a plain scan calls recognition
    # exactly as before.
    extra: Dict[str, Any] = {"exclude": excluded} if excluded else {}
    try:
        found = await garment_recognition_service.recognize(
            image_jpeg, language, client=client, **extra
        )
    except garment_recognition_service.RecognitionUnavailable:
        logger.warning("B2B recognition unavailable brand_id=%s", brand.id)
        raise B2BError(
            503, "ai_unavailable", "Recognition is unavailable, try again shortly"
        ) from None
    garments = list(found)[:MAX_RECOGNIZED_ITEMS]
    if not garments:
        raise B2BError(422, "no_garment", "No garment was found in the photo")

    token, garments = _encode_fitting(brand, session, language, garments)
    # One row per garment, for scan counts only: no garment attributes.
    for _ in garments:
        await record_event(db, brand.id, "item_scanned", session_id=session.id)
    # Anonymous monthly counts, only with the shopper's insights opt-in.
    await b2b_insights_service.record_scan(db, session, brand, garments)
    await db.commit()
    response = RecognizeResponse(
        recognition_token=token,
        expires_in=int(get_settings().B2B_RECOGNITION_TTL_SECONDS),
        multi_item=len(garments) > 1,
        items=[_recognized_item(_item_id(i), g) for i, g in enumerate(garments)],
    )
    return Recognition(response=response, garments=tuple(garments))


async def recognize(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    image_jpeg: bytes,
    lang: Optional[str],
    *,
    exclude_token: Optional[str] = None,
    client: Any = None,
) -> RecognizeResponse:
    """POST /recognize. 403 feature_disabled, 429 quota_exceeded, 422
    no_garment (also: no other items besides ``exclude_token``'s), 503
    ai_unavailable; with ``exclude_token`` also 401 recognition_invalid /
    recognition_expired and 403 recognition_mismatch."""
    recognition = await recognize_with_garments(
        db,
        session,
        brand,
        image_jpeg,
        lang,
        exclude_token=exclude_token,
        client=client,
    )
    return recognition.response


# --- Token verification and reuse cap -----------------------------------------


def _decode(token: str, brand: Brand, session: BrandSession):
    try:
        return decode_recognition_token(
            token, brand_id=brand.id, session_public_id=session.public_id
        )
    except TokenExpired:
        raise B2BError(
            401, "recognition_expired", "This scan has expired, scan again"
        ) from None
    except TokenMismatch:
        raise B2BError(
            403, "recognition_mismatch", "This scan belongs to another session"
        ) from None
    except TokenInvalid:
        raise B2BError(401, "recognition_invalid", "This scan is not valid") from None


def hit_recognition_reuse(jti: str, per_token: int, window_seconds: int) -> bool:
    """Count one /match for token ``jti``. False once ``per_token`` matches were
    already counted in the window; True otherwise, including on storage
    failure (logged) or when ``per_token`` is 0 (cap off)."""
    if per_token <= 0:
        return True
    item = parse(f"{per_token}/{max(1, window_seconds)} second")
    try:
        return bool(limiter.limiter.hit(item, _REUSE_NAMESPACE, jti))
    except Exception as exc:  # storage outage: fail open, as the plan requires
        logger.warning("B2B recognition reuse check failed: %s", type(exc).__name__)
        return True


def _check_reuse(jti: str) -> None:
    settings = get_settings()
    window = int(settings.B2B_RECOGNITION_TTL_SECONDS)
    if not hit_recognition_reuse(
        jti, int(settings.B2B_MATCHES_PER_RECOGNITION), window
    ):
        raise B2BError(
            429,
            "match_limit",
            "This scan has been used too many times, scan again",
            retry_after=window,
        )


# --- Candidate query ----------------------------------------------------------


def _colours_overlap(families: Sequence[str]):
    """Product colours (colour_families plus main_colour) overlap ``families``."""
    wanted = list(families)
    return or_(
        BrandProduct.colour_families.overlap(wanted),
        BrandProduct.main_colour.in_(wanted),
    )


def _category_clauses(p: Mapping[str, Any]) -> list:
    clauses = [BrandProduct.category.in_(p["categories"])]
    if p["self_category"]:
        clauses.append(
            or_(
                BrandProduct.category != p["self_category"],
                BrandProduct.sub_type.in_(p["same_category_sub_types"]),
            )
        )
    if p["sub_types"]:
        clauses.append(BrandProduct.sub_type.in_(p["sub_types"]))
    return clauses


def _colour_clauses(p: Mapping[str, Any]) -> list:
    clauses = []
    if p["colour_families_allowed"]:
        no_colours = and_(
            func.cardinality(BrandProduct.colour_families) == 0,
            BrandProduct.main_colour.is_(None),
        )
        clauses.append(or_(no_colours, _colours_overlap(p["colour_families_allowed"])))
    if p["colour_families_exclude"]:
        clauses.append(
            not_(BrandProduct.colour_families.overlap(p["colour_families_exclude"]))
        )
        clauses.append(
            or_(
                BrandProduct.main_colour.is_(None),
                BrandProduct.main_colour.not_in(p["colour_families_exclude"]),
            )
        )
    return clauses


def _pattern_clauses(p: Mapping[str, Any]) -> list:
    solid = or_(BrandProduct.pattern.is_(None), BrandProduct.pattern == "solid")
    if p["pattern_rule"] == PATTERN_SOLID_ONLY:
        return [solid]
    if p["pattern_rule"] != PATTERN_MIX:
        return []
    if not p["print_share_families"]:
        return [solid]
    prints = []
    if p["print_scales_allowed"]:
        prints.append(BrandProduct.pattern_scale.in_(p["print_scales_allowed"]))
    if p["set_pattern"] and p["self_category"]:
        # Matching set (3.7a): the other piece in the very same print.
        prints.append(
            and_(
                BrandProduct.category == p["self_category"],
                BrandProduct.pattern == p["set_pattern"],
                BrandProduct.pattern_scale == p["set_pattern_scale"],
            )
        )
    if not prints:
        return [solid]
    mixing_print = and_(or_(*prints), _colours_overlap(p["print_share_families"]))
    return [or_(solid, mixing_print)]


def _season_clauses(p: Mapping[str, Any]) -> list:
    if not p["seasons"]:
        return []
    has_own = func.cardinality(BrandProduct.seasons) > 0
    own_ok = or_(
        BrandProduct.seasons.overlap(p["seasons"]),
        BrandProduct.seasons.any("all"),
    )
    code = func.substring(BrandProduct.collection, p["collection_code_pattern"])
    code_ok = or_(code.is_(None), code.in_(p["collection_codes"]))
    return [or_(and_(has_own, own_ok), and_(~has_own, code_ok))]


def _scalar_clauses(p: Mapping[str, Any]) -> list:
    clauses = []
    if p["formality_min"] is not None and p["formality_max"] is not None:
        clauses.append(
            or_(
                BrandProduct.formality.is_(None),
                BrandProduct.formality.between(p["formality_min"], p["formality_max"]),
            )
        )
    if p["audiences_allowed"]:
        clauses.append(
            or_(
                BrandProduct.audience.is_(None),
                BrandProduct.audience.in_(p["audiences_allowed"]),
            )
        )
    if p["price_max"] is not None:
        clauses.append(
            and_(BrandProduct.price.is_not(None), BrandProduct.price <= p["price_max"])
        )
    if p["materials_exclude"]:
        clauses.append(
            or_(
                BrandProduct.fabric.is_(None),
                BrandProduct.fabric.not_in(p["materials_exclude"]),
            )
        )
    return clauses


def candidate_where(brand_id: int, f: CandidateFilter) -> list:
    """Every WHERE clause of the candidate query: the tenant and stock clauses
    plus the SQL twin of ``compatibility_service.passes``."""
    p = compatibility_service.sql_filter_params(f)
    return [
        BrandProduct.brand_id == brand_id,
        BrandProduct.in_stock.is_(True),
        *_category_clauses(p),
        *_colour_clauses(p),
        *_pattern_clauses(p),
        *_season_clauses(p),
        *_scalar_clauses(p),
    ]


async def load_candidates(
    db: AsyncSession, brand_id: int, f: CandidateFilter, row_limit: int
) -> List[BrandProduct]:
    """At most ``row_limit`` products passing ``f``, spread evenly across the
    target categories (within a category: the shopper's occasion first, then
    products with a formality, then oldest id)."""
    per_category = max(1, math.ceil(row_limit / len(f.categories)))
    order = [BrandProduct.formality.is_(None), BrandProduct.id]
    if f.occasion:
        order.insert(0, ~BrandProduct.occasions.any(f.occasion))
    rank = (
        func.row_number()
        .over(partition_by=BrandProduct.category, order_by=order)
        .label("rn")
    )
    ranked = (
        select(BrandProduct.id.label("pid"), rank)
        .where(*candidate_where(brand_id, f))
        .subquery()
    )
    query = (
        select(BrandProduct)
        .join(ranked, ranked.c.pid == BrandProduct.id)
        .where(BrandProduct.brand_id == brand_id, ranked.c.rn <= per_category)
        .order_by(ranked.c.rn, BrandProduct.id)
        .limit(row_limit)
    )
    return list((await db.execute(query)).scalars())


# --- Selection ----------------------------------------------------------------


def _by_category(
    item: Garment, f: CandidateFilter, products: Sequence[Any]
) -> List[List[Any]]:
    """Products per target category, in complement priority order, each list
    sorted by tier (best first; ties keep their input order)."""
    groups: Dict[str, List[Any]] = {c: [] for c in f.categories}
    for product in products:
        groups.setdefault(product.category, []).append(product)
    key = lambda prod: compatibility_service.tier(item, prod, f.occasion)  # noqa: E731
    return [sorted(groups[c], key=key) for c in groups if groups[c]]


def select_candidates(
    item: Garment, f: CandidateFilter, products: Sequence[Any], limit: int
) -> List[Any]:
    """Python double-check with ``passes``, then up to ``limit`` products taken
    round-robin across target categories (best tier of each first)."""
    kept = [p for p in products if compatibility_service.passes(f, p)]
    groups = _by_category(item, f, kept)
    chosen: List[Any] = []
    depth = 0
    while len(chosen) < limit and any(depth < len(g) for g in groups):
        for group in groups:
            if depth < len(group) and len(chosen) < limit:
                chosen.append(group[depth])
        depth += 1
    return chosen


def fallback_picks(
    item: Garment, f: CandidateFilter, candidates: Sequence[Any]
) -> List[Any]:
    """Deterministic look: the best tier of each target category in priority
    order, then second picks where LOOK_CATEGORY_CAPS allow, up to 5."""
    groups = _by_category(item, f, candidates)
    picks: List[Any] = []
    depth = 0
    while len(picks) < MAX_LOOK_PICKS:
        added = False
        for group in groups:
            if len(picks) >= MAX_LOOK_PICKS:
                break
            if depth < len(group) and depth < LOOK_CATEGORY_CAPS.get(
                group[0].category, 1
            ):
                picks.append(group[depth])
                added = True
        if not added:
            break
        depth += 1
    return picks


# --- Match --------------------------------------------------------------------


def _resolve_item(
    brand: Brand,
    session: BrandSession,
    recognition_token: Optional[str],
    garments: Optional[Sequence[Garment]],
    item_id: str,
) -> Tuple[Garment, Optional[str], str]:
    """(garment, jti or None, token lang)."""
    if recognition_token is not None:
        claims = _decode(recognition_token, brand, session)
        raw = claims.item(item_id)
        garment = garment_from_token_item(raw) if raw is not None else None
        if garment is None:
            raise B2BError(404, "item_not_found", "That item is not in this scan")
        return garment, claims.jti, claims.lang
    if garments is None:
        raise ValueError("recognition_token or garments is required")
    by_id = {_item_id(i): g for i, g in enumerate(garments)}
    if item_id not in by_id:
        raise B2BError(404, "item_not_found", "That item is not in this scan")
    return by_id[item_id], None, ""


def _card(
    item: Garment,
    product: Any,
    reason: Optional[str],
    tryon_on: bool,
    fit: Optional[FitNoteOut] = None,
) -> ProductCard:
    return ProductCard(
        sku=product.sku,
        name=product.name,
        url=product.url,
        image_url=product.image_url,
        price=product.price,
        currency=product.currency,
        reason=reason or None,
        reason_key=(
            None if reason else compatibility_service.reason_key_for(item, product)
        ),
        tryon_available=bool(tryon_on and product.tryon_category is not None),
        fit=fit,
    )


async def _cards(
    db: AsyncSession,
    brand: Brand,
    item: Garment,
    picks: Sequence[Tuple[Any, Optional[str]]],
    tryon_on: bool,
    language: str,
) -> List[ProductCard]:
    """Cards for ``picks``, with the brand's fit notes (one query)."""
    fits = await fit_note_service.fits_for(
        db, brand.id, (getattr(p, "id", None) for p, _ in picks)
    )
    return [
        _card(
            item,
            p,
            reason,
            tryon_on,
            fit_note_service.card_fit(fits.get(getattr(p, "id", None)), language),
        )
        for p, reason in picks
    ]


def one_audience_look(products: List[Any]) -> List[Any]:
    """Never mix women's and men's lines in one look: the first gendered pick
    sets the line and picks from the other line are dropped. Unisex and
    untagged products always stay. Matters when the scanned item's audience
    is unknown, so the candidate filter allows both lines."""
    line = next(
        (
            getattr(p, "audience", None)
            for p in products
            if getattr(p, "audience", None) in ("women", "men")
        ),
        None,
    )
    if line is None:
        return list(products)
    other = "men" if line == "women" else "women"
    return [p for p in products if getattr(p, "audience", None) != other]


async def _rank(
    brand: Brand,
    item: Garment,
    f: CandidateFilter,
    candidates: List[Any],
    language: str,
    request_text: Optional[str],
    client: Any,
) -> Tuple[Optional[str], List[Tuple[Any, Optional[str]]]]:
    """(look_note, [(product, reason)]); falls back on any RankingError."""
    try:
        result = await b2b_ai_client.rank_candidates(
            item,
            candidates,
            brand_name=brand.name,
            tone_prompt=brand.tone_prompt,
            lang=language,
            request_text=request_text,
            occasion=f.occasion,
            client=client,
        )
    except b2b_ai_client.RankingError as exc:
        logger.info(
            "B2B match fallback brand_id=%s code=%s", brand.id, type(exc).__name__
        )
        return None, [(p, None) for p in fallback_picks(item, f, candidates)]
    picks = [(candidates[pick.index], pick.reason) for pick in result.picks]
    return (result.look_note or None), picks


async def match_for_item(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    *,
    recognition_token: Optional[str] = None,
    garments: Optional[Sequence[Garment]] = None,
    item_id: str,
    request_text: Optional[str],
    lang: Optional[str],
    client: Any = None,
) -> MatchResponse:
    """POST /match for one item, from ``recognition_token`` (JSON mode) or
    ``garments`` recognised in this request (image mode, no reuse cap).

    401 recognition_invalid / recognition_expired, 403 recognition_mismatch /
    feature_disabled, 404 item_not_found, 429 match_limit / quota_exceeded."""
    require_complete_look(brand)
    item, jti, token_lang = _resolve_item(
        brand, session, recognition_token, garments, item_id
    )
    if jti is not None:
        _check_reuse(jti)
    await consume(db, brand, "match")
    language = pick_language(brand, lang or token_lang or session.language)

    shopper = await b2b_ai_client.extract_filters(request_text, language, client=client)
    f = compatibility_service.merge_filters(
        compatibility_service.build_filter(item), shopper
    )
    limit = max(1, int(get_settings().B2B_CANDIDATE_LIMIT))
    rows = await load_candidates(db, brand.id, f, SQL_ROW_FACTOR * limit)
    candidates = select_candidates(item, f, rows, limit)

    look_id = uuid.uuid4().hex
    ref = MatchItemRef(item_id=item_id, label=item.label)
    if not candidates:
        await db.commit()
        return MatchResponse(
            look_id=look_id, item=ref, products=[], empty_reason="no_candidates"
        )

    look_note, picks = await _rank(
        brand, item, f, candidates, language, request_text, client
    )
    kept = one_audience_look([p for p, _ in picks])
    if len(kept) < len(picks):
        # The note may describe a dropped product; the reasons stand alone.
        look_note = None
        picks = [(p, r) for p, r in picks if any(p is k for k in kept)]
    tryon_on = _tryon_enabled(brand)
    cards = await _cards(db, brand, item, picks, tryon_on, language)
    for card in cards:
        await record_event(
            db,
            brand.id,
            "match_shown",
            session_id=session.id,
            look_id=look_id,
            sku=card.sku,
        )
    await db.commit()
    logger.info(
        "B2B match brand_id=%s candidates=%d shown=%d",
        brand.id,
        len(candidates),
        len(cards),
    )
    return MatchResponse(look_id=look_id, look_note=look_note, item=ref, products=cards)


# --- Style with what you own (Phase 4) --------------------------------------------


def garment_from_product(product: Any) -> Optional[Garment]:
    """The anchor product as a Garment for ``build_filter``, or None when its
    tags are too incomplete (no category, colour or pattern yet): then the
    look gets advice only, no extras."""
    families = []
    for family in [*(getattr(product, "colour_families", None) or ())]:
        if family not in families:
            families.append(family)
    seasons = []
    for season in getattr(product, "seasons", None) or ():
        if season not in seasons:
            seasons.append(season)
    name = (getattr(product, "name", None) or "").strip()
    try:
        return Garment(
            label=shorten_label(name, LABEL_MAX_LENGTH) if name else "product",
            category=product.category,
            sub_type=product.sub_type,
            main_colour=product.main_colour,
            colour_families=tuple(families[:MAX_COLOUR_FAMILIES]),
            pattern=product.pattern or "solid",
            pattern_scale=product.pattern_scale or "none",
            formality=product.formality,
            seasons=tuple(seasons),
            fabric=product.fabric,
            fit=product.fit,
            audience=product.audience,
        )
    except (TypeError, ValueError):
        return None


async def _anchor_product(db: AsyncSession, brand: Brand, sku: str) -> BrandProduct:
    product = (
        await db.execute(
            select(BrandProduct).where(
                BrandProduct.brand_id == brand.id,
                BrandProduct.sku == sku,
                BrandProduct.in_stock.is_(True),
            )
        )
    ).scalar_one_or_none()
    if product is None:
        raise B2BError(404, "sku_not_found", "That product is not available")
    return product


def _owned_items(
    claims: Any, item_ids: Optional[Sequence[str]]
) -> List[Tuple[str, Garment]]:
    """(item_id, Garment) for ``item_ids`` (in that order, duplicates dropped)
    or for every item in the token. 404 item_not_found for an unknown id."""
    wanted = list(dict.fromkeys(item_ids)) if item_ids else None
    available: Dict[str, Garment] = {}
    for raw in claims.items:
        garment = garment_from_token_item(raw)
        item_id = raw.get("id") if isinstance(raw, Mapping) else None
        if garment is not None and isinstance(item_id, str):
            available[item_id] = garment
    if wanted is None:
        if not available:
            raise B2BError(404, "item_not_found", "That item is not in this scan")
        return list(available.items())
    missing = [i for i in wanted if i not in available]
    if missing:
        raise B2BError(404, "item_not_found", "That item is not in this scan")
    return [(i, available[i]) for i in wanted]


async def _extra_candidates(
    db: AsyncSession,
    brand: Brand,
    anchor: BrandProduct,
    anchor_garment: Optional[Garment],
    owned: Sequence[Tuple[str, Garment]],
    shopper: Any,
) -> Tuple[Optional[CandidateFilter], List[Any]]:
    """Compatible in-stock products that complement the anchor, outside the
    categories the shopper already owns and never the anchor itself."""
    if anchor_garment is None:
        return None, []
    f = compatibility_service.merge_filters(
        compatibility_service.build_filter(anchor_garment), shopper
    )
    owned_categories = {g.category for _, g in owned}
    categories = tuple(c for c in f.categories if c not in owned_categories)
    if not categories:
        return None, []
    f = replace(f, categories=categories)
    limit = max(1, int(get_settings().B2B_CANDIDATE_LIMIT))
    rows = await load_candidates(db, brand.id, f, SQL_ROW_FACTOR * limit)
    rows = [p for p in rows if p.sku != anchor.sku]
    return f, select_candidates(anchor_garment, f, rows, limit)


async def style_with_owned(
    db: AsyncSession,
    session: BrandSession,
    brand: Brand,
    *,
    recognition_token: str,
    anchor_sku: str,
    item_ids: Optional[Sequence[str]],
    request_text: Optional[str],
    lang: Optional[str],
    client: Any = None,
) -> StyleResponse:
    """POST /style. 401 recognition_invalid / recognition_expired, 403
    recognition_mismatch / feature_disabled, 404 item_not_found /
    sku_not_found, 429 match_limit / quota_exceeded, 503 ai_unavailable."""
    require_style_owned(brand)
    claims = _decode(recognition_token, brand, session)
    owned = _owned_items(claims, item_ids)
    anchor = await _anchor_product(db, brand, anchor_sku)
    _check_reuse(claims.jti)
    await consume(db, brand, "style_owned")
    language = pick_language(brand, lang or claims.lang or session.language)

    shopper = await b2b_ai_client.extract_filters(request_text, language, client=client)
    anchor_garment = garment_from_product(anchor)
    f, candidates = await _extra_candidates(
        db, brand, anchor, anchor_garment, owned, shopper
    )
    try:
        styled = await b2b_ai_client.advise_with_anchor(
            anchor,
            owned,
            candidates,
            brand_name=brand.name,
            tone_prompt=brand.tone_prompt,
            lang=language,
            request_text=request_text,
            occasion=f.occasion if f is not None else getattr(shopper, "occasion", None),
            client=client,
        )
    except b2b_ai_client.StylingError as exc:
        logger.warning(
            "B2B style unavailable brand_id=%s code=%s", brand.id, type(exc).__name__
        )
        raise B2BError(
            503, "ai_unavailable", "Styling is unavailable, try again shortly"
        ) from None

    extras = [(candidates[pick.index], pick.reason) for pick in styled.extras]
    kept = one_audience_look([anchor, *(p for p, _ in extras)])
    extras = [(p, r) for p, r in extras if any(p is k for k in kept)]
    extras = extras[:MAX_STYLE_EXTRAS]
    tryon_on = _tryon_enabled(brand)
    cards = await _cards(db, brand, anchor_garment, extras, tryon_on, language)

    look_id = uuid.uuid4().hex
    await record_event(
        db,
        brand.id,
        "style_owned_shown",
        session_id=session.id,
        look_id=look_id,
        sku=anchor.sku,
    )
    for card in cards:
        await record_event(
            db,
            brand.id,
            "match_shown",
            session_id=session.id,
            look_id=look_id,
            sku=card.sku,
        )
    await db.commit()
    logger.info(
        "B2B style brand_id=%s owned=%d candidates=%d extras=%d",
        brand.id,
        len(owned),
        len(candidates),
        len(cards),
    )
    return StyleResponse(
        look_id=look_id,
        advice=styled.advice,
        pairings=[Pairing(item_id=p.item_id, note=p.note) for p in styled.pairings],
        products=cards,
    )


__all__ = [
    "Recognition",
    "candidate_where",
    "encode_token_for",
    "fallback_picks",
    "hit_recognition_reuse",
    "load_candidates",
    "match_for_item",
    "recognize",
    "recognize_with_garments",
    "select_candidates",
    "shorten_label",
    "style_with_owned",
]
