"""
Brand portal (docs/B2B Implementation Plan.md section 11; tests in 11.8).

Real Postgres via the shared ``pg`` fixture. bcrypt is swapped for a 4-round
context so sign-ins stay fast; the production cost factor is unchanged.
"""

import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, List

import pytest
import pytest_asyncio
from passlib.context import CryptContext
from sqlalchemy import select, update

from .conftest import B2B, ORIGIN, bearer, brand_key, error_code

PORTAL = f"{B2B}/portal"
PASSWORD = "correct horse battery staple"


@pytest.fixture(autouse=True)
def fast_bcrypt(monkeypatch):
    from app.services import b2b_portal_service

    monkeypatch.setattr(
        b2b_portal_service, "pwd_context", CryptContext(schemes=["bcrypt"], bcrypt__rounds=4)
    )
    monkeypatch.setattr(b2b_portal_service, "_dummy_hash", None)


@pytest.fixture
def sent_emails(monkeypatch) -> List[Dict[str, str]]:
    """Capture portal emails instead of sending them; each returns True."""
    from app.services import email_service

    sent: List[Dict[str, str]] = []

    async def invite(email, brand_name, link):
        sent.append({"kind": "invite", "email": email, "link": link})
        return True

    async def reset(email, link):
        sent.append({"kind": "reset", "email": email, "link": link})
        return True

    monkeypatch.setattr(email_service, "send_brand_portal_invite_email", invite)
    monkeypatch.setattr(email_service, "send_brand_portal_reset_email", reset)
    return sent


@pytest.fixture
def make_user(pg):
    """``await make_user(brand, "owner", email=..., status="active")``"""
    from app.models.brand_user import BrandUser
    from app.services import b2b_portal_service

    async def factory(brand, role="owner", *, email=None, status="active", password=PASSWORD):
        user = BrandUser(
            brand_id=brand.id,
            # Lowercased like every real write path (invite_user).
            email=(email or f"{role}@{brand.slug}.example").lower(),
            role=role,
            status=status,
            password_hash=b2b_portal_service.pwd_context.hash(password) if password else None,
        )
        pg.add(user)
        await pg.commit()
        await pg.refresh(user)
        return user

    return factory


async def login(api, email, password=PASSWORD):
    return await api.post(f"{PORTAL}/auth/login", json={"email": email, "password": password})


async def signed_in(api, user) -> Dict[str, str]:
    response = await login(api, user.email)
    assert response.status_code == 200, response.text
    return response.json()


def auth(tokens) -> Dict[str, str]:
    return bearer(tokens["access_token"])


def token_from(link: str) -> str:
    assert "#token=" in link
    return link.split("#token=", 1)[1]


# --- Sign-in ------------------------------------------------------------------


@pytest.mark.asyncio
async def test_login_returns_tokens_and_me_shows_user_and_brand(api, make_brand, make_user):
    brand = await make_brand("acme")
    user = await make_user(brand, "admin", email="Ann@Acme.example")

    response = await login(api, "ANN@acme.EXAMPLE")  # login is case-insensitive
    assert response.status_code == 200, response.text
    tokens = response.json()
    assert tokens["token_type"] == "bearer" and tokens["expires_in"] == 900

    response = await api.get(f"{PORTAL}/me", headers=auth(tokens))
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["email"] == "ann@acme.example"
    assert body["user"]["role"] == "admin"
    assert body["brand"]["slug"] == "acme"
    assert "password_hash" not in body["user"]
    assert "no-store" in response.headers["cache-control"]


@pytest.mark.asyncio
async def test_login_failures_all_look_the_same(api, make_brand, make_user):
    brand = await make_brand("acme")
    await make_user(brand, "owner", email="owner@acme.example")
    await make_user(brand, "viewer", email="off@acme.example", status="disabled")
    await make_user(brand, "viewer", email="new@acme.example", status="invited", password=None)

    answers = [
        await login(api, "owner@acme.example", "wrong password!!"),
        await login(api, "nobody@acme.example"),
        await login(api, "off@acme.example"),
        await login(api, "new@acme.example"),
    ]
    assert {r.status_code for r in answers} == {401}
    assert {error_code(r) for r in answers} == {"invalid_credentials"}
    assert len({r.json()["error"]["message"] for r in answers}) == 1


