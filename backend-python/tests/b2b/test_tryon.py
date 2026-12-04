"""Try-on via catalog: POST /tryon-consent and POST /tryon (B2B Implementation
Plan, Phase 3: sections 3.4, 3.6, 4.2 and section 8 "Phase 3").

Real Postgres (TEST_DATABASE_URL) and the real app. FASHN is the real
``FashnService`` on the fake transport from tests/fakes/fashn_fake.py, so the
call must match the real client. The catalog image comes through the real
``safe_fetch`` with a fake resolver and an ``httpx.MockTransport``.
"""

import asyncio
import base64
import builtins
import logging
import os
import re
import tempfile
from io import BytesIO
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit

import httpx
import pytest
from PIL import Image
from sqlalchemy import text

from app.core import safe_fetch
from app.models.brand_event import BrandEvent
from app.models.brand_session import BrandSession
from app.models.brand_usage import BrandUsage
from app.services import brand_tryon_service, fashn_service
from app.services.fashn_service import FashnService
from tests.b2b.conftest import B2B, bearer, error_code, rows
from tests.fakes.fashn_fake import fashn_transport

pytestmark = pytest.mark.asyncio

WIDGET_ROUTES = "app.api.routes.b2b_widget"
IMG_HOST = "img.shop.example"
PUBLIC_IP = "93.184.216.34"
CONSENT = "2026-11"
RESULT_B64 = base64.b64encode(b"\xff\xd8\xff-fake-tryon-result").decode()
RESULT_URL = "data:image/jpeg;base64," + RESULT_B64
BASE64_RUN = re.compile(r"[A-Za-z0-9+/=_-]{200,}")
WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC


def png(size=(64, 96), noise: bool = False) -> bytes:
    if noise:
        img = Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3))
    else:
        img = Image.new("RGB", size, (180, 140, 120))
    buffer = BytesIO()
    img.save(buffer, "PNG")
    return buffer.getvalue()


def garment_jpeg() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (60, 80), (10, 90, 200)).save(buffer, "JPEG")
    return buffer.getvalue()


def form(
    sku: Optional[str] = "TOP-1",
    image: Optional[bytes] = None,
    field: str = "person_image",
):
    files: Dict[str, Any] = {}
    if image is not False:
        files[field] = ("me.png", image or png(), "image/png")
    data = {"sku": sku} if sku is not None else {}
    return {"files": files, "data": data}


def assert_envelope(response, status_code: int, code: str) -> Dict[str, Any]:
    assert response.status_code == status_code, response.text
    body = response.json()
    assert set(body) == {"error"}
    assert body["error"]["code"] == code
    return body["error"]


# --- Fakes ----------------------------------------------------------------------


class Catalog:
    """Fake DNS + catalog image server behind safe_fetch."""

    def __init__(self) -> None:
        self.answer: List[str] = [PUBLIC_IP]
        self.status = 200
        self.content_type = "image/jpeg"
        self.body = garment_jpeg()
        self.requests: List[httpx.Request] = []

    async def resolve(self, hostname: str):
        return list(self.answer)

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return httpx.Response(
            self.status, headers={"content-type": self.content_type}, content=self.body
        )


class Fashn:
    """Configures the FASHN fake transport and records the submit.

    ``calls`` counts requests that reached FASHN (POST /v1/run), not
    FashnService objects: the route may build the client before it knows
    whether FASHN will be called."""

    def __init__(self) -> None:
        self.statuses: List[dict] = [{"status": "completed", "output": [RESULT_B64]}]
        self.submit_status = 200
        self.captured: Dict[str, Any] = {}
        self.api_key = "fashn-test-key"
        self.transports: List[httpx.MockTransport] = []

    @property
    def calls(self) -> int:
        return sum(t.submits for t in self.transports)

    def service(self) -> FashnService:
        transport = fashn_transport(
            self.statuses, submit_status=self.submit_status, captured=self.captured
        )
        self.transports.append(transport)
        return FashnService(api_key=self.api_key, transport=transport)

    @property
    def violations(self) -> List[str]:
        return [v for t in self.transports for v in t.violations]


@pytest.fixture
def catalog(monkeypatch) -> Catalog:
    fake = Catalog()
    real = safe_fetch.fetch_catalog_image

    async def fetch(url, image_hosts, **kwargs):
        return await real(
            url,
            image_hosts,
            resolver=fake.resolve,
            transport=httpx.MockTransport(fake.handle),
        )

    monkeypatch.setattr(safe_fetch, "fetch_catalog_image", fetch)
    return fake


@pytest.fixture
def fashn(monkeypatch) -> Fashn:
    fake = Fashn()
    monkeypatch.setattr(fashn_service, "POLL_INTERVAL_SECONDS", 0)
    monkeypatch.setattr(brand_tryon_service, "make_fashn_service", fake.service)
    yield fake
    # A request the real FASHN API would refuse surfaces as 503 through the
    # service's catch-all, so a 503 test would pass anyway: check here.
    assert fake.violations == [], fake.violations


@pytest.fixture(autouse=True)
def _per_client_caps_off(b2b_settings, monkeypatch):
    """The per-session / per-IP daily try-on caps and the brand's share of
    the global cap are under test in test_tryon_limits.py; here they are off
    (a share of 1.0 is the whole global cap) so each test isolates the rule it
    names. Tests may set them again."""
    for name, value in (
        ("B2B_TRYON_PER_SESSION_PER_DAY", 0),
        ("B2B_TRYON_PER_IP_PER_DAY", 0),
        ("B2B_TRYON_BRAND_DAILY_SHARE", 1.0),
    ):
        if hasattr(b2b_settings, name):
            monkeypatch.setattr(b2b_settings, name, value)


@pytest.fixture
def limits_on(no_rate_limit):
    no_rate_limit.enabled = True
    no_rate_limit.reset()
    try:
        yield no_rate_limit
    finally:
        no_rate_limit.reset()


