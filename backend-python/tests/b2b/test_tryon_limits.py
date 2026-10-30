"""Try-on daily caps and FASHN availability (Phase 3 security fixes M2, M3,
I4, L2, L3).

- M2 per-session and per-client (IP, IPv6 /64) daily caps, counted in
  Postgres, refused before the photo is read; they reset at UTC midnight.
- M2 a brand may use at most B2B_TRYON_BRAND_DAILY_SHARE of the global cap.
- M2 a FASHN bad-input result (400 invalid_image) leaves the shared caps
  (global, brand share) but still counts toward the per-session and
  per-client caps; the brand unit stays spent.
- M3 FASHN not configured: 503 before the body is read, nothing counted.
- I4 the session deleted while FASHN runs: 200, completion without session.
- L2/L3 the FASHN client ignores proxy env vars and logs no prediction ids.

Real Postgres (TEST_DATABASE_URL) and the real app; FASHN is the real
``FashnService`` on the fake transport; the catalog fetch is replaced.
"""

import asyncio
import base64
import logging
from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Any, Dict, List, Optional

import httpx
import pytest
import pytest_asyncio
from PIL import Image
from sqlalchemy import delete, select

from app.core import safe_fetch
from app.models.brand_event import BrandEvent
from app.models.brand_session import BrandSession
from app.models.brand_usage import BrandUsage
from app.services import brand_tryon_service, fashn_service
from app.services.fashn_service import FashnService
from tests.b2b.conftest import B2B, _db_override, bearer, rows
from tests.fakes.fashn_fake import PREDICTION_ID, fashn_transport

pytestmark = pytest.mark.asyncio

CONSENT = "2026-11"
RESULT_B64 = base64.b64encode(b"\xff\xd8\xff-fake-tryon-result").decode()
COMPLETED = [{"status": "completed", "output": [RESULT_B64]}]
POSE_ERROR = [{"status": "failed", "error": {"name": "PoseError"}}]
CLIENT_A = "203.0.113.7"
CLIENT_B = "198.51.100.9"


def png() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (64, 96), (180, 140, 120)).save(buffer, "PNG")
    return buffer.getvalue()


def garment_jpeg() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (60, 80), (10, 90, 200)).save(buffer, "JPEG")
    return buffer.getvalue()


def form(sku: str = "TOP-1") -> Dict[str, Any]:
    return {
        "files": {"person_image": ("me.png", png(), "image/png")},
        "data": {"sku": sku},
    }


def code_of(response: httpx.Response) -> Optional[str]:
    if response.status_code == 200:
        return "ok"
    return response.json()["error"]["code"]


# --- Fixtures -------------------------------------------------------------------


class Fashn:
    """FASHN on the fake transport; ``statuses`` is the next try-on's script."""

    def __init__(self) -> None:
        self.statuses: List[dict] = list(COMPLETED)
        self.api_key = "fashn-test-key"
        self.made = 0

    def service(self) -> FashnService:
        self.made += 1
        return FashnService(
            api_key=self.api_key, transport=fashn_transport(list(self.statuses))
        )


@pytest.fixture
def fashn(monkeypatch) -> Fashn:
    fake = Fashn()
    monkeypatch.setattr(fashn_service, "POLL_INTERVAL_SECONDS", 0)
    monkeypatch.setattr(brand_tryon_service, "make_fashn_service", fake.service)
    return fake


@pytest.fixture(autouse=True)
def catalog(monkeypatch):
    async def fetch(url, image_hosts, **kwargs):
        return garment_jpeg()

    monkeypatch.setattr(safe_fetch, "fetch_catalog_image", fetch)


@pytest.fixture
def caps(b2b_settings, monkeypatch):
    """``caps(global_cap=..., share=..., per_session=..., per_ip=...)``"""

    def set_caps(global_cap=25, share=0.5, per_session=3, per_ip=5):
        monkeypatch.setattr(b2b_settings, "B2B_TRYON_DAILY_GLOBAL_CAP", global_cap)
        monkeypatch.setattr(b2b_settings, "B2B_TRYON_BRAND_DAILY_SHARE", share)
        monkeypatch.setattr(b2b_settings, "B2B_TRYON_PER_SESSION_PER_DAY", per_session)
        monkeypatch.setattr(b2b_settings, "B2B_TRYON_PER_IP_PER_DAY", per_ip)

    set_caps()
    return set_caps


