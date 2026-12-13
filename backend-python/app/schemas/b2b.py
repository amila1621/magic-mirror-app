"""
B2B API contract (B2B Implementation Plan, section 4). Frozen for the widget.

Two base classes split the module:

- ``RequestModel``: anything a client, brand server or admin sends. Unknown
  fields are rejected (``extra="forbid"``) and strings are trimmed.
- ``ResponseModel``: anything the API returns. Per section 5.9 no response
  field is named like a score, rating or confidence, and the only numeric
  fields are prices, counts, limits, analytics counts/ratios and plumbing
  (ids, TTLs, bbox geometry). ``tests/b2b/test_vocabulary.py`` enforces both.

Multipart routes (``/recognize``, image-mode ``/match``, ``/tryon``, admin
catalog import) take ``UploadFile``/``Form`` parameters rather than a body
model; their limits are the module constants below.
"""

import re
import unicodedata
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Dict, List, Literal, Mapping, Optional
from urllib.parse import urlsplit

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator

from app.b2b.vocabulary import (
    SUB_TYPE_CATEGORY,
    Audience,
    BrandPlan,
    BrandStatus,
    Category,
    ClientEventType,
    ColourFamily,
    FeedbackValue,
    FeedFormat,
    Fit,
    KeyKind,
    Language,
    Material,
    Occasion,
    Pattern,
    PatternScale,
    ReasonKey,
    Season,
    SyncStatus,
    SyncTrigger,
    TagStatus,
    TryonCategory,
    normalize_collection,
    normalize_language,
    normalize_sub_type,
)

# --- Contract constants -------------------------------------------------------

RECOGNITION_TTL_SECONDS = 600
MAX_IMAGE_BYTES = 10 * 1024 * 1024
# Widget-session photo uploads (/recognize, image-mode /match). The widget
# sends a JPEG of at most 1200 px a side, so these leave a wide margin while
# bounding what one request can make the server decode.
MAX_WIDGET_IMAGE_BYTES = 3 * 1024 * 1024
MAX_WIDGET_IMAGE_PIXELS = 12_000_000
ALLOWED_IMAGE_CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp")
# MAX_ITEMS_PER_RECOGNITION is the response-model ceiling (older tokens may
# hold up to 6 items); one /recognize returns at most MAX_RECOGNIZED_ITEMS, the
# main garment first. "Find other items" re-sends the photo with
# exclude_token for the next ones.
MAX_ITEMS_PER_RECOGNITION = 6
MAX_RECOGNIZED_ITEMS = 4
MAX_PRODUCTS_PER_UPSERT = 500  # over this, the route answers 413 too_many_products
# Images per product gallery (image_urls). Google Shopping allows 1 + 10;
# feeds are trimmed to this, uploads and pushes over it fail the row (P6-01 M1).
MAX_GALLERY_IMAGES = 20
MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024
MAX_ANALYTICS_RANGE_DAYS = 92
ANALYTICS_EXPORT_COLUMNS = ("day", "type", "sku", "count")

ErrorCode = Literal[
    # auth and tenancy
    "invalid_key",
    "wrong_key_kind",
    "brand_inactive",
    "origin_not_allowed",
    "session_invalid",
    "feature_disabled",
    "b2b_disabled",
    # images and recognition
    "invalid_image",
    "image_too_large",
    "unsupported_media_type",
    "no_garment",
    "recognition_invalid",
    "recognition_expired",
    "recognition_mismatch",
    "item_not_found",
    "multiple_items",
    "match_limit",
    "sku_not_found",
    # try-on
    "consent_version_mismatch",
    "consent_required",
    "not_tryable",
    "tryon_capacity",
    "image_fetch_failed",
    "tryon_unavailable",
    # events, catalog
    "invalid_event",
    "sync_running",
    "feed_not_configured",
    "too_many_products",
    "chart_too_large",
    "chart_name_taken",
    # admin
    "slug_taken",
    # brand portal
    "invalid_credentials",
    "portal_auth_invalid",
    "forbidden_role",
    "link_invalid",
    "email_taken",
    "last_owner",
    "weak_password",
    # platform admin
    "invalid_code",
    "code_required",
    "last_admin",
    # generic
    "quota_exceeded",
    "rate_limited",
    "ai_unavailable",
    "validation_error",
    "not_found",
    "internal_error",
]

# --- Reusable field types -----------------------------------------------------

