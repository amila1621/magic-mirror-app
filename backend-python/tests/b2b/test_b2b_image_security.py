"""Shopper photo hardening (Phase 2 security review, finding H1 and L1).

- A crafted image cannot block the event loop: oversized EXIF / ICC / XMP is
  refused before anything parses it, only the JPEG / PNG / WebP plugins ever
  see the bytes, and the decode runs in a worker thread behind a limiter with
  a time budget.
- The re-encoded JPEG carries no metadata (EXIF, ICC, XMP, JPEG comment).
- Widget uploads are capped at MAX_WIDGET_IMAGE_BYTES / MAX_WIDGET_IMAGE_PIXELS.
- A brand with complete_look off or an exhausted hard allowance is refused
  before the photo is read or decoded.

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
import pytest
from PIL import Image

from app.api.routes import b2b_widget
from app.b2b.look_types import Garment
from app.core.b2b_errors import B2BError
from app.schemas.b2b import MAX_WIDGET_IMAGE_BYTES, MAX_WIDGET_IMAGE_PIXELS
from app.services import b2b_image, garment_recognition_service
from tests.b2b.conftest import B2B, bearer, error_code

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

    def spy(raw, max_pixels):
        try:
            asyncio.get_running_loop()
            has_loop = True
        except RuntimeError:
            has_loop = False
        calls.append({"thread": threading.get_ident(), "loop": has_loop})
        return real(raw, max_pixels)

    monkeypatch.setattr(b2b_image, "decode_photo", spy)

    out = await b2b_image.decode_upload(_jpeg(), PIXELS)

    assert out.startswith(b"\xff\xd8\xff")
    assert calls == [{"thread": calls[0]["thread"], "loop": False}]
    assert calls[0]["thread"] != threading.get_ident()


@pytest.mark.asyncio
async def test_a_slow_decode_does_not_block_the_event_loop(monkeypatch):
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px: time.sleep(0.3))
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

    def slow(raw, max_pixels):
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
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px: time.sleep(0.2))

    with pytest.raises(B2BError) as caught:
        await b2b_image.decode_upload(b"x", PIXELS)

    assert (caught.value.status_code, caught.value.code) == (503, "ai_unavailable")


@pytest.mark.asyncio
async def test_waiting_too_long_for_a_decode_slot_is_503(monkeypatch):
    monkeypatch.setattr(b2b_image, "decode_photo", lambda raw, px: time.sleep(0.3))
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

    def spy(raw, max_pixels):
        calls.append(max_pixels)
        return real(raw, max_pixels)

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
