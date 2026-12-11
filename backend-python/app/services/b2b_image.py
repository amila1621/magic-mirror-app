"""
Shopper photo decoding for the B2B widget (/recognize, image-mode /match).

Separate from ``app.services.image_service`` (the consumer app's decoder) so
the B2B path can be strict without changing the consumer app:

- The real format is sniffed from the magic bytes (JPEG, PNG or WebP; any
  other is 415) and ``Image.open`` is given only that format, so no other
  Pillow plugin ever parses the bytes (a GIF comment or a TIFF IFD cannot
  cost CPU before the 415).
- The pixel count is checked from the header before decoding.
- JPEG scan bombs are refused before Pillow sees the bytes: more than
  ``MAX_JPEG_SCANS`` SOS markers is 400 invalid_image (H1b: a progressive
  JPEG repeating a tiny scan ~200k times kept libjpeg busy for 15-30 s at
  1 MP). Inside entropy-coded data a real 0xFF byte is stuffed as FF 00, so
  a literal FF DA is an SOS marker; metadata (an EXIF thumbnail, an ICC
  profile) can hold a few, far below the cap. Callers that only ever get
  baseline JPEGs (the widget re-encodes every photo with canvas.toBlob)
  also refuse progressive JPEGs (``allow_progressive=False``).
- Oversized metadata is refused before anything parses it: EXIF over
  ``MAX_EXIF_BYTES`` (PYSEC-2026-4342: ``Exif.load`` was quadratic before
  Pillow 13), ICC profile or XMP over ``MAX_ICC_BYTES`` is 400 invalid_image.
  PNG chunks after IDAT are only read by ``load()``, so the check runs again
  after it, before the orientation is read.
- The output is a fresh JPEG (at most ``OUTPUT_MAX_SIDE`` px, upright, RGB)
  with no metadata at all: no EXIF (GPS, camera serials), ICC profile, XMP or
  JPEG comment survives.
- ``decode_upload`` runs the work in a worker thread, at most
  ``DECODE_CONCURRENCY`` at a time, so a slow image never blocks the event
  loop. Over ``DECODE_TIMEOUT_SECONDS`` (queueing included) is a 503 that the
  widget retries; a decode that itself ran over is ``DecodeTimedOut`` so the
  route can count it against the client.
- ``one_decode_per_client`` lets each client key (widget session, client IP)
  have at most one decode in flight, so one client cannot hold every
  process-wide slot (429 rate_limited otherwise).

Everything happens in memory; photos and decoder messages are never logged.
"""

import logging
import math
import struct
from contextlib import asynccontextmanager
from io import BytesIO
from typing import AsyncIterator, Iterable, Mapping, Optional, Set

import anyio
from anyio import CapacityLimiter, to_thread
from PIL import ExifTags, Image

from app.core.b2b_errors import B2BError

logger = logging.getLogger(__name__)

ALLOWED_FORMATS = ("JPEG", "PNG", "WEBP")
# A JPEG with a multi-picture (MP) index opens as MPO; its first frame is used.
_OPENED_FORMATS = frozenset(("JPEG", "MPO", "PNG", "WEBP"))
MAX_EXIF_BYTES = 64 * 1024
MAX_ICC_BYTES = 1024 * 1024
MAX_XMP_BYTES = 1024 * 1024
OUTPUT_MAX_SIDE = 1200
OUTPUT_QUALITY = 90
DECODE_CONCURRENCY = 2
DECODE_TIMEOUT_SECONDS = 5.0
# A baseline JPEG has 1 scan, a standard progressive one about 10; 32 at
# 12 MP decodes in ~0.2 s. Counted over the whole file, see the docstring.
MAX_JPEG_SCANS = 32
# Bounds on the header walk that looks for the frame type.
_MAX_JPEG_HEADER_SEGMENTS = 512
_MAX_JPEG_FILL_BYTES = 64

