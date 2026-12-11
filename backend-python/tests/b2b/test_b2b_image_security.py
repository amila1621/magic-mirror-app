"""Shopper photo hardening (Phase 2 security review, findings H1, H1b, M3, L1).

- A crafted image cannot block the event loop: oversized EXIF / ICC / XMP is
  refused before anything parses it, only the JPEG / PNG / WebP plugins ever
  see the bytes, and the decode runs in a worker thread behind a limiter with
  a time budget.
- The re-encoded JPEG carries no metadata (EXIF, ICC, XMP, JPEG comment).
- Widget uploads are capped at MAX_WIDGET_IMAGE_BYTES / MAX_WIDGET_IMAGE_PIXELS.
- A brand with complete_look off or an exhausted hard allowance is refused
  before the photo is read or decoded.
- H1b: a JPEG with more than MAX_JPEG_SCANS scans (a progressive "scan bomb")
  is refused before Pillow sees it; the widget path also refuses progressive
  JPEGs (the widget only sends canvas.toBlob baseline JPEGs), while
  ``decode_photo``'s default still accepts a normal progressive JPEG. Each
  session and each IP has at most one decode in flight, and decodes that run
  past the time budget are strikes that end in 429.
- M3: the DB connection is back in the pool while the photo is read and
  decoded.

The decoder tests need no database; the route tests use ``pg``.
"""

import asyncio
import struct
import threading
import time
import zlib
from io import BytesIO
from typing import Any, Dict, List

import anyio
import httpx
import pytest
from PIL import Image

from app.api.routes import b2b_widget
from app.b2b.look_types import Garment
from app.core.b2b_errors import B2BError
from app.core.database import get_db
from app.schemas.b2b import MAX_WIDGET_IMAGE_BYTES, MAX_WIDGET_IMAGE_PIXELS
from app.services import b2b_image, garment_recognition_service
from tests.b2b.conftest import B2B, _db_override, bearer, error_code

FAST_SECONDS = 0.5
PIXELS = MAX_WIDGET_IMAGE_PIXELS


# --- Builders -------------------------------------------------------------------


def _png(size=(32, 32), mode="RGB") -> bytes:
    buffer = BytesIO()
    Image.new(mode, size).save(buffer, format="PNG")
    return buffer.getvalue()


