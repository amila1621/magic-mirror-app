"""
Brand key authentication (B2B Implementation Plan, sections 3.2, 4.1; gate G1-2).

Covers: unknown / wrong-secret / malformed / revoked keys -> 401 invalid_key;
key kind enforcement -> 403 wrong_key_kind; inactive brand -> 403
brand_inactive; the B2B kill switch and secret checks -> 503 b2b_disabled;
constant-time comparison; and that no key or token ever reaches the logs.
"""

import logging
from datetime import datetime, timedelta, timezone

import pytest

from .conftest import B2B, ORIGIN, bearer, brand_key, error_code, rows

pytestmark = pytest.mark.asyncio

SESSION_BODY = {"host_origin": ORIGIN}


def _well_formed_unknown_key(kind_tag: str = "mm_srv_") -> str:
    return f"{kind_tag}zzzzzzzz_" + "A" * 43


# --- 401 invalid_key ----------------------------------------------------------


async def test_unknown_but_well_formed_server_key_is_401_invalid_key(pg, api):
    response = await api.get(
        f"{B2B}/usage", headers=brand_key(_well_formed_unknown_key())
    )

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_unknown_but_well_formed_widget_key_is_401_on_session(pg, api):
    response = await api.post(
        f"{B2B}/session",
        json=SESSION_BODY,
        headers=brand_key(_well_formed_unknown_key("mm_pub_")),
    )

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_known_prefix_with_wrong_secret_is_401(pg, api, make_brand, make_key):
    brand = await make_brand()
    key = await make_key(brand, "server")
    tampered = key.key[:-1] + ("B" if key.key[-1] != "B" else "C")

    response = await api.get(f"{B2B}/usage", headers=brand_key(tampered))

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_key_of_one_kind_with_other_kind_tag_is_401(
    pg, api, make_brand, make_key
):
    """The kind tag is part of the hashed key: relabelling mm_pub_ as mm_srv_
    does not authenticate."""
    brand = await make_brand()
    widget = await make_key(brand, "widget")
    relabelled = "mm_srv_" + widget.key[len("mm_pub_") :]

    response = await api.get(f"{B2B}/usage", headers=brand_key(relabelled))

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


@pytest.mark.parametrize(
    "malformed",
    [
        "",
        "garbage",
        "mm_srv_",
        "mm_srv_short_secret",
        "mm_xxx_abcdefgh_" + "A" * 43,  # unknown tag
        "mm_srv_ABCDEFGH_" + "A" * 43,  # prefix must be [a-z0-9]
        "mm_srv_abcdefgh-" + "A" * 43,  # separator must be _
        "mm_srv_abcdefgh_" + "A" * 42 + "!",  # secret charset
        "mm_srv_abcdefgh_" + "A" * 44,  # too long
        "Bearer mm_srv_abcdefgh_" + "A" * 43,
    ],
    ids=[
        "empty",
        "garbage",
        "tag-only",
        "short",
        "unknown-tag",
        "upper-prefix",
        "bad-separator",
        "bad-secret-char",
        "too-long",
        "scheme-prefixed",
    ],
)
async def test_malformed_key_is_401_without_touching_the_database(api_nodb, malformed):
    """Shape is checked before any query, so this needs no database."""
    headers = brand_key(malformed) if malformed else {}

    response = await api_nodb.get(f"{B2B}/usage", headers=headers)

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_missing_key_on_session_is_401(api_nodb):
    response = await api_nodb.post(f"{B2B}/session", json=SESSION_BODY)

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_revoked_server_key_is_401(pg, api, make_brand, make_key):
    brand = await make_brand()
    key = await make_key(brand, "server", revoked=True)

    response = await api.get(f"{B2B}/usage", headers=brand_key(key.key))

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_revoked_widget_key_cannot_start_a_session(pg, api, make_brand, make_key):
    brand = await make_brand()
    key = await make_key(brand, "widget", revoked=True)

    response = await api.post(
        f"{B2B}/session", json=SESSION_BODY, headers=brand_key(key.key)
    )

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_server_key_in_query_string_is_ignored_on_server_routes(
    pg, api, make_brand, make_key
):
    """Only widget keys may travel in ?key=; a server key there is not read."""
    brand = await make_brand()
    key = await make_key(brand, "server")

    response = await api.get(f"{B2B}/usage", params={"key": key.key})

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


