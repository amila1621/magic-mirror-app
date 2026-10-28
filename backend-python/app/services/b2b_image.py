"""
Shopper photo decoding for the B2B widget (/recognize, image-mode /match).

Separate from ``app.services.image_service`` (the consumer app's decoder) so
the B2B path can be strict without changing the consumer app:

- The real format is sniffed from the magic bytes (JPEG, PNG or WebP; any
  other is 415) and ``Image.open`` is given only that format, so no other
  Pillow plugin ever parses the bytes (a GIF comment or a TIFF IFD cannot
  cost CPU before the 415).
- The pixel count is checked from the header before decoding.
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
  widget retries.

Everything happens in memory; photos and decoder messages are never logged.
"""

import logging
from io import BytesIO
from typing import Mapping, Optional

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


def sniff_format(raw: bytes) -> Optional[str]:
    """The Pillow format name from the magic bytes, or None if not allowed."""
    if raw.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "WEBP"
    return None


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


def _reencode(img: Image.Image, max_pixels: int) -> bytes:
    if img.format not in _OPENED_FORMATS:
        raise _unsupported_media_type()
    width, height = img.size
    if width * height > max_pixels:
        raise _too_many_pixels()
    _check_metadata(img.info)
    if img.format in ("JPEG", "MPO"):
        # DCT scaling: decode a large JPEG at a fraction of its size.
        img.draft("RGB", (OUTPUT_MAX_SIDE, OUTPUT_MAX_SIDE))
    img.load()
    _check_metadata(img.info)  # PNG chunks after IDAT are read by load()
    transpose = _orientation(img)  # only now: metadata sizes are checked
    out = _to_rgb(img)
    if transpose is not None:
        out = out.transpose(transpose)
    out.thumbnail((OUTPUT_MAX_SIDE, OUTPUT_MAX_SIDE), Image.Resampling.LANCZOS)
    # JPEG save copies some keys (the COM comment) from info: start empty.
    out.info.clear()
    buffer = BytesIO()
    out.save(buffer, format="JPEG", quality=OUTPUT_QUALITY, optimize=True)
    return buffer.getvalue()


def decode_photo(raw: bytes, max_pixels: int) -> bytes:
    """``raw`` as a clean JPEG (see the module docstring). Blocking: call
    ``decode_upload`` from async code. 415 unsupported_media_type, 413
    image_too_large (pixels), 400 invalid_image. Decoder messages are never
    returned."""
    fmt = sniff_format(raw)
    if fmt is None:
        raise _unsupported_media_type()
    try:
        with Image.open(BytesIO(raw), formats=(fmt,)) as img:
            return _reencode(img, max_pixels)
    except B2BError:
        raise
    except Exception:  # any decode failure, including decompression bombs
        raise _invalid_image() from None


async def decode_upload(raw: bytes, max_pixels: int) -> bytes:
    """``decode_photo`` in a worker thread, at most ``DECODE_CONCURRENCY`` at
    a time. A decode that has not finished within ``DECODE_TIMEOUT_SECONDS``
    (waiting for a slot included) is 503 ai_unavailable. A decode already
    running is not abandoned: its slot is released only when it ends, so the
    limit on concurrent decodes always holds.

    Threads, not a process pool: the root causes (quadratic EXIF parsing,
    every plugin probing the bytes) are closed by Pillow 13, the format
    allow-list and the metadata caps; the thread keeps the event loop free
    and the limiter bounds the CPU a burst of uploads can take."""
    try:
        with anyio.fail_after(DECODE_TIMEOUT_SECONDS) as scope:
            jpeg = await to_thread.run_sync(
                decode_photo, raw, max_pixels, limiter=_DECODE_LIMITER
            )
    except TimeoutError:  # still waiting for a decode slot
        logger.warning("B2B photo decode queue timed out")
        raise _busy() from None
    if scope.cancel_called:
        # The thread is not interruptible, so a slow decode ends normally
        # after the deadline; its result is discarded all the same.
        logger.warning("B2B photo decode timed out")
        raise _busy()
    return jpeg


__all__ = [
    "ALLOWED_FORMATS",
    "DECODE_CONCURRENCY",
    "DECODE_TIMEOUT_SECONDS",
    "MAX_EXIF_BYTES",
    "MAX_ICC_BYTES",
    "MAX_XMP_BYTES",
    "OUTPUT_MAX_SIDE",
    "decode_photo",
    "decode_upload",
    "sniff_format",
]