Sku = Annotated[str, Field(min_length=1, max_length=128)]
ItemId = Annotated[str, Field(pattern=r"^i[1-6]$")]
LookId = Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]
Period = Annotated[str, Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]
HexColour = Annotated[str, Field(pattern=r"^#[0-9A-Fa-f]{6}$")]
CssColour = Annotated[str, Field(pattern=r"^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$")]
# URLs end up in HTML attributes and CSS url(); besides whitespace, quotes,
# angle brackets, parentheses, backslash and backtick are refused outright.
_URL_SAFE_CHARS = r"""[^\s"'<>()\\`]+"""
HttpUrlStr = Annotated[
    str,
    Field(min_length=1, max_length=2048, pattern=rf"^https?://{_URL_SAFE_CHARS}$"),
]
HttpsUrlStr = Annotated[
    str,
    Field(min_length=1, max_length=2048, pattern=rf"^https://{_URL_SAFE_CHARS}$"),
]
# Catalog product images: https, or plain http on a loopback host for local
# development (the seed script's default image base is the widget dev server).
# The host must end at a port or the path, so "localhost.example" is refused.
# Only the admin catalog import accepts this; the loopback form is shown by
# the widget but never fetched server-side (app.core.safe_fetch refuses
# anything but https on a public address, in every environment).
ImageUrlStr = Annotated[
    str,
    Field(
        min_length=1,
        max_length=2048,
        pattern=(
            rf"^(?:https://{_URL_SAFE_CHARS}"
            rf"|http://(?:localhost|127\.0\.0\.1)(?::\d{{1,5}})?/{_URL_SAFE_CHARS})$"
        ),
    ),
]
SignedToken = Annotated[str, Field(min_length=16, max_length=4096)]
LanguageTag = Annotated[
    str, Field(min_length=2, max_length=16, pattern=r"^[A-Za-z]{2,3}([-_]\w+)*$")
]
Slug = Annotated[
    str,
    Field(min_length=1, max_length=64, pattern=r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$"),
]
Hostname = Annotated[str, Field(min_length=1, max_length=253, pattern=r"^[a-z0-9.-]+$")]
NonNegInt = Annotated[int, Field(ge=0)]
# Inside Optional[...]: pydantic 2.5 rejects max_digits on Optional[Decimal] itself.
Price = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]

# Exact origins: https://host[:port]; http only for localhost dev (section 6.6);
# app://<brand> for brand-app WebViews (section 6.1).
_ORIGIN_RE = (
    r"^(https://[a-z0-9.-]+(:\d{1,5})?"
    r"|http://(localhost|127\.0\.0\.1)(:\d{1,5})?"
    r"|app://[a-z0-9.-]+)$"
)
Origin = Annotated[str, Field(min_length=1, max_length=255, pattern=_ORIGIN_RE)]
_ORIGIN_PATTERN = re.compile(_ORIGIN_RE)


def is_valid_origin(value: Any) -> bool:
    """True if ``value`` is an exact origin the Origin type would accept."""
    return (
        isinstance(value, str)
        and len(value) <= 255
        and _ORIGIN_PATTERN.fullmatch(value) is not None
    )


# Zero-width (non-)joiners are format characters too, but Sinhala and other
# Indic scripts need them to render conjuncts correctly.
_KEPT_FORMAT_CHARS = frozenset("\u200c\u200d")


def strip_invisible(value: Any, *, keep_newlines: bool) -> Any:
    """Drop control (Cc) and format (Cf: bidi overrides, zero-width, BOM)
    characters from shop text, so a product name cannot reorder or hide text
    in the widget or the admin UI. Tabs and line breaks become spaces (or
    stay as ``\\n`` with ``keep_newlines``). Non-strings pass through."""
    if not isinstance(value, str):
        return value
    out = []
    for ch in value.replace("\r\n", "\n"):
        if ch == "\n" and keep_newlines:
            out.append(ch)
        elif ch in ("\t", "\n", "\r", "\x0b", "\x0c", "\x85"):
            out.append(" ")
        elif ch in _KEPT_FORMAT_CHARS:
            out.append(ch)
        elif unicodedata.category(ch) not in ("Cc", "Cf"):
            out.append(ch)
    return "".join(out)


def _clean_brand_name(value: Any) -> Any:
    return strip_invisible(value, keep_newlines=False)


# A shop's display name. It reaches email subjects (portal invites), so line
# breaks and other control characters are removed first (P6-01 L8).
BrandName = Annotated[
    str, BeforeValidator(_clean_brand_name), Field(min_length=1, max_length=200)
]


def _lower_origin(value: Any) -> Any:
    """Origins compare exactly, so normalise case and a trailing slash first."""
    return value.strip().rstrip("/").lower() if isinstance(value, str) else value


def _dedupe(values: List[Any]) -> List[Any]:
    return list(dict.fromkeys(values))


def _split_image_list(value: Any) -> Any:
    """A product gallery as a JSON list, or a ``|``-separated string (CSV import
    cells). Each item's own URL pattern is validated by the list element type."""
    if isinstance(value, str):
        return [part.strip() for part in value.split("|") if part.strip()]
    return value


def mask_feed_host(feed_url: Optional[str]) -> Optional[str]:
    """Host part of a feed URL; path, query and credentials (the secrets) are dropped."""
    if not feed_url:
        return None
    try:
        return urlsplit(feed_url).hostname or None
    except ValueError:
        return None


# --- Base classes -------------------------------------------------------------