# --- 403 wrong_key_kind / brand_inactive ----------------------------------------


async def test_widget_key_on_server_route_is_403_wrong_key_kind(
    pg, api, make_brand, make_key
):
    brand = await make_brand()
    widget = await make_key(brand, "widget")

    response = await api.get(f"{B2B}/usage", headers=brand_key(widget.key))

    assert response.status_code == 403
    assert error_code(response) == "wrong_key_kind"


async def test_server_key_on_session_is_403_wrong_key_kind(
    pg, api, make_brand, make_key
):
    brand = await make_brand()
    server = await make_key(brand, "server")

    response = await api.post(
        f"{B2B}/session", json=SESSION_BODY, headers=brand_key(server.key)
    )

    assert response.status_code == 403
    assert error_code(response) == "wrong_key_kind"


async def test_server_key_in_query_on_session_is_401_invalid_key(
    pg, api, make_brand, make_key
):
    """A server key in any URL is refused before lookup (review P1-10 L2)."""
    brand = await make_brand()
    server = await make_key(brand, "server")

    response = await api.post(
        f"{B2B}/session", json=SESSION_BODY, params={"key": server.key}
    )

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


async def test_widget_key_in_query_string_is_not_read_on_session(
    pg, api, make_brand, make_key
):
    """/session takes X-Brand-Key only; ?key= is read on /frame-policy alone."""
    brand = await make_brand()
    widget = await make_key(brand, "widget")

    response = await api.post(
        f"{B2B}/session", json=SESSION_BODY, params={"key": widget.key}
    )

    assert response.status_code == 401
    assert error_code(response) == "invalid_key"


@pytest.mark.parametrize("status", ["paused", "offboarded"])
@pytest.mark.parametrize("kind", ["server", "widget"])
async def test_key_of_inactive_brand_is_403_brand_inactive(
    pg, api, make_brand, make_key, status, kind
):
    brand = await make_brand(status=status)
    key = await make_key(brand, kind)

    if kind == "server":
        response = await api.get(f"{B2B}/usage", headers=brand_key(key.key))
    else:
        response = await api.post(
            f"{B2B}/session", json=SESSION_BODY, headers=brand_key(key.key)
        )

    assert response.status_code == 403
    assert error_code(response) == "brand_inactive"


async def test_session_of_brand_paused_after_issue_is_rejected(
    pg, api, make_brand, make_session
):
    brand = await make_brand()
    created = await make_session(brand)
    brand.status = "paused"
    await pg.commit()

    response = await api.get(
        f"{B2B}/config", headers=bearer(created.response.session_token)
    )

    assert response.status_code == 403
    assert error_code(response) == "brand_inactive"


# --- 503 b2b_disabled --------------------------------------------------------

_ROUTES = [
    ("GET", f"{B2B}/usage", {"X-Brand-Key": _well_formed_unknown_key()}, None),
    (
        "POST",
        f"{B2B}/session",
        {"X-Brand-Key": _well_formed_unknown_key("mm_pub_")},
        SESSION_BODY,
    ),
    ("GET", f"{B2B}/config", {"Authorization": "Bearer x.y.z"}, None),
    ("POST", f"{B2B}/events", {"Authorization": "Bearer x.y.z"}, {"type": "x"}),
    ("DELETE", f"{B2B}/session", {"Authorization": "Bearer x.y.z"}, None),
    (
        "GET",
        f"{B2B}/frame-policy?origin={ORIGIN}&key={_well_formed_unknown_key('mm_pub_')}",
        {},
        None,
    ),
]
_ROUTE_IDS = ["usage", "session", "config", "events", "delete-session", "frame"]


@pytest.mark.parametrize("method,path,headers,body", _ROUTES, ids=_ROUTE_IDS)
async def test_every_b2b_route_is_503_when_b2b_is_disabled(
    api_nodb, b2b_settings, monkeypatch, method, path, headers, body
):
    monkeypatch.setattr(b2b_settings, "B2B_ENABLED", False)

    response = await api_nodb.request(method, path, headers=headers, json=body)

    assert response.status_code == 503
    assert error_code(response) == "b2b_disabled"


