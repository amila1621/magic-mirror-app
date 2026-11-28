"""
Virtual try-on (FASHN) tests: the HTTP client against a mocked FASHN API, and
the /analyze/tryon route with the database and quota router stubbed out.

Run from backend-python/:  pytest tests/test_virtual_tryon.py
"""

import asyncio
import base64
import io
import json
import os
from types import SimpleNamespace

os.environ.setdefault("SECRET_KEY", "test-secret-key-" + "x" * 32)
os.environ.setdefault("CLAUDE_API_KEY", "test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/test")

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app.services import fashn_service  # noqa: E402
from app.services.fashn_service import FashnService, TryOnError  # noqa: E402

RESULT_B64 = base64.b64encode(b"fake-jpeg-result").decode()


def _jpeg(size=(800, 1200), gps=False) -> bytes:
    img = Image.new("RGB", size, (90, 30, 120))
    buf = io.BytesIO()
    if gps:
        exif = Image.Exif()
        exif[0x8825] = {1: "N"}
        img.save(buf, "JPEG", exif=exif.tobytes())
    else:
        img.save(buf, "JPEG")
    return buf.getvalue()


def _fashn_transport(statuses, submit_status=200, captured=None):
    """Mock FASHN: /run returns an id, /status returns the given payloads in order."""
    remaining = list(statuses)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/run":
            if captured is not None:
                captured["headers"] = dict(request.headers)
                captured["body"] = json.loads(request.content)
            if submit_status != 200:
                return httpx.Response(submit_status, json={"error": "UnauthorizedAccess", "message": "Invalid token"})
            return httpx.Response(200, json={"id": "pred-123", "error": None})
        if request.url.path == "/v1/status/pred-123":
            payload = remaining.pop(0) if len(remaining) > 1 else remaining[0]
            return httpx.Response(200, json={"id": "pred-123", **payload})
        return httpx.Response(404)

    return httpx.MockTransport(handler)


@pytest.fixture(autouse=True)
def fast_polling(monkeypatch):
    monkeypatch.setattr(fashn_service, "POLL_INTERVAL_SECONDS", 0.01)


# --- FashnService ------------------------------------------------------------

def test_success_returns_data_uri_and_sends_privacy_safe_request():
    captured = {}
    transport = _fashn_transport(
        [{"status": "processing"}, {"status": "completed", "output": [RESULT_B64], "error": None}],
        captured=captured,
    )
    service = FashnService(api_key="key", transport=transport)

    result = asyncio.run(service.try_on(b"person", b"garment", "tops", "flat-lay"))

    assert result == "data:image/jpeg;base64," + RESULT_B64
    body = captured["body"]
    assert body["model_name"] == "tryon-v1.6"
    inputs = body["inputs"]
    assert inputs["return_base64"] is True
    assert inputs["model_image"].startswith("data:image/jpeg;base64,")
    assert inputs["category"] == "tops" and inputs["garment_photo_type"] == "flat-lay"
    assert inputs["moderation_level"] == "conservative"
    # Only images and options are sent: no user identifiers
    assert set(body) == {"model_name", "inputs"}
    assert not {"user_id", "email", "name"} & set(inputs)
    assert captured["headers"]["authorization"] == "Bearer key"


def test_data_uri_output_is_passed_through():
    transport = _fashn_transport([{"status": "completed", "output": ["data:image/jpeg;base64,abc"]}])
    result = asyncio.run(FashnService(api_key="key", transport=transport).try_on(b"p", b"g"))
    assert result == "data:image/jpeg;base64,abc"


def test_pose_error_maps_to_422():
    transport = _fashn_transport([{"status": "failed", "error": {"name": "PoseError", "message": "no pose"}}])
    with pytest.raises(TryOnError) as exc:
        asyncio.run(FashnService(api_key="key", transport=transport).try_on(b"p", b"g"))
    assert exc.value.http_status == 422 and exc.value.code == "tryon_bad_input"