@pytest.mark.asyncio
async def test_login_locks_an_email_after_five_failures(api, make_brand, make_user):
    from app.core.limiter import limiter

    brand = await make_brand("acme")
    user = await make_user(brand, "owner")
    limiter.enabled = True
    limiter.reset()
    try:
        for _ in range(5):
            assert (await login(api, user.email, "wrong password!!")).status_code == 401
        locked = await login(api, user.email)  # even the right password
        assert locked.status_code == 429
        assert error_code(locked) == "rate_limited"
        assert int(locked.headers["retry-after"]) > 0
    finally:
        limiter.reset()
        limiter.enabled = False


@pytest.mark.asyncio
async def test_login_refused_for_a_paused_brand(api, make_brand, make_user):
    brand = await make_brand("acme", status="paused")
    user = await make_user(brand, "owner")
    response = await login(api, user.email)
    assert response.status_code == 403 and error_code(response) == "brand_inactive"


@pytest.mark.asyncio
async def test_refresh_rotates_and_token_types_are_not_interchangeable(
    api, make_brand, make_user
):
    brand = await make_brand("acme")
    user = await make_user(brand, "viewer")
    tokens = await signed_in(api, user)

    fresh = await api.post(f"{PORTAL}/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert fresh.status_code == 200
    assert (await api.get(f"{PORTAL}/me", headers=auth(fresh.json()))).status_code == 200

    # A refresh token is not an access token, and vice versa.
    as_access = await api.get(f"{PORTAL}/me", headers=bearer(tokens["refresh_token"]))
    assert as_access.status_code == 401 and error_code(as_access) == "portal_auth_invalid"
    as_refresh = await api.post(
        f"{PORTAL}/auth/refresh", json={"refresh_token": tokens["access_token"]}
    )
    assert as_refresh.status_code == 401 and error_code(as_refresh) == "portal_auth_invalid"


@pytest.mark.asyncio
async def test_logout_ends_every_token(api, make_brand, make_user):
    brand = await make_brand("acme")
    user = await make_user(brand, "viewer")
    first = await signed_in(api, user)
    second = await signed_in(api, user)  # another device

    assert (await api.post(f"{PORTAL}/auth/logout", headers=auth(first))).status_code == 204

    for tokens in (first, second):
        assert (await api.get(f"{PORTAL}/me", headers=auth(tokens))).status_code == 401
        again = await api.post(f"{PORTAL}/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
        assert again.status_code == 401


@pytest.mark.asyncio
async def test_other_credentials_are_refused_on_portal_routes(
    api, make_brand, make_user, make_key
):
    from app.core.b2b_tokens import encode_session_token
    from app.core.security import create_access_token

    brand = await make_brand("acme")
    user = await make_user(brand, "owner")
    server_key = await make_key(brand, "server")
    session_token, _ = encode_session_token("a" * 32, brand.id, "en")

    for credential in (
        session_token,  # widget session
        create_access_token(user.id),  # consumer app JWT, same numeric sub
        server_key.key,
        "not-a-token",
    ):
        response = await api.get(f"{PORTAL}/me", headers=bearer(credential))
        assert response.status_code == 401, credential[:12]
        assert error_code(response) == "portal_auth_invalid"
    # A server key in its own header does not open the portal either.
    response = await api.get(f"{PORTAL}/me", headers=brand_key(server_key.key))
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_portal_token_is_refused_on_widget_and_server_routes(api, make_brand, make_user):
    brand = await make_brand("acme")
    user = await make_user(brand, "owner")
    tokens = await signed_in(api, user)

    widget = await api.get(f"{B2B}/config", headers={**auth(tokens), "Origin": ORIGIN})
    assert widget.status_code == 401 and error_code(widget) == "session_invalid"
    server = await api.get(f"{B2B}/usage", headers=brand_key(tokens["access_token"]))
    assert server.status_code == 401 and error_code(server) == "invalid_key"


@pytest.mark.asyncio
async def test_disabled_user_and_paused_brand_lose_access_at_once(
    api, pg, make_brand, make_user
):
    from app.models.brand import Brand
    from app.models.brand_user import BrandUser

    brand = await make_brand("acme")
    user = await make_user(brand, "owner")
    tokens = await signed_in(api, user)

    await pg.execute(update(Brand).where(Brand.id == brand.id).values(status="paused"))
    await pg.commit()
    paused = await api.get(f"{PORTAL}/me", headers=auth(tokens))
    assert paused.status_code == 403 and error_code(paused) == "brand_inactive"

    await pg.execute(update(Brand).where(Brand.id == brand.id).values(status="active"))
    await pg.execute(update(BrandUser).where(BrandUser.id == user.id).values(status="disabled"))
    await pg.commit()
    disabled = await api.get(f"{PORTAL}/me", headers=auth(tokens))
    assert disabled.status_code == 401 and error_code(disabled) == "portal_auth_invalid"


@pytest.mark.asyncio
async def test_portal_is_unavailable_without_a_valid_secret(
    api, b2b_settings, monkeypatch, make_brand, make_user
):
    brand = await make_brand("acme")
    user = await make_user(brand, "owner")
    for secret in (None, "short", b2b_settings.B2B_SESSION_SECRET):
        monkeypatch.setattr(b2b_settings, "B2B_PORTAL_SECRET", secret)
        response = await login(api, user.email)
        assert response.status_code == 503 and error_code(response) == "b2b_disabled"


# --- Passwords ----------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("password", ["short", "x" * 73, "é" * 37])
async def test_new_password_rules(api, make_brand, make_user, password):
    brand = await make_brand("acme")
    user = await make_user(brand, "owner")
    tokens = await signed_in(api, user)
    response = await api.post(
        f"{PORTAL}/me/password",
        headers=auth(tokens),
        json={"current_password": PASSWORD, "new_password": password},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_change_password_needs_the_current_one_and_signs_out_other_devices(
    api, make_brand, make_user
):
    brand = await make_brand("acme")
    user = await make_user(brand, "viewer")
    other_device = await signed_in(api, user)
    tokens = await signed_in(api, user)

    wrong = await api.post(
        f"{PORTAL}/me/password",
        headers=auth(tokens),
        json={"current_password": "not my password", "new_password": "a new long password"},
    )
    assert wrong.status_code == 401 and error_code(wrong) == "invalid_credentials"

    changed = await api.post(
        f"{PORTAL}/me/password",
        headers=auth(tokens),
        json={"current_password": PASSWORD, "new_password": "  a new long password  "},
    )
    assert changed.status_code == 200
    assert (await api.get(f"{PORTAL}/me", headers=auth(changed.json()))).status_code == 200
    assert (await api.get(f"{PORTAL}/me", headers=auth(other_device))).status_code == 401
    # Passwords are not trimmed.
    assert (await login(api, user.email, "a new long password")).status_code == 401
    assert (await login(api, user.email, "  a new long password  ")).status_code == 200


@pytest.mark.asyncio
async def test_wrong_current_password_counts_toward_lockout(api, make_brand, make_user):
    """P6-01 L6: a stolen session cannot guess the current password."""
    from app.core.limiter import limiter

    brand = await make_brand("acme")
    user = await make_user(brand, "viewer")
    tokens = await signed_in(api, user)
    limiter.enabled = True
    limiter.reset()
    try:
        for _ in range(5):
            wrong = await api.post(
                f"{PORTAL}/me/password",
                headers=auth(tokens),
                json={"current_password": "not my password", "new_password": "a new long password"},
            )
            assert wrong.status_code == 401
        locked = await api.post(
            f"{PORTAL}/me/password",
            headers=auth(tokens),
            json={"current_password": PASSWORD, "new_password": "a new long password"},
        )
        assert locked.status_code == 429 and error_code(locked) == "rate_limited"
        assert (await login(api, user.email)).status_code == 429
    finally:
        limiter.reset()
        limiter.enabled = False


@pytest.mark.asyncio
async def test_reset_emails_are_capped_per_address(api, make_brand, make_user, sent_emails):
    """P6-01 L7: at most 3 reset emails per address per hour, still 202."""
    from app.core.limiter import limiter

    brand = await make_brand("acme")
    user = await make_user(brand, "viewer")
    limiter.enabled = True
    limiter.reset()
    try:
        answers = [
            await api.post(f"{PORTAL}/auth/forgot-password", json={"email": user.email.upper()})
            for _ in range(5)
        ]
        assert {r.status_code for r in answers} == {202}
        assert len(sent_emails) == 3
    finally:
        limiter.reset()
        limiter.enabled = False


@pytest.mark.asyncio
async def test_forgot_password_answers_202_for_any_email(api, make_brand, make_user, sent_emails):
    brand = await make_brand("acme")
    user = await make_user(brand, "viewer")

    unknown = await api.post(f"{PORTAL}/auth/forgot-password", json={"email": "who@x.example"})
    known = await api.post(f"{PORTAL}/auth/forgot-password", json={"email": user.email})
    assert unknown.status_code == known.status_code == 202
    assert [m["email"] for m in sent_emails] == [user.email]
    assert sent_emails[0]["link"].startswith("https://portal.magicmirror.live/reset-password#token=")


@pytest.mark.asyncio
async def test_reset_link_works_once_and_ends_sessions(api, make_brand, make_user, sent_emails):
    brand = await make_brand("acme")
    user = await make_user(brand, "viewer")
    old = await signed_in(api, user)

    await api.post(f"{PORTAL}/auth/forgot-password", json={"email": user.email})
    await api.post(f"{PORTAL}/auth/forgot-password", json={"email": user.email})
    first, second = (token_from(m["link"]) for m in sent_emails)

    # A newer link voids the older one.
    stale = await api.post(
        f"{PORTAL}/auth/reset-password", json={"token": first, "password": "brand new password"}
    )
    assert stale.status_code == 400 and error_code(stale) == "link_invalid"

    ok = await api.post(
        f"{PORTAL}/auth/reset-password", json={"token": second, "password": "brand new password"}
    )
    assert ok.status_code == 204
    again = await api.post(
        f"{PORTAL}/auth/reset-password", json={"token": second, "password": "another password!"}
    )
    assert again.status_code == 400 and error_code(again) == "link_invalid"

    assert (await api.get(f"{PORTAL}/me", headers=auth(old))).status_code == 401
    assert (await login(api, user.email, "brand new password")).status_code == 200


# --- Invites ------------------------------------------------------------------


@pytest.mark.asyncio
async def test_owner_invites_staff_who_accept_once(api, make_brand, make_user, sent_emails):
    brand = await make_brand("acme")
    owner = await make_user(brand, "owner")
    tokens = await signed_in(api, owner)

    invited = await api.post(
        f"{PORTAL}/users", headers=auth(tokens), json={"email": "New@Acme.example", "role": "admin"}
    )
    assert invited.status_code == 201, invited.text
    body = invited.json()
    assert body["email_sent"] is True and body["invite_url"] is None
    assert body["user"]["status"] == "invited" and body["user"]["email"] == "new@acme.example"
    token = token_from(sent_emails[-1]["link"])

    accepted = await api.post(
        f"{PORTAL}/auth/accept-invite",
        json={"token": token, "password": "the admin password", "name": "Nia"},
    )
    assert accepted.status_code == 200
    me = (await api.get(f"{PORTAL}/me", headers=auth(accepted.json()))).json()
    assert me["user"]["role"] == "admin" and me["user"]["name"] == "Nia"
    assert me["user"]["status"] == "active"

    reused = await api.post(
        f"{PORTAL}/auth/accept-invite", json={"token": token, "password": "the admin password"}
    )
    assert reused.status_code == 400 and error_code(reused) == "link_invalid"


@pytest.mark.asyncio
async def test_invite_link_is_returned_only_when_no_email_was_sent(
    api, make_brand, make_user, monkeypatch
):
    from app.services import email_service

    async def smtp_down(*args):
        return False

    monkeypatch.setattr(email_service, "send_brand_portal_invite_email", smtp_down)
    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, "owner"))

    response = await api.post(f"{PORTAL}/users", headers=auth(tokens), json={"email": "a@b.example"})
    assert response.status_code == 201
    assert response.json()["email_sent"] is False
    assert "#token=" in response.json()["invite_url"]


@pytest.mark.asyncio
async def test_expired_and_resent_invites(api, pg, make_brand, make_user, sent_emails):
    from app.models.brand_user import BrandUserToken

    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, "owner"))
    invited = await api.post(f"{PORTAL}/users", headers=auth(tokens), json={"email": "a@b.example"})
    user_id = invited.json()["user"]["id"]
    first = token_from(sent_emails[-1]["link"])

    resent = await api.post(f"{PORTAL}/users/{user_id}/resend-invite", headers=auth(tokens))
    assert resent.status_code == 200
    second = token_from(sent_emails[-1]["link"])
    body = {"password": "a long password!"}
    assert (await api.post(f"{PORTAL}/auth/accept-invite", json={**body, "token": first})).status_code == 400

    await pg.execute(
        update(BrandUserToken)
        .where(BrandUserToken.user_id == user_id)
        .values(expires_at=datetime.now(timezone.utc) - timedelta(seconds=1))
    )
    await pg.commit()
    expired = await api.post(f"{PORTAL}/auth/accept-invite", json={**body, "token": second})
    assert expired.status_code == 400 and error_code(expired) == "link_invalid"


