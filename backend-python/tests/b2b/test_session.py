"""
Widget sessions, events and the frame policy (B2B Implementation Plan,
sections 3.4, 3.5, 4.1, 4.2, 6.4; gates G1-4 and G2-5/G2-7 groundwork).
"""

import base64
import json
import time
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from .conftest import (
    B2B,
    ORIGIN,
    TEST_RECOGNITION_SECRET,
    TEST_SESSION_SECRET,
    bearer,
    brand_key,
    error_code,
    rows,
)

pytestmark = pytest.mark.asyncio

LOOK_ID = "0123456789abcdef0123456789abcdef"


async def _started(api, make_brand, make_key, **brand_fields):
    """A brand, its widget key, and a session started over HTTP."""
    brand = await make_brand(**brand_fields)
    widget = await make_key(brand, "widget")
    response = await api.post(
        f"{B2B}/session", json={"host_origin": ORIGIN}, headers=brand_key(widget.key)
    )
    assert response.status_code == 201, response.text
    return brand, widget, response.json()


# --- POST /session ------------------------------------------------------------


async def test_session_is_issued_for_valid_widget_key_and_allowed_origin(
    pg, api, fresh, make_brand, make_key
):
    from app.core.b2b_tokens import decode_session_token, visitor_hash
    from app.models.brand_event import BrandEvent
    from app.models.brand_session import BrandSession

    brand = await make_brand(name="Acme Wear", languages=["en", "fi"])
    widget = await make_key(brand, "widget")
    visitor = "visitor-0123456789abcdef"

    response = await api.post(
        f"{B2B}/session",
        json={"host_origin": ORIGIN, "visitor_id": visitor, "sku": "SKU-1"},
        headers=brand_key(widget.key),
    )

    assert response.status_code == 201
    body = response.json()
    assert set(body) == {"session_token", "expires_in", "session_id", "config"}
    assert body["expires_in"] == 7200
    assert len(body["session_id"]) == 32
    assert body["config"]["brand_name"] == "Acme Wear"
    assert body["config"]["ai_disclosure"] is True
    claims = decode_session_token(body["session_token"])
    assert (claims.session_public_id, claims.brand_id) == (body["session_id"], brand.id)
    assert claims.exp - claims.iat == 7200

    [session] = await rows(fresh, BrandSession, public_id=body["session_id"])
    assert session.brand_id == brand.id
    assert session.host_origin == ORIGIN
    assert session.visitor_hash == visitor_hash(visitor)
    assert visitor not in (session.visitor_hash or "")
    assert (
        timedelta(days=29)
        < session.expires_at - datetime.now(timezone.utc)
        <= timedelta(days=30)
    )
    [started] = await rows(fresh, BrandEvent, session_id=session.id)
    assert (started.type, started.brand_id, started.sku) == (
        "session_started",
        brand.id,
        "SKU-1",
    )


async def test_session_for_origin_outside_allowed_origins_is_403_and_creates_nothing(
    pg, api, fresh, make_brand, make_key
):
    from app.models.brand_event import BrandEvent
    from app.models.brand_session import BrandSession

    brand = await make_brand(allowed_origins=[ORIGIN])
    widget = await make_key(brand, "widget")

    for origin in (
        "https://evil.example",
        "https://shop.example:8443",
        "https://sub.shop.example",
    ):
        response = await api.post(
            f"{B2B}/session",
            json={"host_origin": origin},
            headers=brand_key(widget.key),
        )
        assert response.status_code == 403, origin
        assert error_code(response) == "origin_not_allowed"

    assert await rows(fresh, BrandSession, brand_id=brand.id) == []
    assert await rows(fresh, BrandEvent, brand_id=brand.id) == []


async def test_brand_with_no_allowed_origins_never_issues_a_session(
    pg, api, make_brand, make_key
):
    brand = await make_brand(allowed_origins=[])
    widget = await make_key(brand, "widget")

    response = await api.post(
        f"{B2B}/session", json={"host_origin": ORIGIN}, headers=brand_key(widget.key)
    )

    assert response.status_code == 403
    assert error_code(response) == "origin_not_allowed"