@pytest.mark.parametrize(
    "session_secret,recognition_secret",
    [
        (None, "r" * 40),
        ("s" * 40, None),
        ("", "r" * 40),
        ("s" * 31, "r" * 40),
        ("s" * 40, "r" * 31),
        ("x" * 40, "x" * 40),
    ],
    ids=[
        "session-missing",
        "recognition-missing",
        "session-empty",
        "session-short",
        "recognition-short",
        "equal",
    ],
)
@pytest.mark.parametrize("method,path,headers,body", _ROUTES[:3], ids=_ROUTE_IDS[:3])
async def test_missing_short_or_equal_secrets_make_b2b_503(
    api_nodb,
    b2b_settings,
    monkeypatch,
    session_secret,
    recognition_secret,
    method,
    path,
    headers,
    body,
):
    monkeypatch.setattr(b2b_settings, "B2B_SESSION_SECRET", session_secret)
    monkeypatch.setattr(b2b_settings, "B2B_RECOGNITION_SECRET", recognition_secret)

    response = await api_nodb.request(method, path, headers=headers, json=body)

    assert response.status_code == 503
    assert error_code(response) == "b2b_disabled"


async def test_consumer_routes_keep_their_error_format_when_b2b_is_disabled(
    api_nodb, b2b_settings, monkeypatch
):
    """The B2B envelope is scoped to /api/v1/b2b/; consumer 404s are unchanged."""
    monkeypatch.setattr(b2b_settings, "B2B_ENABLED", False)

    response = await api_nodb.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    assert "error" not in response.json()


# --- Constant-time compare, last_used_at ---------------------------------------


async def test_key_hash_is_compared_with_hmac_compare_digest_even_for_unknown_prefix(
    pg, make_brand, make_key, monkeypatch
):
    from app.core import b2b_tokens, brand_auth
    from app.core.b2b_errors import B2BError

    calls = []
    real = b2b_tokens.hmac.compare_digest

    def spy(a, b):
        calls.append((len(a), len(b)))
        return real(a, b)

    monkeypatch.setattr(b2b_tokens.hmac, "compare_digest", spy)
    brand = await make_brand()
    key = await make_key(brand, "server")

    await brand_auth.authenticate_brand_key(pg, key.key)
    with pytest.raises(B2BError):
        await brand_auth.authenticate_brand_key(pg, _well_formed_unknown_key())

    assert calls == [(64, 64), (64, 64)]


async def test_successful_auth_sets_last_used_at_at_most_every_five_minutes(
    pg, api, fresh, make_brand, make_key
):
    from app.models.brand_api_key import BrandApiKey

    brand = await make_brand()
    key = await make_key(brand, "server")

    assert (await api.get(f"{B2B}/usage", headers=brand_key(key.key))).status_code == (
        200
    )
    [row] = await rows(fresh, BrandApiKey, key_prefix=key.key_prefix)
    first = row.last_used_at
    assert first is not None

    await api.get(f"{B2B}/usage", headers=brand_key(key.key))
    [row] = await rows(fresh, BrandApiKey, key_prefix=key.key_prefix)
    assert row.last_used_at == first

    stale = datetime.now(timezone.utc) - timedelta(minutes=6)
    row.last_used_at = stale
    await fresh.commit()
    await api.get(f"{B2B}/usage", headers=brand_key(key.key))
    [row] = await rows(fresh, BrandApiKey, key_prefix=key.key_prefix)
    assert row.last_used_at > stale + timedelta(minutes=5)


async def test_failed_auth_does_not_touch_last_used_at(
    pg, api, fresh, make_brand, make_key
):
    from app.models.brand_api_key import BrandApiKey

    brand = await make_brand()
    widget = await make_key(brand, "widget")

    await api.get(f"{B2B}/usage", headers=brand_key(widget.key))  # wrong kind

    [row] = await rows(fresh, BrandApiKey, key_prefix=widget.key_prefix)
    assert row.last_used_at is None


