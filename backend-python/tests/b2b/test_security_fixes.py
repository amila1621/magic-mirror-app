"""
Security fixes from review P1-10 (B2B Phase 1).

M1  IP limits stacked on session-keyed limits; per-IP auth-failure budget
    checked before any DB lookup; per-(brand, client IP) daily session cap;
    the brand-wide daily count only logs an alert.
M2  POST /session Origin / Sec-Fetch-Site rules (host_origin stays advisory).
L1  visitor_hash uses a labelled sub-key, not the JWT secret.
L2  ?key= only on /frame-policy; mm_srv_ in any query string is refused.
L3  /frame-policy emits only valid stored origins.
L4  http:// origins refused by admin create/patch in production.
L5  /events body cap enforced before / while reading.
L6  URL fields refuse whitespace, quotes, <>, (), backslash and backtick.
L8  500 internal_error envelope under /api/v1/b2b/ and /admin/.
Info  B2B secrets != SECRET_KEY; reprs hide the full key; PyJWT pin.

Rate-limit tests turn the shared limiter on and reset its storage around the
test (the package conftest turns it off for every other test).
"""

import hashlib
import hmac
import json
import logging
from typing import AsyncIterator

import httpx
import pytest
from pydantic import TypeAdapter, ValidationError
from starlette.requests import Request

from .conftest import (B2B, ORIGIN, TEST_SESSION_SECRET, _client, bearer,
                       brand_key, error_code)

SESSION_BODY = {"host_origin": ORIGIN}
WIDGET_ORIGIN = "https://widget.magicmirror.live"
WIDGET_ROUTES = "app.api.routes.b2b_widget"


def _unknown_key(tag: str) -> str:
    return f"{tag}zzzzzzzz_" + "A" * 43


@pytest.fixture
def limits_on(no_rate_limit):
    """The shared limiter enabled, with empty storage before and after."""
    no_rate_limit.enabled = True
    no_rate_limit.reset()
    try:
        yield no_rate_limit
    finally:
        no_rate_limit.reset()