_SOS = b"\xff\xda"
# SOFn markers (C0-CF except DHT C4, JPG C8, DAC CC); progressive ones are
# SOF2, SOF6 (differential) and SOF10, SOF14 (arithmetic).
_SOF_MARKERS = frozenset(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}
_PROGRESSIVE_SOF_MARKERS = frozenset((0xC2, 0xC6, 0xCA, 0xCE))
# Markers with no length field: TEM and RST0-7 (SOI/EOI do not occur here).
_STANDALONE_MARKERS = frozenset((0x01, *range(0xD0, 0xD8)))

# Metadata keys Pillow fills in at open/load, with their caps. PNG can also
# carry EXIF as a hex "Raw profile type exif" text chunk that getexif() parses.
_METADATA_CAPS: Mapping[str, int] = {
    "exif": MAX_EXIF_BYTES,
    "Raw profile type exif": 2 * MAX_EXIF_BYTES + 1024,  # hex plus a header
    "icc_profile": MAX_ICC_BYTES,
    "xmp": MAX_XMP_BYTES,
    "XML:com.adobe.xmp": MAX_XMP_BYTES,
}

_ORIENTATION_TRANSPOSE = {
    2: Image.Transpose.FLIP_LEFT_RIGHT,
    3: Image.Transpose.ROTATE_180,
    4: Image.Transpose.FLIP_TOP_BOTTOM,
    5: Image.Transpose.TRANSPOSE,
    6: Image.Transpose.ROTATE_270,
    7: Image.Transpose.TRANSVERSE,
    8: Image.Transpose.ROTATE_90,
}

# One limiter for the process: at most DECODE_CONCURRENCY decodes at a time,
# whatever the number of requests.
_DECODE_LIMITER = CapacityLimiter(DECODE_CONCURRENCY)

# Client keys (b2b:sess:..., b2b:ip:...) with a decode in flight in this
# process. Only touched from the event loop, so no lock is needed.
_IN_FLIGHT: Set[str] = set()


class DecodeTimedOut(B2BError):
    """503 ai_unavailable for a decode that ran past DECODE_TIMEOUT_SECONDS
    (not for one that only waited too long for a slot): the photo itself was
    slow, so the route counts it against the client."""


def _invalid_image() -> B2BError:
    return B2BError(400, "invalid_image", "The photo could not be read")


def _unsupported_media_type() -> B2BError:
    return B2BError(
        415, "unsupported_media_type", "Send the photo as a JPEG, PNG or WebP image"
    )


def _too_many_pixels() -> B2BError:
    return B2BError(413, "image_too_large", "The photo has too many pixels")


def _busy() -> B2BError:
    return B2BError(
        503, "ai_unavailable", "The photo could not be processed now, try again"
    )


def _decode_in_progress() -> B2BError:
    return B2BError(
        429,
        "rate_limited",
        "Another photo is still being processed, try again shortly",
        retry_after=math.ceil(DECODE_TIMEOUT_SECONDS),
    )


def sniff_format(raw: bytes) -> Optional[str]:
    """The Pillow format name from the magic bytes, or None if not allowed."""
    if raw.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "WEBP"
    return None


def _jpeg_frame_marker(raw: bytes) -> Optional[int]:
    """The SOFn marker byte of a JPEG, from a walk over the segments before
    the first scan (so bytes inside APPn payloads are never mistaken for
    markers). None if the header is malformed or has no frame; Pillow then
    refuses the file itself. The walk is bounded (segments and fill bytes) so
    a marker flood cannot make it slow."""
    i = 2  # after SOI
    segments = fills = 0
    while i + 4 <= len(raw):
        if raw[i] != 0xFF:
            return None
        marker = raw[i + 1]
        if marker == 0xFF:  # fill byte
            fills += 1
            if fills > _MAX_JPEG_FILL_BYTES:
                return None
            i += 1
            continue
        fills = 0
        segments += 1
        if segments > _MAX_JPEG_HEADER_SEGMENTS:
            return None
        if marker in _STANDALONE_MARKERS:
            i += 2
            continue
        if marker == 0xDA:  # a scan before any frame header
            return None
        if marker in _SOF_MARKERS:
            return marker
        (length,) = struct.unpack(">H", raw[i + 2 : i + 4])
        if length < 2:
            return None
        i += 2 + length
    return None


