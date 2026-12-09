"""
Auth and webhook security fixes (security audit 2026-11-27, HIGH findings).

1. Password change/reset revokes every token, including ones the server never
   saw again (a stolen refresh token): tokens carry iat and a per-user
   "revoked before" marker in Redis rejects anything issued earlier.
2. Account pre-hijacking: a Google/Apple sign-in that lands on an existing,
   never-verified email account drops that account's password and revokes
   its tokens before linking.
3. RevenueCat webhook refuses every request when its secret is unset, and
   compares the secret in constant time.

No database or Redis: the cache and the session are small fakes.

Run from backend-python/:  pytest tests/test_auth_security_fixes.py
"""

import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

os.environ.setdefault("SECRET_KEY", "test-secret-key-" + "x" * 32)
os.environ.setdefault("CLAUDE_API_KEY", "test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/test")

import jwt  # noqa: E402
import pytest  # noqa: E402
from fastapi import FastAPI, HTTPException  # noqa: E402
from fastapi.security import HTTPAuthorizationCredentials  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api.dependencies import auth as auth_deps  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.security import (  # noqa: E402
    create_access_token,
    create_refresh_token,
    get_password_hash,
)
from app.services import auth_service as auth_service_module  # noqa: E402
from app.services.auth_service import AuthService  # noqa: E402
from app.services.token_blacklist_service import token_blacklist_service  # noqa: E402

settings = get_settings()

pytestmark = pytest.mark.filterwarnings("ignore::DeprecationWarning")
asyncio_test = pytest.mark.asyncio


# --- fakes --------------------------------------------------------------------


class FakeCache:
    """Dict-backed stand-in for CacheService (get/set, plus redis_client.get)."""

    def __init__(self, fail_set: bool = False, redis_down: bool = False):
        self.data = {}
        self.fail_set = fail_set
        self._initialized = True
        self.redis_client = None if redis_down else SimpleNamespace(get=self._raw_get)

    async def initialize(self):
        self._initialized = True

    async def _raw_get(self, key):
        return self.data.get(key)

    async def get(self, key):
        value = self.data.get(key)
        return int(value) if value is not None and str(value).isdigit() else value

    async def set(self, key, value, ttl=None):
        if self.fail_set:
            return False
        self.data[key] = value
        return True


class FakeResult:
    def __init__(self, obj):
        self._obj = obj

    def scalar_one_or_none(self):
        return self._obj


class FakeDB:
    """Returns the same object for every query and counts commits."""

    def __init__(self, obj):
        self.obj = obj
        self.commits = 0

    async def execute(self, _stmt):
        return FakeResult(self.obj)

    async def commit(self):
        self.commits += 1

    async def refresh(self, _obj):
        pass


def _user(**overrides):
    fields = dict(
        id=7,
        email="victim@example.com",
        password=get_password_hash("old-password-123"),
        is_active=True,
        email_verified_at=datetime.now(timezone.utc),
        google_id=None,
        apple_id=None,
        provider="email",
    )
    fields.update(overrides)
    return SimpleNamespace(**fields)