@pytest.fixture
def shop(pg, make_brand, make_session, make_product, catalog, fashn):
    """``brand, session, auth = await shop()``: try-on on, a tryable top, a
    non-tryable bag and an out-of-stock top."""

    async def factory(slug: str = "acme", consented: bool = True, **fields: Any):
        values: Dict[str, Any] = dict(
            enabled_features={"complete_look": True, "tryon": True},
            image_hosts=[IMG_HOST],
            consent_version=CONSENT,
        )
        values.update(fields)
        brand = await make_brand(slug, **values)
        for sku, extra in (
            ("TOP-1", dict(category="top", tryon_category="tops")),
            ("DRESS-1", dict(category="dress", tryon_category="one-pieces")),
            ("COAT-1", dict(category="outerwear", sub_type="coat", tryon_category="tops")),
            (
                "SHIRT-1",
                dict(category="top", tryon_category="tops", tryon_bulky=True),
            ),
            ("BAG-1", dict(category="bag", tryon_category=None)),
            ("OLD-1", dict(category="top", tryon_category="tops", in_stock=False)),
        ):
            await make_product(
                brand, sku, image_url=f"https://{IMG_HOST}/i/{sku}.jpg", **extra
            )
        created = await make_session(brand)
        auth = bearer(created.response.session_token)
        if consented:
            await brand_tryon_service.consent(pg, created.session, brand, CONSENT)
        return brand, created.session, auth

    return factory


async def tryon_units(db, brand) -> int:
    found = await rows(db, BrandUsage, brand_id=brand.id, feature="tryon")
    return sum(r.count for r in found)


async def event_types(db, brand) -> List[str]:
    found = await rows(db, BrandEvent, brand_id=brand.id)
    return sorted(e.type for e in found if e.type.startswith("tryon_"))


# --- Rate limits ----------------------------------------------------------------


@pytest.mark.parametrize(
    "endpoint, ip_limit, session_limit",
    [
        ("try_on", "10 per 1 minute", "3 per 1 minute"),
        ("tryon_consent", "30 per 1 minute", "10 per 1 minute"),
        ("get_product", "120 per 1 minute", "30 per 1 minute"),
    ],
)
async def test_rate_limits_are_registered(endpoint, ip_limit, session_limit):
    import app.api.routes.b2b_widget  # noqa: F401  registers the route limits
    from app.core.limiter import b2b_ip_key, b2b_session_key, limiter

    limits = {
        (lim.key_func, str(lim.limit))
        for lim in limiter._route_limits[f"{WIDGET_ROUTES}.{endpoint}"]
    }
    assert limits == {(b2b_ip_key, ip_limit), (b2b_session_key, session_limit)}


async def test_fourth_tryon_in_a_minute_is_429(pg, api, shop, limits_on):
    _, _, auth = await shop(consented=False)
    codes = [
        error_code(await api.post(f"{B2B}/tryon", headers=auth, **form()))
        for _ in range(4)
    ]
    assert codes == ["consent_required"] * 3 + ["rate_limited"]


# --- Consent --------------------------------------------------------------------


async def test_consent_is_stored_on_the_session(pg, fresh, api, shop):
    brand, session, auth = await shop(consented=False)

    response = await api.post(
        f"{B2B}/tryon-consent", json={"consent_version": CONSENT}, headers=auth
    )

    assert response.status_code == 200, response.text
    assert set(response.json()) == {"consented_at"}
    [row] = await rows(fresh, BrandSession, id=session.id)
    assert row.consent_version == CONSENT
    assert row.consent_tryon_at is not None


async def test_consent_version_mismatch_is_409_and_nothing_is_stored(
    pg, fresh, api, shop
):
    _, session, auth = await shop(consented=False)

    response = await api.post(
        f"{B2B}/tryon-consent", json={"consent_version": "2025-01"}, headers=auth
    )

    assert_envelope(response, 409, "consent_version_mismatch")
    [row] = await rows(fresh, BrandSession, id=session.id)
    assert row.consent_tryon_at is None and row.consent_version is None


@pytest.mark.parametrize(
    "body", [{}, {"consent_version": ""}, {"consent_version": CONSENT, "extra": 1}]
)
async def test_invalid_consent_body_is_422(pg, api, shop, body):
    _, _, auth = await shop(consented=False)
    response = await api.post(f"{B2B}/tryon-consent", json=body, headers=auth)
    assert response.status_code == 422


async def test_consent_needs_a_session(api_nodb):
    response = await api_nodb.post(
        f"{B2B}/tryon-consent", json={"consent_version": CONSENT}
    )
    assert_envelope(response, 401, "session_invalid")


async def test_consent_then_tryon_works(pg, api, shop):
    _, _, auth = await shop(consented=False)
    await api.post(
        f"{B2B}/tryon-consent", json={"consent_version": CONSENT}, headers=auth
    )
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert response.status_code == 200, response.text


# --- Refusals -------------------------------------------------------------------


async def test_no_consent_is_403_consent_required(pg, fresh, api, shop, fashn, catalog):
    brand, _, auth = await shop(consented=False)

    response = await api.post(f"{B2B}/tryon", headers=auth, **form())

    assert_envelope(response, 403, "consent_required")
    assert fashn.calls == 0 and catalog.requests == []
    assert await tryon_units(fresh, brand) == 0


async def test_consent_to_an_old_version_is_403_consent_required(pg, api, shop, fashn):
    brand, _, auth = await shop()
    brand.consent_version = "2027-01"
    await pg.commit()

    response = await api.post(f"{B2B}/tryon", headers=auth, **form())

    assert_envelope(response, 403, "consent_required")
    assert fashn.calls == 0


async def test_consent_of_another_session_does_not_count(pg, api, shop, make_session):
    brand, _, _ = await shop()
    other = await make_session(brand)
    response = await api.post(
        f"{B2B}/tryon", headers=bearer(other.response.session_token), **form()
    )
    assert_envelope(response, 403, "consent_required")