@pytest.fixture
def production(b2b_settings, monkeypatch):
    monkeypatch.setattr(b2b_settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(b2b_settings, "WIDGET_BASE_URL", WIDGET_ORIGIN)
    return b2b_settings


@pytest.fixture
def development(b2b_settings, monkeypatch):
    monkeypatch.setattr(b2b_settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(b2b_settings, "WIDGET_BASE_URL", WIDGET_ORIGIN)
    return b2b_settings


# --- M1a: IP limits stacked on session-keyed limits ---------------------------


@pytest.mark.parametrize(
    "endpoint, ip_limit, session_limit",
    [
        ("get_config", "120 per 1 minute", "60 per 1 minute"),
        ("create_event", "300 per 1 minute", "120 per 1 minute"),
        ("delete_session", "20 per 1 minute", "5 per 1 minute"),
    ],
)
def test_session_routes_have_an_ip_limit_stacked_on_the_session_limit(
    endpoint, ip_limit, session_limit
):
    import app.api.routes.b2b_widget  # noqa: F401  registers the route limits
    from app.core.limiter import b2b_ip_key, b2b_session_key, limiter

    limits = {
        (lim.key_func, str(lim.limit))
        for lim in limiter._route_limits[f"{WIDGET_ROUTES}.{endpoint}"]
    }

    assert limits == {(b2b_ip_key, ip_limit), (b2b_session_key, session_limit)}


@pytest.mark.asyncio
async def test_minting_sessions_does_not_dodge_the_ip_limit(
    pg, api, make_brand, make_session, limits_on
):
    """DELETE /session: 5/min per session, 20/min per IP. 21 fresh sessions
    from one IP: the 21st delete is refused although its session is unused."""
    brand = await make_brand()
    tokens = [(await make_session(brand)).response.session_token for _ in range(21)]

    statuses = [
        (await api.delete(f"{B2B}/session", headers=bearer(t))).status_code
        for t in tokens
    ]

    assert statuses[:20] == [204] * 20
    assert statuses[20] == 429


# --- M1b: auth-failure budget per IP ------------------------------------------


@pytest.mark.asyncio
async def test_auth_failures_are_counted_and_429_comes_before_any_db_lookup(
    api_nodb, limits_on
):
    """30 rejected tokens, then 429 rate_limited. api_nodb has no database, so
    a key lookup would be a 500: the 429 for a well-formed key proves the
    budget is checked first."""
    from app.core.limiter import B2B_AUTH_FAILURE_LIMIT

    budget = B2B_AUTH_FAILURE_LIMIT.amount
    for _ in range(budget):
        response = await api_nodb.get(f"{B2B}/config", headers=bearer("x" * 40))
        assert response.status_code == 401
        assert error_code(response) == "session_invalid"

    blocked = await api_nodb.get(
        f"{B2B}/usage", headers=brand_key(_unknown_key("mm_srv_"))
    )

    assert blocked.status_code == 429
    assert error_code(blocked) == "rate_limited"
    retry_after = blocked.json()["error"]["retry_after"]
    assert 1 <= retry_after <= 60
    assert blocked.headers["Retry-After"] == str(retry_after)


@pytest.mark.asyncio
async def test_invalid_keys_count_against_the_budget(pg, api, limits_on):
    from app.core.limiter import B2B_AUTH_FAILURE_LIMIT

    for _ in range(B2B_AUTH_FAILURE_LIMIT.amount):
        response = await api.post(
            f"{B2B}/session",
            json=SESSION_BODY,
            headers=brand_key(_unknown_key("mm_pub_")),
        )
        assert error_code(response) == "invalid_key"

    response = await api.post(
        f"{B2B}/session", json=SESSION_BODY, headers=brand_key(_unknown_key("mm_pub_"))
    )

    assert response.status_code == 429
    assert error_code(response) == "rate_limited"


@pytest.mark.asyncio
async def test_successful_auth_is_not_counted(
    pg, api, make_brand, make_session, limits_on
):
    from app.core.limiter import B2B_AUTH_FAILURE_LIMIT

    brand = await make_brand()
    token = (await make_session(brand)).response.session_token
    for _ in range(B2B_AUTH_FAILURE_LIMIT.amount + 5):
        response = await api.get(f"{B2B}/config", headers=bearer(token))
        assert response.status_code == 200


@pytest.mark.asyncio
async def test_auth_failure_budget_is_skipped_when_the_limiter_is_off(api_nodb):
    for _ in range(40):
        response = await api_nodb.get(f"{B2B}/config", headers=bearer("x" * 40))
        assert response.status_code == 401


# --- M1c: brand-wide daily alert, per-(brand, IP) daily cap -------------------
# The brand-wide daily count only logs a warning: the widget key is public, so a
# hard brand-wide cap would let a few IPs lock real shoppers out. The hard cap
# is per (brand, client IP), kept in the shared limiter storage.

SESSION_SERVICE = "app.services.b2b_session_service"


@pytest.fixture
def fresh_alerts(monkeypatch):
    """An empty once-per-day alert memo for the test."""
    from app.services import b2b_session_service

    alerted: set = set()
    monkeypatch.setattr(b2b_session_service, "_alerted_brand_days", alerted)
    return alerted


def _client_at(ip: str) -> httpx.AsyncClient:
    """A client on app.main:app whose requests come from ``ip``. Use inside a
    test that also requests ``api``, so get_db is bound to the test database."""
    from app.main import app

    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=(ip, 40000)),
        base_url="http://localhost",
    )


async def _start(client: httpx.AsyncClient, key: str) -> httpx.Response:
    return await client.post(
        f"{B2B}/session", json=SESSION_BODY, headers=brand_key(key)
    )


@pytest.mark.asyncio
async def test_brand_daily_threshold_only_logs_a_warning_once(
    pg, api, make_brand, make_key, b2b_settings, monkeypatch, caplog, fresh_alerts
):
    monkeypatch.setattr(b2b_settings, "B2B_SESSIONS_PER_BRAND_ALERT_PER_DAY", 2)
    brand = await make_brand("busy")
    key = await make_key(brand, "widget")

    with caplog.at_level(logging.WARNING, logger=SESSION_SERVICE):
        statuses = [(await _start(api, key.key)).status_code for _ in range(5)]

    assert statuses == [201] * 5
    alerts = [
        r
        for r in caplog.records
        if r.name == SESSION_SERVICE and r.levelno == logging.WARNING
    ]
    assert len(alerts) == 1
    message = alerts[0].getMessage()
    assert str(brand.id) in message and " 2 " in message
    assert key.key not in message and key.key[:12] not in message