def check_jpeg_structure(raw: bytes, *, allow_progressive: bool = True) -> None:
    """400 invalid_image for a JPEG with more than MAX_JPEG_SCANS scans or,
    unless ``allow_progressive``, a progressive frame or a header the walk
    cannot read (junk before the frame must not hide a progressive SOF).
    The scan count is a C-level byte count, cheap enough for the event loop;
    the header walk is Python, so ``decode_upload`` runs it in the worker
    thread. Anything that is not a JPEG is a no-op."""
    if not raw.startswith(b"\xff\xd8\xff"):
        return
    if raw.count(_SOS) > MAX_JPEG_SCANS:
        raise _invalid_image()
    if not allow_progressive:
        marker = _jpeg_frame_marker(raw)
        if marker is None or marker in _PROGRESSIVE_SOF_MARKERS:
            raise _invalid_image()


def _check_metadata(info: Mapping[str, object]) -> None:
    for key, cap in _METADATA_CAPS.items():
        value = info.get(key)
        if isinstance(value, (bytes, bytearray, str)) and len(value) > cap:
            raise _invalid_image()


def _orientation(img: Image.Image) -> Optional[Image.Transpose]:
    try:
        value = img.getexif().get(ExifTags.Base.Orientation)
    except Exception:  # malformed EXIF: keep the image as stored
        return None
    return _ORIENTATION_TRANSPOSE.get(value) if isinstance(value, int) else None


def _to_rgb(img: Image.Image) -> Image.Image:
    """RGB; transparent areas become white (product cut-outs), not black."""
    if img.mode == "RGB":
        return img
    if img.mode in ("RGBA", "LA", "PA") or (
        img.mode == "P" and "transparency" in img.info
    ):
        rgba = img.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.getchannel("A"))
        return background
    return img.convert("RGB")


def _reencode(
    img: Image.Image, max_pixels: int, max_side: int = OUTPUT_MAX_SIDE
) -> bytes:
    if img.format not in _OPENED_FORMATS:
        raise _unsupported_media_type()
    width, height = img.size
    if width * height > max_pixels:
        raise _too_many_pixels()
    _check_metadata(img.info)
    if img.format in ("JPEG", "MPO"):
        # DCT scaling: decode a large JPEG at a fraction of its size.
        img.draft("RGB", (max_side, max_side))
    img.load()
    _check_metadata(img.info)  # PNG chunks after IDAT are read by load()
    transpose = _orientation(img)  # only now: metadata sizes are checked
    out = _to_rgb(img)
    if transpose is not None:
        out = out.transpose(transpose)
    out.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    # JPEG save copies some keys (the COM comment) from info: start empty.
    out.info.clear()
    buffer = BytesIO()
    out.save(buffer, format="JPEG", quality=OUTPUT_QUALITY, optimize=True)
    return buffer.getvalue()


def decode_photo(
    raw: bytes,
    max_pixels: int,
    allow_progressive: bool = True,
    max_side: int = OUTPUT_MAX_SIDE,
) -> bytes:
    """``raw`` as a clean JPEG (see the module docstring). Blocking: call
    ``decode_upload`` from async code. 415 unsupported_media_type, 413
    image_too_large (pixels), 400 invalid_image (including a JPEG scan bomb
    and, unless ``allow_progressive``, a progressive JPEG). Decoder messages
    are never returned."""
    fmt = sniff_format(raw)
    if fmt is None:
        raise _unsupported_media_type()
    check_jpeg_structure(raw, allow_progressive=allow_progressive)
    try:
        with Image.open(BytesIO(raw), formats=(fmt,)) as img:
            return _reencode(img, max_pixels, max_side)
    except B2BError:
        raise
    except Exception:  # any decode failure, including decompression bombs
        raise _invalid_image() from None