def _chunk(kind: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(kind + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", crc)


def _crafted_exif(size: int) -> bytes:
    """A TIFF/EXIF blob with the maximum IFD entry count, padded to ``size``:
    the shape that made Exif.load quadratic before Pillow 13."""
    entries = 65535
    ifd = struct.pack("<H", entries)
    ifd += struct.pack("<HHII", 0x010E, 2, 4, 0) * entries + b"\0\0\0\0"
    return (b"II*\0" + struct.pack("<I", 8) + ifd).ljust(size, b"\0")


def _png_with_chunk(kind: bytes, data: bytes, *, after_idat: bool = False) -> bytes:
    raw = _png()
    marker = b"IEND" if after_idat else b"IDAT"
    at = raw.index(marker) - 4
    return raw[:at] + _chunk(kind, data) + raw[at:]


def _jpeg(size=(64, 48), **save_kwargs: Any) -> bytes:
    buffer = BytesIO()
    Image.new("RGB", size, (200, 30, 30)).save(buffer, format="JPEG", **save_kwargs)
    return buffer.getvalue()


def _gif_with_comment(comment_bytes: int) -> bytes:
    buffer = BytesIO()
    Image.new("P", (8, 8)).save(buffer, format="GIF", comment=b"x" * comment_bytes)
    return buffer.getvalue()


def _rejected(raw: bytes, max_pixels: int = PIXELS):
    """(status, code, seconds) of a decode that must fail."""
    started = time.perf_counter()
    with pytest.raises(B2BError) as caught:
        b2b_image.decode_photo(raw, max_pixels)
    return caught.value.status_code, caught.value.code, time.perf_counter() - started


# --- Crafted images are refused fast --------------------------------------------


@pytest.mark.parametrize("after_idat", [False, True])
def test_png_with_a_1_mb_exif_chunk_is_refused_fast(after_idat):
    raw = _png_with_chunk(b"eXIf", _crafted_exif(1_000_000), after_idat=after_idat)

    status, code, seconds = _rejected(raw)

    assert (status, code) == (400, "invalid_image")
    assert seconds < FAST_SECONDS


def test_png_raw_profile_exif_text_chunk_over_the_cap_is_refused():
    hex_exif = _crafted_exif(200_000).hex().encode()
    raw = _png_with_chunk(b"tEXt", b"Raw profile type exif\0exif\n" + hex_exif)

    status, code, seconds = _rejected(raw)

    assert (status, code) == (400, "invalid_image")
    assert seconds < FAST_SECONDS


def test_exif_just_under_the_cap_is_accepted():
    exif = Image.Exif()
    exif[0x010F] = "x" * (b2b_image.MAX_EXIF_BYTES - 1024)
    raw = _jpeg(exif=exif.tobytes())

    assert b2b_image.decode_photo(raw, PIXELS).startswith(b"\xff\xd8\xff")


def test_jpeg_with_an_icc_profile_over_1_mb_is_refused():
    raw = _jpeg(icc_profile=b"\0" * (b2b_image.MAX_ICC_BYTES + 1))

    assert _rejected(raw)[:2] == (400, "invalid_image")


def test_webp_with_oversized_exif_is_refused():
    buffer = BytesIO()
    Image.new("RGB", (16, 16)).save(
        buffer, format="WEBP", exif=_crafted_exif(b2b_image.MAX_EXIF_BYTES + 1)
    )

    assert _rejected(buffer.getvalue())[:2] == (400, "invalid_image")


def test_10_mb_gif_declared_as_jpeg_is_refused_fast_without_pillow(monkeypatch):
    raw = _gif_with_comment(10 * 1024 * 1024)
    opened: List[Any] = []
    real_open = Image.open
    monkeypatch.setattr(
        Image, "open", lambda *a, **k: opened.append(k) or real_open(*a, **k)
    )

    status, code, seconds = _rejected(raw)

    assert (status, code) == (415, "unsupported_media_type")
    assert seconds < FAST_SECONDS
    assert opened == []  # sniffed from the magic bytes; no plugin parsed it


def test_only_the_sniffed_format_plugin_is_used(monkeypatch):
    seen: List[Any] = []
    real_open = Image.open

    def spy(fp, mode="r", formats=None):
        seen.append(formats)
        return real_open(fp, mode, formats)

    monkeypatch.setattr(Image, "open", spy)
    b2b_image.decode_photo(_png(), PIXELS)
    b2b_image.decode_photo(_jpeg(), PIXELS)

    assert seen == [("PNG",), ("JPEG",)]


def test_jpeg_magic_with_gif_body_is_400_not_parsed_as_gif():
    raw = b"\xff\xd8\xff" + _gif_with_comment(1024)

    assert _rejected(raw)[:2] == (400, "invalid_image")


def test_pixel_cap_is_checked_from_the_header():
    raw = _png(size=(200, 100), mode="L")

    assert _rejected(raw, max_pixels=200 * 100 - 1)[:2] == (413, "image_too_large")
    assert b2b_image.decode_photo(raw, 200 * 100)


# --- Metadata is stripped (L1) ----------------------------------------------------


def test_reencoded_jpeg_has_no_metadata_and_is_upright():
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90 degrees clockwise to display
    exif[0x010F] = "SecretCam"
    exif[0x8825] = {2: (60.0, 10.0, 5.0)}  # GPS IFD
    raw = _jpeg(
        size=(200, 100),
        exif=exif.tobytes(),
        icc_profile=b"ICC-SECRET" + b"\0" * 200,
        comment=b"COMMENT-SECRET",
        xmp=b"<x:xmpmeta>XMP-SECRET</x:xmpmeta>",
    )

    out = b2b_image.decode_photo(raw, PIXELS)

    for secret in (b"SecretCam", b"ICC-SECRET", b"COMMENT-SECRET", b"XMP-SECRET"):
        assert secret not in out
    assert b"Exif" not in out
    with Image.open(BytesIO(out)) as img:
        assert img.format == "JPEG"
        assert img.size == (100, 200)  # orientation applied
        assert "exif" not in img.info
        assert "icc_profile" not in img.info
        assert "comment" not in img.info


def test_png_text_chunks_do_not_survive():
    raw = _png_with_chunk(b"tEXt", b"Comment\0PNG-TEXT-SECRET")

    assert b"PNG-TEXT-SECRET" not in b2b_image.decode_photo(raw, PIXELS)


def test_large_photos_are_scaled_down_and_transparency_becomes_white():
    buffer = BytesIO()
    Image.new("RGBA", (2400, 1800), (0, 0, 0, 0)).save(buffer, format="PNG")

    out = b2b_image.decode_photo(buffer.getvalue(), PIXELS)

    with Image.open(BytesIO(out)) as img:
        assert max(img.size) == b2b_image.OUTPUT_MAX_SIDE
        assert img.getpixel((10, 10)) == (255, 255, 255)


# --- Off the event loop, bounded, with a time budget ----------------------------


@pytest.mark.asyncio
async def test_decoding_runs_in_a_worker_thread(monkeypatch):
    calls: List[Dict[str, Any]] = []
    real = b2b_image.decode_photo

    def spy(raw, max_pixels, *rest):
        try:
            asyncio.get_running_loop()
            has_loop = True
        except RuntimeError:
            has_loop = False
        calls.append({"thread": threading.get_ident(), "loop": has_loop})
        return real(raw, max_pixels, *rest)

    monkeypatch.setattr(b2b_image, "decode_photo", spy)

    out = await b2b_image.decode_upload(_jpeg(), PIXELS)

    assert out.startswith(b"\xff\xd8\xff")
    assert calls == [{"thread": calls[0]["thread"], "loop": False}]
    assert calls[0]["thread"] != threading.get_ident()


@pytest.mark.asyncio
async def test_a_slow_decode_does_not_block_the_event_loop(monkeypatch):
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px, *_: time.sleep(0.3))
    ticks = 0

    async def ticker():
        nonlocal ticks
        while True:
            ticks += 1
            await anyio.sleep(0.01)

    async with anyio.create_task_group() as tg:
        tg.start_soon(ticker)
        await b2b_image.decode_upload(b"x", PIXELS)
        tg.cancel_scope.cancel()

    assert ticks >= 10


@pytest.mark.asyncio
async def test_at_most_two_decodes_run_at_once(monkeypatch):
    lock = threading.Lock()
    running = peak = 0

    def slow(raw, max_pixels, *rest):
        nonlocal running, peak
        with lock:
            running += 1
            peak = max(peak, running)
        time.sleep(0.05)
        with lock:
            running -= 1
        return b"jpeg"

    monkeypatch.setattr(b2b_image, "decode_photo", slow)
    async with anyio.create_task_group() as tg:
        for _ in range(6):
            tg.start_soon(b2b_image.decode_upload, b"x", PIXELS)

    assert peak == b2b_image.DECODE_CONCURRENCY == 2


@pytest.mark.asyncio
async def test_a_decode_over_the_time_budget_is_503(monkeypatch):
    monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px, *_: time.sleep(0.2))

    with pytest.raises(B2BError) as caught:
        await b2b_image.decode_upload(b"x", PIXELS)

    assert (caught.value.status_code, caught.value.code) == (503, "ai_unavailable")