@pytest.mark.asyncio
async def test_brand_daily_alert_zero_disables_it(
    pg, api, make_brand, make_key, b2b_settings, monkeypatch, caplog, fresh_alerts
):
    monkeypatch.setattr(b2b_settings, "B2B_SESSIONS_PER_BRAND_ALERT_PER_DAY", 0)
    brand = await make_brand()
    key = await make_key(brand, "widget")

    with caplog.at_level(logging.WARNING, logger=SESSION_SERVICE):
        statuses = [(await _start(api, key.key)).status_code for _ in range(3)]

    assert statuses == [201] * 3
    assert not [r for r in caplog.records if r.name == SESSION_SERVICE]


@pytest.mark.asyncio
async def test_daily_session_cap_per_brand_and_ip(
    pg, api, make_brand, make_key, b2b_settings, monkeypatch, limits_on
):
    monkeypatch.setattr(b2b_settings, "B2B_SESSIONS_PER_BRAND_IP_PER_DAY", 2)
    brand = await make_brand("capped")
    other = await make_brand("other", allowed_origins=[ORIGIN])
    key = await make_key(brand, "widget")
    other_key = await make_key(other, "widget")

    async with _client_at("198.51.100.7") as abuser:
        first = await _start(abuser, key.key)
        second = await _start(abuser, key.key)
        # Deleting a session does not give the slot back.
        await abuser.delete(
            f"{B2B}/session", headers=bearer(first.json()["session_token"])
        )
        third = await _start(abuser, key.key)
        same_ip_other_brand = await _start(abuser, other_key.key)
    async with _client_at("203.0.113.9") as shopper:
        other_ip_same_brand = await _start(shopper, key.key)

    assert [first.status_code, second.status_code] == [201, 201]
    assert third.status_code == 429
    assert error_code(third) == "rate_limited"
    assert 1 <= third.json()["error"]["retry_after"] <= 86401
    assert same_ip_other_brand.status_code == 201
    assert other_ip_same_brand.status_code == 201


@pytest.mark.asyncio
async def test_daily_session_cap_per_ip_zero_disables_it(
    pg, api, make_brand, make_key, b2b_settings, monkeypatch, limits_on
):
    monkeypatch.setattr(b2b_settings, "B2B_SESSIONS_PER_BRAND_IP_PER_DAY", 0)
    brand = await make_brand()
    key = await make_key(brand, "widget")

    statuses = [(await _start(api, key.key)).status_code for _ in range(5)]

    assert statuses == [201] * 5


@pytest.mark.asyncio
async def test_daily_session_cap_per_ip_is_skipped_when_the_limiter_is_off(
    pg, api, make_brand, make_key, b2b_settings, monkeypatch
):
    monkeypatch.setattr(b2b_settings, "B2B_SESSIONS_PER_BRAND_IP_PER_DAY", 1)
    brand = await make_brand()
    key = await make_key(brand, "widget")

    statuses = [(await _start(api, key.key)).status_code for _ in range(3)]

    assert statuses == [201] * 3


def test_daily_session_cap_per_ip_fails_open_on_storage_errors(
    limits_on, monkeypatch, caplog
):
    from app.core.limiter import hit_brand_ip_session_budget

    class BrokenStrategy:
        def hit(self, *args, **kwargs):
            raise ConnectionError("redis down")

    monkeypatch.setattr(limits_on, "_limiter", BrokenStrategy())
    with caplog.at_level(logging.WARNING, logger="app.core.limiter"):
        allowed = hit_brand_ip_session_budget(1, "198.51.100.7", 1, "2026-01-01")

    assert allowed is True
    assert "ConnectionError" in caplog.text


# --- M2: Origin / Sec-Fetch-Site on POST /session -----------------------------


