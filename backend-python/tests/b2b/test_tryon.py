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
    """Configures the FASHN fake transport and records the submit."""

    def __init__(self) -> None:
        self.statuses: List[dict] = [{"status": "completed", "output": [RESULT_B64]}]
        self.submit_status = 200
        self.captured: Dict[str, Any] = {}
        self.calls = 0
        self.api_key = "fashn-test-key"

    def service(self) -> FashnService:
        self.calls += 1
        return FashnService(
            api_key=self.api_key,
            transport=fashn_transport(
                self.statuses, submit_status=self.submit_status, captured=self.captured
            ),
        )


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
    return fake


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
        assert e.payload is None and e.look_id is None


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
