"""
AI catalog tagging (B2B Implementation Plan, Phase 5, P5-02; section 5.8).

Fills the vocabulary fields of a brand's ``pending`` in-stock products with
Claude (``Settings.b2b_tagging_model``: ``B2B_TAGGING_MODEL`` or
``CLAUDE_FAST_MODEL``), so feed-synced products can appear in looks.

Two speeds:
- fewer than ``SYNC_LIMIT`` (200) pending products: tagged now, ``CONCURRENCY``
  (4) at a time (``run_tagging``);
- more: one Message Batch (half price, results within 24 h), recorded on the
  brand's latest catalog sync row (``tag_batch_id`` and
  ``counts.tag_batch_open = 1``) and collected by the ``tagging-poll`` cron
  (``collect_batches``). While a batch is open no second one is submitted.

Validation (``validate_tags``): the tool schema is strict and lists every
allowed value, and the answer is still checked here with the same vocabulary
normalisers the catalog import uses. Every required field must be present,
every value known, the sub-type must belong to the category, and pattern and
pattern scale must agree. ``tryon_category`` is derived from category and
sub-type, never taken from the model. Any failure marks the product
``failed`` and stores no tag; a person can fix it in the portal (``manual``).

Outcomes per product:
- valid tool answer -> ``tagged`` with the tags; a tag the shop supplied
  itself (valid, in ``BrandProduct.raw``) wins over the model's;
- invalid answer, refusal, no tool call, or an image that neither Claude nor
  our SSRF-safe fetch could load -> ``failed``;
- API trouble (rate limit, 5xx, timeout) or a batch request that errored or
  expired -> left ``pending`` for the next run.

A result is written only while the product is still ``pending`` with the same
``content_hash`` it had when it was sent, so a manual edit or a changed
product made in the meantime is never overwritten.

Never logged: prompts, product text, image URLs, keys. Logs carry counts, a
product id and an error class only.
"""

import asyncio
import base64
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Mapping, Optional, Tuple

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.b2b.vocabulary import (
    SUB_TYPE_CATEGORY,
    tryon_category_for,
)
from app.core.b2b_errors import B2BError
from app.core.config import get_settings
from app.core.safe_fetch import fetch_catalog_image
from app.models.brand import Brand
from app.models.brand_catalog_sync import BrandCatalogSync
from app.models.brand_product import BrandProduct
from app.prompts.b2b import tagging as prompt
from app.services import catalog_service

logger = logging.getLogger(__name__)

SYNC_LIMIT = 200
CONCURRENCY = 4
# Products per batch. Each request repeats the system text and tool
# (~10 KB), so 2000 is ~20 MB: well under the API's 256 MB, and quick to
# upload. More pending products go in the next batch.
BATCH_MAX = 2000
BATCH_CREATE_TIMEOUT = 300.0
# When at least this share of a brand's last batch errored (typically a CDN
# that refuses Anthropic's image fetcher), its products are tagged now, with
# the image-bytes fallback, SYNC_LIMIT - 1 per run, instead of in batches.
BATCH_ERRORED_SHARE = 0.5
MAX_TOKENS = 1024
MAX_OCCASIONS = 3
_BAD_REQUEST = 400
_CUSTOM_ID_HASH_CHARS = 16

TAG_COLUMNS = (
    "category",
    "sub_type",
    "main_colour",
    "colour_families",
    "pattern",
    "pattern_scale",
    "formality",
    "seasons",
    "fabric",
    "audience",
    "fit",
    "occasions",
    "style_tags",
    "tryon_category",
)
_LIST_DEFAULTS = {"colour_families": [], "seasons": [], "occasions": [], "style_tags": []}
_ALLOWED_KEYS = frozenset(
    ("category", "sub_type", "main_colour", "colour_families", "pattern",
     "pattern_scale", "formality", "seasons", "fabric", "audience", "fit",
     "occasions", "style_tags")
)

SessionFactory = async_sessionmaker
ImageFetcher = Callable[[str, List[str]], Awaitable[bytes]]


# --- Validation -------------------------------------------------------------------