@pytest_asyncio.fixture
async def clients(session_factory):
    """``client = await clients(ip)``: an API client whose requests come from
    ``ip`` (the address client_address keys the per-IP cap on)."""
    from app.core.database import get_db
    from app.main import app

    app.dependency_overrides[get_db] = _db_override(session_factory)
    opened: List[httpx.AsyncClient] = []

    async def factory(ip: str) -> httpx.AsyncClient:
        client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=(ip, 40000)),
            base_url="http://localhost",
        )
        opened.append(client)
        return client

    try:
        yield factory
    finally:
        for client in opened:
            await client.aclose()
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def shop(pg, make_brand, make_session, make_product):
    """``brand = await shop("acme")``; ``auth, session = await visit(brand)``."""

    async def factory(slug: str = "acme", **fields: Any):
        values: Dict[str, Any] = dict(
            enabled_features={"complete_look": True, "tryon": True},
            image_hosts=["img.shop.example"],
            consent_version=CONSENT,
            allowances={"tryon": {"limit": 1000, "hard": True}},
        )
        values.update(fields)
        brand = await make_brand(slug, **values)
        await make_product(
            brand,
            "TOP-1",
            category="top",
            tryon_category="tops",
            image_url="https://img.shop.example/i/TOP-1.jpg",
        )
        return brand

    return factory


@pytest.fixture
def visit(pg, make_session):
    async def factory(brand):
        created = await make_session(brand)
        await brand_tryon_service.consent(pg, created.session, brand, CONSENT)
        return bearer(created.response.session_token), created.session

    return factory


@pytest.fixture
def reader_spy(monkeypatch):
    """Counts how often /tryon reads a request body."""
    from app.api.routes import b2b_widget

    real = b2b_widget._read_image_form
    calls = {"n": 0}

    async def spy(*args, **kwargs):
        calls["n"] += 1
        return await real(*args, **kwargs)

    monkeypatch.setattr(b2b_widget, "_read_image_form", spy)
    return calls


@pytest.fixture
def clock(monkeypatch):
    """``clock.now = datetime(...)`` sets the try-on caps' clock."""

    class Clock:
        now = datetime.now(timezone.utc)

    fake = Clock()
    monkeypatch.setattr(brand_tryon_service, "utc_now", lambda: fake.now)
    return fake


async def units(db, brand) -> int:
    found = await rows(db, BrandUsage, brand_id=brand.id, feature="tryon")
    return sum(r.count for r in found)


async def tryon_events(db, brand=None) -> List[BrandEvent]:
    query = select(BrandEvent).where(BrandEvent.type.like("tryon_%"))
    if brand is not None:
        query = query.where(BrandEvent.brand_id == brand.id)
    return list((await db.execute(query.order_by(BrandEvent.id))).scalars())


async def post(client, auth) -> httpx.Response:
    return await client.post(f"{B2B}/tryon", headers=auth, **form())


# --- Per-session cap ------------------------------------------------------------


async def test_fourth_tryon_of_a_session_in_a_day_is_429_before_the_body_is_read(
    pg, fresh, clients, shop, visit, fashn, caps, reader_spy
):
    caps(per_ip=0)
    brand = await shop()
    auth, _ = await visit(brand)
    client = await clients(CLIENT_A)

    codes = [code_of(await post(client, auth)) for _ in range(3)]
    assert codes == ["ok"] * 3
    reads = reader_spy["n"]
    made = fashn.made

    blocked = await post(client, auth)

    assert blocked.status_code == 429, blocked.text
    error = blocked.json()["error"]
    assert error["code"] == "rate_limited"
    assert 0 < error["retry_after"] <= 86400
    assert blocked.headers["retry-after"] == str(error["retry_after"])
    assert reader_spy["n"] == reads  # refused before the photo was read
    assert fashn.made == made
    assert await units(fresh, brand) == 3


async def test_per_session_cap_is_enforced_inside_reserve(
    pg, fresh, session_factory, shop, visit, caps
):
    caps(per_ip=0)
    brand = await shop()
    _, session = await visit(brand)
    async with session_factory() as db:
        for _ in range(3):
            await brand_tryon_service.reserve(db, session, brand, "TOP-1")

        with pytest.raises(Exception) as caught:
            await brand_tryon_service.reserve(db, session, brand, "TOP-1")

    assert getattr(caught.value, "code", None) == "rate_limited"
    assert await units(fresh, brand) == 3
    assert len(await tryon_events(fresh, brand)) == 3