@pytest.mark.parametrize(
    "stored,requested",
    [
        ("https://shop.example", "https://shop.example/"),
        ("https://shop.example", "HTTPS://SHOP.EXAMPLE"),
        ("https://Shop.Example/", "https://shop.example"),
        ("https://shop.example:8443", "https://SHOP.example:8443/"),
    ],
)
async def test_origin_match_ignores_case_and_trailing_slash(
    pg, api, make_brand, make_key, stored, requested
):
    brand = await make_brand(allowed_origins=[stored])
    widget = await make_key(brand, "widget")

    response = await api.post(
        f"{B2B}/session",
        json={"host_origin": requested},
        headers=brand_key(widget.key),
    )

    assert response.status_code == 201, response.text


@pytest.mark.parametrize(
    "origin",
    ["http://shop.example", "https://shop.example/path", "shop.example", "*"],
)
async def test_malformed_host_origin_is_422_validation_error(
    pg, api, make_brand, make_key, origin
):
    brand = await make_brand()
    widget = await make_key(brand, "widget")

    response = await api.post(
        f"{B2B}/session", json={"host_origin": origin}, headers=brand_key(widget.key)
    )

    assert response.status_code == 422
    assert error_code(response) == "validation_error"


async def test_unknown_field_in_session_body_is_422(pg, api, make_brand, make_key):
    brand = await make_brand()
    widget = await make_key(brand, "widget")

    response = await api.post(
        f"{B2B}/session",
        json={"host_origin": ORIGIN, "brand_id": 999},
        headers=brand_key(widget.key),
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    "requested,expected",
    [
        (None, "fi"),
        ("en", "en"),
        ("en-GB", "en"),
        ("fi_FI", "fi"),
        ("ja", "fi"),  # supported by the product, not offered by this brand
        ("xx", "fi"),  # not a supported language at all
    ],
)
async def test_session_language_is_requested_if_offered_else_brand_default(
    pg, api, fresh, make_brand, make_key, requested, expected
):
    from app.core.b2b_tokens import decode_session_token
    from app.models.brand_session import BrandSession

    brand = await make_brand(languages=["fi", "en"], default_language="fi")
    widget = await make_key(brand, "widget")
    body = {"host_origin": ORIGIN}
    if requested:
        body["language"] = requested

    response = await api.post(
        f"{B2B}/session", json=body, headers=brand_key(widget.key)
    )

    assert response.status_code == 201
    data = response.json()
    assert decode_session_token(data["session_token"]).lang == expected
    [session] = await rows(fresh, BrandSession, public_id=data["session_id"])
    assert session.language == expected


async def test_paused_brand_cannot_start_a_session(pg, api, make_brand, make_key):
    brand = await make_brand(status="paused")
    widget = await make_key(brand, "widget")

    response = await api.post(
        f"{B2B}/session", json={"host_origin": ORIGIN}, headers=brand_key(widget.key)
    )

    assert response.status_code == 403
    assert error_code(response) == "brand_inactive"


# --- Session token validation ---------------------------------------------------


async def test_config_returns_the_brand_config_for_a_valid_session(
    pg, api, make_brand, make_key
):
    _, _, started = await _started(
        api,
        make_brand,
        make_key,
        name="Config Co",
        languages=["en", "fr"],
        branding={"primary": "#112233"},
    )

    response = await api.get(f"{B2B}/config", headers=bearer(started["session_token"]))

    assert response.status_code == 200
    config = response.json()
    assert config["brand_name"] == "Config Co"
    assert config["languages"] == ["en", "fr"]
    assert config["branding"]["primary"] == "#112233"
    assert config["features"] == {
        "complete_look": True,
        "style_owned": False,
        "tryon": False,
        "wardrobe_insights": False,
    }
    assert config == started["config"]


async def test_expired_session_token_is_401(pg, api, make_brand, make_session):
    from app.core.b2b_tokens import encode_session_token

    brand = await make_brand()
    created = await make_session(brand)
    token, _ = encode_session_token(
        created.session.public_id, brand.id, "en", now=int(time.time()) - 7201
    )

    response = await api.get(f"{B2B}/config", headers=bearer(token))

    assert response.status_code == 401
    assert error_code(response) == "session_invalid"
    assert response.headers["WWW-Authenticate"] == "Bearer"


async def test_valid_token_for_an_expired_session_row_is_401(
    pg, api, make_brand, make_session
):
    brand = await make_brand()
    created = await make_session(brand)
    created.session.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    await pg.commit()

    response = await api.get(
        f"{B2B}/config", headers=bearer(created.response.session_token)
    )

    assert response.status_code == 401
    assert error_code(response) == "session_invalid"