def validate_tags(raw: Any) -> Optional[Dict[str, Any]]:
    """The tool input as column values, or None if anything is off."""
    if not isinstance(raw, Mapping) or set(raw) - _ALLOWED_KEYS:
        return None
    if any(raw.get(name) in (None, "", []) for name in prompt.REQUIRED_FIELDS):
        return None
    # formality must be a real integer: normalize_formality also accepts "3".
    if not isinstance(raw["formality"], int) or isinstance(raw["formality"], bool):
        return None
    result = catalog_service.normalise_tags(dict(raw))
    if result.invalid:
        return None
    tags = dict(result.supplied)
    if any(name not in tags for name in prompt.REQUIRED_FIELDS):
        return None
    if raw.get("sub_type") is not None and SUB_TYPE_CATEGORY.get(
        tags.get("sub_type")
    ) != tags["category"]:
        return None
    if (tags["pattern"] == "solid") != (tags["pattern_scale"] == "none"):
        return None
    colours = tags["colour_families"]
    if len(colours) > prompt.MAX_COLOURS:
        return None
    if tags["main_colour"] not in colours:
        colours = [tags["main_colour"], *colours][: prompt.MAX_COLOURS]
    tags["colour_families"] = colours
    if "all" in tags["seasons"]:
        tags["seasons"] = ["all"]
    if len(tags.get("occasions", [])) > MAX_OCCASIONS:
        tags["occasions"] = tags["occasions"][:MAX_OCCASIONS]
    values = {name: tags.get(name, _LIST_DEFAULTS.get(name)) for name in TAG_COLUMNS}
    values["tryon_category"] = tryon_category_for(values["category"], values["sub_type"])
    return values


def shop_tags(raw: Any) -> Dict[str, Any]:
    """The valid tags the shop itself supplied in the product's import or
    feed row (``BrandProduct.raw``). A row with some invalid tags stays
    pending with its valid ones stored; tagging must not overwrite them."""
    if not isinstance(raw, Mapping):
        return {}
    return catalog_service.normalise_tags(dict(raw)).supplied


def with_shop_tags(values: Dict[str, Any], shop: Mapping[str, Any]) -> Dict[str, Any]:
    """AI column values with every shop-supplied tag taking precedence."""
    if not shop:
        return values
    merged = dict(values)
    merged.update({k: v for k, v in shop.items() if k in merged})
    if "category" in shop and "sub_type" not in shop:
        if SUB_TYPE_CATEGORY.get(merged["sub_type"]) != merged["category"]:
            merged["sub_type"] = None  # the AI sub-type belongs elsewhere
    elif "sub_type" in shop and "category" not in shop:
        merged["category"] = SUB_TYPE_CATEGORY[shop["sub_type"]]
    if "tryon_category" not in shop:
        merged["tryon_category"] = tryon_category_for(merged["category"], merged["sub_type"])
    if merged["main_colour"] not in merged["colour_families"]:
        merged["colour_families"] = [merged["main_colour"], *merged["colour_families"]][
            : prompt.MAX_COLOURS
        ]
    return merged


def _tool_input(message: Any) -> Optional[Any]:
    if getattr(message, "stop_reason", None) == "refusal":
        return None
    for block in getattr(message, "content", None) or ():
        if getattr(block, "type", None) == "tool_use" and block.name == prompt.TOOL_NAME:
            return block.input
    return None


# --- One product ------------------------------------------------------------------


@dataclass(frozen=True)
class _Product:
    id: int
    name: str
    description: Optional[str]
    image_url: str
    content_hash: Optional[str]
    raw: Any = None


class _Retry(Exception):
    """API trouble: leave the product pending."""


def _params(product: _Product, image_block: Dict[str, Any]) -> Dict[str, Any]:
    from app.services.garment_recognition_service import STRICT_TOOLS

    return {
        "model": get_settings().b2b_tagging_model,
        "max_tokens": MAX_TOKENS,
        "system": prompt.system_blocks(),
        "tools": [prompt.tag_product_tool(strict=STRICT_TOOLS)],
        "tool_choice": dict(prompt.TOOL_CHOICE),
        "messages": [
            {
                "role": "user",
                "content": [
                    image_block,
                    {
                        "type": "text",
                        "text": prompt.product_text(product.name, product.description),
                    },
                ],
            }
        ],
    }


async def _call(client: Any, params: Dict[str, Any]) -> Any:
    """The message, or raises _Retry; a 400 is returned as None."""
    from app.services.b2b_ai_client import _log_usage

    try:
        response = await client.messages.create(**params)
    except Exception as exc:  # SDK errors; never log the body
        status = getattr(exc, "status_code", None)
        if status == _BAD_REQUEST:
            return None
        logger.warning("b2b tagging call failed: %s status=%s", type(exc).__name__, status)
        raise _Retry() from None
    _log_usage("tagging", response)
    return response