@pytest.mark.parametrize(
    "origin, fetch_site, allowed",
    [
        (None, None, True),  # server-side or native WebView
        (None, "same-origin", True),
        (WIDGET_ORIGIN, None, True),
        (WIDGET_ORIGIN + "/", "same-origin", True),
        ("HTTPS://WIDGET.MAGICMIRROR.LIVE", None, True),
        (WIDGET_ORIGIN, "cross-site", True),
        ("https://evil.example", None, False),
        ("https://evil.example", "cross-site", False),
        (ORIGIN, "cross-site", False),  # the brand's own page is not the widget
        ("null", None, False),
        (None, "cross-site", False),
        ("http://localhost:5173", None, False),  # dev origin, production
    ],
)
def test_request_origin_rules_in_production(production, origin, fetch_site, allowed):
    from app.core.b2b_errors import B2BError
    from app.services.b2b_session_service import check_request_origin

    if allowed:
        check_request_origin(origin, fetch_site)
        return
    with pytest.raises(B2BError) as exc:
        check_request_origin(origin, fetch_site)
    assert (exc.value.status_code, exc.value.code) == (403, "origin_not_allowed")


def test_dev_widget_origin_is_allowed_outside_production(development):
    from app.services.b2b_session_service import (check_request_origin,
                                                  widget_request_origins)

    check_request_origin("http://localhost:5173", "same-site")
    assert widget_request_origins() == {WIDGET_ORIGIN, "http://localhost:5173"}


@pytest.mark.asyncio
async def test_session_from_foreign_origin_is_403_before_key_lookup(
    api_nodb, production
):
    """api_nodb: reaching the key lookup would be a 500."""
    response = await api_nodb.post(
        f"{B2B}/session",
        json=SESSION_BODY,
        headers={
            **brand_key(_unknown_key("mm_pub_")),
            "Origin": "https://evil.example",
            "Sec-Fetch-Site": "cross-site",
        },
    )

    assert response.status_code == 403
    assert error_code(response) == "origin_not_allowed"


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Origin": WIDGET_ORIGIN, "Sec-Fetch-Site": "same-origin"},
    ],
    ids=["no-origin", "widget-origin"],
)
@pytest.mark.asyncio
async def test_session_without_origin_or_from_widget_is_created(
    pg, api, make_brand, make_key, production, headers
):
    brand = await make_brand()
    key = await make_key(brand, "widget")

    response = await api.post(
        f"{B2B}/session", json=SESSION_BODY, headers={**brand_key(key.key), **headers}
    )

    assert response.status_code == 201


def test_host_origin_is_documented_as_advisory():
    from app.api.routes import b2b_widget
    from app.services import b2b_session_service

    assert "NOT authorisation" in b2b_session_service.__doc__
    assert "advisory, not authorisation" in b2b_widget.create_session.__doc__
    assert "advisory, not authorisation" in b2b_widget.frame_policy.__doc__


# --- L1: visitor hash sub-key -------------------------------------------------


def test_visitor_hash_uses_a_labelled_sub_key(b2b_settings):
    from app.core.b2b_tokens import visitor_hash

    visitor = "visitor-0123456789abcdef"
    secret = TEST_SESSION_SECRET.encode()
    raw = hmac.new(secret, visitor.encode(), hashlib.sha256).hexdigest()
    sub_key = hmac.new(secret, b"mm-b2b/visitor/v1", hashlib.sha256).digest()
    expected = hmac.new(sub_key, visitor.encode(), hashlib.sha256).hexdigest()

    assert visitor_hash(visitor) == expected
    assert visitor_hash(visitor) != raw


# --- L2: keys in the query string ---------------------------------------------


@pytest.mark.parametrize(
    "method, path, params, headers, status",
    [
        ("GET", "/config", {"key": "mm_srv_x"}, bearer("x" * 40), 401),
        ("POST", "/events", {"k": _unknown_key("mm_srv_")}, bearer("x" * 40), 401),
        (
            "GET",
            "/usage",
            {"key": _unknown_key("mm_srv_")},
            brand_key(_unknown_key("mm_srv_")),
            401,
        ),
        (
            "GET",
            "/frame-policy",
            {"key": _unknown_key("mm_srv_"), "origin": ORIGIN},
            {},
            403,
        ),
        ("POST", "/session", {"key": _unknown_key("mm_srv_")}, {}, 401),
    ],
)
@pytest.mark.asyncio
async def test_server_key_in_query_is_refused_before_lookup(
    api_nodb, method, path, params, headers, status
):
    """api_nodb: a key lookup would be a 500."""
    response = await api_nodb.request(
        method,
        f"{B2B}{path}",
        params=params,
        headers=headers,
        json=SESSION_BODY if path == "/session" else None,
    )

    assert response.status_code == status
    assert error_code(response) == "invalid_key"