# --- Per-IP cap -----------------------------------------------------------------


async def test_per_ip_cap_spans_sessions_and_brands(
    pg, fresh, clients, shop, visit, fashn, caps, reader_spy
):
    caps(per_session=3, per_ip=5)
    acme = await shop("acme")
    beta = await shop("beta")
    client_a = await clients(CLIENT_A)
    client_b = await clients(CLIENT_B)
    auth_1, _ = await visit(acme)
    auth_2, _ = await visit(beta)
    auth_3, _ = await visit(acme)

    codes = [code_of(await post(client_a, auth_1)) for _ in range(3)]
    codes += [code_of(await post(client_a, auth_2)) for _ in range(2)]
    assert codes == ["ok"] * 5
    reads = reader_spy["n"]

    blocked = await post(client_a, auth_3)  # a new session, same IP

    assert code_of(blocked) == "rate_limited"
    assert blocked.json()["error"]["retry_after"] > 0
    assert reader_spy["n"] == reads
    # Another client is not affected.
    assert code_of(await post(client_b, auth_3)) == "ok"


async def test_ipv6_clients_in_one_64_share_the_cap(
    pg, clients, shop, visit, fashn, caps
):
    caps(per_session=0, per_ip=2)
    brand = await shop()
    first = await clients("2001:db8:1:2::10")
    second = await clients("2001:db8:1:2:ffff::1")  # same /64
    other = await clients("2001:db8:1:3::10")  # another /64

    assert code_of(await post(first, (await visit(brand))[0])) == "ok"
    assert code_of(await post(second, (await visit(brand))[0])) == "ok"
    assert code_of(await post(second, (await visit(brand))[0])) == "rate_limited"
    assert code_of(await post(other, (await visit(brand))[0])) == "ok"


async def test_events_hold_a_daily_hash_never_the_ip(
    pg, fresh, clients, shop, visit, fashn, caps, clock
):
    brand = await shop()
    client = await clients(CLIENT_A)
    auth, _ = await visit(brand)
    assert code_of(await post(client, auth)) == "ok"

    started = [e for e in await tryon_events(fresh, brand) if e.type == "tryon_started"]
    assert len(started) == 1
    payload = started[0].payload
    assert set(payload) == {"client"}
    assert CLIENT_A not in str(payload)
    assert len(payload["client"]) == 32
    assert payload["client"] == brand_tryon_service.client_hash(CLIENT_A, clock.now)
    tomorrow = clock.now + timedelta(days=1)
    assert brand_tryon_service.client_hash(CLIENT_A, tomorrow) != payload["client"]
    assert brand_tryon_service.client_hash(CLIENT_B, clock.now) != payload["client"]


async def test_per_ip_cap_holds_under_concurrency(
    pg, session_factory, shop, visit, caps
):
    """10 concurrent reservations from one client IP over 10 sessions, per-IP
    cap 4: the advisory lock lets exactly 4 through."""
    caps(global_cap=100, share=1, per_session=3, per_ip=4)
    brand = await shop()
    sessions = [(await visit(brand))[1] for _ in range(10)]

    async def attempt(session: BrandSession) -> str:
        async with session_factory() as db:
            try:
                await brand_tryon_service.reserve(
                    db, session, brand, "TOP-1", client_ip=CLIENT_A
                )
                return "ok"
            except Exception as exc:  # B2BError
                return getattr(exc, "code", type(exc).__name__)

    results = await asyncio.gather(*(attempt(s) for s in sessions))

    assert results.count("ok") == 4
    assert set(results) == {"ok", "rate_limited"}
    async with session_factory() as db:
        assert await units(db, brand) == 4


# --- UTC day reset --------------------------------------------------------------


async def test_caps_reset_at_the_next_utc_midnight(
    pg, fresh, clients, shop, visit, fashn, caps, clock
):
    caps(per_session=3, per_ip=5)
    brand = await shop()
    client = await clients(CLIENT_A)
    auth, _ = await visit(brand)
    today = datetime.now(timezone.utc).replace(
        hour=23, minute=0, second=0, microsecond=0
    )
    clock.now = today
    assert [code_of(await post(client, auth)) for _ in range(3)] == ["ok"] * 3

    blocked = await post(client, auth)
    assert code_of(blocked) == "rate_limited"
    assert blocked.json()["error"]["retry_after"] == 3600

    clock.now = today + timedelta(hours=1, minutes=5)  # 00:05 the next day
    assert code_of(await post(client, auth)) == "ok"