async def _tag_one(
    client: Any, brand: Brand, product: _Product, fetch_image: ImageFetcher
) -> Tuple[str, Optional[Dict[str, Any]]]:
    """('tagged', values) | ('failed', None) | ('pending', None)."""
    try:
        response = await _call(client, _params(product, prompt.image_url_block(product.image_url)))
        if response is None:
            # Usually Claude could not load the image URL: send the bytes,
            # fetched with the try-on SSRF rules (https, brand image_hosts).
            try:
                jpeg = await fetch_image(product.image_url, list(brand.image_hosts or []))
            except B2BError:
                return "failed", None
            block = prompt.image_bytes_block(base64.b64encode(jpeg).decode("ascii"))
            response = await _call(client, _params(product, block))
            if response is None:
                return "failed", None
    except _Retry:
        return "pending", None
    tags = validate_tags(_tool_input(response))
    if tags is None:
        return "failed", None
    return "tagged", with_shop_tags(tags, shop_tags(product.raw))


# --- Storing results ------------------------------------------------------------


async def _store(
    db: AsyncSession,
    brand_id: int,
    product_id: int,
    content_hash: Optional[str],
    outcome: str,
    tags: Optional[Dict[str, Any]],
) -> bool:
    """Write one result if the product is unchanged and still pending."""
    hash_clause = (
        BrandProduct.content_hash.is_(None)
        if content_hash is None
        else BrandProduct.content_hash == content_hash
    )
    values: Dict[str, Any] = {"tag_status": outcome}
    if tags is not None:
        values.update(tags)
    result = await db.execute(
        update(BrandProduct)
        .where(
            BrandProduct.id == product_id,
            BrandProduct.brand_id == brand_id,
            BrandProduct.tag_status == "pending",
            hash_clause,
        )
        .values(**values)
        .execution_options(synchronize_session=False)
    )
    return result.rowcount == 1


# --- Runs -----------------------------------------------------------------------


@dataclass
class TaggingSummary:
    """status: done, batch_submitted, batch_open, running (another run holds
    the brand), unavailable (no API key) or no_brand."""

    status: str = "done"
    tagged: int = 0
    failed: int = 0
    pending: int = 0
    batch_id: Optional[str] = field(default=None, repr=False)


def _default_client() -> Any:
    if not get_settings().CLAUDE_API_KEY:
        return None
    from app.services.b2b_ai_client import _get_client

    return _get_client()


async def _pending_products(db: AsyncSession, brand_id: int) -> List[_Product]:
    rows = await db.execute(
        select(
            BrandProduct.id,
            BrandProduct.name,
            BrandProduct.description,
            BrandProduct.image_url,
            BrandProduct.content_hash,
            BrandProduct.raw,
        )
        .where(
            BrandProduct.brand_id == brand_id,
            BrandProduct.tag_status == "pending",
            BrandProduct.in_stock.is_(True),
        )
        .order_by(BrandProduct.id)
        .limit(BATCH_MAX)
    )
    return [_Product(*row) for row in rows.all()]


def _open_batch_clause():
    return BrandCatalogSync.counts["tag_batch_open"].as_integer() == 1


async def _has_open_batch(db: AsyncSession, brand_id: int) -> bool:
    found = await db.execute(
        select(BrandCatalogSync.id)
        .where(
            BrandCatalogSync.brand_id == brand_id,
            BrandCatalogSync.tag_batch_id.is_not(None),
            _open_batch_clause(),
        )
        .limit(1)
    )
    return found.scalar_one_or_none() is not None