@pytest.mark.asyncio
async def test_waiting_too_long_for_a_decode_slot_is_503(monkeypatch):
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px, *_: time.sleep(0.3))
    results: List[Any] = []

    async def one():
        try:
            results.append(await b2b_image.decode_upload(b"x", PIXELS))
        except B2BError as exc:
            results.append(exc.code)

    async with anyio.create_task_group() as tg:
        tg.start_soon(one)
        tg.start_soon(one)
        await anyio.sleep(0.05)  # both slots taken
        monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 0.05)
        tg.start_soon(one)

    assert sorted(map(str, results)) == ["None", "None", "ai_unavailable"]


# --- Routes ---------------------------------------------------------------------


def _photo(data: bytes, content_type: str = "image/jpeg"):
    return {"image": ("p.jpg", data, content_type)}


@pytest.fixture
def decoder_calls(monkeypatch) -> List[int]:
    calls: List[int] = []
    real = b2b_image.decode_photo

    def spy(raw, max_pixels, *rest):
        calls.append(max_pixels)
        return real(raw, max_pixels, *rest)

    monkeypatch.setattr(b2b_image, "decode_photo", spy)
    return calls


@pytest.fixture
def body_reads(monkeypatch) -> List[Any]:
    reads: List[Any] = []
    real = b2b_widget._read_image_form

    async def spy(request, form_model):
        reads.append(form_model)
        return await real(request, form_model)

    monkeypatch.setattr(b2b_widget, "_read_image_form", spy)
    return reads


