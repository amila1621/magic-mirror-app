"""
Platform admin area (docs/B2B Implementation Plan.md section 12).

Real Postgres via ``pg``. bcrypt uses 4 rounds here. Time is controlled through
``platform_tokens.current_step``, so codes and their reuse are deterministic.
"""

import json
import logging
from datetime import datetime, timedelta, timezone

import pyotp
import pytest
from passlib.context import CryptContext
from sqlalchemy import select, update

from .conftest import B2B, bearer, brand_key, error_code

PLATFORM = f"{B2B}/platform"
PORTAL = f"{B2B}/portal"
PASSWORD = "a long admin password"


class Clock:
    def __init__(self) -> None:
        self.step = 60_000_000

    def code(self, secret: str, offset: int = 0) -> str:
        return pyotp.TOTP(secret).at((self.step + offset) * 30)


@pytest.fixture(autouse=True)
def fast_bcrypt(monkeypatch):
    from app.services import b2b_portal_service

    monkeypatch.setattr(
        b2b_portal_service, "pwd_context", CryptContext(schemes=["bcrypt"], bcrypt__rounds=4)
    )
    monkeypatch.setattr(b2b_portal_service, "_dummy_hash", None)


@pytest.fixture
def clock(monkeypatch):
    from app.core import platform_tokens

    c = Clock()
    monkeypatch.setattr(platform_tokens, "current_step", lambda now=None: c.step)
    return c


@pytest.fixture
def emails(monkeypatch):
    from app.services import email_service

    sent = []

    async def invite(email, brand_name, link):
        sent.append(link)
        return True

    monkeypatch.setattr(email_service, "send_brand_portal_invite_email", invite)
    return sent


async def create_link(pg, email="ops@magicmirror.example"):
    from app.services import platform_admin_service as platform

    return await platform.create_admin(pg, email, "Ops")


def token_of(url: str) -> str:
    return url.split("#token=", 1)[1]


@pytest.fixture
def make_admin(pg, api, clock):
    """An active admin: runs the real setup flow. Returns (admin_id, email, secret)."""

    async def factory(email="ops@magicmirror.example"):
        link = await create_link(pg, email)
        token = token_of(link.url)
        info = (await api.post(f"{PLATFORM}/auth/setup/start", json={"token": token})).json()
        done = await api.post(
            f"{PLATFORM}/auth/setup/complete",
            json={"token": token, "password": PASSWORD, "code": clock.code(info["secret"])},
        )
        assert done.status_code == 200, done.text
        clock.step += 1
        return link.admin.id, email, info["secret"]

    return factory


async def login(api, clock, email, secret, password=PASSWORD, offset=0):
    return await api.post(
        f"{PLATFORM}/auth/login",
        json={"email": email, "password": password, "code": clock.code(secret, offset)},
    )


async def signed_in(api, clock, email, secret):
    response = await login(api, clock, email, secret)
    assert response.status_code == 200, response.text
    clock.step += 1
    return bearer(response.json()["access_token"])


def with_code(h, clock, secret):
    """Headers plus a fresh step-up code (codes are single use)."""
    clock.step += 1
    return {**h, "X-Platform-Code": clock.code(secret)}


# --- Setup --------------------------------------------------------------------


@pytest.mark.asyncio
async def test_setup_link_shows_the_same_secret_until_completed_then_works_once(api, pg, clock):
    link = await create_link(pg)
    token = token_of(link.url)
    assert link.url.startswith("https://portal.magicmirror.live/admin/setup#token=")

    first = await api.post(f"{PLATFORM}/auth/setup/start", json={"token": token})
    again = await api.post(f"{PLATFORM}/auth/setup/start", json={"token": token})
    assert first.status_code == again.status_code == 200
    info = first.json()
    assert info["secret"] == again.json()["secret"]  # a reload keeps the scanned QR valid
    assert info["qr_svg"].startswith("data:image/svg+xml;base64,")
    assert info["otpauth_uri"].startswith("otpauth://totp/")

    wrong = await api.post(
        f"{PLATFORM}/auth/setup/complete",
        json={"token": token, "password": PASSWORD, "code": "000000"},
    )
    assert wrong.status_code == 400 and error_code(wrong) == "invalid_code"

    ok = await api.post(
        f"{PLATFORM}/auth/setup/complete",
        json={"token": token, "password": PASSWORD, "code": clock.code(info["secret"])},
    )
    assert ok.status_code == 200
    assert (await api.get(f"{PLATFORM}/me", headers=bearer(ok.json()["access_token"]))).status_code == 200

    reused = await api.post(f"{PLATFORM}/auth/setup/start", json={"token": token})
    assert reused.status_code == 400 and error_code(reused) == "link_invalid"