async def test_feature_off_is_403_feature_disabled(pg, api, shop, fashn):
    _, _, auth = await shop(enabled_features={"complete_look": True, "tryon": False})
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 403, "feature_disabled")
    assert fashn.calls == 0


async def test_refusals_happen_before_the_body_is_read(pg, api, shop, monkeypatch):
    """No consent: refused before the photo is read (the reader is never
    called)."""
    from app.api.routes import b2b_widget

    called: List[bool] = []

    async def spy(*args, **kwargs):
        called.append(True)
        raise AssertionError("body read")

    monkeypatch.setattr(b2b_widget, "_read_image_form", spy)
    _, _, auth = await shop(consented=False)
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 403, "consent_required")
    assert called == []


# --- GET /product (direct try-on from a product page) -----------------------------


async def test_product_returns_the_catalog_card_with_tryon_available(pg, api, shop):
    _, _, auth = await shop()
    response = await api.get(f"{B2B}/product", headers=auth, params={"sku": "TOP-1"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"sku", "name", "url", "image_url", "price", "currency", "tryon_available"}
    assert body["sku"] == "TOP-1"
    assert body["image_url"] == f"https://{IMG_HOST}/i/TOP-1.jpg"
    assert body["tryon_available"] is True


async def test_product_without_a_tryon_category_is_not_tryable(pg, api, shop):
    _, _, auth = await shop()
    response = await api.get(f"{B2B}/product", headers=auth, params={"sku": "BAG-1"})
    assert response.status_code == 200, response.text
    assert response.json()["tryon_available"] is False


async def test_product_with_try_on_off_is_not_tryable(pg, api, shop):
    _, _, auth = await shop(enabled_features={"complete_look": True, "tryon": False})
    response = await api.get(f"{B2B}/product", headers=auth, params={"sku": "TOP-1"})
    assert response.status_code == 200, response.text
    assert response.json()["tryon_available"] is False


@pytest.mark.parametrize("sku", ["NOPE", "OLD-1"])
async def test_product_unknown_or_out_of_stock_is_404(pg, api, shop, sku):
    _, _, auth = await shop()
    response = await api.get(f"{B2B}/product", headers=auth, params={"sku": sku})
    assert_envelope(response, 404, "sku_not_found")


async def test_product_of_another_brand_is_404(pg, api, shop, make_brand, make_product):
    other = await make_brand("other")
    await make_product(other, "THEIRS-1", tryon_category="tops")
    _, _, auth = await shop()
    response = await api.get(f"{B2B}/product", headers=auth, params={"sku": "THEIRS-1"})
    assert_envelope(response, 404, "sku_not_found")


async def test_product_needs_a_session_and_a_sku(pg, api, api_nodb, shop):
    response = await api_nodb.get(f"{B2B}/product", params={"sku": "TOP-1"})
    assert response.status_code == 401
    _, _, auth = await shop()
    response = await api.get(f"{B2B}/product", headers=auth)
    assert response.status_code == 422


@pytest.mark.parametrize("sku", ["NOPE", "OLD-1"])
async def test_unknown_or_out_of_stock_sku_is_404(pg, fresh, api, shop, fashn, sku):
    brand, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=sku))
    assert_envelope(response, 404, "sku_not_found")
    assert fashn.calls == 0
    assert await tryon_units(fresh, brand) == 0


async def test_another_brands_sku_is_404(
    pg, api, shop, make_brand, make_product, fashn
):
    other = await make_brand("other")
    await make_product(
        other,
        "THEIRS-1",
        tryon_category="tops",
        image_url=f"https://{IMG_HOST}/i/x.jpg",
    )
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku="THEIRS-1"))
    assert_envelope(response, 404, "sku_not_found")
    assert fashn.calls == 0


async def test_sku_is_checked_before_the_photo_is_decoded(pg, api, shop, monkeypatch):
    from app.services import b2b_image

    async def boom(*args, **kwargs):
        raise AssertionError("decoded")

    monkeypatch.setattr(b2b_image, "decode_upload", boom)
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku="NOPE"))
    assert_envelope(response, 404, "sku_not_found")


async def test_non_tryable_product_is_409(pg, fresh, api, shop, fashn):
    brand, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku="BAG-1"))
    assert_envelope(response, 409, "not_tryable")
    assert fashn.calls == 0
    assert await tryon_units(fresh, brand) == 0


async def test_brand_hard_cap_is_429_quota_exceeded(pg, fresh, api, shop, fashn):
    brand, _, auth = await shop(allowances={"tryon": {"limit": 1, "hard": True}})

    first = await api.post(f"{B2B}/tryon", headers=auth, **form())
    second = await api.post(f"{B2B}/tryon", headers=auth, **form())

    assert first.status_code == 200, first.text
    error = assert_envelope(second, 429, "quota_exceeded")
    assert error["retry_after"] > 0
    assert fashn.calls == 1
    assert await tryon_units(fresh, brand) == 1


async def test_global_daily_cap_is_429_tryon_capacity_across_brands(
    pg, fresh, api, shop, fashn, b2b_settings, monkeypatch
):
    monkeypatch.setattr(b2b_settings, "B2B_TRYON_DAILY_GLOBAL_CAP", 1)
    _, _, auth_a = await shop("acme")
    brand_b, _, auth_b = await shop("beta")

    first = await api.post(f"{B2B}/tryon", headers=auth_a, **form())
    blocked = await api.post(f"{B2B}/tryon", headers=auth_b, **form())

    assert first.status_code == 200, first.text
    error = assert_envelope(blocked, 429, "tryon_capacity")
    assert 0 < error["retry_after"] <= 86400
    assert blocked.headers["retry-after"] == str(error["retry_after"])
    assert fashn.calls == 1
    assert await tryon_units(fresh, brand_b) == 0