@pytest.fixture
def fake_recognition(monkeypatch) -> List[bytes]:
    images: List[bytes] = []

    async def recognize(image_jpeg, lang, *, client=None):
        images.append(image_jpeg)
        return [
            Garment(
                label="white shirt",
                category="top",
                sub_type="shirt",
                main_colour="white",
                colour_families=("white",),
                pattern="solid",
                pattern_scale="none",
                formality=2,
                seasons=("summer",),
            )
        ]

    monkeypatch.setattr(garment_recognition_service, "recognize", recognize)
    return images


@pytest.fixture
def widget_auth(make_brand, make_session):
    async def factory(**brand_fields: Any) -> Dict[str, str]:
        brand = await make_brand("acme", **brand_fields)
        return bearer((await make_session(brand)).response.session_token)

    return factory


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/recognize", "/match"])
async def test_feature_disabled_brand_is_refused_before_reading_or_decoding(
    pg, api, widget_auth, decoder_calls, body_reads, fake_recognition, path
):
    auth = await widget_auth(enabled_features={"complete_look": False})

    response = await api.post(f"{B2B}{path}", files=_photo(_jpeg()), headers=auth)

    assert response.status_code == 403, response.text
    assert error_code(response) == "feature_disabled"
    assert (decoder_calls, body_reads, fake_recognition) == ([], [], [])


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "path, allowances",
    [
        ("/recognize", {"styling": {"limit": 0, "hard": True}}),
        ("/match", {"styling": {"limit": 0, "hard": True}}),
        ("/match", {"match": {"limit": 0, "hard": True}}),
    ],
)
async def test_over_quota_brand_is_refused_before_reading_or_decoding(
    pg, api, widget_auth, decoder_calls, body_reads, fake_recognition, path, allowances
):
    auth = await widget_auth(allowances=allowances)

    response = await api.post(f"{B2B}{path}", files=_photo(_jpeg()), headers=auth)

    assert response.status_code == 429, response.text
    assert error_code(response) == "quota_exceeded"
    assert response.json()["error"]["retry_after"] >= 1
    assert (decoder_calls, body_reads, fake_recognition) == ([], [], [])


@pytest.mark.asyncio
async def test_soft_allowance_does_not_block_the_precheck(
    pg, api, widget_auth, decoder_calls, fake_recognition
):
    auth = await widget_auth(allowances={"styling": {"limit": 0, "hard": False}})

    response = await api.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=auth)

    assert response.status_code == 200, response.text
    assert decoder_calls == [MAX_WIDGET_IMAGE_PIXELS]


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/recognize", "/match"])
async def test_widget_photo_over_3_mb_is_413(
    pg, api, widget_auth, decoder_calls, fake_recognition, path
):
    auth = await widget_auth()
    oversized = b"\xff\xd8\xff" + b"\0" * (MAX_WIDGET_IMAGE_BYTES - 2)

    response = await api.post(f"{B2B}{path}", files=_photo(oversized), headers=auth)

    assert response.status_code == 413, response.text
    assert error_code(response) == "image_too_large"
    assert "3 MB" in response.json()["error"]["message"]
    assert decoder_calls == [] and fake_recognition == []


@pytest.mark.asyncio
async def test_widget_photo_over_12_megapixels_is_413(
    pg, api, widget_auth, fake_recognition
):
    auth = await widget_auth()
    raw = _png(size=(4000, 3001), mode="L")  # compresses to a few KB
    assert len(raw) < MAX_WIDGET_IMAGE_BYTES

    response = await api.post(
        f"{B2B}/recognize", files=_photo(raw, "image/png"), headers=auth
    )

    assert response.status_code == 413, response.text
    assert error_code(response) == "image_too_large"
    assert fake_recognition == []