@pytest.mark.asyncio
async def test_expired_setup_link_is_refused(api, pg, fresh):
    from app.models.platform_admin import PlatformAdminToken

    link = await create_link(pg)
    await fresh.execute(
        update(PlatformAdminToken).values(expires_at=datetime.now(timezone.utc) - timedelta(seconds=1))
    )
    await fresh.commit()
    response = await api.post(f"{PLATFORM}/auth/setup/start", json={"token": token_of(link.url)})
    assert response.status_code == 400 and error_code(response) == "link_invalid"


@pytest.mark.asyncio
async def test_authenticator_secret_is_encrypted_at_rest(make_admin, fresh):
    from app.models.platform_admin import PlatformAdmin

    admin_id, _, secret = await make_admin()
    stored = (await fresh.execute(select(PlatformAdmin.totp_secret_enc).where(PlatformAdmin.id == admin_id))).scalar_one()
    await fresh.rollback()
    assert stored and secret not in stored


# --- Sign-in ------------------------------------------------------------------


@pytest.mark.asyncio
async def test_login_needs_password_and_a_fresh_code(api, clock, make_admin):
    _, email, secret = await make_admin()

    ok = await login(api, clock, email, secret)
    assert ok.status_code == 200
    again = await login(api, clock, email, secret)  # same code, same step
    assert again.status_code == 401 and error_code(again) == "invalid_credentials"

    clock.step += 1
    assert (await login(api, clock, email, secret)).status_code == 200
    # One step of drift either way is fine; three steps is not.
    clock.step += 5
    assert (await login(api, clock, email, secret, offset=-1)).status_code == 200
    assert (await login(api, clock, email, secret, offset=3)).status_code == 401


@pytest.mark.asyncio
async def test_every_login_failure_looks_the_same(api, pg, clock, make_admin, fresh):
    from app.models.platform_admin import PlatformAdmin

    _, email, secret = await make_admin()
    other_id, other, other_secret = await make_admin("off@magicmirror.example")
    await create_link(pg, "pending@magicmirror.example")
    await fresh.execute(update(PlatformAdmin).where(PlatformAdmin.id == other_id).values(status="disabled"))
    await fresh.commit()

    answers = [
        await login(api, clock, email, secret, password="not the password!"),
        await api.post(f"{PLATFORM}/auth/login", json={"email": email, "password": PASSWORD, "code": "123456"}),
        await login(api, clock, "nobody@magicmirror.example", secret),
        await login(api, clock, other, other_secret),
        await login(api, clock, "pending@magicmirror.example", secret),
    ]
    assert {r.status_code for r in answers} == {401}
    assert {error_code(r) for r in answers} == {"invalid_credentials"}
    assert len({r.json()["error"]["message"] for r in answers}) == 1


@pytest.mark.asyncio
async def test_login_locks_an_email_after_five_failures(api, clock, make_admin):
    from app.core.limiter import limiter

    _, email, secret = await make_admin()
    limiter.enabled = True
    limiter.reset()
    try:
        for _ in range(5):
            assert (await login(api, clock, email, secret, password="wrong password!!")).status_code == 401
        locked = await login(api, clock, email, secret)
        assert locked.status_code == 429 and error_code(locked) == "rate_limited"
    finally:
        limiter.reset()
        limiter.enabled = False


def _client_at(ip: str):
    """A client on app.main:app that connects from ``ip`` (no DB override:
    use it inside a test that already holds the ``api`` fixture)."""
    import httpx
    from app.main import app

    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=(ip, 40000)), base_url="http://localhost"
    )


@pytest.mark.asyncio
async def test_lockout_from_one_address_does_not_lock_out_the_admin(api, clock, make_admin):
    """P6-01 L2: a stranger's failed sign-ins lock only their own address."""
    from app.core.limiter import limiter

    _, email, secret = await make_admin()
    limiter.enabled = True
    limiter.reset()
    try:
        async with _client_at("203.0.113.7") as stranger:
            for _ in range(5):
                assert (await login(stranger, clock, email, secret, password="wrong password!!")).status_code == 401
            locked = await login(stranger, clock, email, secret)
            assert locked.status_code == 429 and error_code(locked) == "rate_limited"
        async with _client_at("198.51.100.20") as admin:
            assert (await login(admin, clock, email, secret)).status_code == 200
    finally:
        limiter.reset()
        limiter.enabled = False