async def test_global_cap_zero_turns_try_on_off(
    pg, api, shop, fashn, b2b_settings, monkeypatch
):
    monkeypatch.setattr(b2b_settings, "B2B_TRYON_DAILY_GLOBAL_CAP", 0)
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 429, "tryon_capacity")
    assert fashn.calls == 0


async def test_caps_are_enforced_atomically_under_concurrency(
    pg, session_factory, make_brand, make_session, b2b_settings, monkeypatch
):
    """20 concurrent reservations, global cap 7, two brands with hard limits
    5 and 100: exactly 7 succeed, brand A never exceeds 5, and every success
    left exactly one unit and one tryon_started event."""
    monkeypatch.setattr(b2b_settings, "B2B_TRYON_DAILY_GLOBAL_CAP", 7)
    brand_a = await make_brand("acme", allowances={"tryon": {"limit": 5, "hard": True}})
    brand_b = await make_brand(
        "beta", allowances={"tryon": {"limit": 100, "hard": True}}
    )
    session_a = (await make_session(brand_a)).session
    session_b = (await make_session(brand_b)).session

    async def attempt(brand, session):
        async with session_factory() as db:
            try:
                await brand_tryon_service.reserve(db, session, brand, "TOP-1")
                return "ok"
            except Exception as exc:  # B2BError
                return getattr(exc, "code", type(exc).__name__)

    jobs = [attempt(brand_a, session_a) for _ in range(10)]
    jobs += [attempt(brand_b, session_b) for _ in range(10)]
    results = await asyncio.gather(*jobs)

    assert results.count("ok") == 7
    assert set(results) <= {"ok", "quota_exceeded", "tryon_capacity"}
    async with session_factory() as db:
        units_a = await tryon_units(db, brand_a)
        units_b = await tryon_units(db, brand_b)
        started = (
            await db.execute(
                text("SELECT count(*) FROM brand_events WHERE type='tryon_started'")
            )
        ).scalar_one()
    assert units_a <= 5
    assert units_a + units_b == 7 == started


# --- Upstream failures ----------------------------------------------------------


async def test_fashn_failure_is_503_and_the_unit_is_not_refunded(
    pg, fresh, api, shop, fashn
):
    fashn.statuses = [{"status": "failed", "error": {"name": "InternalServerError"}}]
    brand, _, auth = await shop()

    response = await api.post(f"{B2B}/tryon", headers=auth, **form())

    assert_envelope(response, 503, "tryon_unavailable")
    assert await tryon_units(fresh, brand) == 1
    assert await event_types(fresh, brand) == ["tryon_started"]


@pytest.mark.parametrize("submit_status", [401, 429, 500])
async def test_fashn_submit_errors_are_503(pg, api, shop, fashn, submit_status):
    fashn.submit_status = submit_status
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 503, "tryon_unavailable")


async def test_fashn_not_configured_is_503(pg, api, shop, fashn):
    fashn.api_key = ""
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 503, "tryon_unavailable")


async def test_fashn_photo_error_is_400_invalid_image(pg, api, shop, fashn):
    fashn.statuses = [{"status": "failed", "error": {"name": "PoseError"}}]
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 400, "invalid_image")


async def test_non_jpeg_fashn_result_is_503(pg, api, shop, fashn):
    fashn.statuses = [{"status": "completed", "output": ["data:image/png;base64,AAAA"]}]
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 503, "tryon_unavailable")


@pytest.mark.parametrize(
    "setup",
    [
        lambda c: setattr(c, "answer", ["10.0.0.7"]),
        lambda c: setattr(c, "answer", ["169.254.169.254"]),
        lambda c: setattr(c, "status", 302),
        lambda c: setattr(c, "status", 404),
        lambda c: setattr(c, "content_type", "text/html"),
        lambda c: setattr(c, "body", b"<html>not an image</html>"),
    ],
)
async def test_catalog_image_failures_are_502_and_cost_nothing(
    pg, fresh, api, shop, catalog, fashn, setup, caplog
):
    setup(catalog)
    brand, _, auth = await shop()

    with caplog.at_level(logging.DEBUG):
        response = await api.post(f"{B2B}/tryon", headers=auth, **form())

    error = assert_envelope(response, 502, "image_fetch_failed")
    assert IMG_HOST not in error["message"] and IMG_HOST not in caplog.text
    assert fashn.calls == 0
    assert await tryon_units(fresh, brand) == 0
    assert await event_types(fresh, brand) == []


async def test_image_host_not_allowlisted_is_502(pg, api, shop, catalog, fashn):
    _, _, auth = await shop(image_hosts=["cdn.other.example"])
    response = await api.post(f"{B2B}/tryon", headers=auth, **form())
    assert_envelope(response, 502, "image_fetch_failed")
    assert catalog.requests == [] and fashn.calls == 0


# --- Success --------------------------------------------------------------------


@pytest.mark.parametrize(
    "sku, category", [("TOP-1", "tops"), ("DRESS-1", "one-pieces")]
)
async def test_success_returns_a_jpeg_data_url(
    pg, fresh, api, shop, catalog, fashn, sku, category
):
    brand, session, auth = await shop()

    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=sku))

    assert response.status_code == 200, response.text
    assert response.json() == {"image": RESULT_URL, "sku": sku}
    inputs = fashn.captured["body"]["inputs"]
    assert inputs["category"] == category
    assert inputs["garment_photo_type"] == "auto"
    # Fitted garments: FASHN removes the shopper's own clothes first.
    assert inputs["segmentation_free"] is False
    assert inputs["model_image"].startswith("data:image/jpeg;base64,")
    assert inputs["garment_image"].startswith("data:image/jpeg;base64,")
    [request] = catalog.requests
    assert request.url.host == PUBLIC_IP
    assert request.headers["host"] == IMG_HOST
    assert request.url.path == f"/i/{sku}.jpg"
    assert await tryon_units(fresh, brand) == 1
    events = [
        e
        for e in await rows(fresh, BrandEvent, brand_id=brand.id)
        if e.type.startswith("tryon_")
    ]
    assert sorted(e.type for e in events) == ["tryon_completed", "tryon_started"]
    for e in events:
        assert e.sku == sku and e.session_id == session.id
        # tryon_started holds only the day's client hash (per-IP daily cap).
        assert set(e.payload or {}) <= {"client"} and e.look_id is None