def _b64(data: dict) -> str:
    raw = json.dumps(data, separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


async def test_tampered_session_tokens_are_401(pg, api, make_brand, make_session):
    brand = await make_brand()
    other = await make_brand("otherco")
    token = (await make_session(brand)).response.session_token
    header, payload, signature = token.split(".")
    claims = jwt.decode(token, options={"verify_signature": False})
    flipped = signature[:-2] + ("AA" if signature[-2:] != "AA" else "BB")

    forged = [
        f"{header}.{payload}.{flipped}",  # bad signature
        f"{header}.{_b64({**claims, 'bid': other.id})}.{signature}",  # payload edit
        f"{_b64({'alg': 'none', 'typ': 'JWT'})}.{payload}.",  # alg=none
        jwt.encode(claims, "w" * 40, algorithm="HS256"),  # wrong secret
        jwt.encode({**claims, "iss": "someone"}, TEST_SESSION_SECRET, "HS256"),
        jwt.encode({**claims, "typ": "b2b_recognition"}, TEST_SESSION_SECRET, "HS256"),
        token[:-1],
        "not-a-jwt",
    ]
    for bad in forged:
        response = await api.get(f"{B2B}/config", headers=bearer(bad))
        assert response.status_code == 401, bad
        assert error_code(response) == "session_invalid"


@pytest.mark.parametrize(
    "header",
    [None, "Bearer", "Bearer ", "Basic abc", "Token abc"],
    ids=["missing", "empty-bearer", "blank", "basic", "token-scheme"],
)
async def test_missing_or_non_bearer_authorization_is_401(api_nodb, header):
    headers = {"Authorization": header} if header is not None else {}

    response = await api_nodb.get(f"{B2B}/config", headers=headers)

    assert response.status_code == 401
    assert error_code(response) == "session_invalid"


async def test_recognition_token_is_not_accepted_as_a_session_token(
    pg, api, make_brand, make_session
):
    from app.core.b2b_tokens import encode_recognition_token

    brand = await make_brand()
    created = await make_session(brand)
    recognition, _ = encode_recognition_token(
        brand.id, created.session.public_id, "en", [{"id": "i1", "cat": "top"}]
    )

    response = await api.get(f"{B2B}/config", headers=bearer(recognition))

    assert response.status_code == 401
    assert error_code(response) == "session_invalid"


def test_session_token_is_not_accepted_as_a_recognition_token(b2b_settings):
    from app.core.b2b_tokens import (
        TokenInvalid,
        decode_recognition_token,
        encode_session_token,
    )

    token, _ = encode_session_token("a" * 32, 1, "en")

    with pytest.raises(TokenInvalid):
        decode_recognition_token(token, brand_id=1, session_public_id="a" * 32)


def test_recognition_claims_signed_with_the_session_secret_are_rejected(b2b_settings):
    """A leaked session secret cannot mint recognition tokens."""
    from app.core.b2b_tokens import TokenInvalid, decode_recognition_token

    now = int(time.time())
    claims = {
        "typ": "b2b_recognition",
        "bid": 1,
        "sid": "a" * 32,
        "jti": "b" * 32,
        "iat": now,
        "exp": now + 600,
        "lang": "en",
        "items": [{"id": "i1"}],
    }
    forged = jwt.encode(claims, TEST_SESSION_SECRET, algorithm="HS256")
    genuine = jwt.encode(claims, TEST_RECOGNITION_SECRET, algorithm="HS256")

    with pytest.raises(TokenInvalid):
        decode_recognition_token(forged, brand_id=1, session_public_id="a" * 32)
    assert decode_recognition_token(genuine, brand_id=1, session_public_id="a" * 32)


def test_recognition_token_for_another_session_or_brand_is_a_mismatch(b2b_settings):
    from app.core.b2b_tokens import (
        TokenMismatch,
        decode_recognition_token,
        encode_recognition_token,
    )

    token, _ = encode_recognition_token(1, "a" * 32, "en", [{"id": "i1"}])

    with pytest.raises(TokenMismatch):
        decode_recognition_token(token, brand_id=2, session_public_id="a" * 32)
    with pytest.raises(TokenMismatch):
        decode_recognition_token(token, brand_id=1, session_public_id="b" * 32)


def test_recognition_token_expiry_has_five_second_leeway(b2b_settings):
    from app.core.b2b_tokens import (
        TokenExpired,
        decode_recognition_token,
        encode_recognition_token,
    )

    now = int(time.time())
    within, _ = encode_recognition_token(1, "s", "en", [{"id": "i1"}], now=now - 602)
    beyond, _ = encode_recognition_token(1, "s", "en", [{"id": "i1"}], now=now - 610)

    assert decode_recognition_token(within, brand_id=1, session_public_id="s")
    with pytest.raises(TokenExpired):
        decode_recognition_token(beyond, brand_id=1, session_public_id="s")


# --- DELETE /session ------------------------------------------------------------


async def test_delete_session_removes_the_row_and_events_keep_null_session_id(
    pg, api, fresh, make_brand, make_key
):
    from app.models.brand_event import BrandEvent
    from app.models.brand_session import BrandSession

    brand, _, started = await _started(api, make_brand, make_key)
    token = started["session_token"]
    assert (
        await api.post(
            f"{B2B}/events", json={"type": "widget_opened"}, headers=bearer(token)
        )
    ).status_code == 204

    response = await api.delete(f"{B2B}/session", headers=bearer(token))

    assert response.status_code == 204
    assert await rows(fresh, BrandSession, public_id=started["session_id"]) == []
    events = await rows(fresh, BrandEvent, brand_id=brand.id)
    assert sorted(e.type for e in events) == ["session_started", "widget_opened"]
    assert all(e.session_id is None for e in events)
    after = await api.get(f"{B2B}/config", headers=bearer(token))
    assert after.status_code == 401
    assert error_code(after) == "session_invalid"
    again = await api.delete(f"{B2B}/session", headers=bearer(token))
    assert again.status_code == 401


# --- POST /events -------------------------------------------------------------


@pytest.mark.parametrize(
    "event",
    [
        {"type": "widget_opened"},
        {"type": "match_clicked", "sku": "SKU-1", "look_id": LOOK_ID},
        {"type": "add_to_cart", "sku": "SKU-1", "look_id": LOOK_ID},
        {"type": "feedback", "value": "up", "look_id": LOOK_ID},
        {"type": "feedback", "value": "down"},
    ],
    ids=["widget_opened", "match_clicked", "add_to_cart", "feedback-up", "feedback-dn"],
)
async def test_valid_client_event_is_204_and_stored_under_the_session(
    pg, api, fresh, make_brand, make_key, event
):
    from app.models.brand_event import BrandEvent
    from app.models.brand_session import BrandSession

    brand, _, started = await _started(api, make_brand, make_key)

    response = await api.post(
        f"{B2B}/events", json=event, headers=bearer(started["session_token"])
    )

    assert response.status_code == 204
    [session] = await rows(fresh, BrandSession, public_id=started["session_id"])
    [stored] = await rows(fresh, BrandEvent, brand_id=brand.id, type=event["type"])
    assert stored.session_id == session.id
    assert stored.sku == event.get("sku")
    assert stored.look_id == event.get("look_id")
    expected_payload = {"value": event["value"]} if "value" in event else None
    assert stored.payload == expected_payload


@pytest.mark.parametrize(
    "server_type",
    [
        "session_started",
        "item_scanned",
        "match_shown",
        "tryon_started",
        "tryon_completed",
        "style_owned_shown",
        "made_up_type",
    ],
)
async def test_server_only_or_unknown_event_type_is_422_invalid_event(
    pg, api, fresh, make_brand, make_key, server_type
):
    from app.models.brand_event import BrandEvent

    brand, _, started = await _started(api, make_brand, make_key)

    response = await api.post(
        f"{B2B}/events",
        json={"type": server_type, "sku": "SKU-1"},
        headers=bearer(started["session_token"]),
    )

    assert response.status_code == 422
    assert error_code(response) == "invalid_event"
    assert [e.type for e in await rows(fresh, BrandEvent, brand_id=brand.id)] == [
        "session_started"
    ]


@pytest.mark.parametrize(
    "raw",
    [
        b"",
        b"not json",
        b"{",
        b"[]",
        b'"widget_opened"',
        b"null",
        b"\xff\xfe",
        b'{"type": "widget_opened", "extra": 1}',
        b'{"type": "feedback"}',
        b'{"type": "feedback", "value": "meh"}',
        b'{"type": "widget_opened", "value": "up"}',
        b'{"type": "match_clicked"}',
        b'{"type": "add_to_cart", "sku": ""}',
        b'{"type": "widget_opened", "look_id": "not-hex"}',
    ],
    ids=[
        "empty",
        "not-json",
        "truncated",
        "array",
        "string",
        "null",
        "binary",
        "extra-field",
        "feedback-no-value",
        "feedback-bad-value",
        "value-on-non-feedback",
        "click-no-sku",
        "cart-empty-sku",
        "bad-look-id",
    ],
)
async def test_malformed_event_body_is_422_invalid_event(
    pg, api, make_brand, make_key, raw
):
    _, _, started = await _started(api, make_brand, make_key)

    response = await api.post(
        f"{B2B}/events",
        content=raw,
        headers={
            **bearer(started["session_token"]),
            "Content-Type": "application/json",
        },
    )

    assert response.status_code == 422
    assert error_code(response) == "invalid_event"


async def test_event_body_over_4_kb_is_422_invalid_event(pg, api, make_brand, make_key):
    _, _, started = await _started(api, make_brand, make_key)
    at_limit = b'{"type":"widget_opened"}'.ljust(4096, b" ")
    over_limit = at_limit + b" "

    ok = await api.post(
        f"{B2B}/events",
        content=at_limit,
        headers={
            **bearer(started["session_token"]),
            "Content-Type": "application/json",
        },
    )
    too_big = await api.post(
        f"{B2B}/events",
        content=over_limit,
        headers={
            **bearer(started["session_token"]),
            "Content-Type": "application/json",
        },
    )

    assert ok.status_code == 204
    assert too_big.status_code == 422
    assert error_code(too_big) == "invalid_event"


async def test_events_need_a_session_token(api_nodb):
    response = await api_nodb.post(f"{B2B}/events", json={"type": "widget_opened"})

    assert response.status_code == 401
    assert error_code(response) == "session_invalid"


# --- GET /frame-policy ----------------------------------------------------------


async def test_frame_policy_for_allowed_origin_lists_exactly_the_allowed_origins(
    pg, api, make_brand, make_key
):
    origins = ["https://shop.example", "https://Www.Shop.Example/", "app://acme"]
    brand = await make_brand(allowed_origins=origins)
    widget = await make_key(brand, "widget")

    response = await api.get(
        f"{B2B}/frame-policy",
        params={"key": widget.key, "origin": "https://www.shop.example"},
    )

    assert response.status_code == 204
    assert response.headers["X-Frame-Ancestors"] == (
        "https://shop.example https://www.shop.example app://acme"
    )
    assert response.content == b""


async def test_frame_policy_accepts_the_widget_key_in_the_header(
    pg, api, make_brand, make_key
):
    brand = await make_brand()
    widget = await make_key(brand, "widget")

    response = await api.get(
        f"{B2B}/frame-policy", params={"origin": ORIGIN}, headers=brand_key(widget.key)
    )

    assert response.status_code == 204
    assert response.headers["X-Frame-Ancestors"] == ORIGIN


async def test_frame_policy_refusals_are_all_403(pg, api, make_brand, make_key):
    brand = await make_brand(allowed_origins=[ORIGIN])
    other = await make_brand("otherco", allowed_origins=["https://other.example"])
    paused = await make_brand("pausedco", status="paused")
    widget = await make_key(brand, "widget")
    other_widget = await make_key(other, "widget")
    revoked = await make_key(brand, "widget", revoked=True)
    server = await make_key(brand, "server")
    paused_widget = await make_key(paused, "widget")

    cases = {
        "origin not allowed": ({"key": widget.key, "origin": "https://evil.example"}),
        "origin missing": ({"key": widget.key}),
        "other brand's origin": (
            {"key": widget.key, "origin": "https://other.example"}
        ),
        "other brand's key": ({"key": other_widget.key, "origin": ORIGIN}),
        "no key": ({"origin": ORIGIN}),
        "malformed key": ({"key": "mm_pub_nope", "origin": ORIGIN}),
        "revoked key": ({"key": revoked.key, "origin": ORIGIN}),
        "server key": ({"key": server.key, "origin": ORIGIN}),
        "paused brand": ({"key": paused_widget.key, "origin": ORIGIN}),
    }
    for name, params in cases.items():
        response = await api.get(f"{B2B}/frame-policy", params=params)
        assert response.status_code == 403, name
        assert "X-Frame-Ancestors" not in response.headers, name