class RequestModel(BaseModel):
    """Input: unknown fields are a 422, strings are trimmed."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ResponseModel(BaseModel):
    """Output: built from dicts or ORM rows."""

    model_config = ConfigDict(from_attributes=True)


# --- Errors -------------------------------------------------------------------


class ErrorDetail(ResponseModel):
    code: ErrorCode
    message: str
    retry_after: Optional[NonNegInt] = None


class ErrorResponse(ResponseModel):
    """Every B2B error: {"error": {code, message, retry_after}}."""

    error: ErrorDetail


# --- Brand configuration (shared by widget and admin) -------------------------


class BrandingIn(RequestModel):
    primary: Optional[CssColour] = None
    accent: Optional[CssColour] = None
    background: Optional[CssColour] = None
    text: Optional[CssColour] = None
    # Rendered into widget CSS, so only a safe character set is allowed.
    font_family: Optional[str] = Field(
        None, max_length=100, pattern=r"^[A-Za-z0-9 ,'\"-]+$"
    )
    logo_url: Optional[HttpsUrlStr] = None
    radius: Optional[int] = Field(None, ge=0, le=32)


class Branding(ResponseModel):
    primary: Optional[str] = None
    accent: Optional[str] = None
    background: Optional[str] = None
    text: Optional[str] = None
    font_family: Optional[str] = None
    logo_url: Optional[str] = None
    radius: Optional[int] = None


class FeatureFlagsIn(RequestModel):
    complete_look: bool = True
    style_owned: bool = False
    tryon: bool = False
    wardrobe_insights: bool = False


class FeatureFlags(ResponseModel):
    complete_look: bool
    style_owned: bool
    tryon: bool
    wardrobe_insights: bool = False


class AllowanceIn(RequestModel):
    limit: NonNegInt
    hard: bool


class AllowancesIn(RequestModel):
    styling: AllowanceIn
    tryon: AllowanceIn


class Allowance(ResponseModel):
    limit: int
    hard: bool


class Allowances(ResponseModel):
    styling: Allowance
    tryon: Allowance


class BrandConfig(ResponseModel):
    brand_name: str
    branding: Branding
    features: FeatureFlags
    languages: List[Language]
    default_language: Language
    privacy_url: Optional[str] = None
    consent_version: str
    # The Wardrobe Insights opt-in text's version (platform-wide); the widget
    # sends it back to POST /insights-consent.
    insights_consent_version: str
    min_age: int
    ai_disclosure: Literal[True] = True


# --- Widget routes (section 4.2) ----------------------------------------------


class SessionCreateRequest(RequestModel):
    """POST /session (widget key in X-Brand-Key)."""

    visitor_id: Optional[str] = Field(
        None, min_length=16, max_length=64, pattern=r"^[A-Za-z0-9_-]+$"
    )
    host_origin: Origin
    # Free tag ("fi-FI"); the route maps it with normalize_language and falls
    # back to the brand default instead of rejecting a browser locale.
    language: Optional[LanguageTag] = None
    sku: Optional[Sku] = None

    @field_validator("host_origin", mode="before")
    @classmethod
    def _normalise_origin(cls, value: Any) -> Any:
        return _lower_origin(value)

    @property
    def supported_language(self) -> Optional[str]:
        return normalize_language(self.language)


class SessionCreateResponse(ResponseModel):
    session_token: str
    expires_in: int
    session_id: str
    config: BrandConfig


class ColourOut(ResponseModel):
    family: ColourFamily
    hex: Optional[HexColour] = None


class BBox(ResponseModel):
    """Normalised 0-1 box relative to the uploaded image."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(ge=0, le=1)
    h: float = Field(ge=0, le=1)


class RecognizedItem(ResponseModel):
    item_id: ItemId
    label: str = Field(max_length=60)
    category: Category
    sub_type: Optional[str] = Field(None, max_length=48)
    colours: List[ColourOut] = Field(default_factory=list, max_length=4)
    pattern: Pattern
    pattern_scale: PatternScale
    approx_bbox: Optional[BBox] = None


class RecognizeResponse(ResponseModel):
    """POST /recognize (multipart: image, language?, exclude_token?)."""

    recognition_token: str
    expires_in: int = RECOGNITION_TTL_SECONDS
    multi_item: bool
    items: List[RecognizedItem] = Field(
        min_length=1, max_length=MAX_ITEMS_PER_RECOGNITION
    )

    @model_validator(mode="after")
    def _multi_item_matches_items(self) -> "RecognizeResponse":
        if self.multi_item != (len(self.items) > 1):
            raise ValueError("multi_item must equal len(items) > 1")
        return self


class MultipleItemsResponse(RecognizeResponse):
    """409 from image-mode /match: the /recognize shape plus the error envelope."""

    error: ErrorDetail


class MatchRequest(RequestModel):
    """POST /match, JSON mode. Image mode is multipart {image, request_text?}."""

    recognition_token: SignedToken
    item_id: ItemId
    request_text: Optional[str] = Field(None, max_length=300)
    language: Optional[LanguageTag] = None


# Size advice S1-04; portal schemas for fit notes are with the size charts.
FitShift = Literal["runs_small", "true_to_size", "runs_large"]


class FitNoteOut(ResponseModel):
    """On a widget product card: the shift as a key the widget translates
    (widget.fit.<shift>) and the brand's note in the shopper's language,
    else English. Either may be null, never both."""

    shift: Optional[FitShift] = None
    note: Optional[str] = Field(None, max_length=140)


class ProductCard(ResponseModel):
    sku: str
    name: str
    url: str
    image_url: str
    price: Optional[Decimal] = None  # JSON string, e.g. "49.00"
    currency: Optional[str] = Field(None, pattern=r"^[A-Z]{3}$")
    # AI-written reason; when ranking falls back, reason is null and the widget
    # renders reason_key as widget.reasons.<key>.
    reason: Optional[str] = Field(None, max_length=140)
    reason_key: Optional[ReasonKey] = None
    tryon_available: bool
    # The brand's fit note (size advice S1-04); null when it set none.
    fit: Optional[FitNoteOut] = None

    @model_validator(mode="after")
    def _has_reason(self) -> "ProductCard":
        if not self.reason and not self.reason_key:
            raise ValueError("reason or reason_key is required")
        return self