@pytest.mark.parametrize(
    "sku, segmentation_free",
    [
        ("TOP-1", False),  # fitted top: derived
        ("COAT-1", True),  # outerwear: derived bulky
        ("SHIRT-1", True),  # top with the product override set
    ],
)
async def test_segmentation_free_follows_the_garment(
    pg, api, shop, fashn, sku, segmentation_free
):
    _, _, auth = await shop()

    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=sku))

    assert response.status_code == 200, response.text
    assert fashn.captured["body"]["inputs"]["segmentation_free"] is segmentation_free


async def test_person_photo_is_sent_re_encoded_without_metadata(pg, api, shop, fashn):
    img = Image.new("RGB", (64, 96), (1, 2, 3))
    exif = Image.Exif()
    exif[0x010F] = "ShopperPhone"
    buffer = BytesIO()
    img.save(buffer, "JPEG", exif=exif.tobytes())
    _, _, auth = await shop()

    response = await api.post(
        f"{B2B}/tryon",
        headers=auth,
        files={"person_image": ("me.jpg", buffer.getvalue(), "image/jpeg")},
        data={"sku": "TOP-1"},
    )

    assert response.status_code == 200, response.text
    sent = base64.b64decode(
        fashn.captured["body"]["inputs"]["model_image"].split(",")[1]
    )
    assert b"ShopperPhone" not in sent
    assert sent.startswith(b"\xff\xd8\xff")


# --- Multipart --------------------------------------------------------------------


async def test_missing_sku_is_422(pg, api, shop):
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=None))
    assert_envelope(response, 422, "validation_error")


async def test_photo_under_the_wrong_field_name_is_422(pg, api, shop):
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(field="image"))
    assert_envelope(response, 422, "validation_error")


async def test_missing_photo_is_422(pg, api, shop):
    _, _, auth = await shop()
    response = await api.post(
        f"{B2B}/tryon", headers=auth, files={"x": ("", b"")}, data={"sku": "TOP-1"}
    )
    assert response.status_code == 422


async def test_json_body_is_415(pg, api, shop):
    _, _, auth = await shop()
    response = await api.post(f"{B2B}/tryon", headers=auth, json={"sku": "TOP-1"})
    assert_envelope(response, 415, "unsupported_media_type")


async def test_photo_over_3_mb_is_413(pg, api, shop):
    from app.schemas.b2b import MAX_WIDGET_IMAGE_BYTES

    _, _, auth = await shop()
    big = b"\x89PNG\r\n\x1a\n" + b"\0" * MAX_WIDGET_IMAGE_BYTES
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(image=big))
    assert_envelope(response, 413, "image_too_large")


async def test_undecodable_photo_is_400(pg, api, shop, fashn):
    _, _, auth = await shop()
    response = await api.post(
        f"{B2B}/tryon", headers=auth, **form(image=b"\x89PNG\r\n\x1a\nbroken")
    )
    assert_envelope(response, 400, "invalid_image")
    assert fashn.calls == 0


async def test_tryon_needs_a_session(api_nodb):
    response = await api_nodb.post(f"{B2B}/tryon", **form())
    assert_envelope(response, 401, "session_invalid")


# --- Nothing persisted --------------------------------------------------------------


async def test_photo_and_result_are_never_persisted(
    pg, fresh, api, shop, fashn, monkeypatch, tmp_path, caplog
):
    """(a) no file opened for writing and nothing spooled to a temp file,
    (b) no row of any table holds image bytes, base64 or a data: URL,
    (c) logs hold no base64 run, data: URL or filename."""
    import starlette.formparsers

    temp_dir = tmp_path / "tmp"
    temp_dir.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(temp_dir))
    spooled: List[Any] = []
    real_spool = starlette.formparsers.SpooledTemporaryFile
    monkeypatch.setattr(
        starlette.formparsers,
        "SpooledTemporaryFile",
        lambda *a, **k: spooled.append(a) or real_spool(*a, **k),
    )
    brand, _, auth = await shop()
    big = png(size=(900, 800), noise=True)  # > 1 MB: Starlette would spool it
    assert len(big) > 1024 * 1024

    writes: List[str] = []
    real_open, real_os_open = builtins.open, os.open

    def open_spy(file, mode="r", *args, **kwargs):
        if any(flag in mode for flag in ("w", "a", "x", "+")):
            writes.append(str(file))
        return real_open(file, mode, *args, **kwargs)

    def os_open_spy(path, flags, *args, **kwargs):
        if flags & WRITE_FLAGS:
            writes.append(str(path))
        return real_os_open(path, flags, *args, **kwargs)

    monkeypatch.setattr(builtins, "open", open_spy)
    monkeypatch.setattr(os, "open", os_open_spy)
    with caplog.at_level(logging.DEBUG):
        response = await api.post(
            f"{B2B}/tryon",
            headers=auth,
            files={"person_image": ("private-selfie-4711.png", big, "image/png")},
            data={"sku": "TOP-1"},
        )
    monkeypatch.setattr(builtins, "open", real_open)
    monkeypatch.setattr(os, "open", real_os_open)

    assert response.status_code == 200, response.text
    assert writes == []
    assert spooled == []
    assert list(temp_dir.iterdir()) == []

    tables = (
        (
            await fresh.execute(
                text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
            )
        )
        .scalars()
        .all()
    )
    for table in tables:
        dump = (
            await fresh.execute(
                text(
                    f"SELECT coalesce(string_agg(t::text, '\n'), '') FROM \"{table}\" t"
                )
            )
        ).scalar_one()
        assert "data:image" not in dump, table
        assert RESULT_B64 not in dump, table
        assert not BASE64_RUN.search(dump), table
        assert "\\x89504e47" not in dump and "\\xffd8ff" not in dump, table

    assert "data:image" not in caplog.text
    assert RESULT_B64 not in caplog.text
    assert not BASE64_RUN.search(caplog.text)
    assert "private-selfie-4711" not in caplog.text