def _token_issued_at(token_type: str, issued: datetime, user_id: int = 7) -> str:
    payload = {
        "sub": str(user_id),
        "type": token_type,
        "iat": issued,
        "iat_ms": int(issued.timestamp() * 1000),
        "exp": issued + timedelta(days=1),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


@pytest.fixture
def cache(monkeypatch):
    fake = FakeCache()
    monkeypatch.setattr(token_blacklist_service, "cache_service", fake)
    return fake


async def _revoke_at(cache: FakeCache, user_id: int, when: datetime):
    cache.data[token_blacklist_service.revoked_before_prefix + str(user_id)] = str(
        int(when.timestamp() * 1000)
    )


# --- 1. revocation marker -----------------------------------------------------


def test_new_tokens_carry_iat_ms():
    for token in (create_access_token("7"), create_refresh_token("7")):
        claims = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        assert isinstance(claims["iat_ms"], int)


@asyncio_test
async def test_marker_rejects_older_same_ms_and_missing_iat(cache):
    now_ms = int(datetime.now(timezone.utc).timestamp() * 1000)
    assert not await token_blacklist_service.is_issued_before_revocation(7, now_ms - 100)

    await token_blacklist_service.revoke_all_user_tokens(7)
    marker = int(cache.data[token_blacklist_service.revoked_before_prefix + "7"])

    assert await token_blacklist_service.is_issued_before_revocation(7, marker - 1)
    assert await token_blacklist_service.is_issued_before_revocation(7, marker)
    assert await token_blacklist_service.is_issued_before_revocation(7, None)
    assert not await token_blacklist_service.is_issued_before_revocation(7, marker + 1)
    assert not await token_blacklist_service.is_issued_before_revocation(8, marker - 1)
    # A token created right after revoking is newer than the marker
    fresh = jwt.decode(create_access_token("7"), settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    assert not await token_blacklist_service.is_issued_before_revocation(7, fresh["iat_ms"])


@asyncio_test
async def test_revocation_check_fails_closed_when_redis_down(monkeypatch):
    monkeypatch.setattr(token_blacklist_service, "cache_service", FakeCache(redis_down=True))
    with pytest.raises(RuntimeError):
        await token_blacklist_service.is_issued_before_revocation(7, 0)

    user = _user()
    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=create_access_token("7"))
    with pytest.raises(HTTPException) as exc:
        await auth_deps.get_current_user(credentials=creds, db=FakeDB(user))
    assert exc.value.status_code == 503
    with pytest.raises(HTTPException) as exc:
        await AuthService.refresh_access_token(create_refresh_token("7"), FakeDB(user))
    assert exc.value.status_code == 401


@asyncio_test
async def test_revoke_raises_when_marker_not_stored(monkeypatch):
    monkeypatch.setattr(token_blacklist_service, "cache_service", FakeCache(fail_set=True))
    with pytest.raises(RuntimeError):
        await token_blacklist_service.revoke_all_user_tokens(7)


@asyncio_test
async def test_get_current_user_rejects_token_issued_before_revocation(cache):
    user = _user()
    old = _token_issued_at("access", datetime.now(timezone.utc) - timedelta(minutes=5))
    await token_blacklist_service.revoke_all_user_tokens(user.id)

    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=old)
    with pytest.raises(HTTPException) as exc:
        await auth_deps.get_current_user(credentials=creds, db=FakeDB(user))
    assert exc.value.status_code == 401
    assert await auth_deps.get_current_user_optional(credentials=creds, db=FakeDB(user)) is None

    fresh = HTTPAuthorizationCredentials(scheme="Bearer", credentials=create_access_token("7"))
    assert await auth_deps.get_current_user(credentials=fresh, db=FakeDB(user)) is user


@asyncio_test
async def test_refresh_rejects_token_issued_before_revocation(cache):
    user = _user()
    old = _token_issued_at("refresh", datetime.now(timezone.utc) - timedelta(days=3))
    await _revoke_at(cache, user.id, datetime.now(timezone.utc))

    with pytest.raises(HTTPException) as exc:
        await AuthService.refresh_access_token(old, FakeDB(user))
    assert exc.value.status_code == 401


@asyncio_test
async def test_change_password_revokes_and_returns_working_tokens(cache):
    user = _user()
    old_refresh = _token_issued_at("refresh", datetime.now(timezone.utc) - timedelta(days=1))
    db = FakeDB(user)

    tokens = await AuthService.change_password(user.id, "old-password-123", "new-password-456", db)

    assert tokens is not None
    assert db.commits == 1
    with pytest.raises(HTTPException):
        await AuthService.refresh_access_token(old_refresh, FakeDB(user))
    fresh = HTTPAuthorizationCredentials(scheme="Bearer", credentials=tokens.access_token)
    assert await auth_deps.get_current_user(credentials=fresh, db=FakeDB(user)) is user