@pytest.mark.asyncio
async def test_crafted_exif_png_via_the_route_is_400_fast(
    pg, api, widget_auth, fake_recognition
):
    auth = await widget_auth()
    raw = _png_with_chunk(b"eXIf", _crafted_exif(1_000_000))

    started = time.perf_counter()
    response = await api.post(
        f"{B2B}/recognize", files=_photo(raw, "image/png"), headers=auth
    )

    assert response.status_code == 400, response.text
    assert error_code(response) == "invalid_image"
    assert time.perf_counter() - started < 2.0  # includes the HTTP round trip
    assert fake_recognition == []


@pytest.mark.asyncio
async def test_the_model_receives_a_metadata_free_jpeg(
    pg, api, widget_auth, fake_recognition
):
    auth = await widget_auth()
    raw = _jpeg(comment=b"COMMENT-SECRET", icc_profile=b"ICC-SECRET" + b"\0" * 64)

    response = await api.post(f"{B2B}/recognize", files=_photo(raw), headers=auth)

    assert response.status_code == 200, response.text
    [sent] = fake_recognition
    assert sent.startswith(b"\xff\xd8\xff")
    assert b"COMMENT-SECRET" not in sent and b"ICC-SECRET" not in sent


# --- H1b: JPEG scan bombs ---------------------------------------------------------


def _scan_spans(raw: bytes) -> List[Any]:
    """(start, end) of every scan: its SOS marker up to the next marker that
    is neither a stuffed FF 00 nor a restart marker."""
    spans = []
    start = raw.find(b"\xff\xda")
    while start >= 0:
        end = start + 2
        while True:
            end = raw.index(b"\xff", end)
            if raw[end + 1] == 0 or 0xD0 <= raw[end + 1] <= 0xD7:
                end += 2
                continue
            break
        spans.append((start, end))
        start = raw.find(b"\xff\xda", end)
    return spans


def _progressive_jpeg(size=(256, 192)) -> bytes:
    return _jpeg(size=size, progressive=True, quality=90)


def _scan_bomb(scans: int, size=(1000, 1000)) -> bytes:
    """A progressive JPEG whose smallest scan is repeated until the file has
    ``scans`` scans (H1b: ~200k of them kept libjpeg busy for 15-30 s)."""
    raw = _progressive_jpeg(size)
    spans = _scan_spans(raw)
    start, end = min(spans, key=lambda span: span[1] - span[0])
    last = spans[-1][1]
    return raw[:last] + raw[start:end] * (scans - len(spans)) + raw[last:]


def test_a_progressive_scan_bomb_is_refused_before_pillow(monkeypatch):
    raw = _scan_bomb(200_000)
    assert len(raw) <= MAX_WIDGET_IMAGE_BYTES
    opened: List[Any] = []
    real_open = Image.open
    monkeypatch.setattr(
        Image, "open", lambda *a, **k: opened.append(k) or real_open(*a, **k)
    )

    status, code, seconds = _rejected(raw)

    assert (status, code) == (400, "invalid_image")
    assert seconds < FAST_SECONDS
    assert opened == []


def test_the_scan_cap_is_the_first_scan_over_max_jpeg_scans():
    assert _rejected(_scan_bomb(b2b_image.MAX_JPEG_SCANS + 1))[:2] == (
        400,
        "invalid_image",
    )
    # At the cap it still decodes (default: progressive allowed).
    assert b2b_image.decode_photo(_scan_bomb(b2b_image.MAX_JPEG_SCANS), PIXELS)


def test_a_normal_progressive_jpeg_is_accepted_unless_the_caller_refuses_it():
    raw = _progressive_jpeg()
    assert 5 <= len(_scan_spans(raw)) <= 12  # Pillow's standard script: 10

    assert b2b_image.decode_photo(raw, PIXELS).startswith(b"\xff\xd8\xff")
    with pytest.raises(B2BError) as caught:
        b2b_image.decode_photo(raw, PIXELS, allow_progressive=False)
    assert (caught.value.status_code, caught.value.code) == (400, "invalid_image")


def test_a_baseline_jpeg_with_ffc2_bytes_in_a_comment_is_not_progressive():
    raw = _jpeg(comment=b"\xff\xc2\x00\x11 not a frame header")

    assert b2b_image.decode_photo(raw, PIXELS, allow_progressive=False)