# --- P3-04: the FASHN fake is as strict as the real API ----------------------------


def _valid_fashn_body() -> Dict[str, Any]:
    return {
        "model_name": "tryon-v1.6",
        "inputs": {
            "model_image": "data:image/jpeg;base64,AAAA",
            "garment_image": "data:image/jpeg;base64,BBBB",
            "category": "tops",
            "garment_photo_type": "auto",
            "mode": "balanced",
            "moderation_level": "conservative",
            "output_format": "jpeg",
            "return_base64": True,
            "num_samples": 1,
        },
    }


@pytest.mark.parametrize(
    "mutate, problem",
    [
        (lambda b: b["inputs"].update(temperature=0.2), "unknown inputs"),
        (lambda b: b["inputs"].update(category="top"), "inputs.category"),
        (lambda b: b["inputs"].update(garment_photo_type="flat_lay"), "garment_photo_type"),
        (lambda b: b["inputs"].update(num_samples=5), "inputs.num_samples"),
        (lambda b: b["inputs"].update(return_base64="true"), "return_base64 must be bool"),
        (lambda b: b["inputs"].pop("garment_image"), "missing inputs"),
        (lambda b: b["inputs"].update(model_image="QUJD"), "URL or a data: URI"),
        (lambda b: b.update(model_name="tryon-v1.5"), "model_name"),
        (lambda b: b.update(user_id="shopper-1"), "unknown top-level keys"),
    ],
)
async def test_fashn_fake_rejects_a_request_the_real_api_would_refuse(mutate, problem):
    from tests.fakes.fashn_fake import FashnContractError

    body = _valid_fashn_body()
    mutate(body)
    transport = fashn_transport([{"status": "completed", "output": [RESULT_B64]}])
    async with httpx.AsyncClient(
        transport=transport,
        base_url="https://api.fashn.ai/v1",
        headers={"Authorization": "Bearer k"},
    ) as client:
        with pytest.raises(FashnContractError, match=problem):
            await client.post("/run", json=body)
    assert transport.violations


async def test_fashn_fake_accepts_the_documented_request_and_needs_a_key():
    from tests.fakes.fashn_fake import FashnContractError

    transport = fashn_transport([{"status": "completed", "output": [RESULT_B64]}])
    async with httpx.AsyncClient(
        transport=transport, base_url="https://api.fashn.ai/v1"
    ) as client:
        with pytest.raises(FashnContractError, match="Authorization"):
            await client.post("/run", json=_valid_fashn_body())
        ok = await client.post(
            "/run", json=_valid_fashn_body(), headers={"Authorization": "Bearer k"}
        )
    assert ok.status_code == 200


# --- P3-04: the demo catalog end to end over HTTP -----------------------------------

DEMO_HOST = "cdn.test"
# tryon_category the import derives for each demo category (plan 3.7a).
DEMO_TRYON = {
    "top": "tops",
    "knitwear": "tops",
    "outerwear": "tops",
    "bottom": "bottoms",
    "dress": "one-pieces",
    "jumpsuit": "one-pieces",
}


@pytest.fixture
def claude(monkeypatch):
    from tests.b2b.scripted_claude import ScriptedClaude

    return ScriptedClaude().install(monkeypatch)


@pytest.fixture
def demo_tryon_shop(pg, make_brand, make_session, catalog, fashn):
    """``brand, auth = await demo_tryon_shop(tryon=True)``: the neutral demo
    catalog (seed_data/b2b) imported with https://cdn.test/demo/ images, the
    catalog stub serving JPEGs for that host, and a fresh widget session
    without consent."""
    from app.services import catalog_service
    from tests.b2b.test_recognize_match import _demo_rows

    async def factory(slug: str = "demo-brand", tryon: bool = True, **fields: Any):
        values: Dict[str, Any] = dict(
            enabled_features={"complete_look": True, "tryon": tryon},
            image_hosts=[DEMO_HOST],
            consent_version=CONSENT,
            allowances={"tryon": {"limit": 100, "hard": True}},
        )
        values.update(fields)
        brand = await make_brand(slug, **values)
        sync = await catalog_service.import_products(
            pg, brand, _demo_rows(f"https://{DEMO_HOST}/demo/"), "json", with_tags=True
        )
        assert sync.status == "succeeded", sync
        created = await make_session(brand)
        return brand, bearer(created.response.session_token)

    return factory


async def _looks(api, auth, claude) -> Dict[str, Dict[str, Any]]:
    """Scan several demo-like items and collect every product card /match
    showed, by SKU (cards for the same SKU must agree)."""
    from tests.b2b.scripted_claude import garment_item
    from tests.b2b.test_recognize_match import photo

    scans = [
        garment_item(
            label="beige pleated skirt",
            category="bottom",
            sub_type="midi_skirt",
            main_colour="beige",
            colour_families=["beige"],
            formality=3,
            seasons=["all"],
            audience="women",
        ),
        garment_item(label="black evening dress", formality=4),
        garment_item(
            label="gold clutch",
            category="bag",
            sub_type="clutch",
            main_colour="gold",
            colour_families=["gold"],
            formality=4,
        ),
    ]
    cards: Dict[str, Dict[str, Any]] = {}
    for item in scans:
        claude.garments = [item]
        recognized = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
        assert recognized.status_code == 200, recognized.text
        matched = await api.post(
            f"{B2B}/match",
            json={
                "recognition_token": recognized.json()["recognition_token"],
                "item_id": "i1",
            },
            headers=auth,
        )
        assert matched.status_code == 200, matched.text
        for card in matched.json()["products"]:
            if card["sku"] in cards:
                assert cards[card["sku"]]["tryon_available"] == card["tryon_available"]
            cards[card["sku"]] = card
    return cards