@asyncio_test
async def test_change_password_wrong_current_password_changes_nothing(cache):
    user = _user()
    before = user.password
    assert await AuthService.change_password(user.id, "wrong", "new-password-456", FakeDB(user)) is None
    assert user.password == before
    assert cache.data == {}


@asyncio_test
async def test_change_password_keeps_old_password_when_revocation_fails(monkeypatch):
    monkeypatch.setattr(token_blacklist_service, "cache_service", FakeCache(fail_set=True))
    user = _user()
    before = user.password
    db = FakeDB(user)
    with pytest.raises(HTTPException) as exc:
        await AuthService.change_password(user.id, "old-password-123", "new-password-456", db)
    assert exc.value.status_code == 503
    assert user.password == before
    assert db.commits == 0


@asyncio_test
async def test_password_reset_revokes_all_tokens(cache, monkeypatch):
    import hashlib

    from app.services import cache_service as cache_service_module

    raw = "reset-token"
    reset_store = FakeCache()
    reset_store.data[f"password_reset:{hashlib.sha256(raw.encode()).hexdigest()}"] = "7"

    async def _delete(key):
        reset_store.data.pop(key, None)

    reset_store.delete = _delete
    monkeypatch.setattr(cache_service_module, "CacheService", lambda: reset_store)

    user = _user()
    assert await AuthService.confirm_password_reset(raw, "new-password-456", FakeDB(user))
    assert await token_blacklist_service.is_issued_before_revocation(
        user.id, int(datetime.now(timezone.utc).timestamp() * 1000) - 60_000
    )


# --- 2. account pre-hijacking -------------------------------------------------


@asyncio_test
async def test_social_login_on_unverified_account_drops_password_and_revokes(cache):
    squatter = _user(email_verified_at=None)
    attacker_refresh = _token_issued_at("refresh", datetime.now(timezone.utc) - timedelta(hours=1))

    user, tokens, is_new = await AuthService.register_social_user(
        provider="google", provider_id="g-123", email=squatter.email, name="Victim",
        db=FakeDB(squatter),
    )

    assert not is_new
    assert user.password is None
    assert user.google_id == "g-123"
    assert user.email_verified_at is not None
    with pytest.raises(HTTPException):
        await AuthService.refresh_access_token(attacker_refresh, FakeDB(user))
    fresh = HTTPAuthorizationCredentials(scheme="Bearer", credentials=tokens.access_token)
    assert await auth_deps.get_current_user(credentials=fresh, db=FakeDB(user)) is user


@asyncio_test
async def test_social_login_on_verified_account_keeps_password_and_sessions(cache):
    owner = _user()
    before = owner.password

    user, _tokens, _ = await AuthService.register_social_user(
        provider="apple", provider_id="a-1", email=owner.email, name="Owner", db=FakeDB(owner),
    )

    assert user.password == before
    assert cache.data == {}


class LookupDB(FakeDB):
    """Answers provider-id lookups and email lookups from separate rows."""

    def __init__(self, by_provider_id=None, by_email=None):
        super().__init__(None)
        self.answers = [by_provider_id, by_email]
        self.added = []

    async def execute(self, _stmt):
        return FakeResult(self.answers.pop(0) if self.answers else None)

    def add(self, obj):
        obj.id = 99
        self.added.append(obj)


@asyncio_test
async def test_social_login_without_email_never_matches_by_email(cache):
    victim = _user(email="victim@example.com")
    db = LookupDB(by_provider_id=None, by_email=victim)

    user, _tokens, is_new = await AuthService.register_social_user(
        provider="apple", provider_id="attacker-sub", email=None, name="", db=db,
    )

    assert is_new
    assert user is not victim
    assert user.email == "attacker-sub@privaterelay.appleid.com"


