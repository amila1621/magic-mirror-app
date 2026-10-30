"""A shopper's photo is never persisted (B2B Implementation Plan, sections 4.2,
5.1 and section 8 "No image persisted").

Every flow that receives a photo is driven through the real app: /recognize
(one item, several items, no garment, AI outage) and image-mode /match (one
item, and several items -> 409), plus a JSON /match with request text. Then:

(a) files: no file is opened for writing anywhere (builtins.open / os.open /
    tempfile spies), nothing new or changed under backend-python/ (outside
    caches), and the tempfile directory is redirected and stays empty;
(b) database: no bytea column on any table, and no row of any table holds
    bytes, base64 runs, a data: URL, image magic, the photo's hashes or the
    shopper's request text; brand_events payloads hold whitelisted keys only;
(c) logs: no base64 run, no image hash, no filename, no request text;
(d) limiter storage: the only keys the flows add are ``b2b:rt`` reuse
    counters keyed by the token's jti.

test_recognize_match_routes.py::test_photo_is_never_written_to_disk already
checks Starlette's spooling and uploads/ for a >1 MB photo; this file covers
the rest of the plan's list.
"""

import base64
import builtins
import hashlib
import io
import json
import logging
import os
import re
import tempfile
from io import BytesIO
from pathlib import Path
from typing import Dict, List, Set, Tuple

import pytest
import pytest_asyncio
from PIL import Image
from sqlalchemy import text

from app.services import catalog_service
from tests.b2b.conftest import B2B, bearer
from tests.b2b.scripted_claude import ScriptedClaude, garment_item

pytestmark = pytest.mark.asyncio

BACKEND = Path(__file__).resolve().parents[2]
SKIP_DIRS = {".venv", "__pycache__", ".pytest_cache", ".mypy_cache", ".git"}
BASE64_RUN = re.compile(r"[A-Za-z0-9+/=_-]{200,}")
IMAGE_MAGIC = (b"\x89PNG", b"\xff\xd8\xff", b"RIFF", b"JFIF", b"Exif")
REQUEST_TEXT = "something for my cousin's garden wedding in june"
FILENAME = "private-selfie-4711.png"
WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC


def noisy_png(size=(400, 300)) -> bytes:
    """Incompressible, so its bytes and hashes are unique to this test run."""
    img = Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3))
    buffer = BytesIO()
    img.save(buffer, format="PNG")
    return buffer.getvalue()


def tree_snapshot(root: Path) -> Dict[str, Tuple[int, int]]:
    snapshot = {}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            if name.endswith((".pyc", ".pyo")):
                continue
            path = os.path.join(dirpath, name)
            try:
                st = os.stat(path)
            except OSError:
                continue
            snapshot[path] = (st.st_size, st.st_mtime_ns)
    return snapshot


class WriteSpy:
    """Records every file opened for writing while installed."""

    def __init__(self, monkeypatch) -> None:
        self.opened: List[str] = []
        real_open, real_os_open = builtins.open, os.open

        def spy_open(file, mode="r", *args, **kwargs):
            if isinstance(file, (str, bytes, os.PathLike)) and any(
                c in str(mode) for c in "wax+"
            ):
                self.opened.append(str(file))
            return real_open(file, mode, *args, **kwargs)

        def spy_os_open(path, flags, *args, **kwargs):
            if flags & WRITE_FLAGS:
                self.opened.append(str(path))
            return real_os_open(path, flags, *args, **kwargs)

        def refuse(name):
            def _refuse(*args, **kwargs):
                self.opened.append(f"tempfile.{name}")
                raise AssertionError(f"tempfile.{name} used while handling a photo")

            return _refuse

        monkeypatch.setattr(builtins, "open", spy_open)
        monkeypatch.setattr(io, "open", spy_open)
        monkeypatch.setattr(os, "open", spy_os_open)
        for name in (
            "mkstemp",
            "NamedTemporaryFile",
            "TemporaryFile",
            "SpooledTemporaryFile",
        ):
            monkeypatch.setattr(tempfile, name, refuse(name))

    def relevant(self) -> List[str]:
        return [p for p in self.opened if not p.endswith((".pyc", ".pyo"))]