# --- Logs never contain keys or tokens ----------------------------------------


async def test_logs_never_contain_keys_tokens_or_secrets(
    pg, api, admin, make_brand, make_key, caplog
):
    """Runs every Phase 1 route, including failures, with all loggers at DEBUG
    (SQLAlchemy echo included), then searches the captured log text."""
    caplog.set_level(logging.DEBUG)
    # SQLAlchemy pins its "sqlalchemy" logger at WARN; INFO turns echo on
    # (statements and bound parameters).
    caplog.set_level(logging.INFO, logger="sqlalchemy.engine")
    brand = await make_brand("logco", allowed_origins=[ORIGIN])
    other = await make_brand("otherco")
    server = await make_key(brand, "server")
    widget = await make_key(brand, "widget")
    revoked = await make_key(brand, "server", revoked=True)
    other_widget = await make_key(other, "widget")

    created_key = await admin.post("/admin/brands/logco/keys", json={"kind": "server"})
    admin_key = created_key.json()["key"]
    session = await api.post(
        f"{B2B}/session",
        json={**SESSION_BODY, "visitor_id": "visitor-abcdef-123456"},
        headers=brand_key(widget.key),
    )
    token = session.json()["session_token"]
    await api.get(f"{B2B}/config", headers=bearer(token))
    await api.post(
        f"{B2B}/events", json={"type": "widget_opened"}, headers=bearer(token)
    )
    await api.post(
        f"{B2B}/events", json={"type": "session_started"}, headers=bearer(token)
    )
    await api.get(f"{B2B}/usage", headers=brand_key(server.key))
    await api.get(f"{B2B}/usage", headers=brand_key(admin_key))
    await api.get(f"{B2B}/usage", headers=brand_key(revoked.key))
    await api.get(f"{B2B}/usage", headers=brand_key(widget.key))
    await api.post(f"{B2B}/session", json=SESSION_BODY, headers=brand_key(server.key))
    await api.post(
        f"{B2B}/session",
        json={"host_origin": "https://evil.example"},
        headers=brand_key(other_widget.key),
    )
    await api.get(f"{B2B}/frame-policy", params={"key": widget.key, "origin": ORIGIN})
    await api.get(
        f"{B2B}/frame-policy",
        params={"key": widget.key, "origin": "https://evil.example"},
    )
    await api.get(f"{B2B}/config", headers=bearer(token + "x"))
    await admin.delete(f"/admin/brands/logco/keys/{server.key_prefix}")
    await api.delete(f"{B2B}/session", headers=bearer(token))

    log_text = caplog.text + "\n".join(str(r.args) for r in caplog.records if r.args)
    assert any(
        "brand_api_keys" in r.getMessage() for r in caplog.records
    ), "SQL echo was not captured, so this test would prove nothing"
    for secret in (server.key, widget.key, revoked.key, other_widget.key, admin_key):
        assert secret not in log_text
        assert secret.split("_", 3)[-1] not in log_text  # the 43-char secret part
    assert "mm_pub_" not in log_text
    assert "mm_srv_" not in log_text
    assert token not in log_text
    assert token.split(".")[2] not in log_text  # the JWT signature
    assert "visitor-abcdef-123456" not in log_text
    from .conftest import TEST_RECOGNITION_SECRET, TEST_SESSION_SECRET

    assert TEST_SESSION_SECRET not in log_text
    assert TEST_RECOGNITION_SECRET not in log_text


@pytest.mark.parametrize(
    "host, key",
    [
        ("203.0.113.9", "203.0.113.9"),
        ("2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"),
        ("2001:db8:1:2:ffff:ffff:ffff:ffff", "2001:db8:1:2::/64"),
        ("::ffff:203.0.113.9", "203.0.113.9"),
        ("testclient", "testclient"),
    ],
)
def test_client_address_keys_ipv6_on_its_64(host, key):
    from starlette.requests import Request

    from app.core.limiter import b2b_ip_key, client_address

    request = Request({"type": "http", "headers": [], "client": (host, 1234)})
    assert client_address(request) == key
    assert b2b_ip_key(request) == f"b2b:ip:{key}"