async def test_demo_catalog_session_recognize_match_consent_tryon_over_http(
    pg, fresh, api, demo_tryon_shop, claude, catalog, fashn
):
    """Session -> /config -> /recognize -> /match -> /tryon (403 until
    consent) -> /tryon-consent -> /tryon for EVERY card /match showed: a card
    with tryon_available true must try on (200, never 409 not_tryable), a card
    with false must be 409 not_tryable and cost nothing."""
    from app.models.brand_product import BrandProduct

    brand, auth = await demo_tryon_shop()

    config = await api.get(f"{B2B}/config", headers=auth)
    assert config.status_code == 200, config.text
    assert config.json()["features"]["tryon"] is True
    consent_version = config.json()["consent_version"]
    assert consent_version == CONSENT

    cards = await _looks(api, auth, claude)
    products = {p.sku: p for p in await rows(fresh, BrandProduct, brand_id=brand.id)}
    for sku, card in cards.items():
        expected = DEMO_TRYON.get(products[sku].category)
        assert products[sku].tryon_category == expected, sku
        assert card["tryon_available"] is (expected is not None), (sku, card)
    tryable = sorted(s for s, c in cards.items() if c["tryon_available"])
    not_tryable = sorted(s for s, c in cards.items() if not c["tryon_available"])
    assert tryable and not_tryable, cards  # the looks exercise both kinds

    before = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=tryable[0]))
    assert_envelope(before, 403, "consent_required")
    consented = await api.post(
        f"{B2B}/tryon-consent", json={"consent_version": consent_version}, headers=auth
    )
    assert consented.status_code == 200, consented.text

    sent_categories: Dict[str, str] = {}
    for sku in tryable:
        response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=sku))
        assert response.status_code == 200, (sku, response.text)
        assert response.json() == {"image": RESULT_URL, "sku": sku}
        sent_categories[sku] = fashn.captured["body"]["inputs"]["category"]
    for sku in not_tryable:
        response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=sku))
        assert_envelope(response, 409, "not_tryable")

    assert sent_categories == {s: DEMO_TRYON[products[s].category] for s in tryable}
    assert fashn.calls == len(tryable)
    assert {r.headers["host"] for r in catalog.requests} == {DEMO_HOST}
    assert sorted(r.url.path for r in catalog.requests) == sorted(
        urlsplit(products[s].image_url).path for s in tryable
    )
    assert await tryon_units(fresh, brand) == len(tryable)
    events = [
        e
        for e in await rows(fresh, BrandEvent, brand_id=brand.id)
        if e.type.startswith("tryon_")
    ]
    for kind in ("tryon_started", "tryon_completed"):
        assert sorted(e.sku for e in events if e.type == kind) == tryable
    assert all(set(e.payload or {}) <= {"client"} and e.look_id is None for e in events)


async def test_demo_catalog_with_try_on_off_shows_no_tryable_card_and_tryon_is_403(
    pg, fresh, api, demo_tryon_shop, claude, fashn
):
    brand, auth = await demo_tryon_shop(tryon=False)

    config = await api.get(f"{B2B}/config", headers=auth)
    cards = await _looks(api, auth, claude)

    assert config.json()["features"]["tryon"] is False
    assert cards and not any(c["tryon_available"] for c in cards.values())
    from app.models.brand_product import BrandProduct

    products = {p.sku: p for p in await rows(fresh, BrandProduct, brand_id=brand.id)}
    # A card that would be tryable if the brand had try-on on.
    top = next(s for s in cards if products[s].tryon_category is not None)
    response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=top))
    assert_envelope(response, 403, "feature_disabled")
    assert fashn.calls == 0 and await tryon_units(fresh, brand) == 0


async def test_every_in_stock_product_match_could_mark_tryable_is_accepted_by_tryon(
    pg, api, demo_tryon_shop, fashn
):
    """The parity rule for the whole catalog, not just the cards a look
    happened to show: /match marks a product tryable iff tryon_category is set
    (brand try-on on), and /tryon must accept exactly those."""
    from app.models.brand_product import BrandProduct

    brand, auth = await demo_tryon_shop()
    await api.post(f"{B2B}/tryon-consent", json={"consent_version": CONSENT}, headers=auth)
    products = await rows(pg, BrandProduct, brand_id=brand.id)

    for p in products:
        response = await api.post(f"{B2B}/tryon", headers=auth, **form(sku=p.sku))
        if p.tryon_category is not None:
            assert response.status_code == 200, (p.sku, response.text)
        else:
            assert_envelope(response, 409, "not_tryable")


# --- P3-04: nothing persisted or logged on any outcome ------------------------------


def _limiter_dump() -> str:
    from app.core.limiter import limiter

    storage = limiter._storage
    return repr({k: getattr(storage, k, None) for k in ("storage", "expirations", "events")})