@pytest.mark.asyncio
async def test_decode_upload_refuses_progressive_in_the_worker(monkeypatch):
    """The header walk is Python, so it runs in the worker thread with the
    decode (M4), not on the event loop; a scan bomb is still refused on the
    loop by the C-level scan count before any slot is taken."""
    seen: List[Any] = []
    real = b2b_image.decode_photo

    def spy(raw, max_pixels, *rest):
        seen.append(rest)
        return real(raw, max_pixels, *rest)

    monkeypatch.setattr(b2b_image, "decode_photo", spy)
    with pytest.raises(B2BError) as caught:
        await b2b_image.decode_upload(
            _progressive_jpeg(), PIXELS, allow_progressive=False
        )
    assert caught.value.code == "invalid_image"
    assert seen == [(False, b2b_image.OUTPUT_MAX_SIDE)]

    seen.clear()
    with pytest.raises(B2BError):
        await b2b_image.decode_upload(_scan_bomb(1000), PIXELS)
    assert seen == []


def test_junk_before_the_frame_cannot_hide_a_progressive_jpeg():
    raw = _progressive_jpeg()
    sof = raw.index(b"\xff\xc2")
    hidden = raw[:sof] + b"\x00" + raw[sof:]
    with pytest.raises(B2BError) as caught:
        b2b_image.check_jpeg_structure(hidden, allow_progressive=False)
    assert caught.value.code == "invalid_image"


def test_the_header_walk_is_bounded_against_marker_floods():
    flood_fill = b"\xff\xd8" + b"\xff" * 3_000_000 + b"\xd9"
    flood_com = b"\xff\xd8" + b"\xff\xfe\x00\x02" * 750_000
    for raw in (flood_fill, flood_com):
        started = time.perf_counter()
        with pytest.raises(B2BError):
            b2b_image.check_jpeg_structure(raw, allow_progressive=False)
        assert time.perf_counter() - started < 0.05


@pytest.mark.asyncio
async def test_only_a_slow_decode_is_a_decode_timeout_not_a_slow_queue(monkeypatch):
    monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px, *_: time.sleep(0.2))
    with pytest.raises(b2b_image.DecodeTimedOut):
        await b2b_image.decode_upload(b"x", PIXELS)

    queued: List[Any] = []

    async def one():
        try:
            await b2b_image.decode_upload(b"x", PIXELS)
        except B2BError as exc:
            queued.append(exc)

    monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 1.0)
    async with anyio.create_task_group() as tg:
        tg.start_soon(one)
        tg.start_soon(one)
        await anyio.sleep(0.05)  # both slots taken
        monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 0.05)
        tg.start_soon(one)
    [waited] = queued
    assert waited.code == "ai_unavailable"
    assert not isinstance(waited, b2b_image.DecodeTimedOut)


@pytest.mark.asyncio
async def test_a_slow_decode_that_ends_in_an_error_is_still_a_strike(monkeypatch):
    """Judged by time spent: a decode past the deadline that then fails
    (e.g. invalid_image) must not escape the timeout strike."""

    def slow_then_invalid(raw, px, *rest):
        time.sleep(0.2)
        raise B2BError(400, "invalid_image", "The photo could not be read")

    monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(b2b_image, "decode_photo", slow_then_invalid)
    with pytest.raises(b2b_image.DecodeTimedOut):
        await b2b_image.decode_upload(b"x", PIXELS)

    # A fast failure is still the plain error, not a strike.
    monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 1.0)
    with pytest.raises(B2BError) as exc:
        await b2b_image.decode_upload(b"x", PIXELS)
    assert exc.value.code == "invalid_image"
    assert not isinstance(exc.value, b2b_image.DecodeTimedOut)


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/recognize", "/match"])
async def test_widget_scan_bomb_is_400_fast_without_decoding(
    pg, api, widget_auth, decoder_calls, fake_recognition, path
):
    auth = await widget_auth()

    started = time.perf_counter()
    response = await api.post(
        f"{B2B}{path}", files=_photo(_scan_bomb(200_000)), headers=auth
    )

    assert response.status_code == 400, response.text
    assert error_code(response) == "invalid_image"
    assert time.perf_counter() - started < 2.0  # includes the HTTP round trip
    assert decoder_calls == [] and fake_recognition == []