class ProductSummary(ResponseModel):
    """GET /product?sku=: one catalog product for the widget's direct try-on
    (a "Try on" button on the shop's product page). ``tryon_available`` is
    the brand's try-on switch and the product's try-on category together."""

    sku: str
    name: str
    url: str
    image_url: str
    price: Optional[Decimal] = None  # JSON string, e.g. "49.00"
    currency: Optional[str] = Field(None, pattern=r"^[A-Z]{3}$")
    tryon_available: bool


class MatchItemRef(ResponseModel):
    item_id: ItemId
    label: str


class MatchResponse(ResponseModel):
    look_id: LookId
    look_note: Optional[str] = Field(None, max_length=280)
    item: MatchItemRef
    products: List[ProductCard] = Field(default_factory=list, max_length=5)
    empty_reason: Optional[Literal["no_candidates"]] = None

    @model_validator(mode="after")
    def _empty_reason_consistent(self) -> "MatchResponse":
        if self.empty_reason and self.products:
            raise ValueError("products must be empty when empty_reason is set")
        if not self.empty_reason and not self.products:
            raise ValueError("empty_reason is required when there are no products")
        return self


class StyleRequest(RequestModel):
    """POST /style (Phase 4)."""

    recognition_token: SignedToken
    anchor_sku: Sku
    item_ids: Optional[List[ItemId]] = Field(None, min_length=1, max_length=6)
    request_text: Optional[str] = Field(None, max_length=300)
    language: Optional[LanguageTag] = None


class Pairing(ResponseModel):
    item_id: ItemId
    note: str = Field(max_length=140)


class StyleResponse(ResponseModel):
    look_id: LookId
    advice: str = Field(max_length=600)
    pairings: List[Pairing] = Field(default_factory=list, max_length=6)
    products: List[ProductCard] = Field(default_factory=list, max_length=3)


class TryonConsentRequest(RequestModel):
    """POST /tryon-consent (Phase 3)."""

    consent_version: str = Field(min_length=1, max_length=16)


class TryonConsentResponse(ResponseModel):
    consented_at: datetime


class InsightsConsentRequest(RequestModel):
    """POST /insights-consent (Wardrobe Insights)."""

    consent_version: str = Field(min_length=1, max_length=16)


class InsightsConsentResponse(ResponseModel):
    consented_at: datetime


class TryonResponse(ResponseModel):
    """POST /tryon (Phase 3; multipart person_image, sku)."""

    image: str
    sku: str

    @field_validator("image")
    @classmethod
    def _jpeg_data_url(cls, value: str) -> str:
        if not value.startswith("data:image/jpeg;base64,"):
            raise ValueError("image must be a JPEG data URL")
        return value


class EventCreateRequest(RequestModel):
    """POST /events. Server-emitted types are not accepted here."""

    type: ClientEventType
    look_id: Optional[LookId] = None
    sku: Optional[Sku] = None
    value: Optional[FeedbackValue] = None

    @model_validator(mode="after")
    def _fields_match_type(self) -> "EventCreateRequest":
        if (self.type == "feedback") != (self.value is not None):
            raise ValueError("value is required for feedback and only allowed there")
        if self.type in ("match_clicked", "add_to_cart") and not self.sku:
            raise ValueError(f"sku is required for {self.type}")
        return self


# --- Server routes (section 4.3) ----------------------------------------------


class CatalogSyncRequest(RequestModel):
    """POST /catalog/sync takes an empty object; the stored feed_url is used."""


class CatalogSyncStarted(ResponseModel):
    sync_id: int
    status: Literal["running"] = "running"


class SyncCounts(ResponseModel):
    """Also the response of the admin catalog import."""

    added: NonNegInt = 0
    updated: NonNegInt = 0
    unchanged: NonNegInt = 0
    out_of_stock: NonNegInt = 0
    tag_pending: NonNegInt = 0
    tagged: NonNegInt = 0
    tag_failed: NonNegInt = 0


class CatalogSyncOut(ResponseModel):
    """GET /catalog/sync/{sync_id}."""

    sync_id: int
    status: SyncStatus
    started_at: datetime
    finished_at: Optional[datetime] = None
    counts: SyncCounts = Field(default_factory=SyncCounts)
    error: Optional[str] = None


MAX_PRODUCT_SIZES = 50


class ProductSizeRow(RequestModel):
    """One size of an import row (size advice plan, S1-01). The import builds
    these from size variants (Google ``g:size``; CSV/JSON ``size`` with
    ``item_group_id``), or a JSON row lists them in ``sizes``. Validated apart
    from AdminCatalogImportRow: bad size data leaves the product's stored
    sizes unchanged instead of skipping the product."""

    variant_sku: Sku
    size_label: str = Field(min_length=1, max_length=32)
    # Google size_system code (US, UK, EU, ...); an unknown value is dropped.
    size_system: Optional[str] = None
    in_stock: bool = True

    @field_validator("size_label", mode="before")
    @classmethod
    def _clean_label(cls, value: Any) -> Any:
        return strip_invisible(value, keep_newlines=False)

    @field_validator("size_system", mode="before")
    @classmethod
    def _size_system(cls, value: Any) -> Any:
        if not isinstance(value, str):
            return None
        code = value.strip().upper()
        return code if 2 <= len(code) <= 3 and code.isascii() and code.isalpha() else None

    @field_validator("in_stock", mode="before")
    @classmethod
    def _default_in_stock(cls, value: Any) -> Any:
        return True if value is None else value