def test_unknown_failure_maps_to_502():
    transport = _fashn_transport([{"status": "failed", "error": {"name": "InternalError", "message": "x"}}])
    with pytest.raises(TryOnError) as exc:
        asyncio.run(FashnService(api_key="key", transport=transport).try_on(b"p", b"g"))
    assert exc.value.http_status == 502


def test_polling_timeout_maps_to_504():
    transport = _fashn_transport([{"status": "processing"}])
    service = FashnService(api_key="key", timeout_seconds=0.05, transport=transport)
    with pytest.raises(TryOnError) as exc:
        asyncio.run(service.try_on(b"p", b"g"))
    assert exc.value.http_status == 504


def test_rejected_api_key_maps_to_503():
    transport = _fashn_transport([], submit_status=401)
    with pytest.raises(TryOnError) as exc:
        asyncio.run(FashnService(api_key="bad", transport=transport).try_on(b"p", b"g"))
    assert exc.value.http_status == 503 and exc.value.code == "tryon_unavailable"


def test_missing_key_is_unavailable():
    service = FashnService(api_key="")
    assert not service.is_configured
    with pytest.raises(TryOnError) as exc:
        asyncio.run(service.try_on(b"p", b"g"))
    assert exc.value.http_status == 503


# --- /analyze/tryon route -----------------------------------------------------

class FakeQuota:
    remaining_quota = 29


class FakeFeatureRouter:
    def __init__(self, quota_error=None):
        self.quota_error = quota_error
        self.completed_output = None
        self.failed = None

    async def route_request(self, db, routing_request):
        if self.quota_error:
            raise ValueError(self.quota_error)
        return SimpleNamespace(
            usage_record=SimpleNamespace(id=1),
            selected_model=SimpleNamespace(name="FASHN Try-On v1.6"),
            estimated_cost=0.075,
            routing_strategy=SimpleNamespace(value="balanced"),
            routing_reason="test",
            quota=FakeQuota(),
        )

    async def mark_usage_started(self, db, usage_id):
        pass

    async def mark_usage_completed(self, db, usage_id, output_data, processing_time_ms):
        self.completed_output = output_data

    async def mark_usage_failed(self, db, usage_id, error):
        self.failed = error


def _client(monkeypatch, user, router=None, configured=True, tryon_result=None, tryon_error=None,
            calls=None):
    from app.api.dependencies.auth import get_current_user
    from app.api.routes import analyze
    from app.core.database import get_db
    from app.core.limiter import limiter

    router = router or FakeFeatureRouter()
    monkeypatch.setattr(analyze, "feature_router", router)
    monkeypatch.setattr(FashnService, "is_configured", property(lambda self: configured))

    async def fake_virtual_tryon(self, person, garment, category="auto", garment_photo_type="auto",
                                 segmentation_free=False):
        if calls is not None:
            calls.append({"category": category, "segmentation_free": segmentation_free})
        # Inputs must arrive already resized and without EXIF
        for data in (person, garment):
            img = Image.open(io.BytesIO(data))
            assert max(img.size) <= 1200 and len(img.getexif()) == 0
        if tryon_error:
            raise tryon_error
        return tryon_result or {"result_image": "data:image/jpeg;base64," + RESULT_B64,
                                "provider": "fashn", "model": "tryon-v1.6", "category": category}

    monkeypatch.setattr(analyze.AIAnalysisService, "virtual_tryon", fake_virtual_tryon)

    app = FastAPI()
    app.state.limiter = limiter
    limiter.enabled = False
    app.include_router(analyze.router, prefix="/api/v1/analyze")
    app.dependency_overrides[get_current_user] = lambda: user

    async def fake_db():
        yield None
    app.dependency_overrides[get_db] = fake_db
    return TestClient(app), router


def _post(client, request_data='{"category": "tops"}'):
    files = {
        "image": ("person.jpg", _jpeg((3000, 4000), gps=True), "image/jpeg"),
        "garment_image": ("garment.jpg", _jpeg(), "image/jpeg"),
    }
    return client.post("/api/v1/analyze/tryon", files=files, data={"request_data": request_data})


PREMIUM_WITH_CONSENT = SimpleNamespace(
    id=7, is_premium=True, privacy_settings={"tryon_consent": {"version": 1, "accepted_at": "2026-10-27T00:00:00Z"}})