@pytest.mark.asyncio
async def test_an_email_has_one_account_across_brands(api, make_brand, make_user):
    acme = await make_brand("acme")
    other = await make_brand("other")
    await make_user(other, "viewer", email="taken@x.example")
    tokens = await signed_in(api, await make_user(acme, "owner"))

    response = await api.post(
        f"{PORTAL}/users", headers=auth(tokens), json={"email": "TAKEN@x.example"}
    )
    assert response.status_code == 409 and error_code(response) == "email_taken"
    assert "other" not in response.text


# --- Roles --------------------------------------------------------------------

ROLE_MATRIX = [
    # (method, path, body, lowest role allowed)
    ("GET", "/brand", None, "viewer"),
    ("GET", "/products", None, "viewer"),
    ("GET", "/usage", None, "viewer"),
    ("GET", "/analytics/summary?from=2026-11-01&to=2026-11-30", None, "viewer"),
    ("GET", "/analytics/export.csv?period=2026-11", None, "viewer"),
    ("GET", "/analytics/wardrobe?period=2026-11", None, "viewer"),
    ("PATCH", "/brand", {"name": "Renamed"}, "admin"),
    ("GET", "/keys", None, "admin"),
    ("POST", "/keys", {"kind": "widget"}, "admin"),
    ("GET", "/users", None, "owner"),
    ("POST", "/users", {"email": "x@y.example"}, "owner"),
]
RANK = {"viewer": 0, "admin": 1, "owner": 2}


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["viewer", "admin", "owner"])
async def test_role_matrix(api, make_brand, make_user, sent_emails, role):
    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, role))
    for method, path, body, lowest in ROLE_MATRIX:
        response = await api.request(method, f"{PORTAL}{path}", headers=auth(tokens), json=body)
        if RANK[role] >= RANK[lowest]:
            assert response.status_code in (200, 201), (role, method, path, response.text)
        else:
            assert response.status_code == 403, (role, method, path)
            assert error_code(response) == "forbidden_role"