class ProductIn(RequestModel):
    """One product of POST /catalog/products. Tags are not taken here: new
    and changed products are AI-tagged after the push."""

    sku: Sku
    name: str = Field(min_length=1, max_length=300)
    # https, like the catalog import (AdminCatalogImportRow.url): the widget
    # opens it from an https page.
    url: HttpsUrlStr
    # https only (Phase 2 security review): try-on fetches it server-side,
    # and safe_fetch refuses anything but https on an image_hosts host.
    image_url: HttpsUrlStr
    # The full product gallery in the shop's order. image_url is the try-on
    # image chosen from it at import; omitted or empty means the single
    # image_url is the whole gallery.
    image_urls: Optional[List[HttpsUrlStr]] = Field(None, max_length=MAX_GALLERY_IMAGES)
    price: Optional[Price] = None
    currency: Optional[str] = Field(None, pattern=r"^[A-Z]{3}$")
    in_stock: bool
    # Stored truncated to 1000 chars; longer feed text is accepted, not rejected.
    description: Optional[str] = Field(None, max_length=10000)
    # FASHN segmentation_free for this garment. Omitted: the stored value is
    # kept. null: cleared, so try-on derives it from the category again.
    tryon_bulky: Optional[bool] = None
    # Every size of the product with its variant SKU (the id the shop's cart
    # knows). Omitted: the stored sizes are kept. A list replaces them.
    sizes: Optional[List[ProductSizeRow]] = Field(None, min_length=1, max_length=MAX_PRODUCT_SIZES)

    @field_validator("image_urls", mode="before")
    @classmethod
    def _split_image_urls(cls, value: Any) -> Any:
        return _split_image_list(value)


class CatalogProductsUpsertRequest(RequestModel):
    """POST /catalog/products. More than MAX_PRODUCTS_PER_UPSERT is a 413 in the route."""

    products: List[ProductIn] = Field(min_length=1)


class CatalogProductsUpsertResponse(ResponseModel):
    """Counts of one push. ``sync_id`` is its brand_catalog_syncs row (GET
    /catalog/sync/{sync_id} shows it); ``skipped`` products failed the import
    row checks and are named by position in that row's ``error``."""

    sync_id: int
    added: NonNegInt
    updated: NonNegInt
    unchanged: NonNegInt
    tag_pending: NonNegInt
    skipped: NonNegInt = 0


class UsageQuery(RequestModel):
    """GET /usage?period=YYYY-MM (default: current UTC month)."""

    period: Optional[Period] = None


class FeatureAllowanceUsage(ResponseModel):
    count: NonNegInt
    limit: NonNegInt
    hard: bool
    overage: NonNegInt


class FeatureCountUsage(ResponseModel):
    count: NonNegInt = 0


class UsageFeatures(ResponseModel):
    styling: FeatureAllowanceUsage
    tryon: FeatureAllowanceUsage
    match: FeatureCountUsage
    style_owned: FeatureCountUsage = Field(default_factory=FeatureCountUsage)
    tagging: FeatureCountUsage = Field(default_factory=FeatureCountUsage)


class UsageResponse(ResponseModel):
    period: Period
    features: UsageFeatures


class AnalyticsSummaryQuery(RequestModel):
    """GET /analytics/summary?from=YYYY-MM-DD&to=YYYY-MM-DD, inclusive, at most 92 days."""

    model_config = ConfigDict(populate_by_name=True)

    from_date: date = Field(alias="from")
    to_date: date = Field(alias="to")

    @model_validator(mode="after")
    def _range_ok(self) -> "AnalyticsSummaryQuery":
        if self.to_date < self.from_date:
            raise ValueError("'to' must not be before 'from'")
        if (self.to_date - self.from_date).days + 1 > MAX_ANALYTICS_RANGE_DAYS:
            raise ValueError(f"range must be at most {MAX_ANALYTICS_RANGE_DAYS} days")
        return self


class AnalyticsExportQuery(RequestModel):
    """GET /analytics/export.csv?period=YYYY-MM; text/csv with ANALYTICS_EXPORT_COLUMNS."""

    period: Period


class TopSku(ResponseModel):
    sku: str
    name: str
    shown: NonNegInt
    clicked: NonNegInt
    added: NonNegInt


class WardrobeItem(ResponseModel):
    """One garment cell: how many consented scans included it, and the share
    of all consented scans that month. ``in_catalog`` is False when the brand
    has no in-stock product of this category and colour (an assortment gap)."""

    category: str
    sub_type: Optional[str] = None
    main_colour: str
    scans: NonNegInt
    share: float = Field(ge=0, le=1)
    in_catalog: bool


class WardrobeTotal(ResponseModel):
    """A category or a colour summed over its items."""

    name: str
    scans: NonNegInt
    share: float = Field(ge=0, le=1)


class WardrobePair(ResponseModel):
    """Two garments worn together in the same consented scan."""

    first: WardrobeItem
    second: WardrobeItem
    scans: NonNegInt
    share: float = Field(ge=0, le=1)


class WardrobeReport(ResponseModel):
    """GET /portal/analytics/wardrobe: anonymous monthly counts of what
    consenting shoppers wore. Every cell under ``min_scans`` is left out and
    only counted in ``hidden_items`` / ``hidden_pairs``; below ``min_scans``
    consented scans in total, every list is empty. Only closed months are
    reported: for the current month (or later) ``month_closed`` is False and
    every count is 0, so live changes can never be tied to one shopper."""

    period: str
    enabled: bool
    month_closed: bool
    min_scans: NonNegInt
    scans: NonNegInt
    categories: List[WardrobeTotal] = Field(default_factory=list)
    colours: List[WardrobeTotal] = Field(default_factory=list)
    items: List[WardrobeItem] = Field(default_factory=list, max_length=20)
    pairs: List[WardrobePair] = Field(default_factory=list, max_length=10)
    hidden_items: NonNegInt = 0
    hidden_pairs: NonNegInt = 0