@pytest.mark.asyncio
async def test_widget_refuses_progressive_and_accepts_baseline_jpeg(
    pg, api, widget_auth, decoder_calls, fake_recognition
):
    auth = await widget_auth()

    refused = await api.post(
        f"{B2B}/recognize", files=_photo(_progressive_jpeg()), headers=auth
    )
    accepted = await api.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=auth)

    assert refused.status_code == 400, refused.text
    assert error_code(refused) == "invalid_image"
    assert accepted.status_code == 200, accepted.text
    # Both reach the worker (the progressive check runs there, M4); only the
    # baseline one decodes.
    assert decoder_calls == [MAX_WIDGET_IMAGE_PIXELS, MAX_WIDGET_IMAGE_PIXELS]


# --- H1b: one decode in flight per session and per IP ------------------------------

OTHER_IP = "203.0.113.9"


def _client_from(ip: str) -> httpx.AsyncClient:
    from app.main import app

    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=(ip, 4321)),
        base_url="http://localhost",
    )


@pytest.fixture
def held_decoder(monkeypatch):
    """decode_photo blocks until ``release`` is set; ``entered`` is set once
    a decode is running."""
    entered = threading.Event()
    release = threading.Event()
    real = b2b_image.decode_photo

    def held(raw, max_pixels, *rest):
        entered.set()
        release.wait(timeout=4)
        return real(raw, max_pixels, *rest)

    monkeypatch.setattr(b2b_image, "decode_photo", held)
    try:
        yield entered, release
    finally:
        release.set()


async def _wait_for(event: threading.Event) -> None:
    for _ in range(200):
        if event.is_set():
            return
        await anyio.sleep(0.01)
    raise AssertionError("the first decode never started")


@pytest.mark.asyncio
async def test_a_second_decode_for_the_same_session_or_ip_is_429_in_flight(
    pg, api, make_brand, make_session, held_decoder, fake_recognition
):
    entered, release = held_decoder
    brand = await make_brand("acme")
    first = bearer((await make_session(brand)).response.session_token)
    second = bearer((await make_session(brand)).response.session_token)
    third = bearer((await make_session(brand)).response.session_token)

    async with _client_from(OTHER_IP) as other_ip:
        in_flight = asyncio.ensure_future(
            api.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=first)
        )
        await _wait_for(entered)
        same_session = await api.post(
            f"{B2B}/recognize", files=_photo(_jpeg()), headers=first
        )
        same_ip = await api.post(f"{B2B}/match", files=_photo(_jpeg()), headers=second)
        same_session_other_ip = await other_ip.post(
            f"{B2B}/recognize", files=_photo(_jpeg()), headers=first
        )
        release.set()
        other_session_and_ip = await other_ip.post(
            f"{B2B}/recognize", files=_photo(_jpeg()), headers=third
        )
        done = await in_flight

    for refused in (same_session, same_ip, same_session_other_ip):
        assert refused.status_code == 429, refused.text
        assert error_code(refused) == "rate_limited"
        assert refused.json()["error"]["retry_after"] >= 1
        assert refused.headers["Retry-After"] == str(
            refused.json()["error"]["retry_after"]
        )
    assert done.status_code == 200, done.text
    assert other_session_and_ip.status_code == 200, other_session_and_ip.text
    # Released in finally: the same session can send its next photo.
    again = await api.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=first)
    assert again.status_code == 200, again.text


@pytest.mark.asyncio
async def test_a_different_ip_and_session_is_not_blocked_while_one_decodes(
    pg, api, make_brand, make_session, held_decoder, fake_recognition
):
    entered, release = held_decoder
    brand = await make_brand("acme")
    first = bearer((await make_session(brand)).response.session_token)
    other = bearer((await make_session(brand)).response.session_token)

    async with _client_from(OTHER_IP) as other_ip:
        in_flight = asyncio.ensure_future(
            api.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=first)
        )
        await _wait_for(entered)
        # Both reach the decoder; the in-flight one is released afterwards.
        entered.clear()
        parallel = asyncio.ensure_future(
            other_ip.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=other)
        )
        await _wait_for(entered)
        release.set()
        results = [await in_flight, await parallel]

    assert [r.status_code for r in results] == [200, 200]