# --- Brand settings -----------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "field,value",
    [
        ("status", "paused"),
        ("plan", "license"),
        ("allowances", {"tryon": {"limit": 99999, "hard": True}}),
        ("enabled_features", {"tryon": True}),
        ("consent_version", "2099-01"),
        ("min_age", 13),
        ("slug", "renamed"),
    ],
)
async def test_admin_only_brand_fields_are_refused(api, make_brand, make_user, field, value):
    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, "owner"))
    response = await api.patch(f"{PORTAL}/brand", headers=auth(tokens), json={field: value})
    assert response.status_code == 422 and error_code(response) == "validation_error"


@pytest.mark.asyncio
async def test_staff_edit_integration_settings_and_the_feed_url_stays_hidden(
    api, make_brand, make_user, caplog
):
    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, "admin"))
    feed = "https://feeds.acme.example/products.xml?token=feedsecret123"
    caplog.set_level(logging.INFO)

    response = await api.patch(
        f"{PORTAL}/brand",
        headers=auth(tokens),
        json={
            "name": "Acme Wear",
            "allowed_origins": ["https://Shop.Acme.example/"],
            "image_hosts": ["cdn.acme.example"],
            "branding": {"primary": "#112233"},
            "feed_url": feed,
            "feed_format": "google_xml",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["name"] == "Acme Wear"
    assert body["allowed_origins"] == ["https://shop.acme.example"]
    assert body["feed_configured"] is True and body["feed_host"] == "feeds.acme.example"
    assert "feedsecret123" not in response.text
    assert "feedsecret123" not in caplog.text


# --- Tenant isolation ---------------------------------------------------------


@pytest.mark.asyncio
async def test_a_brand_user_never_reaches_another_brand(
    api, make_brand, make_user, make_key, make_product
):
    acme = await make_brand("acme")
    other = await make_brand("other")
    other_key = await make_key(other, "server")
    await make_product(acme, "A-1")
    await make_product(other, "B-1")
    other_user = await make_user(other, "owner")
    tokens = await signed_in(api, await make_user(acme, "owner"))
    h = auth(tokens)

    products = (await api.get(f"{PORTAL}/products", headers=h)).json()
    assert [p["sku"] for p in products] == ["A-1"]
    assert (await api.get(f"{PORTAL}/keys", headers=h)).json() == []
    assert [u["id"] for u in (await api.get(f"{PORTAL}/users", headers=h)).json()] != [other_user.id]

    for method, path, body in (
        ("DELETE", f"/keys/{other_key.key_prefix}", None),
        ("PATCH", "/products/B-1", {"in_stock": False}),
        ("PATCH", f"/users/{other_user.id}", {"role": "viewer"}),
        ("DELETE", f"/users/{other_user.id}", None),
        ("POST", f"/users/{other_user.id}/resend-invite", None),
    ):
        response = await api.request(method, f"{PORTAL}{path}", headers=h, json=body)
        assert response.status_code == 404, (method, path)

    # Brand B is untouched: its key still works.
    assert (await api.get(f"{B2B}/usage", headers=brand_key(other_key.key))).status_code == 200


@pytest.mark.asyncio
async def test_key_created_in_the_portal_works_on_server_routes_and_can_be_revoked(
    api, make_brand, make_user
):
    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, "admin"))

    created = await api.post(f"{PORTAL}/keys", headers=auth(tokens), json={"kind": "server"})
    assert created.status_code == 201
    key = created.json()["key"]
    assert (await api.get(f"{B2B}/usage", headers=brand_key(key))).status_code == 200

    listed = (await api.get(f"{PORTAL}/keys", headers=auth(tokens))).json()
    assert "key" not in listed[0] and key not in str(listed)

    prefix = created.json()["key_prefix"]
    assert (await api.delete(f"{PORTAL}/keys/{prefix}", headers=auth(tokens))).status_code == 204
    assert (await api.get(f"{B2B}/usage", headers=brand_key(key))).status_code == 401


