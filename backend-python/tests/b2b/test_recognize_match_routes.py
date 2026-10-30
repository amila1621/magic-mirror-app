"""Contract tests for POST /recognize and POST /match (B2B Implementation Plan,
section 4.2, with the decisions in 3.7a and the no-score rule in 5.9).

Real Postgres (TEST_DATABASE_URL) and the real app; the AI calls are faked by
monkeypatching ``garment_recognition_service.recognize`` and
``b2b_ai_client.extract_filters`` / ``rank_candidates``.
"""

import os
import re
import tempfile
import time
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

import pytest
from PIL import Image

from app.b2b.look_types import Garment
from app.models.brand_event import BrandEvent
from app.models.brand_usage import BrandUsage
from app.schemas.b2b import (
    MAX_IMAGE_BYTES,
    MAX_RECOGNIZED_ITEMS,
    MAX_WIDGET_IMAGE_BYTES,
)
from app.services import b2b_ai_client, garment_recognition_service
from app.services import brand_styling_service as svc
from app.services.b2b_ai_client import RankedPick, RankResult
from tests.b2b.conftest import B2B, bearer, error_code, rows

pytestmark = pytest.mark.asyncio

WIDGET_ROUTES = "app.api.routes.b2b_widget"
SCORE_LIKE = re.compile(r"score|rating|confidence", re.I)
ENVELOPE_KEYS = {"code", "message", "retry_after"}


# --- Helpers ------------------------------------------------------------------


def garment(**overrides: Any) -> Garment:
    values = dict(
        label="white linen shirt",
        category="top",
        sub_type="shirt",
        main_colour="white",
        colour_families=("white",),
        pattern="solid",
        pattern_scale="none",
        formality=2,
        seasons=("summer",),
    )
    values.update(overrides)
    return Garment(**values)


JEANS = dict(
    label="blue jeans",
    category="bottom",
    sub_type="jeans",
    main_colour="denim",
    colour_families=("denim", "blue"),
)


def image_bytes(fmt: str = "PNG", size=(64, 48), noise: bool = False) -> bytes:
    if noise:  # incompressible: a PNG of this stays large
        img = Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3))
    else:
        img = Image.new("RGB", size, (200, 30, 30))
    buffer = BytesIO()
    img.save(buffer, format=fmt)
    return buffer.getvalue()


def photo(data: Optional[bytes] = None, content_type: str = "image/png"):
    return {"image": ("photo.png", data or image_bytes(), content_type)}


def score_like_keys(value: Any) -> List[str]:
    if isinstance(value, dict):
        found = [k for k in value if SCORE_LIKE.search(k)]
        for v in value.values():
            found.extend(score_like_keys(v))
        return found
    if isinstance(value, list):
        return [k for v in value for k in score_like_keys(v)]
    return []


def assert_envelope(response, status_code: int, code: str) -> Dict[str, Any]:
    assert response.status_code == status_code, response.text
    body = response.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == ENVELOPE_KEYS
    assert body["error"]["code"] == code
    return body["error"]


# --- Fixtures -----------------------------------------------------------------


@pytest.fixture
def limits_on(no_rate_limit):
    no_rate_limit.enabled = True
    no_rate_limit.reset()
    try:
        yield no_rate_limit
    finally:
        no_rate_limit.reset()


@pytest.fixture
def ctx(make_brand, make_session):
    """``brand, session, token = await ctx()``"""

    async def factory(slug: str = "acme", **fields: Any):
        brand = await make_brand(slug, **fields)
        created = await make_session(brand)
        return brand, created.session, created.response.session_token

    return factory


@pytest.fixture
def product(make_product):
    async def factory(brand, sku: str, **fields: Any):
        values = dict(
            category="bottom",
            sub_type="jeans",
            main_colour="navy",
            colour_families=["navy"],
            pattern="solid",
            pattern_scale="none",
            formality=2,
            seasons=["summer"],
            in_stock=True,
            tag_status="tagged",
            price=Decimal("49.00"),
            currency="EUR",
        )
        values.update(fields)
        return await make_product(brand, sku, **values)

    return factory