@pytest.mark.asyncio
async def test_lockout_backstop_stops_guessing_from_many_addresses(api, clock, make_admin):
    from app.core.limiter import limiter

    _, email, secret = await make_admin()
    limiter.enabled = True
    limiter.reset()
    try:
        for i in range(30):  # 2 failures from each of 15 addresses: no single address locks
            async with _client_at(f"203.0.113.{i // 2 + 1}") as guesser:
                assert (await login(guesser, clock, email, secret, password="wrong password!!")).status_code == 401
        async with _client_at("198.51.100.20") as admin:
            locked = await login(admin, clock, email, secret)
        assert locked.status_code == 429 and error_code(locked) == "rate_limited"
    finally:
        limiter.reset()
        limiter.enabled = False


@pytest.mark.asyncio
async def test_refresh_and_logout(api, clock, make_admin):
    _, email, secret = await make_admin()
    tokens = (await login(api, clock, email, secret)).json()

    fresh_pair = await api.post(f"{PLATFORM}/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert fresh_pair.status_code == 200
    assert (await api.get(f"{PLATFORM}/me", headers=bearer(tokens["refresh_token"]))).status_code == 401

    assert (await api.post(f"{PLATFORM}/auth/logout", headers=bearer(tokens["access_token"]))).status_code == 204
    assert (await api.get(f"{PLATFORM}/me", headers=bearer(fresh_pair.json()["access_token"]))).status_code == 401
    assert (await api.post(f"{PLATFORM}/auth/refresh", json={"refresh_token": tokens["refresh_token"]})).status_code == 401


@pytest.mark.asyncio
async def test_credentials_never_cross_between_areas(api, pg, clock, make_admin, make_brand, make_key):
    from app.core.b2b_tokens import encode_session_token
    from app.core.portal_tokens import PortalClaims, issue_tokens
    from app.core.security import create_access_token

    admin_id, email, secret = await make_admin()
    platform_headers = await signed_in(api, clock, email, secret)
    brand = await make_brand("acme")
    server_key = await make_key(brand, "server")
    portal_token = issue_tokens(PortalClaims(user_id=admin_id, brand_id=brand.id, version=0)).access_token
    session_token, _ = encode_session_token("a" * 32, brand.id, "en")

    for credential in (portal_token, session_token, create_access_token(admin_id), server_key.key):
        response = await api.get(f"{PLATFORM}/me", headers=bearer(credential))
        assert response.status_code == 401 and error_code(response) == "portal_auth_invalid"

    assert (await api.get(f"{PORTAL}/me", headers=platform_headers)).status_code == 401
    assert (await api.get(f"{B2B}/usage", headers=brand_key(platform_headers["Authorization"][7:]))).status_code == 401


@pytest.mark.asyncio
async def test_platform_routes_are_off_without_valid_settings(api, b2b_settings, monkeypatch):
    for name, value in (
        ("B2B_PLATFORM_SECRET", None),
        ("B2B_PLATFORM_SECRET", b2b_settings.B2B_PORTAL_SECRET),
        ("B2B_PLATFORM_TOTP_KEY", "not-a-fernet-key"),
    ):
        with monkeypatch.context() as m:
            m.setattr(b2b_settings, name, value)
            response = await api.post(
                f"{PLATFORM}/auth/login", json={"email": "a@b.example", "password": "x", "code": "123456"}
            )
            assert response.status_code == 503 and error_code(response) == "b2b_disabled"


# --- Shops --------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_shop_invite_owner_and_owner_signs_in_to_the_portal(api, clock, make_admin, emails):
    _, email, secret = await make_admin()
    h = await signed_in(api, clock, email, secret)

    created = await api.post(
        f"{PLATFORM}/brands",
        headers=h,
        json={"slug": "nordic-wear", "name": "Nordic Wear", "allowed_origins": ["https://shop.nordic.example"]},
    )
    assert created.status_code == 201, created.text

    invited = await api.post(
        f"{PLATFORM}/brands/nordic-wear/users", headers=h, json={"email": "owner@nordic.example", "role": "owner"}
    )
    assert invited.status_code == 201 and invited.json()["email_sent"] is True
    accepted = await api.post(
        f"{PORTAL}/auth/accept-invite", json={"token": token_of(emails[-1]), "password": "the owner password"}
    )
    assert accepted.status_code == 200
    me = (await api.get(f"{PORTAL}/me", headers=bearer(accepted.json()["access_token"]))).json()
    assert me["brand"]["slug"] == "nordic-wear" and me["user"]["role"] == "owner"

    overview = (await api.get(f"{PLATFORM}/brands", headers=h)).json()
    row = next(b for b in overview["brands"] if b["slug"] == "nordic-wear")
    assert row["users"] == 1 and row["products"] == 0
    assert row["usage"]["features"]["tryon"]["limit"] == 30


@pytest.mark.asyncio
async def test_admin_edits_plan_features_and_status(api, clock, make_admin, make_brand):
    await make_brand("acme")
    _, email, secret = await make_admin()
    h = await signed_in(api, clock, email, secret)

    response = await api.patch(
        f"{PLATFORM}/brands/acme",
        headers=h,
        json={
            "plan": "license",
            "status": "paused",
            "enabled_features": {"complete_look": True, "style_owned": True, "tryon": True},
            "allowances": {"styling": {"limit": 20000, "hard": False}, "tryon": {"limit": 200, "hard": True}},
        },
    )
    assert response.status_code == 200, response.text
    detail = (await api.get(f"{PLATFORM}/brands/acme", headers=h)).json()
    assert detail["brand"]["plan"] == "license" and detail["brand"]["status"] == "paused"
    assert detail["brand"]["enabled_features"]["tryon"] is True
    assert detail["usage"]["features"]["tryon"]["limit"] == 200


@pytest.mark.asyncio
async def test_delete_needs_the_slug_and_a_fresh_code(api, clock, make_admin, make_brand, fresh):
    from app.models.brand import Brand

    await make_brand("acme")
    _, email, secret = await make_admin()
    h = await signed_in(api, clock, email, secret)

    no_confirm = await api.delete(f"{PLATFORM}/brands/acme?confirm=wrong", headers={**h, "X-Platform-Code": clock.code(secret)})
    assert no_confirm.status_code == 422
    no_code = await api.delete(f"{PLATFORM}/brands/acme?confirm=acme", headers=h)
    assert no_code.status_code == 403 and error_code(no_code) == "code_required"
    bad_code = await api.delete(f"{PLATFORM}/brands/acme?confirm=acme", headers={**h, "X-Platform-Code": "000000"})
    assert bad_code.status_code == 403 and error_code(bad_code) == "invalid_code"

    ok = await api.delete(f"{PLATFORM}/brands/acme?confirm=acme", headers={**h, "X-Platform-Code": clock.code(secret)})
    assert ok.status_code == 204
    assert (await fresh.execute(select(Brand).where(Brand.slug == "acme"))).first() is None
    await fresh.rollback()


@pytest.mark.asyncio
async def test_last_owner_guard_applies_to_admins_too(api, clock, make_admin, make_brand, pg):
    from app.models.brand_user import BrandUser

    brand = await make_brand("acme")
    owner = BrandUser(brand_id=brand.id, email="o@acme.example", role="owner", status="active")
    pg.add(owner)
    await pg.commit()
    _, email, secret = await make_admin()
    h = await signed_in(api, clock, email, secret)
    response = await api.delete(f"{PLATFORM}/brands/acme/users/{owner.id}", headers=h)
    assert response.status_code == 409 and error_code(response) == "last_owner"


# --- Admins -------------------------------------------------------------------


@pytest.mark.asyncio
async def test_admin_accounts(api, clock, make_admin):
    me_id, email, secret = await make_admin()
    h = await signed_in(api, clock, email, secret)

    # Adding an admin or changing one's status needs a fresh code (P6-01 L1).
    no_code_invite = await api.post(f"{PLATFORM}/admins", headers=h, json={"email": "new@magicmirror.example"})
    assert no_code_invite.status_code == 403 and error_code(no_code_invite) == "code_required"
    invited = await api.post(
        f"{PLATFORM}/admins", headers=with_code(h, clock, secret), json={"email": "new@magicmirror.example"}
    )
    assert invited.status_code == 201 and "#token=" in invited.json()["setup_url"]

    other_id, other, other_secret = await make_admin("second@magicmirror.example")
    other_h = await signed_in(api, clock, other, other_secret)

    self_disable = await api.patch(
        f"{PLATFORM}/admins/{me_id}", headers=with_code(h, clock, secret), json={"status": "disabled"}
    )
    assert self_disable.status_code == 409 and error_code(self_disable) == "last_admin"

    no_code_disable = await api.patch(f"{PLATFORM}/admins/{other_id}", headers=h, json={"status": "disabled"})
    assert no_code_disable.status_code == 403 and error_code(no_code_disable) == "code_required"
    disabled = await api.patch(
        f"{PLATFORM}/admins/{other_id}", headers=with_code(h, clock, secret), json={"status": "disabled"}
    )
    assert disabled.status_code == 200
    assert (await api.get(f"{PLATFORM}/me", headers=other_h)).status_code == 401

    no_code = await api.post(f"{PLATFORM}/admins/{other_id}/reset", headers=h)
    assert no_code.status_code == 403
    reset_self = await api.post(f"{PLATFORM}/admins/{me_id}/reset", headers=with_code(h, clock, secret))
    assert reset_self.status_code == 409


@pytest.mark.asyncio
async def test_wrong_step_up_codes_lock_the_admin(api, clock, make_admin):
    """P6-01 L1: wrong step-up codes count toward the sign-in lockout."""
    from app.core.limiter import limiter

    _, email, secret = await make_admin()
    h = await signed_in(api, clock, email, secret)
    limiter.enabled = True
    limiter.reset()
    try:
        for _ in range(5):
            bad = await api.post(
                f"{PLATFORM}/admins", headers={**h, "X-Platform-Code": "000000"}, json={"email": "x@magicmirror.example"}
            )
            assert bad.status_code == 403 and error_code(bad) == "invalid_code"
        locked = await api.post(
            f"{PLATFORM}/admins", headers=with_code(h, clock, secret), json={"email": "x@magicmirror.example"}
        )
        assert locked.status_code == 429 and error_code(locked) == "rate_limited"
        # The same budget guards sign-in.
        assert (await login(api, clock, email, secret)).status_code == 429
    finally:
        limiter.reset()
        limiter.enabled = False


# --- CLI and logs -------------------------------------------------------------


@pytest.mark.asyncio
async def test_cli_create_prints_a_setup_link(session_factory, monkeypatch, capsys):
    import argparse

    from app.cli import platform_admin as cli

    monkeypatch.setattr(cli, "AsyncSessionLocal", session_factory)
    code = await cli._run(argparse.Namespace(command="create", email="Cli@MagicMirror.example", name="Cli"))
    out = capsys.readouterr().out
    assert code == 0 and "cli@magicmirror.example" in out and "/admin/setup#token=" in out
    again = await cli._run(argparse.Namespace(command="create", email="cli@magicmirror.example", name=None))
    assert again == 1


@pytest.mark.asyncio
async def test_no_password_code_secret_or_token_in_logs(api, pg, clock, caplog, emails):
    caplog.set_level(logging.DEBUG)
    link = await create_link(pg)
    token = token_of(link.url)
    info = (await api.post(f"{PLATFORM}/auth/setup/start", json={"token": token})).json()
    code = clock.code(info["secret"])
    tokens = (
        await api.post(f"{PLATFORM}/auth/setup/complete", json={"token": token, "password": PASSWORD, "code": code})
    ).json()
    h = bearer(tokens["access_token"])
    await api.post(f"{PLATFORM}/brands", headers=h, json={"slug": "acme", "name": "Acme"})
    await api.post(f"{PLATFORM}/brands/acme/users", headers=h, json={"email": "o@acme.example", "role": "owner"})

    for secret in (token, info["secret"], code, PASSWORD, tokens["access_token"], tokens["refresh_token"], token_of(emails[-1])):
        assert secret not in caplog.text
    audit = [r.getMessage() for r in caplog.records if r.name == "b2b_platform_audit"]
    assert any('"platform_brand_create"' in line for line in audit)
    assert not any("@" in line for line in audit)
    setup = [json.loads(line) for line in audit if '"platform_setup_complete"' in line]
    assert len(setup) == 1 and setup[0]["admin_id"] == link.admin.id