@pytest.mark.asyncio
async def test_catalog_import_from_the_portal(api, make_brand, make_user):
    brand = await make_brand("acme", image_hosts=["shop.example"])
    tokens = await signed_in(api, await make_user(brand, "admin"))
    csv = (
        "sku,name,url,image_url\n"
        "S-1,Shirt,https://shop.example/p/s1,https://shop.example/i/s1.jpg\n"
    )
    response = await api.post(
        f"{PORTAL}/catalog/import",
        headers=auth(tokens),
        files={"file": ("products.csv", csv.encode(), "text/csv")},
    )
    assert response.status_code == 200, response.text
    products = (await api.get(f"{PORTAL}/products", headers=auth(tokens))).json()
    assert [p["sku"] for p in products] == ["S-1"]


# --- Staff management ---------------------------------------------------------


@pytest.mark.asyncio
async def test_the_last_owner_cannot_be_removed_demoted_or_disabled(api, make_brand, make_user):
    brand = await make_brand("acme")
    owner = await make_user(brand, "owner")
    tokens = await signed_in(api, owner)

    for method, body in (
        ("PATCH", {"role": "admin"}),
        ("PATCH", {"status": "disabled"}),
        ("DELETE", None),
    ):
        response = await api.request(
            method, f"{PORTAL}/users/{owner.id}", headers=auth(tokens), json=body
        )
        assert response.status_code == 409 and error_code(response) == "last_owner"

    second = await make_user(brand, "owner", email="second@acme.example")
    demoted = await api.patch(
        f"{PORTAL}/users/{owner.id}", headers=auth(tokens), json={"role": "admin"}
    )
    assert demoted.status_code == 200
    # The role change ended the demoted owner's sessions.
    assert (await api.get(f"{PORTAL}/me", headers=auth(tokens))).status_code == 401
    assert (await signed_in(api, second))["access_token"]