def test_route_success_returns_image_and_stores_no_image(monkeypatch):
    client, router = _client(monkeypatch, PREMIUM_WITH_CONSENT)
    response = _post(client)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["results"]["result_image"].startswith("data:image/jpeg;base64,")
    assert data["quota_remaining"] == 29
    # The usage record must hold metadata only, never the generated image
    assert router.completed_output == {"provider": "fashn", "model": "tryon-v1.6", "category": "tops"}
    assert "base64" not in json.dumps(router.completed_output)


def test_route_requires_premium(monkeypatch):
    user = SimpleNamespace(id=1, is_premium=False, privacy_settings=PREMIUM_WITH_CONSENT.privacy_settings)
    client, _ = _client(monkeypatch, user)
    response = _post(client)
    assert response.status_code == 403 and response.json()["detail"]["error"] == "premium_required"


def test_route_requires_consent(monkeypatch):
    user = SimpleNamespace(id=1, is_premium=True, privacy_settings={})
    client, _ = _client(monkeypatch, user)
    response = _post(client)
    assert response.status_code == 403 and response.json()["detail"]["error"] == "consent_required"


def test_route_unavailable_without_key(monkeypatch):
    client, _ = _client(monkeypatch, PREMIUM_WITH_CONSENT, configured=False)
    response = _post(client)
    assert response.status_code == 503 and response.json()["detail"]["error"] == "tryon_unavailable"


def test_route_quota_exceeded(monkeypatch):
    router = FakeFeatureRouter(quota_error="Quota exceeded or feature disabled for virtual_tryon")
    client, _ = _client(monkeypatch, PREMIUM_WITH_CONSENT, router=router)
    response = _post(client)
    assert response.status_code == 429 and response.json()["detail"]["error"] == "quota_exceeded"


def test_route_provider_error_is_mapped_and_refunded(monkeypatch):
    error = TryOnError("tryon_bad_input", 422, "Use a clearer photo")
    client, router = _client(monkeypatch, PREMIUM_WITH_CONSENT, tryon_error=error)
    response = _post(client)
    assert response.status_code == 422
    assert response.json()["detail"] == {"error": "tryon_bad_input", "message": "Use a clearer photo"}
    assert router.failed == "tryon_bad_input"


@pytest.mark.parametrize("request_data, expected", [
    ('{"category": "tops"}', False),  # default: remove the clothes in the photo first
    ('{"category": "tops", "segmentation_free": false}', False),
    ('{"category": "tops", "segmentation_free": true}', True),  # coats and other bulky garments
])
def test_route_passes_segmentation_free(monkeypatch, request_data, expected):
    calls = []
    client, _ = _client(monkeypatch, PREMIUM_WITH_CONSENT, calls=calls)
    response = _post(client, request_data=request_data)
    assert response.status_code == 200, response.text
    assert calls == [{"category": "tops", "segmentation_free": expected}]


def test_service_sends_segmentation_free_to_fashn():
    captured = {}
    transport = _fashn_transport(
        [{"status": "completed", "output": [RESULT_B64], "error": None}], captured=captured
    )
    service = FashnService(api_key="key", transport=transport)

    asyncio.run(service.try_on(b"person", b"garment", "tops", "model", segmentation_free=False))

    assert captured["body"]["inputs"]["segmentation_free"] is False


def test_route_rejects_invalid_category(monkeypatch):
    client, _ = _client(monkeypatch, PREMIUM_WITH_CONSENT)
    response = _post(client, request_data='{"category": "shoes"}')
    assert response.status_code == 400


def test_route_rejects_non_image(monkeypatch):
    client, router = _client(monkeypatch, PREMIUM_WITH_CONSENT)
    files = {
        "image": ("person.jpg", b"not an image", "image/jpeg"),
        "garment_image": ("garment.jpg", _jpeg(), "image/jpeg"),
    }
    response = client.post("/api/v1/analyze/tryon", files=files, data={"request_data": "{}"})
    assert response.status_code == 400
    assert router.failed is not None