async def decode_upload(
    raw: bytes,
    max_pixels: int,
    *,
    allow_progressive: bool = True,
    max_side: int = OUTPUT_MAX_SIDE,
) -> bytes:
    """``decode_photo`` in a worker thread, at most ``DECODE_CONCURRENCY`` at
    a time. The JPEG scan count runs first, on the event loop, so a scan
    bomb never takes a decode slot; the progressive check walks the header
    in Python, so it runs in the worker with the decode. A decode that has not finished
    within ``DECODE_TIMEOUT_SECONDS`` (waiting for a slot included) is 503
    ai_unavailable; ``DecodeTimedOut`` if the decode itself ran over. A
    decode already running is not abandoned: this returns only when it ends,
    so the limit on concurrent decodes (and the caller's in-flight guard)
    always holds.

    Threads, not a process pool: the root causes (quadratic EXIF parsing,
    every plugin probing the bytes, unbounded progressive scans) are closed
    by Pillow 13, the format allow-list, the metadata caps and the scan cap
    (32 scans at 12 MP decode in ~0.2 s); the thread keeps the event loop
    free, the limiter bounds the CPU a burst of uploads can take, and the
    per-client in-flight guard keeps one client from holding every slot."""
    check_jpeg_structure(raw)  # scan count only: C speed, safe on the loop
    scope = None
    try:
        with anyio.fail_after(DECODE_TIMEOUT_SECONDS) as scope:
            jpeg = await to_thread.run_sync(
                decode_photo,
                raw,
                max_pixels,
                allow_progressive,
                max_side,
                limiter=_DECODE_LIMITER,
            )
    except TimeoutError:  # still waiting for a decode slot
        logger.warning("B2B photo decode queue timed out")
        raise _busy() from None
    except B2BError:
        # A slow decode that ends in an error past the deadline is still a
        # strike: judge by time spent, not by how the thread ended.
        if scope is not None and scope.cancel_called:
            logger.warning("B2B photo decode timed out")
            raise DecodeTimedOut(
                503,
                "ai_unavailable",
                "The photo could not be processed now, try again",
            ) from None
        raise
    if scope.cancel_called:
        # The thread is not interruptible, so a slow decode ends normally
        # after the deadline; its result is discarded all the same.
        logger.warning("B2B photo decode timed out")
        raise DecodeTimedOut(
            503, "ai_unavailable", "The photo could not be processed now, try again"
        )
    return jpeg


@asynccontextmanager
async def one_decode_per_client(keys: Iterable[str]) -> AsyncIterator[None]:
    """At most one decode in flight per client key in this process: 429
    rate_limited (retry_after) if any of ``keys`` already has one. Released
    when the block exits, whatever the outcome. Per process, like the slots
    themselves: each worker bounds its own decodes."""
    wanted = set(keys)
    if wanted & _IN_FLIGHT:
        raise _decode_in_progress()
    _IN_FLIGHT.update(wanted)
    try:
        yield
    finally:
        _IN_FLIGHT.difference_update(wanted)


__all__ = [
    "ALLOWED_FORMATS",
    "DECODE_CONCURRENCY",
    "DECODE_TIMEOUT_SECONDS",
    "DecodeTimedOut",
    "MAX_JPEG_SCANS",
    "MAX_EXIF_BYTES",
    "MAX_ICC_BYTES",
    "MAX_XMP_BYTES",
    "OUTPUT_MAX_SIDE",
    "check_jpeg_structure",
    "decode_photo",
    "decode_upload",
    "one_decode_per_client",
    "sniff_format",
]