# --- Brand share of the global cap ----------------------------------------------


@pytest.mark.parametrize(
    "global_cap, share, expected",
    [(25, 0.5, 12), (4, 0.5, 2), (1, 0.5, 1), (3, 0.0, 1), (10, 1.0, 10)],
)
async def test_brand_daily_cap(caps, global_cap, share, expected):
    caps(share=share)
    assert brand_tryon_service.brand_daily_cap(global_cap) == expected


async def test_one_brand_cannot_take_more_than_its_share(
    pg, fresh, clients, shop, visit, fashn, caps, reader_spy
):
    caps(global_cap=4, share=0.5, per_session=0, per_ip=0)
    acme = await shop("acme")
    beta = await shop("beta")
    client = await clients(CLIENT_A)

    codes = [code_of(await post(client, (await visit(acme))[0])) for _ in range(2)]
    assert codes == ["ok", "ok"]
    reads = reader_spy["n"]

    blocked = await post(client, (await visit(acme))[0])

    assert code_of(blocked) == "tryon_capacity"
    assert reader_spy["n"] == reads
    assert await units(fresh, acme) == 2
    # The other brand still has its share of the global cap.
    assert code_of(await post(client, (await visit(beta))[0])) == "ok"
    assert code_of(await post(client, (await visit(beta))[0])) == "ok"
    assert code_of(await post(client, (await visit(beta))[0])) == "tryon_capacity"


async def test_brand_share_is_enforced_inside_reserve(
    pg, fresh, session_factory, shop, visit, caps
):
    caps(global_cap=4, share=0.5, per_session=0, per_ip=0)
    brand = await shop()
    sessions = [(await visit(brand))[1] for _ in range(3)]
    async with session_factory() as db:
        for session in sessions[:2]:
            await brand_tryon_service.reserve(db, session, brand, "TOP-1")

        with pytest.raises(Exception) as caught:
            await brand_tryon_service.reserve(db, sessions[2], brand, "TOP-1")

    assert getattr(caught.value, "code", None) == "tryon_capacity"
    assert await units(fresh, brand) == 2


# --- Bad input leaves the shared caps, not the per-client ones -------------------


async def test_fashn_bad_input_leaves_the_shared_caps_but_not_the_client_caps(
    pg, fresh, clients, shop, visit, fashn, caps
):
    # Global cap 1: a bad-photo start must not use it up for every brand.
    caps(global_cap=1, share=1, per_session=2, per_ip=2)
    brand = await shop()
    client = await clients(CLIENT_A)
    auth, _ = await visit(brand)

    fashn.statuses = list(POSE_ERROR)
    bad = await post(client, auth)
    assert bad.status_code == 400 and code_of(bad) == "invalid_image"

    fashn.statuses = list(COMPLETED)
    good = await post(client, auth)  # the shared global cap of 1 is still free
    assert good.status_code == 200, good.text

    events = await tryon_events(fresh, brand)
    assert [(e.type, e.payload and e.payload.get("outcome")) for e in events] == [
        ("tryon_started", "invalid_image"),
        ("tryon_started", None),
        ("tryon_completed", None),
    ]
    # The bad start keeps its client hash so the per-client caps still see it.
    assert set(events[0].payload) == {"client", "outcome"}
    # The brand allowance policy is unchanged: both FASHN calls cost a unit.
    assert await units(fresh, brand) == 2


async def test_bad_photos_still_use_up_the_per_session_and_per_client_caps(
    pg, fresh, clients, shop, visit, fashn, caps
):
    """Repeated bad photos must not spend brand units past the client caps."""
    caps(global_cap=50, share=1, per_session=2, per_ip=3)
    brand = await shop()
    client = await clients(CLIENT_A)

    auth, _ = await visit(brand)
    for _ in range(2):
        fashn.statuses = list(POSE_ERROR)
        assert code_of(await post(client, auth)) == "invalid_image"
    assert code_of(await post(client, auth)) == "rate_limited"  # session cap

    auth2, _ = await visit(brand)
    fashn.statuses = list(POSE_ERROR)
    assert code_of(await post(client, auth2)) == "invalid_image"
    assert code_of(await post(client, auth2)) == "rate_limited"  # IP cap of 3
    assert await units(fresh, brand) == 3