@pytest.mark.parametrize(
    "outcome, status",
    [
        ("success", 200),
        ("fashn_failed", 503),
        ("fashn_bad_photo", 400),
        ("fetch_failed", 502),
        ("cancelled", None),
    ],
)
async def test_photo_and_result_never_reach_db_logs_files_or_limiter_storage(
    pg, fresh, api, shop, catalog, fashn, limits_on, monkeypatch, caplog, outcome, status
):
    from app.services import b2b_image

    if outcome == "fashn_failed":
        fashn.statuses = [{"status": "failed", "error": {"name": "InternalServerError"}}]
    elif outcome == "fashn_bad_photo":
        fashn.statuses = [{"status": "failed", "error": {"name": "ContentModerationError"}}]
    elif outcome == "fetch_failed":
        catalog.status = 404
    elif outcome == "cancelled":
        fashn.statuses = [{"status": "processing"}]
    brand, _, auth = await shop()
    upload = png(size=(120, 160), noise=True)
    upload_b64 = base64.b64encode(upload).decode()

    writes: List[str] = []
    real_open = builtins.open

    def open_spy(file, mode="r", *args, **kwargs):
        if any(flag in mode for flag in ("w", "a", "x", "+")):
            writes.append(str(file))
        return real_open(file, mode, *args, **kwargs)

    monkeypatch.setattr(builtins, "open", open_spy)
    with caplog.at_level(logging.DEBUG):
        request = api.post(
            f"{B2B}/tryon",
            headers=auth,
            files={"person_image": ("private-selfie-4711.png", upload, "image/png")},
            data={"sku": "TOP-1"},
        )
        if outcome == "cancelled":
            task = asyncio.ensure_future(request)
            for _ in range(2000):  # until FASHN has the photo and is polling
                if "body" in fashn.captured or task.done():
                    break
                await asyncio.sleep(0.005)
            assert "body" in fashn.captured and not task.done()
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
            response = None
        else:
            response = await request
    monkeypatch.setattr(builtins, "open", real_open)

    if status is not None:
        assert response.status_code == status, response.text
    assert writes == []
    assert not b2b_image._IN_FLIGHT  # the decode guard was released

    secrets = [upload_b64, RESULT_B64, "private-selfie-4711"]
    if "body" in fashn.captured:
        inputs = fashn.captured["body"]["inputs"]
        secrets += [inputs["model_image"].split(",", 1)[1], inputs["garment_image"].split(",", 1)[1]]
    secrets = [s[:64] for s in secrets]  # any 64-char slice is enough to match

    tables = (
        (await fresh.execute(text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")))
        .scalars()
        .all()
    )
    for table in tables:
        dump = (
            await fresh.execute(
                text(f"SELECT coalesce(string_agg(t::text, '\n'), '') FROM \"{table}\" t")
            )
        ).scalar_one()
        assert "data:image" not in dump and not BASE64_RUN.search(dump), table
        assert not any(s in dump for s in secrets), table

    limiter_state = _limiter_dump()
    assert "b2b:" in limiter_state  # the limiter did record this request
    for text_ in (caplog.text, limiter_state):
        assert "data:image" not in text_
        # Raw bytes logged with %s / %r show up as their repr, not base64.
        assert "\\xff\\xd8" not in text_ and "\\x89PNG" not in text_
        assert not BASE64_RUN.search(text_)
        assert not any(s in text_ for s in secrets)

    # A charged attempt stays charged (no refund), a refused fetch costs nothing.
    expected_units = 0 if outcome == "fetch_failed" else 1
    assert await tryon_units(fresh, brand) == expected_units


# --- P3-04: the global cap is one pool shared by every brand ------------------------


async def test_global_cap_is_shared_by_many_brands_under_concurrent_tryons(
    pg, session_factory, shop, catalog, fashn, b2b_settings, monkeypatch
):
    """Four brands, each with plenty of allowance, 5 concurrent full try-ons
    each (fetch + reserve + FASHN), global cap 6: exactly 6 succeed across all
    brands, FASHN runs 6 times, and units == tryon_started == tryon_completed
    == 6 in total."""
    monkeypatch.setattr(b2b_settings, "B2B_TRYON_DAILY_GLOBAL_CAP", 6)
    shops = [
        await shop(slug, allowances={"tryon": {"limit": 100, "hard": True}})
        for slug in ("acme", "beta", "gamma", "delta")
    ]
    photo_jpeg = garment_jpeg()

    async def attempt(brand, session):
        async with session_factory() as db:
            try:
                await brand_tryon_service.tryon(db, session, brand, photo_jpeg, "TOP-1")
                return "ok"
            except Exception as exc:  # B2BError
                return getattr(exc, "code", type(exc).__name__)

    jobs = [attempt(b, s) for b, s, _ in shops for _ in range(5)]
    results = await asyncio.gather(*jobs)

    assert results.count("ok") == 6, results
    assert set(results) == {"ok", "tryon_capacity"}
    assert fashn.calls == 6
    async with session_factory() as db:
        units = [await tryon_units(db, b) for b, _, _ in shops]
        counts = dict(
            (
                await db.execute(
                    text(
                        "SELECT type, count(*) FROM brand_events "
                        "WHERE type LIKE 'tryon_%' GROUP BY type"
                    )
                )
            ).all()
        )
    assert sum(units) == 6
    assert counts == {"tryon_started": 6, "tryon_completed": 6}


async def test_a_brand_refused_by_its_own_allowance_does_not_use_the_global_cap(
    pg, session_factory, make_brand, make_session, b2b_settings, monkeypatch
):
    """Cap 12; brand A (hard limit 2) and brand B (hard limit 100) each try 10
    at once. A's 8 quota refusals must not eat the shared pool, so B gets all
    10 and A exactly 2; nobody sees tryon_capacity."""
    monkeypatch.setattr(b2b_settings, "B2B_TRYON_DAILY_GLOBAL_CAP", 12)
    brand_a = await make_brand("acme", allowances={"tryon": {"limit": 2, "hard": True}})
    brand_b = await make_brand("beta", allowances={"tryon": {"limit": 100, "hard": True}})
    session_a = (await make_session(brand_a)).session
    session_b = (await make_session(brand_b)).session

    async def attempt(brand, session):
        async with session_factory() as db:
            try:
                await brand_tryon_service.reserve(db, session, brand, "TOP-1")
                return (brand.slug, "ok")
            except Exception as exc:  # B2BError
                return (brand.slug, getattr(exc, "code", type(exc).__name__))

    jobs = []
    for _ in range(10):
        jobs += [attempt(brand_a, session_a), attempt(brand_b, session_b)]
    results = await asyncio.gather(*jobs)

    assert results.count(("acme", "ok")) == 2
    assert results.count(("acme", "quota_exceeded")) == 8
    assert results.count(("beta", "ok")) == 10
    async with session_factory() as db:
        assert await tryon_units(db, brand_a) == 2
        assert await tryon_units(db, brand_b) == 10