async def _last_batch_mostly_errored(db: AsyncSession, brand_id: int) -> bool:
    counts = (
        await db.execute(
            select(BrandCatalogSync.counts)
            .where(
                BrandCatalogSync.brand_id == brand_id,
                BrandCatalogSync.tag_batch_id.is_not(None),
            )
            .order_by(BrandCatalogSync.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none() or {}
    size = counts.get("tag_batch_size") or 0
    return size > 0 and counts.get("tag_batch_errored", 0) >= size * BATCH_ERRORED_SHARE


async def run_tagging(
    factory: SessionFactory,
    brand_id: int,
    *,
    client: Any = None,
    fetch_image: ImageFetcher = fetch_catalog_image,
) -> TaggingSummary:
    """Tag the brand's pending in-stock products now (fewer than SYNC_LIMIT)
    or submit them as one batch. One run per brand at a time: a second
    concurrent run returns status 'running'."""
    client = client if client is not None else _default_client()
    if client is None:
        return TaggingSummary(status="unavailable")
    async with factory() as lock_db:
        locked = (
            await lock_db.execute(
                select(func.pg_try_advisory_xact_lock(func.hashtext("b2b_tag"), brand_id))
            )
        ).scalar_one()
        if not locked:
            return TaggingSummary(status="running")
        brand = await lock_db.get(Brand, brand_id)
        if brand is None:
            return TaggingSummary(status="no_brand")
        if await _has_open_batch(lock_db, brand_id):
            return TaggingSummary(status="batch_open")
        products = await _pending_products(lock_db, brand_id)
        if len(products) >= SYNC_LIMIT:
            if not await _last_batch_mostly_errored(lock_db, brand_id):
                return await _submit_batch(lock_db, client, brand, products)
            products = products[: SYNC_LIMIT - 1]
        summary = await _tag_now(factory, client, brand, products, fetch_image)
        await lock_db.commit()  # releases the lock
        return summary


async def _tag_now(
    factory: SessionFactory,
    client: Any,
    brand: Brand,
    products: List[_Product],
    fetch_image: ImageFetcher,
) -> TaggingSummary:
    summary = TaggingSummary()
    gate = asyncio.Semaphore(CONCURRENCY)

    async def one(product: _Product) -> None:
        async with gate:
            outcome, tags = await _tag_one(client, brand, product, fetch_image)
        if outcome == "pending":
            summary.pending += 1
            return
        async with factory() as db:
            stored = await _store(db, brand.id, product.id, product.content_hash, outcome, tags)
            await db.commit()
        if stored:
            setattr(summary, outcome, getattr(summary, outcome) + 1)

    await asyncio.gather(*(one(p) for p in products))
    logger.info(
        "b2b tagging brand=%s tagged=%d failed=%d pending=%d",
        brand.id,
        summary.tagged,
        summary.failed,
        summary.pending,
    )
    return summary


def _custom_id(product: _Product) -> str:
    """p<id>-<hash prefix>: fits the API's [a-zA-Z0-9_-]{1,64}."""
    return f"p{product.id}-{(product.content_hash or 'none')[:_CUSTOM_ID_HASH_CHARS]}"


def _parse_custom_id(custom_id: str) -> Optional[Tuple[int, Optional[str]]]:
    head, _, hash_prefix = custom_id.partition("-")
    if not head.startswith("p") or not head[1:].isdigit():
        return None
    return int(head[1:]), (None if hash_prefix == "none" else hash_prefix)


async def _submit_batch(
    lock_db: AsyncSession, client: Any, brand: Brand, products: List[_Product]
) -> TaggingSummary:
    requests = [
        {
            "custom_id": _custom_id(p),
            "params": _params(p, prompt.image_url_block(p.image_url)),
        }
        for p in products
    ]
    # Long upload; no SDK retry: a retry after a client-side timeout could
    # create a second, untracked (paid) batch.
    batch_client = (
        client.with_options(timeout=BATCH_CREATE_TIMEOUT, max_retries=0)
        if hasattr(client, "with_options")
        else client
    )
    try:
        batch = await batch_client.messages.batches.create(requests=requests)
    except Exception as exc:  # SDK errors
        logger.warning("b2b tagging batch submit failed: %s", type(exc).__name__)
        return TaggingSummary(status="unavailable", pending=len(products))
    sync = (
        await lock_db.execute(
            select(BrandCatalogSync)
            .where(BrandCatalogSync.brand_id == brand.id)
            .order_by(BrandCatalogSync.started_at.desc(), BrandCatalogSync.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if sync is None:  # products always come from an import or sync; be safe
        sync = BrandCatalogSync(
            brand_id=brand.id,
            trigger="cron",
            status="succeeded",
            started_at=datetime.now(timezone.utc),
            finished_at=datetime.now(timezone.utc),
        )
        lock_db.add(sync)
    sync.tag_batch_id = batch.id
    sync.counts = {**(sync.counts or {}), "tag_batch_open": 1, "tag_batch_size": len(products)}
    await lock_db.commit()
    logger.info("b2b tagging brand=%s batch submitted size=%d", brand.id, len(products))
    return TaggingSummary(status="batch_submitted", pending=len(products), batch_id=batch.id)


async def collect_batches(factory: SessionFactory, *, client: Any = None) -> int:
    """Store the results of every open tagging batch that has ended. Returns
    how many batches were collected. Errored, canceled and expired requests
    leave their products pending. When most of a batch errored, the next
    runs tag the brand now (with the image-bytes fallback) instead of
    submitting another batch that would fail the same way."""
    client = client if client is not None else _default_client()
    if client is None:
        return 0
    async with factory() as db:
        open_rows = (
            await db.execute(
                select(
                    BrandCatalogSync.id,
                    BrandCatalogSync.brand_id,
                    BrandCatalogSync.tag_batch_id,
                )
                .where(BrandCatalogSync.tag_batch_id.is_not(None), _open_batch_clause())
                .order_by(BrandCatalogSync.id)
            )
        ).all()
    collected = 0
    for sync_id, brand_id, batch_id in open_rows:
        try:
            batch = await client.messages.batches.retrieve(batch_id)
            if batch.processing_status != "ended":
                continue
            tagged, failed, errored = await _store_batch_results(
                factory, client, brand_id, batch_id
            )
        except Exception as exc:  # SDK errors: try again next poll
            logger.warning("b2b tagging batch collect failed: %s", type(exc).__name__)
            continue
        async with factory() as db:
            sync = await db.get(BrandCatalogSync, sync_id)
            if sync is not None:
                counts = dict(sync.counts or {})
                counts["tag_batch_open"] = 0
                counts["tagged"] = counts.get("tagged", 0) + tagged
                counts["tag_failed"] = counts.get("tag_failed", 0) + failed
                counts["tag_batch_errored"] = errored
                sync.counts = counts
                await db.commit()
        collected += 1
        logger.info(
            "b2b tagging batch collected brand=%s tagged=%d failed=%d",
            brand_id,
            tagged,
            failed,
        )
    return collected


async def _store_batch_results(
    factory: SessionFactory, client: Any, brand_id: int, batch_id: str
) -> Tuple[int, int, int]:
    tagged = failed = 0
    errored = 0
    results: List[Tuple[int, Optional[str], str, Optional[Dict[str, Any]]]] = []
    async for item in await client.messages.batches.results(batch_id):
        parsed = _parse_custom_id(item.custom_id)
        if parsed is None:
            continue
        if item.result.type != "succeeded":
            # errored, canceled, expired: stays pending. Errors are counted:
            # mostly errors moves the brand to the byte-fallback path.
            errored += item.result.type == "errored"
            continue
        product_id, hash_prefix = parsed
        tags = validate_tags(_tool_input(item.result.message))
        results.append((product_id, hash_prefix, "tagged" if tags else "failed", tags))
    if not results:
        return 0, 0, errored
    async with factory() as db:
        rows = await db.execute(
            select(BrandProduct.id, BrandProduct.content_hash, BrandProduct.raw).where(
                BrandProduct.brand_id == brand_id,
                BrandProduct.id.in_([r[0] for r in results]),
            )
        )
        found = {pid: (h, raw) for pid, h, raw in rows.all()}
        for product_id, hash_prefix, outcome, tags in results:
            if product_id not in found:
                continue  # deleted since submission
            current, raw = found[product_id]
            if (current or "none")[:_CUSTOM_ID_HASH_CHARS] != (hash_prefix or "none"):
                continue  # changed since submission: tagged again later
            if tags is not None:
                tags = with_shop_tags(tags, shop_tags(raw))
            if await _store(db, brand_id, product_id, current, outcome, tags):
                if outcome == "tagged":
                    tagged += 1
                else:
                    failed += 1
        await db.commit()
    return tagged, failed, errored


async def sync_then_tag(factory: SessionFactory, brand_id: int, sync_id: int) -> None:
    """Background task of the server and portal sync routes: the feed sync,
    then tagging of what it left pending (only after a successful sync)."""
    sync = await catalog_service.run_sync(factory, brand_id, sync_id)
    if sync is not None and sync.status == "succeeded":
        try:
            await run_tagging(factory, brand_id)
        except Exception as exc:  # noqa: BLE001 - the cron tags it later
            logger.error("b2b tagging after sync failed: %s", type(exc).__name__)


async def tag_in_background(factory: SessionFactory, brand_id: int) -> None:
    """Background task of POST /catalog/products: tag what the push left
    pending. A failure is logged; the tagging-poll cron picks it up."""
    try:
        await run_tagging(factory, brand_id)
    except Exception as exc:  # noqa: BLE001 - the cron tags it later
        logger.error("b2b tagging after product push failed: %s", type(exc).__name__)


__all__ = [
    "CONCURRENCY",
    "SYNC_LIMIT",
    "TaggingSummary",
    "collect_batches",
    "run_tagging",
    "shop_tags",
    "sync_then_tag",
    "tag_in_background",
    "validate_tags",
]