@pytest.mark.asyncio
async def test_an_invited_user_is_not_activated_by_patch(api, make_brand, make_user, sent_emails):
    brand = await make_brand("acme")
    tokens = await signed_in(api, await make_user(brand, "owner"))
    invited = await api.post(f"{PORTAL}/users", headers=auth(tokens), json={"email": "a@b.example"})
    user_id = invited.json()["user"]["id"]

    response = await api.patch(
        f"{PORTAL}/users/{user_id}", headers=auth(tokens), json={"status": "active"}
    )
    assert response.status_code == 422


# --- Admin bootstrap ----------------------------------------------------------


@pytest.mark.asyncio
async def test_admin_invites_the_first_owner_and_audits_without_the_email(
    admin, api, make_brand, sent_emails, audit_log
):
    await make_brand("acme")

    response = await admin.post(
        "/admin/brands/acme/users", json={"email": "boss@acme.example", "role": "owner"}
    )
    assert response.status_code == 201, response.text
    assert response.json()["email_sent"] is True

    accepted = await api.post(
        f"{PORTAL}/auth/accept-invite",
        json={"token": token_from(sent_emails[-1]["link"]), "password": "the owner password"},
    )
    assert accepted.status_code == 200
    users = (await admin.get("/admin/brands/acme/users")).json()
    assert [(u["role"], u["status"]) for u in users] == [("owner", "active")]

    assert "b2b_portal_user_invite" in audit_log.actions()
    assert "boss@acme.example" not in "\n".join(audit_log.lines())