@pytest.mark.asyncio
async def test_the_in_flight_slot_is_released_after_a_refused_photo(
    pg, api, widget_auth, fake_recognition
):
    auth = await widget_auth()

    bad = await api.post(
        f"{B2B}/recognize", files=_photo(b"\xff\xd8\xffxx"), headers=auth
    )
    good = await api.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=auth)

    assert bad.status_code == 400 and good.status_code == 200, good.text
    assert b2b_image._IN_FLIGHT == set()


# --- H1b: slow-decode strikes ------------------------------------------------------


@pytest.fixture
def limits_on(no_rate_limit):
    no_rate_limit.enabled = True
    no_rate_limit.reset()
    try:
        yield no_rate_limit
    finally:
        no_rate_limit.reset()


@pytest.mark.asyncio
async def test_three_slow_decodes_lock_the_session_and_ip_out_of_photo_routes(
    pg,
    api,
    make_brand,
    make_session,
    body_reads,
    fake_recognition,
    limits_on,
    monkeypatch,
):
    brand = await make_brand("acme")
    slow = bearer((await make_session(brand)).response.session_token)
    same_ip = bearer((await make_session(brand)).response.session_token)
    elsewhere = bearer((await make_session(brand)).response.session_token)
    monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px, *_: time.sleep(0.2))

    strikes = [
        await api.post(f"{B2B}/recognize", files=_photo(_jpeg()), headers=slow)
        for _ in range(3)
    ]
    reads_before = len(body_reads)
    locked = await api.post(f"{B2B}/match", files=_photo(_jpeg()), headers=slow)
    locked_ip = await api.post(
        f"{B2B}/recognize", files=_photo(_jpeg()), headers=same_ip
    )
    async with _client_from(OTHER_IP) as other_ip:
        locked_session = await other_ip.post(
            f"{B2B}/recognize", files=_photo(_jpeg()), headers=slow
        )
        reads_while_locked = len(body_reads)
        monkeypatch.setattr(b2b_image, "DECODE_TIMEOUT_SECONDS", 5.0)
        monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px, *_: _jpeg())
        free = await other_ip.post(
            f"{B2B}/recognize", files=_photo(_jpeg()), headers=elsewhere
        )

    assert [(r.status_code, error_code(r)) for r in strikes] == [
        (503, "ai_unavailable")
    ] * 3
    for refused in (locked, locked_ip, locked_session):
        assert refused.status_code == 429, refused.text
        assert error_code(refused) == "rate_limited"
        assert 1 <= refused.json()["error"]["retry_after"] <= 600
    assert reads_while_locked == reads_before  # refused before reading the photo
    assert free.status_code == 200, free.text


# --- M3: no DB connection held while the photo is read and decoded ---------------


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/recognize", "/match"])
async def test_the_db_connection_is_released_before_the_photo_is_decoded(
    pg, api, session_factory, widget_auth, fake_recognition, monkeypatch, path
):
    from app.main import app

    auth = await widget_auth()
    sessions: List[Any] = []
    base = _db_override(session_factory)

    async def capturing_db():
        async for session in base():
            sessions.append(session)
            yield session

    decoding: List[bool] = []
    reading: List[bool] = []
    real_decode = b2b_image.decode_photo
    real_read = b2b_widget._read_image_form

    def decode_spy(raw, max_pixels, *rest):
        [session] = sessions
        decoding.append(session.in_transaction())
        return real_decode(raw, max_pixels, *rest)

    async def read_spy(request, form_model):
        [session] = sessions
        reading.append(session.in_transaction())
        return await real_read(request, form_model)

    monkeypatch.setattr(b2b_image, "decode_photo", decode_spy)
    monkeypatch.setattr(b2b_widget, "_read_image_form", read_spy)
    app.dependency_overrides[get_db] = capturing_db  # the api fixture pops it

    response = await api.post(f"{B2B}{path}", files=_photo(_jpeg()), headers=auth)

    # No transaction means the session holds no pooled connection.
    assert (reading, decoding) == ([False], [False])
    # Later queries (the usage counter, the match) reconnected normally.
    assert response.status_code == 200, response.text
    assert len(fake_recognition) == 1