@pytest.mark.asyncio
async def test_widget_key_in_query_is_ignored_on_session(api_nodb):
    """Only X-Brand-Key is read: without it the key is missing (no lookup)."""
    response = await api_nodb.post(
        f"{B2B}/session",
        json=SESSION_BODY,
        params={"key": _unknown_key("mm_pub_")},
    )

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


# --- L3: /frame-policy filters stored origins ---------------------------------


@pytest.mark.asyncio
async def test_frame_policy_emits_only_valid_stored_origins(
    pg, api, make_brand, make_key, caplog
):
    bad = ["https://bad.example; script-src *", "javascript:alert(1)", "*"]
    brand = await make_brand(allowed_origins=[ORIGIN, *bad, "https://b.example/"])
    widget = await make_key(brand, "widget")

    with caplog.at_level(logging.WARNING, logger="app.services.b2b_session_service"):
        response = await api.get(
            f"{B2B}/frame-policy", params={"key": widget.key, "origin": ORIGIN}
        )
        refused = await api.get(
            f"{B2B}/frame-policy", params={"key": widget.key, "origin": "*"}
        )

    assert response.status_code == 204
    assert response.headers["X-Frame-Ancestors"] == f"{ORIGIN} https://b.example"
    assert refused.status_code == 403
    warnings = [r.getMessage() for r in caplog.records]
    assert any(f"Brand {brand.id} has 3 invalid" in m for m in warnings)
    assert not any("bad.example" in m or "javascript" in m for m in warnings)


def test_is_valid_origin():
    from app.schemas.b2b import is_valid_origin

    assert is_valid_origin("https://shop.example:8443")
    assert is_valid_origin("app://brand-app")
    assert not is_valid_origin("https://shop.example/path")
    assert not is_valid_origin("https://shop.example\n")
    assert not is_valid_origin("https://a.example https://b.example")
    assert not is_valid_origin(None)


# --- L4: http origins in production -------------------------------------------


@pytest.mark.asyncio
async def test_admin_refuses_http_origins_in_production(admin, production):
    created = await admin.post(
        "/admin/brands",
        json={
            "slug": "devshop",
            "name": "Dev",
            "allowed_origins": ["http://localhost:5173"],
        },
    )
    ok = await admin.post(
        "/admin/brands",
        json={"slug": "prodshop", "name": "Prod", "allowed_origins": [ORIGIN]},
    )
    patched = await admin.patch(
        "/admin/brands/prodshop", json={"allowed_origins": ["http://127.0.0.1:3000"]}
    )

    assert created.status_code == 422
    assert error_code(created) == "validation_error"
    assert ok.status_code == 201
    assert patched.status_code == 422
    assert error_code(patched) == "validation_error"


@pytest.mark.asyncio
async def test_admin_allows_http_localhost_outside_production(admin, development):
    created = await admin.post(
        "/admin/brands",
        json={
            "slug": "devshop",
            "name": "Dev",
            "allowed_origins": ["http://localhost:5173"],
        },
    )

    assert created.status_code == 201


# --- L5: /events body cap -----------------------------------------------------


def _request(headers, chunks, read_log):
    async def receive():
        if not chunks:
            return {"type": "http.request", "body": b"", "more_body": False}
        chunk = chunks.pop(0)
        read_log.append(len(chunk))
        return {"type": "http.request", "body": chunk, "more_body": bool(chunks)}

    scope = {
        "type": "http",
        "method": "POST",
        "path": f"{B2B}/events",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "query_string": b"",
    }
    return Request(scope, receive)


@pytest.mark.parametrize("length", ["4097", "1000000", "-1", "abc"])
@pytest.mark.asyncio
async def test_event_content_length_is_checked_before_reading(length):
    from app.api.routes.b2b_widget import _read_event_body
    from app.core.b2b_errors import B2BError

    read_log = []
    request = _request({"Content-Length": length}, [b"{}"], read_log)

    with pytest.raises(B2BError) as exc:
        await _read_event_body(request)

    assert (exc.value.status_code, exc.value.code) == (422, "invalid_event")
    assert read_log == []