@pytest.mark.asyncio
async def test_admin_cannot_remove_the_last_owner_either(admin, make_brand, make_user):
    brand = await make_brand("acme")
    owner = await make_user(brand, "owner")
    response = await admin.delete(f"/admin/brands/acme/users/{owner.id}")
    assert response.status_code == 409 and error_code(response) == "last_owner"


# --- Secrets stay out of logs -------------------------------------------------


@pytest.mark.asyncio
async def test_no_token_password_or_link_reaches_the_logs(
    api, make_brand, make_user, sent_emails, caplog
):
    caplog.set_level(logging.DEBUG)
    brand = await make_brand("acme")
    owner = await make_user(brand, "owner")
    tokens = await signed_in(api, owner)
    await login(api, owner.email, "a wrong password")
    await api.post(f"{PORTAL}/users", headers=auth(tokens), json={"email": "n@acme.example"})
    invite_token = token_from(sent_emails[-1]["link"])
    accepted = await api.post(
        f"{PORTAL}/auth/accept-invite", json={"token": invite_token, "password": "new user password"}
    )
    key = (await api.post(f"{PORTAL}/keys", headers=auth(tokens), json={"kind": "server"})).json()["key"]

    secrets = [
        tokens["access_token"],
        tokens["refresh_token"],
        accepted.json()["access_token"],
        invite_token,
        key,
        PASSWORD,
        "a wrong password",
        "new user password",
    ]
    for secret in secrets:
        assert secret not in caplog.text
    audit = [r.getMessage() for r in caplog.records if r.name == "b2b_portal_audit"]
    assert any('"portal_user_invite"' in line for line in audit)
    assert not any("@" in line for line in audit)


@pytest.mark.asyncio
async def test_deleting_a_brand_removes_its_portal_users_and_links(
    admin, fresh, make_brand, make_user, sent_emails
):
    from sqlalchemy import func

    from app.models.brand_user import BrandUser, BrandUserToken

    brand = await make_brand("acme")
    other = await make_brand("other")
    await make_user(brand, "owner")
    await make_user(other, "owner")
    invited = await admin.post("/admin/brands/acme/users", json={"email": "n@acme.example"})
    assert invited.status_code == 201

    response = await admin.delete("/admin/brands/acme?confirm=acme")
    assert response.status_code == 204

    async def count(model, brand_id):
        return (
            await fresh.execute(select(func.count()).select_from(model).where(model.brand_id == brand_id))
        ).scalar_one()

    try:
        assert await count(BrandUser, brand.id) == 0
        assert await count(BrandUserToken, brand.id) == 0
        assert await count(BrandUser, other.id) == 1
    finally:
        # End the read transaction, or the pg fixture's TRUNCATE waits on it.
        await fresh.rollback()