class FakeAI:
    def __init__(self) -> None:
        self.garments: Sequence[Garment] = [garment()]
        self.recognition_error: Optional[BaseException] = None
        self.recognize_calls = 0
        self.images: List[bytes] = []
        self.excluded: List[Sequence[Garment]] = []

    async def recognize(self, image_jpeg, lang, *, client=None, exclude=()):
        self.recognize_calls += 1
        self.images.append(image_jpeg)
        self.excluded.append(tuple(exclude))
        if self.recognition_error is not None:
            raise self.recognition_error
        return list(self.garments)

    async def extract_filters(self, request_text, lang, *, client=None):
        return None

    async def rank_candidates(self, item, candidates, **kwargs):
        picks = tuple(
            RankedPick(index=i, reason=f"reason {i}")
            for i in range(min(3, len(candidates)))
        )
        return RankResult(look_note="A relaxed summer look.", picks=picks)


@pytest.fixture
def ai(monkeypatch) -> FakeAI:
    fake = FakeAI()
    monkeypatch.setattr(garment_recognition_service, "recognize", fake.recognize)
    monkeypatch.setattr(b2b_ai_client, "extract_filters", fake.extract_filters)
    monkeypatch.setattr(b2b_ai_client, "rank_candidates", fake.rank_candidates)
    return fake


@pytest.fixture
def shop(ctx, product, ai):
    """A brand with four matching bottoms and a session: (brand, session, bearer)."""

    async def factory():
        brand, session, token = await ctx()
        for sku in ("J1", "J2", "J3", "J4"):
            await product(brand, sku)
        return brand, session, bearer(token)

    return factory


# --- Route registration -------------------------------------------------------


@pytest.mark.parametrize(
    "endpoint, ip_limit, session_limit",
    [
        ("recognize", "30 per 1 minute", "6 per 1 minute"),
        ("match", "60 per 1 minute", "12 per 1 minute"),
    ],
)
async def test_ip_limit_is_stacked_on_the_session_limit(
    endpoint, ip_limit, session_limit
):
    import app.api.routes.b2b_widget  # noqa: F401  registers the route limits
    from app.core.limiter import b2b_ip_key, b2b_session_key, limiter

    limits = {
        (lim.key_func, str(lim.limit))
        for lim in limiter._route_limits[f"{WIDGET_ROUTES}.{endpoint}"]
    }

    assert limits == {(b2b_ip_key, ip_limit), (b2b_session_key, session_limit)}


# --- Happy paths --------------------------------------------------------------


async def test_recognize_returns_items_and_token(pg, fresh, api, shop, ai):
    brand, session, auth = await shop()
    ai.garments = [garment(hex="#FAFAFA", bbox=(0.1, 0.1, 0.5, 0.4))]

    response = await api.post(
        f"{B2B}/recognize", files=photo(), data={"language": "en-GB"}, headers=auth
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"recognition_token", "expires_in", "multi_item", "items"}
    assert body["expires_in"] == 600
    assert body["multi_item"] is False
    assert body["items"][0]["item_id"] == "i1"
    assert body["items"][0]["category"] == "top"
    assert body["items"][0]["approx_bbox"] == {"x": 0.1, "y": 0.1, "w": 0.5, "h": 0.4}
    assert score_like_keys(body) == []
    # The AI got the re-encoded JPEG, not the uploaded PNG.
    assert ai.images[0][:2] == b"\xff\xd8"
    events = await rows(fresh, BrandEvent, brand_id=brand.id, type="item_scanned")
    assert len(events) == 1


