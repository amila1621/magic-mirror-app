"""
FASHN virtual try-on client.

Privacy rules for this integration:
- Images are sent and returned as base64 data URIs (return_base64=True), so
  nothing is written to FASHN's CDN.
- Only the two images and try-on options are sent; never user identifiers.
- Image data is never logged; only a short hash of the prediction ID
  (``_log_id``), statuses and durations.
- The HTTP client ignores proxy and CA environment variables
  (``trust_env=False``), so the images only ever go to api.fashn.ai.

API reference: https://docs.fashn.ai/api-reference/tryon-v1-6
"""

import asyncio
import base64
import hashlib
import logging
import time
from typing import Optional

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

FASHN_BASE_URL = "https://api.fashn.ai/v1"
FASHN_MODEL = "tryon-v1.6"
POLL_INTERVAL_SECONDS = 1.5

CATEGORIES = ("auto", "tops", "bottoms", "one-pieces")
GARMENT_PHOTO_TYPES = ("auto", "flat-lay", "model")

# FASHN runtime error names that are caused by the user's photos.
_INPUT_ERRORS = {
    "PoseError": "We couldn't detect a person clearly. Use a well-lit, front-facing photo showing your upper body or full body.",
    "ImageLoadError": "One of the images couldn't be read. Please try a different photo.",
    "InputValidationError": "One of the images isn't supported. Please try a different photo.",
    "ContentModerationError": "This image can't be used for try-on. Please choose a different photo.",
}


class TryOnError(Exception):
    """A try-on failure with the HTTP status and message to show the user."""

    def __init__(self, code: str, http_status: int, user_message: str):
        super().__init__(code)
        self.code = code
        self.http_status = http_status
        self.user_message = user_message


def _log_id(prediction_id: str) -> str:
    """A short, stable stand-in for a prediction ID in logs: enough to
    correlate lines of one try-on, not enough to query FASHN for it."""
    return hashlib.sha256(str(prediction_id).encode()).hexdigest()[:10]


def _data_uri(jpeg_bytes: bytes) -> str:
    return "data:image/jpeg;base64," + base64.b64encode(jpeg_bytes).decode("ascii")


class FashnService:
    def __init__(self, api_key: Optional[str] = None, timeout_seconds: Optional[int] = None,
                 transport: Optional[httpx.AsyncBaseTransport] = None):
        settings = get_settings()
        self.api_key = api_key if api_key is not None else settings.FASHN_API_KEY
        self.timeout_seconds = timeout_seconds or settings.FASHN_TIMEOUT_SECONDS
        self._transport = transport  # injectable for tests

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    async def try_on(self, person_jpeg: bytes, garment_jpeg: bytes,
                     category: str = "auto", garment_photo_type: str = "auto",
                     segmentation_free: bool = True) -> str:
        """Run a try-on and return the result as a JPEG data URI.

        ``segmentation_free`` (FASHN's default, true) fits the garment without
        removing the clothes in the person photo, which suits bulky or layered
        garments. False makes FASHN remove the original clothes first, so the
        garment follows the body even when the person wears a baggy jacket."""
        if not self.is_configured:
            raise TryOnError("tryon_unavailable", 503, "Virtual try-on is temporarily unavailable.")
        if category not in CATEGORIES:
            category = "auto"
        if garment_photo_type not in GARMENT_PHOTO_TYPES:
            garment_photo_type = "auto"

        payload = {
            "model_name": FASHN_MODEL,
            "inputs": {
                "model_image": _data_uri(person_jpeg),
                "garment_image": _data_uri(garment_jpeg),
                "category": category,
                "garment_photo_type": garment_photo_type,
                "segmentation_free": bool(segmentation_free),
                "mode": "balanced",
                "moderation_level": "conservative",
                "output_format": "jpeg",
                "return_base64": True,
                "num_samples": 1,
            },
        }
        headers = {"Authorization": f"Bearer {self.api_key}"}
        started = time.monotonic()

        async with httpx.AsyncClient(base_url=FASHN_BASE_URL, headers=headers,
                                     timeout=30.0, transport=self._transport,
                                     trust_env=False) as client:
            prediction_id = await self._submit(client, payload)
            result = await self._poll(client, prediction_id, started)

        logger.info("FASHN try-on %s completed in %.1fs", _log_id(prediction_id), time.monotonic() - started)
        return result

    async def _submit(self, client: httpx.AsyncClient, payload: dict) -> str:
        try:
            response = await client.post("/run", json=payload)
        except httpx.HTTPError as e:
            logger.error("FASHN submit failed: %s", type(e).__name__)
            raise TryOnError("tryon_provider_error", 502, "Virtual try-on is unavailable right now. Please try again.")

        if response.status_code in (401, 403):
            logger.error("FASHN rejected the API key (HTTP %s); check FASHN_API_KEY", response.status_code)
            raise TryOnError("tryon_unavailable", 503, "Virtual try-on is temporarily unavailable.")
        if response.status_code == 429:
            raise TryOnError("tryon_busy", 503, "Virtual try-on is busy. Please try again in a minute.")
        if response.status_code >= 400:
            logger.error("FASHN submit returned HTTP %s: %s", response.status_code, _error_name(response))
            raise TryOnError("tryon_provider_error", 502, "Virtual try-on failed. Please try again.")

        prediction_id = response.json().get("id")
        if not prediction_id:
            raise TryOnError("tryon_provider_error", 502, "Virtual try-on failed. Please try again.")
        return prediction_id

    async def _poll(self, client: httpx.AsyncClient, prediction_id: str, started: float) -> str:
        while True:
            if time.monotonic() - started > self.timeout_seconds:
                logger.warning("FASHN try-on %s timed out", _log_id(prediction_id))
                raise TryOnError("tryon_timeout", 504, "Virtual try-on took too long. Please try again.")

            await asyncio.sleep(POLL_INTERVAL_SECONDS)
            try:
                response = await client.get(f"/status/{prediction_id}")
            except httpx.HTTPError as e:
                logger.warning("FASHN status check for %s failed: %s", _log_id(prediction_id), type(e).__name__)
                continue
            if response.status_code >= 400:
                logger.warning("FASHN status for %s returned HTTP %s", _log_id(prediction_id), response.status_code)
                continue

            data = response.json()
            status = data.get("status")
            if status == "completed":
                output = data.get("output") or []
                if not output:
                    raise TryOnError("tryon_provider_error", 502, "Virtual try-on failed. Please try again.")
                image = output[0]
                return image if image.startswith("data:") else "data:image/jpeg;base64," + image
            if status == "failed":
                error = data.get("error") or {}
                name = error.get("name") if isinstance(error, dict) else str(error)
                logger.info("FASHN try-on %s failed: %s", _log_id(prediction_id), name)
                if name in _INPUT_ERRORS:
                    raise TryOnError("tryon_bad_input", 422, _INPUT_ERRORS[name])
                raise TryOnError("tryon_provider_error", 502, "Virtual try-on failed. Please try again.")
            # starting / in_queue / processing: keep polling


def _error_name(response: httpx.Response) -> str:
    try:
        return response.json().get("error", "")
    except ValueError:
        return ""