@pytest.mark.asyncio
async def test_event_body_without_length_is_read_only_up_to_the_cap():
    from app.api.routes.b2b_widget import (MAX_EVENT_BODY_BYTES,
                                           _read_event_body)
    from app.core.b2b_errors import B2BError

    read_log = []
    chunks = [b"x" * 1024 for _ in range(100)]
    request = _request({}, chunks, read_log)

    with pytest.raises(B2BError) as exc:
        await _read_event_body(request)

    assert exc.value.code == "invalid_event"
    assert sum(read_log) <= MAX_EVENT_BODY_BYTES + 1024
    assert len(chunks) > 90  # the rest was never received


async def _chunks(payload: bytes) -> AsyncIterator[bytes]:
    for i in range(0, len(payload), 512):
        yield payload[i : i + 512]


@pytest.mark.asyncio
async def test_events_over_http_with_and_without_content_length(
    pg, api, make_brand, make_session
):
    brand = await make_brand()
    token = (await make_session(brand)).response.session_token
    event = json.dumps({"type": "widget_opened"}).encode()
    oversized = json.dumps({"type": "widget_opened", "pad": "x" * 5000}).encode()
    headers = {**bearer(token), "Content-Type": "application/json"}

    too_big = await api.post(f"{B2B}/events", content=oversized, headers=headers)
    streamed_big = await api.post(
        f"{B2B}/events", content=_chunks(oversized), headers=headers
    )
    streamed_ok = await api.post(
        f"{B2B}/events", content=_chunks(event), headers=headers
    )

    assert (too_big.status_code, error_code(too_big)) == (422, "invalid_event")
    assert (streamed_big.status_code, error_code(streamed_big)) == (
        422,
        "invalid_event",
    )
    assert streamed_ok.status_code == 204


# --- L6: URL character rules --------------------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        "https://shop.example/a b",
        "https://shop.example/a\tb",
        'https://shop.example/"x',
        "https://shop.example/'x",
        "https://shop.example/<x>",
        "https://shop.example/x)",
        "https://shop.example/(x",
        "https://shop.example/a\\b",
        "https://shop.example/`x`",
        "javascript:alert(1)",
        "ftp://shop.example/x",
    ],
)
def test_url_fields_refuse_unsafe_characters(url):
    from app.schemas.b2b import HttpsUrlStr, HttpUrlStr

    for url_type in (HttpUrlStr, HttpsUrlStr):
        with pytest.raises(ValidationError):
            TypeAdapter(url_type).validate_python(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://shop.example/p/sku-1?x=1&y=%20#frag",
        "https://cdn.example/i/a,b;c=d~e!f*g+h@i$j.jpg",
        "https://user:pw@feed.example:8443/feed.xml",
    ],
)
def test_url_fields_accept_ordinary_urls(url):
    from app.schemas.b2b import HttpsUrlStr, HttpUrlStr

    assert TypeAdapter(HttpUrlStr).validate_python(url) == url
    assert TypeAdapter(HttpsUrlStr).validate_python(url) == url
    assert TypeAdapter(HttpUrlStr).validate_python("http://feed.example/x") is not None


# --- L8: 500 envelope ---------------------------------------------------------


@pytest.mark.asyncio
async def test_unhandled_error_under_b2b_is_a_500_envelope_without_detail(caplog):
    from app.core.brand_auth import get_widget_session
    from app.main import app

    async def explode():
        raise RuntimeError("secret-detail mm_pub_leak")

    app.dependency_overrides[get_widget_session] = explode
    try:
        async with _client(app) as client:
            with caplog.at_level(logging.ERROR, logger="app.core.b2b_errors"):
                response = await client.get(
                    f"{B2B}/config?token=query-secret",
                    headers={"Authorization": "Bearer header-secret"},
                )
    finally:
        app.dependency_overrides.pop(get_widget_session, None)

    assert response.status_code == 500
    assert response.json() == {
        "error": {
            "code": "internal_error",
            "message": "Internal server error",
            "retry_after": None,
        }
    }
    logged = " ".join(r.getMessage() for r in caplog.records)
    assert "RuntimeError" in logged and f"{B2B}/config" in logged
    for secret in ("secret-detail", "query-secret", "header-secret", "mm_pub_leak"):
        assert secret not in logged
        assert secret not in response.text
    assert all(r.exc_info is None for r in caplog.records)