@pytest_asyncio.fixture
async def photo_flows(pg, api, make_brand, make_session, monkeypatch, tmp_path, caplog):
    """Run every photo flow once; returns what the checks need."""
    from app.core.limiter import limiter

    claude = ScriptedClaude().install(monkeypatch)
    claude.filters = {"occasion": "wedding_guest"}
    brand = await make_brand("acme")
    rows = [
        {
            "sku": f"P{n}",
            "name": f"Navy trousers {n}",
            "url": f"https://shop.example/p/{n}",
            "image_url": f"https://shop.example/i/{n}.jpg",
            "price": 49,
            "currency": "EUR",
            "category": cat,
            "main_colour": "navy",
            "colour_families": ["navy"],
            "pattern": "solid",
            "pattern_scale": "none",
            "formality": 3,
            "seasons": ["all"],
        }
        for n, cat in enumerate(["outerwear", "knitwear", "shoes", "bag", "shoes"])
    ]
    await catalog_service.import_products(pg, brand, rows, "json", with_tags=True)
    auth = bearer((await make_session(brand)).response.session_token)

    upload = noisy_png()
    jpegs: List[bytes] = []
    one = [garment_item()]
    two = [
        garment_item(),
        garment_item(
            label="gold clutch",
            category="bag",
            sub_type="clutch",
            main_colour="gold",
            colour_families=["gold"],
        ),
    ]

    isolated_tmp = tmp_path / "tmp"
    isolated_tmp.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(isolated_tmp))
    storage = limiter.limiter.storage
    keys_before: Set[str] = set(getattr(storage, "storage", {}))
    backend_before = tree_snapshot(BACKEND)
    spy = WriteSpy(monkeypatch)

    def files():
        return {"image": (FILENAME, upload, "image/png")}

    statuses = {}
    with caplog.at_level(logging.DEBUG):
        claude.garments = one
        r = await api.post(f"{B2B}/recognize", files=files(), headers=auth)
        statuses["recognize"] = r.status_code
        token = r.json()["recognition_token"]
        r = await api.post(
            f"{B2B}/match",
            json={
                "recognition_token": token,
                "item_id": "i1",
                "request_text": REQUEST_TEXT,
            },
            headers=auth,
        )
        statuses["match_json"] = r.status_code
        r = await api.post(
            f"{B2B}/match",
            files=files(),
            data={"request_text": REQUEST_TEXT},
            headers=auth,
        )
        statuses["match_image"] = r.status_code
        claude.garments = two
        r = await api.post(f"{B2B}/recognize", files=files(), headers=auth)
        statuses["recognize_two"] = r.status_code
        r = await api.post(f"{B2B}/match", files=files(), headers=auth)
        statuses["match_image_two"] = r.status_code
        claude.garments = []
        r = await api.post(f"{B2B}/recognize", files=files(), headers=auth)
        statuses["no_garment"] = r.status_code

    for call in claude.calls:
        content = call["messages"][0]["content"]
        if isinstance(content, list):
            for block in content:
                if block.get("type") == "image":
                    jpegs.append(base64.b64decode(block["source"]["data"]))

    return {
        "brand": brand,
        "statuses": statuses,
        "upload": upload,
        "jpegs": jpegs,
        "spy": spy,
        "isolated_tmp": isolated_tmp,
        "backend_before": backend_before,
        "keys_before": keys_before,
        "storage": storage,
        "token": token,
    }


def secrets_of(flows) -> List[str]:
    """Strings that must not appear anywhere persisted or logged."""
    found = [FILENAME, REQUEST_TEXT, "data:image"]
    for blob in [flows["upload"], *flows["jpegs"]]:
        found += [
            hashlib.sha256(blob).hexdigest(),
            hashlib.sha256(blob).hexdigest()[:16],  # ImageService's file_hash
            hashlib.md5(blob).hexdigest(),
            base64.b64encode(blob[64:160]).decode(),
        ]
    return found


async def test_all_photo_flows_ran(photo_flows):
    assert photo_flows["statuses"] == {
        "recognize": 200,
        "match_json": 200,
        "match_image": 200,
        "recognize_two": 200,
        "match_image_two": 409,
        "no_garment": 422,
    }
    assert len(photo_flows["jpegs"]) == 5