async def test_other_fashn_failures_still_count(
    pg, fresh, clients, shop, visit, fashn, caps
):
    caps(global_cap=1, share=1)
    brand = await shop()
    client = await clients(CLIENT_A)
    auth, _ = await visit(brand)
    fashn.statuses = [{"status": "failed", "error": {"name": "InternalServerError"}}]

    assert code_of(await post(client, auth)) == "tryon_unavailable"
    assert code_of(await post(client, auth)) == "tryon_capacity"


# --- FASHN not configured (M3) --------------------------------------------------


async def test_fashn_not_configured_is_503_before_the_body_and_costs_nothing(
    pg, fresh, clients, shop, visit, fashn, caps, reader_spy
):
    fashn.api_key = ""
    brand = await shop()
    client = await clients(CLIENT_A)
    auth, _ = await visit(brand)

    response = await post(client, auth)

    assert response.status_code == 503, response.text
    assert code_of(response) == "tryon_unavailable"
    assert reader_spy["n"] == 0
    assert await units(fresh, brand) == 0
    assert await tryon_events(fresh, brand) == []


async def test_service_refuses_unconfigured_fashn_before_counting(
    pg, fresh, shop, visit, caps
):
    brand = await shop()
    _, session = await visit(brand)

    with pytest.raises(Exception) as caught:
        await brand_tryon_service.tryon(
            pg, session, brand, b"jpeg", "TOP-1", fashn=FashnService(api_key="")
        )

    assert getattr(caught.value, "code", None) == "tryon_unavailable"
    assert await units(fresh, brand) == 0
    assert await tryon_events(fresh, brand) == []


# --- Session deleted while FASHN runs (I4) ---------------------------------------


async def test_session_deleted_during_fashn_still_returns_the_image(
    pg, fresh, session_factory, clients, shop, visit, caps, monkeypatch
):
    monkeypatch.setattr(fashn_service, "POLL_INTERVAL_SECONDS", 0)
    brand = await shop()
    client = await clients(CLIENT_A)
    auth, session = await visit(brand)

    class DeletingFashn(FashnService):
        async def try_on(self, *args, **kwargs):
            async with session_factory() as db:  # DELETE /session meanwhile
                await db.execute(
                    delete(BrandSession).where(BrandSession.id == session.id)
                )
                await db.commit()
            return await super().try_on(*args, **kwargs)

    monkeypatch.setattr(
        brand_tryon_service,
        "make_fashn_service",
        lambda: DeletingFashn(api_key="k", transport=fashn_transport(list(COMPLETED))),
    )

    response = await post(client, auth)

    assert response.status_code == 200, response.text
    assert response.json()["image"] == "data:image/jpeg;base64," + RESULT_B64
    events = await tryon_events(fresh, brand)
    assert [(e.type, e.session_id) for e in events] == [
        ("tryon_started", None),  # FK ON DELETE SET NULL
        ("tryon_completed", None),
    ]


# --- FASHN client (L2, L3) ------------------------------------------------------


async def test_fashn_client_ignores_proxy_env_and_logs_no_prediction_id(
    monkeypatch, caplog
):
    monkeypatch.setattr(fashn_service, "POLL_INTERVAL_SECONDS", 0)
    seen: Dict[str, Any] = {}
    real_client = httpx.AsyncClient

    def client(*args, **kwargs):
        seen.update(kwargs)
        return real_client(*args, **kwargs)

    monkeypatch.setattr(fashn_service.httpx, "AsyncClient", client)
    service = FashnService(api_key="k", transport=fashn_transport(list(COMPLETED)))

    with caplog.at_level(logging.DEBUG, logger="app.services.fashn_service"):
        result = await service.try_on(garment_jpeg(), garment_jpeg())

    assert result == "data:image/jpeg;base64," + RESULT_B64
    assert seen.get("trust_env") is False
    assert "FASHN try-on" in caplog.text
    assert PREDICTION_ID not in caplog.text
    assert fashn_service._log_id(PREDICTION_ID) in caplog.text