async def test_json_match_with_the_recognition_token(pg, fresh, api, shop, ai):
    brand, session, auth = await shop()
    recognized = (
        await api.post(f"{B2B}/recognize", files=photo(), headers=auth)
    ).json()

    response = await api.post(
        f"{B2B}/match",
        json={
            "recognition_token": recognized["recognition_token"],
            "item_id": "i1",
            "request_text": "something for the beach",
            "language": "en",
        },
        headers=auth,
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"look_id", "look_note", "item", "products", "empty_reason"}
    assert body["item"] == {"item_id": "i1", "label": "white linen shirt"}
    assert len(body["products"]) == 3
    assert body["empty_reason"] is None
    assert {p["sku"] for p in body["products"]} <= {"J1", "J2", "J3", "J4"}
    assert score_like_keys(body) == []
    shown = await rows(fresh, BrandEvent, brand_id=brand.id, type="match_shown")
    assert len(shown) == 3


async def test_image_match_with_one_item_recognises_and_matches(
    pg, fresh, api, shop, ai
):
    brand, _, auth = await shop()

    response = await api.post(
        f"{B2B}/match",
        files=photo(),
        data={"request_text": "for work", "language": "en"},
        headers=auth,
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["item"]["item_id"] == "i1"
    assert len(body["products"]) == 3
    assert score_like_keys(body) == []
    assert ai.recognize_calls == 1
    scanned = await rows(fresh, BrandEvent, brand_id=brand.id, type="item_scanned")
    assert len(scanned) == 1


async def test_match_without_candidates_returns_empty_reason(pg, api, ctx, ai):
    _, _, token = await ctx()

    response = await api.post(f"{B2B}/match", files=photo(), headers=bearer(token))

    assert response.status_code == 200, response.text
    assert response.json()["products"] == []
    assert response.json()["empty_reason"] == "no_candidates"


async def test_image_match_with_several_items_is_409_with_the_recognize_body(
    pg, api, shop, ai
):
    _, _, auth = await shop()
    ai.garments = [garment(), garment(**JEANS)]

    response = await api.post(f"{B2B}/match", files=photo(), headers=auth)

    assert response.status_code == 409, response.text
    body = response.json()
    assert set(body) == {
        "recognition_token",
        "expires_in",
        "multi_item",
        "items",
        "error",
    }
    assert body["error"] == {
        "code": "multiple_items",
        "message": body["error"]["message"],
        "retry_after": None,
    }
    assert body["multi_item"] is True
    assert [i["item_id"] for i in body["items"]] == ["i1", "i2"]
    assert score_like_keys(body) == []

    # The widget continues with tap-select on the returned token.
    follow_up = await api.post(
        f"{B2B}/match",
        json={"recognition_token": body["recognition_token"], "item_id": "i2"},
        headers=auth,
    )
    assert follow_up.status_code == 200, follow_up.text
    assert follow_up.json()["item"] == {"item_id": "i2", "label": "blue jeans"}


# --- Photo errors ---------------------------------------------------------------


@pytest.mark.parametrize("path", ["/recognize", "/match"])
async def test_photo_over_10_mb_is_413(pg, api, ctx, ai, path):
    _, _, token = await ctx()
    oversized = b"\xff\xd8" + b"\0" * (MAX_IMAGE_BYTES - 1)

    response = await api.post(
        f"{B2B}{path}", files=photo(oversized, "image/jpeg"), headers=bearer(token)
    )

    assert_envelope(response, 413, "image_too_large")
    assert ai.recognize_calls == 0


async def test_streamed_photo_over_10_mb_is_413_without_content_length(
    pg, api, ctx, ai
):
    _, _, token = await ctx()
    boundary = "b2btestboundary"
    head = (
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="image"; filename="p.jpg"\r\n'
        "Content-Type: image/jpeg\r\n\r\n"
    ).encode()
    body = head + b"\0" * (MAX_IMAGE_BYTES + 1) + f"\r\n--{boundary}--\r\n".encode()

    async def chunks():
        for start in range(0, len(body), 256 * 1024):
            yield body[start : start + 256 * 1024]

    response = await api.post(
        f"{B2B}/recognize",
        content=chunks(),
        headers={
            **bearer(token),
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
    )

    assert "content-length" not in {k.lower() for k in response.request.headers}
    assert_envelope(response, 413, "image_too_large")


async def test_declared_content_length_over_the_cap_is_413(pg, api, ctx, ai):
    _, _, token = await ctx()

    response = await api.post(
        f"{B2B}/recognize",
        content=b"x",
        headers={
            **bearer(token),
            "Content-Type": "multipart/form-data; boundary=x",
            "Content-Length": str(MAX_IMAGE_BYTES * 2),
        },
    )

    assert_envelope(response, 413, "image_too_large")


@pytest.mark.parametrize("path", ["/recognize", "/match"])
async def test_disallowed_image_type_is_415(pg, api, ctx, ai, path):
    _, _, token = await ctx()

    response = await api.post(
        f"{B2B}{path}",
        files=photo(image_bytes("GIF"), "image/gif"),
        headers=bearer(token),
    )

    assert_envelope(response, 415, "unsupported_media_type")
    assert ai.recognize_calls == 0


async def test_declared_type_is_not_trusted_the_real_format_must_be_allowed(
    pg, api, ctx, ai
):
    _, _, token = await ctx()

    response = await api.post(
        f"{B2B}/recognize",
        files=photo(image_bytes("GIF"), "image/png"),
        headers=bearer(token),
    )

    assert_envelope(response, 415, "unsupported_media_type")


@pytest.mark.parametrize(
    "path, kwargs",
    [
        ("/recognize", {"json": {"image": "x"}}),
        ("/recognize", {"content": b"x", "headers": {"Content-Type": "text/plain"}}),
        ("/match", {"content": b"x", "headers": {"Content-Type": "text/plain"}}),
        ("/match", {"content": b"x"}),
    ],
)
async def test_wrong_request_content_type_is_415(pg, api, ctx, path, kwargs):
    _, _, token = await ctx()
    headers = {**bearer(token), **kwargs.pop("headers", {})}

    response = await api.post(f"{B2B}{path}", headers=headers, **kwargs)

    assert_envelope(response, 415, "unsupported_media_type")


@pytest.mark.parametrize("path", ["/recognize", "/match"])
async def test_undecodable_photo_is_400(pg, api, ctx, ai, path):
    _, _, token = await ctx()

    response = await api.post(
        f"{B2B}{path}",
        files=photo(b"\xff\xd8\xff\xe0 not really a jpeg", "image/jpeg"),
        headers=bearer(token),
    )

    error = assert_envelope(response, 400, "invalid_image")
    assert "jpeg" not in error["message"].lower()  # no decoder detail
    assert ai.recognize_calls == 0


async def test_truncated_photo_is_400(pg, api, ctx, ai):
    _, _, token = await ctx()
    data = image_bytes("JPEG", size=(400, 300), noise=True)

    response = await api.post(
        f"{B2B}/recognize",
        files=photo(data[: len(data) // 2], "image/jpeg"),
        headers=bearer(token),
    )

    assert_envelope(response, 400, "invalid_image")


# --- Validation errors (422) ----------------------------------------------------


@pytest.mark.parametrize(
    "path, kwargs",
    [
        ("/recognize", {"data": {"language": "en"}, "files": {"other": ("a", b"x")}}),
        ("/recognize", {"files": {**photo(), "extra": ("a", b"x")}}),
        ("/recognize", {"files": photo(), "data": {"language": "!!"}}),
        ("/match", {"files": photo(), "data": {"request_text": "x" * 301}}),
        ("/match", {"files": photo(), "data": {"item_id": "i1"}}),
        ("/match", {"json": {"item_id": "i1"}}),
        ("/match", {"json": {"recognition_token": "t" * 32, "item_id": "i9"}}),
        ("/match", {"json": {"recognition_token": "t" * 32, "item_id": "i1", "x": 1}}),
        ("/match", {"json": "not an object"}),
        ("/match", {"content": b"{", "headers": {"Content-Type": "application/json"}}),
    ],
)
async def test_invalid_requests_are_422_validation_error(
    pg, api, ctx, ai, path, kwargs
):
    _, _, token = await ctx()
    headers = {**bearer(token), **kwargs.pop("headers", {})}

    response = await api.post(f"{B2B}{path}", headers=headers, **kwargs)

    assert_envelope(response, 422, "validation_error")
    assert ai.recognize_calls == 0


async def test_no_garment_is_422(pg, api, ctx, ai):
    _, _, token = await ctx()
    ai.garments = []

    response = await api.post(f"{B2B}/recognize", files=photo(), headers=bearer(token))

    assert_envelope(response, 422, "no_garment")


async def test_recognition_outage_is_503_ai_unavailable(pg, api, ctx, ai):
    _, _, token = await ctx()
    ai.recognition_error = garment_recognition_service.RecognitionUnavailable("down")

    response = await api.post(f"{B2B}/match", files=photo(), headers=bearer(token))

    assert_envelope(response, 503, "ai_unavailable")


# --- Recognition token errors pass through --------------------------------------


async def _match_json(api, auth, token: str, item_id: str = "i1"):
    return await api.post(
        f"{B2B}/match",
        json={"recognition_token": token, "item_id": item_id},
        headers=auth,
    )


async def test_garbage_token_is_401_recognition_invalid(pg, api, shop):
    _, _, auth = await shop()

    response = await _match_json(api, auth, "x" * 40)

    assert_envelope(response, 401, "recognition_invalid")


async def test_expired_token_is_401_recognition_expired(pg, api, shop):
    brand, session, auth = await shop()
    token, _ = svc.encode_token_for(
        brand.id, session.public_id, "en", [garment()], now=int(time.time()) - 3600
    )

    response = await _match_json(api, auth, token)

    assert_envelope(response, 401, "recognition_expired")


async def test_token_of_another_session_is_403_recognition_mismatch(
    pg, api, shop, make_session
):
    brand, _, auth = await shop()
    other = (await make_session(brand)).session
    token, _ = svc.encode_token_for(brand.id, other.public_id, "en", [garment()])

    response = await _match_json(api, auth, token)

    assert_envelope(response, 403, "recognition_mismatch")


async def test_unknown_item_is_404_item_not_found(pg, api, shop):
    brand, session, auth = await shop()
    token, _ = svc.encode_token_for(brand.id, session.public_id, "en", [garment()])

    response = await _match_json(api, auth, token, item_id="i3")

    assert_envelope(response, 404, "item_not_found")


# --- Session auth -----------------------------------------------------------------


@pytest.mark.parametrize("path", ["/recognize", "/match"])
@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer " + "x" * 40}])
async def test_session_is_required(api_nodb, ai, path, headers):
    response = await api_nodb.post(f"{B2B}{path}", files=photo(), headers=headers)

    assert_envelope(response, 401, "session_invalid")
    assert ai.recognize_calls == 0


# --- Rate limits ------------------------------------------------------------------


@pytest.mark.parametrize("path, per_session", [("/recognize", 6), ("/match", 12)])
async def test_session_rate_limit_is_429_envelope_with_retry_after(
    pg, api, ctx, limits_on, path, per_session
):
    _, _, token = await ctx()
    plain = {**bearer(token), "Content-Type": "text/plain"}
    for _ in range(per_session):
        allowed = await api.post(f"{B2B}{path}", content=b"x", headers=plain)
        assert allowed.status_code == 415

    blocked = await api.post(f"{B2B}{path}", content=b"x", headers=plain)

    error = assert_envelope(blocked, 429, "rate_limited")
    assert isinstance(error["retry_after"], int)
    assert 1 <= error["retry_after"] <= 60
    assert blocked.headers["Retry-After"] == str(error["retry_after"])


async def test_match_limit_per_token_is_429_match_limit(pg, api, shop, limits_on):
    brand, session, auth = await shop()
    token, _ = svc.encode_token_for(brand.id, session.public_id, "en", [garment()])
    for _ in range(5):
        assert (await _match_json(api, auth, token)).status_code == 200

    response = await _match_json(api, auth, token)

    error = assert_envelope(response, 429, "match_limit")
    assert error["retry_after"] == 600


# --- The photo never touches the disk ---------------------------------------------


async def test_photo_is_never_written_to_disk(
    pg, api, shop, ai, monkeypatch, tmp_path, caplog
):
    """A >1 MB photo would be spooled to a temp file by Starlette's form parser;
    the routes read multipart in memory instead."""
    import starlette.formparsers

    temp_dir = tmp_path / "tmp"
    temp_dir.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(temp_dir))
    spooled: List[Any] = []
    real_spool = starlette.formparsers.SpooledTemporaryFile

    def spy(*args, **kwargs):
        spooled.append(args)
        return real_spool(*args, **kwargs)

    monkeypatch.setattr(starlette.formparsers, "SpooledTemporaryFile", spy)
    uploads = Path("uploads")
    uploads_before = sorted(uploads.iterdir()) if uploads.exists() else []
    big = image_bytes("PNG", size=(1000, 900), noise=True)
    assert 2 * 1024 * 1024 < len(big) <= MAX_WIDGET_IMAGE_BYTES
    _, _, auth = await shop()

    recognized = await api.post(f"{B2B}/recognize", files=photo(big), headers=auth)
    matched = await api.post(f"{B2B}/match", files=photo(big), headers=auth)

    assert recognized.status_code == 200, recognized.text
    assert matched.status_code == 200, matched.text
    assert spooled == []
    assert list(temp_dir.iterdir()) == []
    uploads_after = sorted(uploads.iterdir()) if uploads.exists() else []
    assert uploads_after == uploads_before
    assert "photo.png" not in caplog.text


# --- Find other items (exclude_token) -----------------------------------------------

DRESS = dict(
    label="red floral dress",
    category="dress",
    sub_type="midi_dress",
    main_colour="red",
    colour_families=("red",),
    pattern="floral",
    pattern_scale="medium",
)


async def _styling_units(db, brand) -> int:
    found = await rows(db, BrandUsage, brand_id=brand.id, feature="styling")
    return sum(r.count for r in found)


async def _retry(api, auth, exclude_token: str, **extra: str):
    return await api.post(
        f"{B2B}/recognize",
        files=photo(),
        data={"exclude_token": exclude_token, **extra},
        headers=auth,
    )


async def test_recognize_returns_at_most_four_items_main_first(pg, api, shop, ai):
    _, _, auth = await shop()
    ai.garments = [garment(label=f"shirt {i}") for i in range(6)]

    response = await api.post(f"{B2B}/recognize", files=photo(), headers=auth)

    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert len(items) == MAX_RECOGNIZED_ITEMS == 4
    assert [i["label"] for i in items] == [f"shirt {i}" for i in range(4)]


async def test_exclude_token_finds_other_items_with_a_new_token(
    pg, fresh, api, shop, ai
):
    brand, session, auth = await shop()
    ai.garments = [garment(), garment(**JEANS)]
    first = (await api.post(f"{B2B}/recognize", files=photo(), headers=auth)).json()
    assert ai.excluded == [()]

    ai.garments = [garment(**DRESS)]
    response = await _retry(api, auth, first["recognition_token"])

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"recognition_token", "expires_in", "multi_item", "items"}
    assert body["recognition_token"] != first["recognition_token"]
    assert [i["item_id"] for i in body["items"]] == ["i1"]
    assert body["items"][0]["label"] == "red floral dress"
    assert body["multi_item"] is False
    # Recognition was told what the first scan already found.
    assert [g.label for g in ai.excluded[1]] == ["white linen shirt", "blue jeans"]
    assert [g.category for g in ai.excluded[1]] == ["top", "bottom"]
    # Same photo re-sent; usage and events count it as one more scan.
    assert ai.images[0] == ai.images[1]
    assert await _styling_units(fresh, brand) == 2
    scanned = await rows(fresh, BrandEvent, brand_id=brand.id, type="item_scanned")
    assert len(scanned) == 3

    # The new token works for /match.
    matched = await _match_json(api, auth, body["recognition_token"])
    assert matched.status_code == 200, matched.text
    assert matched.json()["item"] == {"item_id": "i1", "label": "red floral dress"}


async def test_every_retry_counts_one_styling_unit(pg, fresh, api, shop, ai):
    brand, _, auth = await shop()
    token = (await api.post(f"{B2B}/recognize", files=photo(), headers=auth)).json()[
        "recognition_token"
    ]
    for _ in range(2):
        ai.garments = [garment(**JEANS)]
        response = await _retry(api, auth, token)
        assert response.status_code == 200, response.text
        token = response.json()["recognition_token"]

    assert ai.recognize_calls == 3
    assert await _styling_units(fresh, brand) == 3


async def test_exclude_token_with_no_other_items_is_422_no_garment(
    pg, fresh, api, shop, ai
):
    brand, session, auth = await shop()
    token, _ = svc.encode_token_for(brand.id, session.public_id, "en", [garment()])
    ai.garments = []

    response = await _retry(api, auth, token)

    assert_envelope(response, 422, "no_garment")
    assert [g.label for g in ai.excluded[0]] == ["white linen shirt"]


async def test_garbage_exclude_token_is_401_and_not_counted(pg, fresh, api, shop, ai):
    brand, _, auth = await shop()

    response = await _retry(api, auth, "x" * 40)

    assert_envelope(response, 401, "recognition_invalid")
    assert ai.recognize_calls == 0
    assert await _styling_units(fresh, brand) == 0


async def test_expired_exclude_token_is_401_recognition_expired(pg, api, shop, ai):
    brand, session, auth = await shop()
    token, _ = svc.encode_token_for(
        brand.id, session.public_id, "en", [garment()], now=int(time.time()) - 3600
    )

    response = await _retry(api, auth, token)

    assert_envelope(response, 401, "recognition_expired")
    assert ai.recognize_calls == 0


async def test_exclude_token_of_another_session_is_403_recognition_mismatch(
    pg, api, shop, ai, make_session
):
    brand, _, auth = await shop()
    other = (await make_session(brand)).session
    token, _ = svc.encode_token_for(brand.id, other.public_id, "en", [garment()])

    response = await _retry(api, auth, token)

    assert_envelope(response, 403, "recognition_mismatch")
    assert ai.recognize_calls == 0


async def test_exclude_token_of_another_brand_is_403_recognition_mismatch(
    pg, api, shop, ai, make_brand, make_session
):
    _, _, auth = await shop()
    other_brand = await make_brand("other")
    other = (await make_session(other_brand)).session
    token, _ = svc.encode_token_for(other_brand.id, other.public_id, "en", [garment()])

    response = await _retry(api, auth, token)

    assert_envelope(response, 403, "recognition_mismatch")
    assert ai.recognize_calls == 0


async def test_exclude_token_over_4_kb_is_422(pg, api, shop, ai):
    _, _, auth = await shop()

    response = await _retry(api, auth, "x" * 4097)

    assert_envelope(response, 422, "validation_error")
    assert ai.recognize_calls == 0


async def test_image_match_does_not_take_exclude_token(pg, api, shop, ai):
    brand, session, auth = await shop()
    token, _ = svc.encode_token_for(brand.id, session.public_id, "en", [garment()])

    response = await api.post(
        f"{B2B}/match", files=photo(), data={"exclude_token": token}, headers=auth
    )

    assert_envelope(response, 422, "validation_error")
    assert ai.recognize_calls == 0