class AnalyticsSummary(ResponseModel):
    """Counts plus ratios of counts; the rates are not quality scores."""

    sessions: NonNegInt
    widget_opens: NonNegInt
    looks: NonNegInt
    products_shown: NonNegInt
    product_clicks: NonNegInt
    add_to_cart: NonNegInt
    tryons: NonNegInt
    click_through_rate: float = Field(ge=0)
    add_to_cart_rate: float = Field(ge=0)
    top_skus: List[TopSku] = Field(default_factory=list, max_length=10)


# --- Admin routes (section 4.4) -----------------------------------------------


class _BrandLanguages(RequestModel):
    """Shared language checks for brand create and patch."""

    @field_validator("languages", mode="after", check_fields=False)
    @classmethod
    def _dedupe_languages(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return _dedupe(value) if value is not None else value

    @field_validator("allowed_origins", mode="before", check_fields=False)
    @classmethod
    def _lower_origins(cls, value: Any) -> Any:
        return [_lower_origin(v) for v in value] if isinstance(value, list) else value

    @field_validator("allowed_origins", "image_hosts", mode="after", check_fields=False)
    @classmethod
    def _dedupe_lists(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return _dedupe(value) if value is not None else value

    @field_validator("image_hosts", mode="before", check_fields=False)
    @classmethod
    def _lower_hosts(cls, value: Any) -> Any:
        if isinstance(value, list):
            return [v.strip().lower() if isinstance(v, str) else v for v in value]
        return value


class AdminBrandCreate(_BrandLanguages):
    slug: Slug
    name: BrandName
    plan: BrandPlan = "pilot"
    default_language: Language = "en"
    languages: List[Language] = Field(default_factory=lambda: ["en"], min_length=1)
    allowed_origins: List[Origin] = Field(default_factory=list, max_length=20)
    image_hosts: List[Hostname] = Field(default_factory=list, max_length=20)
    privacy_url: Optional[HttpsUrlStr] = None

    @model_validator(mode="after")
    def _default_in_languages(self) -> "AdminBrandCreate":
        if self.default_language not in self.languages:
            raise ValueError("default_language must be one of languages")
        return self


class AdminBrandPatch(_BrandLanguages):
    """PATCH: only fields that are present are applied (model_dump(exclude_unset=True))."""

    name: Optional[BrandName] = None
    status: Optional[BrandStatus] = None
    plan: Optional[BrandPlan] = None
    tone_prompt: Optional[str] = Field(None, max_length=4000)
    branding: Optional[BrandingIn] = None
    enabled_features: Optional[FeatureFlagsIn] = None
    allowances: Optional[AllowancesIn] = None
    default_language: Optional[Language] = None
    languages: Optional[List[Language]] = Field(None, min_length=1)
    allowed_origins: Optional[List[Origin]] = Field(None, max_length=20)
    image_hosts: Optional[List[Hostname]] = Field(None, max_length=20)
    privacy_url: Optional[HttpsUrlStr] = None
    feed_url: Optional[HttpUrlStr] = None  # write-only; never echoed back
    feed_format: Optional[FeedFormat] = None
    consent_version: Optional[str] = Field(None, min_length=1, max_length=16)
    min_age: Optional[int] = Field(None, ge=13, le=21)

    @model_validator(mode="after")
    def _default_in_languages(self) -> "AdminBrandPatch":
        if self.default_language and self.languages:
            if self.default_language not in self.languages:
                raise ValueError("default_language must be one of languages")
        return self


class AdminBrandOut(ResponseModel):
    """Admin brand view. The raw feed_url is never exposed, only whether one is
    configured and its host."""

    id: int
    slug: str
    name: str
    status: BrandStatus
    plan: BrandPlan
    tone_prompt: Optional[str] = None
    branding: Branding
    enabled_features: FeatureFlags
    allowances: Allowances
    default_language: Language
    languages: List[Language]
    allowed_origins: List[str]
    image_hosts: List[str]
    privacy_url: Optional[str] = None
    feed_configured: bool
    feed_host: Optional[str] = None
    feed_format: Optional[FeedFormat] = None
    consent_version: str
    min_age: int
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="before")
    @classmethod
    def _mask_feed_url(cls, data: Any) -> Any:
        """Accept a dict or an ORM row; replace feed_url with the masked fields."""
        if isinstance(data, Mapping):
            source: Dict[str, Any] = dict(data)
        else:
            names = list(cls.model_fields) + ["feed_url"]
            source = {n: getattr(data, n) for n in names if hasattr(data, n)}
        feed_url = source.pop("feed_url", None)
        source.setdefault("feed_configured", bool(feed_url))
        source.setdefault("feed_host", mask_feed_host(feed_url))
        return source


class AdminKeyCreate(RequestModel):
    kind: KeyKind
    label: Optional[str] = Field(None, max_length=100)


class AdminKeyCreated(ResponseModel):
    """201 from POST /admin/brands/{slug}/keys: the only time the full key is returned."""

    key: str = Field(repr=False)
    key_prefix: str
    kind: KeyKind


class AdminKeyOut(ResponseModel):
    """A key without its secret, for listings."""

    key_prefix: str
    kind: KeyKind
    label: Optional[str] = None
    created_at: datetime
    last_used_at: Optional[datetime] = None
    revoked_at: Optional[datetime] = None


class AdminSyncOut(CatalogSyncOut):
    """POST /admin/brands/{slug}/catalog/sync (synchronous) and
    POST /admin/brands/{slug}/catalog/import."""

    trigger: SyncTrigger


class AdminCatalogImportRow(RequestModel):
    """The product fields of one catalog import row (JSON object or CSV line).

    The import service passes only these keys; tag columns are normalised
    separately with the vocabulary normalisers, so shop wording is accepted.
    A row that fails this model is skipped and reported by row number."""

    sku: Sku
    name: str = Field(min_length=1, max_length=300)
    url: HttpsUrlStr  # the shop's product page
    image_url: ImageUrlStr  # loaded by the widget inside an https page
    # The full gallery, JSON list or a '|'-separated CSV cell. image_url is the
    # try-on image chosen from it; omitted means image_url is the whole gallery.
    image_urls: Optional[List[ImageUrlStr]] = Field(None, max_length=MAX_GALLERY_IMAGES)
    price: Optional[Price] = None
    currency: Optional[str] = Field(None, pattern=r"^[A-Z]{3}$")
    in_stock: bool = True
    description: Optional[str] = None  # stored truncated to 1000 chars

    @field_validator("image_urls", mode="before")
    @classmethod
    def _split_image_urls(cls, value: Any) -> Any:
        return _split_image_list(value)

    @field_validator("name", mode="before")
    @classmethod
    def _clean_name(cls, value: Any) -> Any:
        return strip_invisible(value, keep_newlines=False)

    @field_validator("description", mode="before")
    @classmethod
    def _clean_description(cls, value: Any) -> Any:
        return strip_invisible(value, keep_newlines=True)

    @field_validator("currency", mode="before")
    @classmethod
    def _upper_currency(cls, value: Any) -> Any:
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("in_stock", mode="before")
    @classmethod
    def _default_in_stock(cls, value: Any) -> Any:
        return True if value is None else value

    @field_validator("description")
    @classmethod
    def _truncate_description(cls, value: Optional[str]) -> Optional[str]:
        return value[:1000] if value else None


# --- Size charts (size advice plan, S1-02 / S1-03) ------------------------------

SizeChartCategory = Literal["top", "knitwear", "bottom", "dress", "jumpsuit", "outerwear"]
SizeChartAudience = Literal["women", "men", "unisex", "kids", "all"]


class SizeChartSize(ResponseModel):
    """One size: measurement -> [min_cm, max_cm]."""

    size_label: str
    measurements: Dict[str, List[float]]


class SizeChartOut(ResponseModel):
    id: int
    name: str
    category: SizeChartCategory
    audience: SizeChartAudience
    size_system: Optional[str] = None
    kind: Literal["body", "garment"]
    source: Literal["upload", "extracted", "manual"]
    status: Literal["pending", "approved"]
    is_default: bool
    updated_at: Optional[datetime] = None
    sizes: List[SizeChartSize] = Field(default_factory=list)


class SizeChartUploadOut(SizeChartOut):
    """An upload's result. ``changed`` false: the same chart was already
    stored. ``dropped_cells``: extracted values that could not be read and
    were left out; check the table before approving."""

    changed: bool
    dropped_cells: int = 0


class SizeChartRowIn(RequestModel):
    size_label: str = Field(max_length=64)
    # measurement -> "88-92", "90" or "" (no value)
    values: Dict[str, str] = Field(default_factory=dict, max_length=12)


class SizeChartIn(RequestModel):
    """PUT /portal/size-charts/{id}: the whole chart as edited in the portal."""

    name: str = Field(min_length=1, max_length=100)
    category: str = Field(max_length=32)
    audience: Optional[str] = Field(None, max_length=32)
    size_system: Optional[str] = Field(None, max_length=8)
    kind: Literal["body", "garment"] = "body"
    sizes: List[SizeChartRowIn] = Field(min_length=1, max_length=60)


# --- Fit notes (size advice plan, S1-04) ----------------------------------------

def _clean_fit_notes(value: Any) -> Any:
    """Shop text for the widget: invisible characters out, spaces collapsed,
    empty notes dropped."""
    if not isinstance(value, dict):
        return value
    out = {}
    for lang, note in value.items():
        if isinstance(note, str):
            note = " ".join(strip_invisible(note, keep_newlines=False).split())
            if not note:
                continue
        out[lang] = note
    return out


FitNotes = Annotated[
    Dict[Language, Annotated[str, Field(min_length=1, max_length=140)]],
    BeforeValidator(_clean_fit_notes),
]


class ProductFitIn(RequestModel):
    """PUT /portal/products/{sku}/fit. Both empty removes the fit note."""

    fit_shift: Optional[FitShift] = None
    notes: FitNotes = Field(default_factory=dict)


class ProductFitOut(ResponseModel):
    """GET /portal/fit-notes: one catalog product and its fit note, if any."""

    sku: str
    name: str
    image_url: str
    category: Optional[Category] = None
    in_stock: bool
    fit_shift: Optional[FitShift] = None
    notes: Dict[str, str] = Field(default_factory=dict)
    source: Optional[Literal["manual", "generated"]] = None
    updated_at: Optional[datetime] = None


class AdminProductListQuery(RequestModel):
    tag_status: Optional[TagStatus] = None
    limit: int = Field(100, ge=1, le=500)


class AdminProductOut(ResponseModel):
    sku: str
    name: str
    description: Optional[str] = None
    url: str
    image_url: str  # the try-on image, chosen from image_urls
    image_urls: List[str] = Field(default_factory=list)
    price: Optional[Decimal] = None
    currency: Optional[str] = None
    category: Optional[Category] = None
    sub_type: Optional[str] = None
    main_colour: Optional[ColourFamily] = None
    colour_families: List[ColourFamily] = Field(default_factory=list)
    pattern: Optional[Pattern] = None
    pattern_scale: Optional[PatternScale] = None
    formality: Optional[int] = Field(None, ge=1, le=5)  # vocabulary tag, not a score
    seasons: List[Season] = Field(default_factory=list)
    collection: Optional[str] = None
    fabric: Optional[Material] = None
    audience: Optional[Audience] = None
    fit: Optional[Fit] = None
    occasions: List[Occasion] = Field(default_factory=list)
    style_tags: List[str] = Field(default_factory=list)
    tryon_category: Optional[TryonCategory] = None
    tryon_bulky: Optional[bool] = None  # null: derived from category and sub-type
    in_stock: bool
    tag_status: TagStatus
    tryon_image_locked: bool = False  # an admin fixed image_url; re-imports keep it
    synced_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class AdminProductPatch(RequestModel):
    """PATCH /admin/brands/{slug}/products/{sku}; the route sets tag_status=manual."""

    # Manually pick the try-on image. Must be one of the product's image_urls
    # (checked in patch_product, which also sets tryon_image_locked so the next
    # import keeps this choice).
    image_url: Optional[ImageUrlStr] = None
    category: Optional[Category] = None
    sub_type: Optional[str] = Field(None, max_length=48)
    main_colour: Optional[ColourFamily] = None
    colour_families: Optional[List[ColourFamily]] = Field(None, max_length=6)
    pattern: Optional[Pattern] = None
    pattern_scale: Optional[PatternScale] = None
    formality: Optional[int] = Field(None, ge=1, le=5)
    seasons: Optional[List[Season]] = None
    # Free label ("Spring/Summer 2026", "FW25"), stored normalised ("SS26").
    collection: Optional[str] = Field(None, max_length=40)
    fabric: Optional[Material] = None
    audience: Optional[Audience] = None
    fit: Optional[Fit] = None
    occasions: Optional[List[Occasion]] = Field(None, max_length=6)
    style_tags: Optional[List[Annotated[str, Field(min_length=1, max_length=32)]]] = (
        Field(None, max_length=8)
    )
    tryon_category: Optional[TryonCategory] = None
    # true: layered/bulky (FASHN keeps the shopper's clothes); false: fitted to
    # the body; null: derived from category and sub-type
    tryon_bulky: Optional[bool] = None
    in_stock: Optional[bool] = None

    @field_validator("sub_type")
    @classmethod
    def _known_sub_type(cls, value: Optional[str]) -> Optional[str]:
        """Shop wording ("Tee", "sneakers") maps to the sub-type vocabulary."""
        if value is None:
            return value
        sub_type = normalize_sub_type(value)
        if sub_type is None:
            raise ValueError("unknown sub_type")
        return sub_type

    @field_validator("collection")
    @classmethod
    def _known_collection(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        collection = normalize_collection(value)
        if collection is None:
            raise ValueError(
                "unknown collection; use e.g. SS26, AW25, PF, RS, HO or core"
            )
        return collection

    @model_validator(mode="after")
    def _sub_type_in_category(self) -> "AdminProductPatch":
        if self.category and self.sub_type:
            if SUB_TYPE_CATEGORY[self.sub_type] != self.category:
                raise ValueError("sub_type does not belong to category")
        return self

    @field_validator("colour_families", "seasons", "occasions", "style_tags")
    @classmethod
    def _dedupe_values(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return _dedupe(value) if value is not None else value


class AdminBrandDeleteQuery(RequestModel):
    """DELETE /admin/brands/{slug}?confirm=<slug>."""

    confirm: Slug


class UsageRollupQuery(RequestModel):
    """POST /admin/b2b/cron/usage-rollup?period=YYYY-MM (default: previous month)."""

    period: Optional[Period] = None


class UsageRollupResponse(ResponseModel):
    files: List[str]


class NightlySyncBrand(ResponseModel):
    """One brand of POST /admin/b2b/cron/nightly-sync. status: succeeded,
    failed, sync_running (an import or sync held the brand) or skipped (the
    run's time budget was used up; it runs the next night)."""

    slug: str
    status: str
    sync_id: Optional[int] = None
    counts: Optional[SyncCounts] = None


class NightlySyncResponse(ResponseModel):
    brands: List[NightlySyncBrand]


class TaggingRunOut(ResponseModel):
    """One brand's AI tagging run (admin tag route and tagging-poll cron).
    status: done, batch_submitted, batch_open, running, unavailable or
    skipped (the cron's time budget was used up)."""

    slug: str
    status: str
    tagged: NonNegInt = 0
    failed: NonNegInt = 0
    pending: NonNegInt = 0


class TaggingPollResponse(ResponseModel):
    collected: NonNegInt
    brands: List[TaggingRunOut]


class CleanupResponse(ResponseModel):
    sessions_deleted: NonNegInt
    events_deleted: NonNegInt
    syncs_failed: NonNegInt
    wardrobe_cells_deleted: NonNegInt = 0