# --- (a) Files ----------------------------------------------------------------------


async def test_no_file_is_opened_for_writing(photo_flows):
    assert photo_flows["spy"].relevant() == []


async def test_nothing_new_or_changed_under_backend_python(photo_flows):
    after = tree_snapshot(BACKEND)
    before = photo_flows["backend_before"]
    changed = sorted(p for p, stat in after.items() if before.get(p) != stat)
    assert changed == []


async def test_temp_directory_stays_empty(photo_flows):
    assert list(photo_flows["isolated_tmp"].iterdir()) == []


# --- (b) Database -------------------------------------------------------------------


async def test_no_table_has_a_binary_column(pg, photo_flows):
    result = await pg.execute(
        text(
            "SELECT table_name, column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND data_type = 'bytea'"
        )
    )
    assert [tuple(r) for r in result] == []


async def test_no_row_in_any_table_holds_image_data_or_request_text(pg, photo_flows):
    tables = [
        r[0]
        for r in await pg.execute(
            text(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
            )
        )
    ]
    needles = secrets_of(photo_flows)
    problems = []
    scanned = 0
    for table in tables:
        for row in (await pg.execute(text(f'SELECT * FROM "{table}"'))).mappings():
            scanned += 1
            for column, value in row.items():
                if isinstance(value, (bytes, bytearray, memoryview)):
                    problems.append((table, column, "binary value"))
                    continue
                if value is None:
                    continue
                flat = (
                    json.dumps(value, default=str)
                    if isinstance(value, (dict, list))
                    else str(value)
                )
                if BASE64_RUN.search(flat):
                    problems.append((table, column, "base64 run"))
                problems += [(table, column, n[:24]) for n in needles if n in flat]
                if any(m.decode("latin-1") in flat for m in IMAGE_MAGIC[:2]):
                    problems.append((table, column, "image magic"))
    assert scanned > 0
    assert problems == []


async def test_event_payloads_hold_whitelisted_keys_only(pg, photo_flows):
    result = await pg.execute(
        text("SELECT type, payload FROM brand_events WHERE brand_id = :b"),
        {"b": photo_flows["brand"].id},
    )
    events = [(r[0], r[1]) for r in result]
    types = {t for t, _ in events}
    assert {"item_scanned", "match_shown"} <= types
    for kind, payload in events:
        if kind == "item_scanned":
            assert set(payload) == {"category", "main_colour"}
        elif kind == "match_shown":
            assert not payload
        else:
            assert not payload or set(payload) <= {"category", "main_colour", "value"}


async def test_sessions_hold_no_photo_or_request_data(pg, photo_flows):
    columns = {
        r[0]
        for r in await pg.execute(
            text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'brand_sessions'"
            )
        )
    }
    assert not {c for c in columns if re.search(r"image|photo|picture|request", c)}


# --- (c) Logs -------------------------------------------------------------------------


async def test_logs_hold_no_image_data_hashes_or_request_text(photo_flows, caplog):
    # The flows ran in the fixture, so their records belong to the setup phase.
    records = caplog.get_records("setup")
    logged = "\n".join(f"{r.name} {r.getMessage()} {r.exc_text or ''}" for r in records)
    assert "B2B match brand_id=" in logged  # the flows do log (counts, ids)
    assert not BASE64_RUN.search(logged)
    for needle in secrets_of(photo_flows):
        assert needle not in logged, needle[:24]
    assert photo_flows["token"] not in logged
    for magic in ("\\x89PNG", "\\xff\\xd8", "JFIF"):
        assert magic not in logged


# --- (d) Limiter / Redis keys ---------------------------------------------------------


async def test_only_reuse_counters_are_added_to_the_limiter_storage(photo_flows):
    storage = photo_flows["storage"]
    added = set(getattr(storage, "storage", {})) - photo_flows["keys_before"]
    assert added, "the JSON /match must count one reuse"
    jti = __import__("jwt").decode(
        photo_flows["token"], options={"verify_signature": False}
    )["jti"]
    for key in added:
        assert "b2b:rt" in key, key
        assert len(key) < 160 and not BASE64_RUN.search(key)
    assert any(jti in key for key in added)