@pytest.mark.asyncio
async def test_unhandled_error_under_admin_is_a_500_envelope():
    from admin_api.auth import ADMIN_SECRET_KEY
    from admin_api.main import app as admin_app
    from app.core.database import get_db

    async def broken_db():
        raise RuntimeError("db down")
        yield  # pragma: no cover

    admin_app.dependency_overrides[get_db] = broken_db
    try:
        async with _client(admin_app, headers={"X-Admin-Key": ADMIN_SECRET_KEY}) as c:
            response = await c.get(
                "/admin/brands", headers={"Origin": "http://localhost:8002"}
            )
    finally:
        admin_app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 500
    assert error_code(response) == "internal_error"
    assert "db down" not in response.text
    # InternalErrorMiddleware sits inside CORSMiddleware, so the 500 keeps CORS.
    assert response.headers["access-control-allow-origin"] == "http://localhost:8002"


@pytest.mark.parametrize("app_path", ["app.main", "admin_api.main"])
def test_internal_error_middleware_sits_inside_cors(app_path):
    """user_middleware is outermost first: CORS must come before the 500 mapper."""
    import importlib

    from fastapi.middleware.cors import CORSMiddleware

    from app.core.b2b_errors import InternalErrorMiddleware

    order = [m.cls for m in importlib.import_module(app_path).app.user_middleware]

    assert order.index(CORSMiddleware) < order.index(InternalErrorMiddleware)


@pytest.mark.asyncio
async def test_internal_error_middleware_leaves_other_paths_alone():
    from app.core.b2b_errors import InternalErrorMiddleware

    async def boom(scope, receive, send):  # raw ASGI app, like the inner router
        raise RuntimeError("boom")

    wrapped = InternalErrorMiddleware(boom, path_prefixes=(f"{B2B}/",))
    transport = httpx.ASGITransport(app=wrapped)
    async with httpx.AsyncClient(transport=transport, base_url="http://t") as client:
        scoped = await client.get(f"{B2B}/x")
        with pytest.raises(RuntimeError):
            await client.get("/api/v1/other")

    assert scoped.status_code == 500
    assert error_code(scoped) == "internal_error"


# --- Info ---------------------------------------------------------------------


@pytest.mark.parametrize("field", ["B2B_SESSION_SECRET", "B2B_RECOGNITION_SECRET"])
def test_b2b_secret_equal_to_secret_key_disables_b2b(b2b_settings, monkeypatch, field):
    from app.core.b2b_tokens import b2b_available, b2b_secrets_ok

    assert b2b_secrets_ok()
    monkeypatch.setattr(b2b_settings, "SECRET_KEY", "k" * 40)
    monkeypatch.setattr(b2b_settings, field, "k" * 40)

    assert not b2b_secrets_ok()
    assert not b2b_available()


@pytest.mark.asyncio
async def test_b2b_secret_equal_to_secret_key_is_503(
    api_nodb, b2b_settings, monkeypatch
):
    monkeypatch.setattr(b2b_settings, "B2B_SESSION_SECRET", b2b_settings.SECRET_KEY)

    response = await api_nodb.get(f"{B2B}/config", headers=bearer("x" * 40))

    assert response.status_code == 503
    assert error_code(response) == "b2b_disabled"


def test_created_key_reprs_hide_the_full_key():
    from app.schemas.b2b import AdminKeyCreated
    from app.services.b2b_brand_service import CreatedKey

    full_key = _unknown_key("mm_pub_")
    response = AdminKeyCreated(key=full_key, key_prefix="zzzzzzzz", kind="widget")
    created = CreatedKey(row=None, response=response)

    assert full_key not in repr(response)
    assert full_key not in str(response)
    assert full_key not in repr(created)
    assert response.key == full_key
    assert response.model_dump()["key"] == full_key


def test_pyjwt_is_at_least_2_10_1():
    import jwt

    version = tuple(int(p) for p in jwt.__version__.split(".")[:3])
    assert version >= (2, 10, 1)