@asyncio_test
async def test_social_login_prefers_provider_id_match(cache):
    linked = _user(apple_id="a-1", email="a-1@privaterelay.appleid.com")
    user, _tokens, is_new = await AuthService.register_social_user(
        provider="apple", provider_id="a-1", email=None, name="", db=LookupDB(by_provider_id=linked),
    )
    assert not is_new
    assert user is linked


@pytest.mark.parametrize(
    "payload, expected_email",
    [
        ({"sub": "s1", "email": "victim@example.com", "email_verified": "true"}, "victim@example.com"),
        ({"sub": "s1", "email": "victim@example.com", "email_verified": True}, "victim@example.com"),
        ({"sub": "s1", "email": "victim@example.com", "email_verified": "false"}, None),
        ({"sub": "s1", "email": "victim@example.com"}, None),
        ({"sub": "s1"}, None),
    ],
)
def test_apple_route_uses_only_signed_verified_email(monkeypatch, payload, expected_email):
    from app.api.routes import auth as auth_routes
    from app.core.database import get_db
    from app.core.limiter import limiter

    async def _verified(_token):
        return payload

    seen = {}

    async def _register(provider, provider_id, email, name, db):
        seen["email"] = email
        return _user(), SimpleNamespace(access_token="a", token_type="bearer", refresh_token="r"), False

    monkeypatch.setattr(auth_routes, "verify_apple_id_token", _verified)
    monkeypatch.setattr(auth_routes.AuthService, "register_social_user", _register)
    monkeypatch.setattr(auth_routes, "UserResponse", SimpleNamespace(model_validate=lambda _u: {}))
    monkeypatch.setattr(limiter, "enabled", False)
    app = FastAPI()
    app.include_router(auth_routes.router)

    async def _no_db():
        yield FakeDB(None)

    app.dependency_overrides[get_db] = _no_db
    path = next(r.path for r in auth_routes.router.routes if r.path.endswith("/oauth/apple"))
    body = {"id_token": "x", "email": "victim@example.com"}  # client-supplied email is ignored
    assert TestClient(app).post(path, json=body).status_code == 200
    assert seen["email"] == expected_email


# --- 3. RevenueCat webhook ----------------------------------------------------


def _webhook_client(monkeypatch, secret: str):
    from app.api.routes import subscriptions
    from app.core.database import get_db

    monkeypatch.setattr(
        subscriptions, "get_settings", lambda: SimpleNamespace(REVENUECAT_WEBHOOK_SECRET=secret)
    )
    app = FastAPI()
    app.include_router(subscriptions.router)

    async def _no_db():
        yield FakeDB(None)

    app.dependency_overrides[get_db] = _no_db
    return TestClient(app)


TEST_EVENT = {"event": {"type": "TEST"}}
GRANT_EVENT = {"event": {"type": "INITIAL_PURCHASE", "app_user_id": "7"}}


def subscriptions_router():
    from app.api.routes import subscriptions

    return subscriptions.router


def _webhook_path(client) -> str:
    # The router's own routes, not client.app.routes: FastAPI >= 0.164 lists an
    # included router there as one wrapper object without a path.
    return next(r.path for r in subscriptions_router().routes if r.path.endswith("/webhook/revenuecat"))


def test_revenuecat_webhook_refuses_everything_when_secret_unset(monkeypatch):
    client = _webhook_client(monkeypatch, "")
    path = _webhook_path(client)
    assert client.post(path, json=GRANT_EVENT).status_code == 503
    assert client.post(path, json=GRANT_EVENT, headers={"Authorization": ""}).status_code == 503


def test_revenuecat_webhook_checks_secret(monkeypatch):
    client = _webhook_client(monkeypatch, "rc-secret")
    path = _webhook_path(client)
    assert client.post(path, json=GRANT_EVENT).status_code == 401
    assert client.post(path, json=GRANT_EVENT, headers={"Authorization": "wrong"}).status_code == 401
    ok = client.post(path, json=TEST_EVENT, headers={"Authorization": "rc-secret"})
    assert ok.status_code == 200
