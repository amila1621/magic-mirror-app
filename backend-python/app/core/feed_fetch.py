"""
SSRF-safe download of a brand's catalog feed (B2B Implementation Plan, Phase 5,
P5-01). A sibling of ``safe_fetch.fetch_catalog_image``: the same address
policy and pinned-IP download, with these differences:

- No host allowlist: the feed URL is set by Magic Mirror staff or the brand's
  own portal owner/admin, not by shoppers. Every address the host resolves to
  must still be public (``safe_fetch.is_public_address``).
- https only (the stored ``feed_url`` may say http; it is refused here, so feed
  credentials in the query string never travel in the clear).
- Up to ``MAX_REDIRECTS`` redirects are followed by hand. Every hop is parsed
  and vetted again (https, port 443, no userinfo, public addresses) and the
  connection is re-pinned; httpx's ``follow_redirects`` is never used.
- One gzip or deflate Content-Encoding is accepted (anything else, including
  stacked encodings, is refused). The raw stream is inflated here with
  ``zlib`` and ``max_length``, so no step produces more than what is left of
  the cap (``B2B_FEED_MAX_BYTES``, counted on the decoded bytes): a
  compressed body cannot expand past it, even inside one network chunk.
- Any content type: the parser decides whether the body is a feed.

The feed URL often carries a secret (a token in the query string), so the URL,
hostname and addresses are never logged, returned or put in an exception
message. ``FeedFetchFailed.reason`` is one of a fixed set of short codes.
"""

import logging
import zlib
from dataclasses import dataclass
from typing import Optional
from urllib.parse import urljoin, urlsplit

import anyio
import httpx

from app.core.config import get_settings
from app.core.safe_fetch import FetchRefused, Resolver, _vetted_address, system_resolve

logger = logging.getLogger(__name__)

MAX_REDIRECTS = 3
TOTAL_TIMEOUT_SECONDS = 120.0
HTTP_TIMEOUT = httpx.Timeout(connect=10.0, read=30.0, write=10.0, pool=10.0)
CHUNK_BYTES = 64 * 1024
_REDIRECT_CODES = frozenset((301, 302, 303, 307, 308))


class FeedFetchFailed(Exception):
    """The feed could not be downloaded. ``reason`` is a short fixed code
    (never the URL), safe to store in brand_catalog_syncs.error."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class _FeedTarget:
    hostname: str
    url: httpx.URL


def _parse_feed_target(url: str) -> _FeedTarget:
    if not isinstance(url, str) or not url or len(url) > 2048:
        raise FetchRefused("bad_url")
    if any(c.isspace() or ord(c) < 0x20 or c == "\\" for c in url):
        raise FetchRefused("bad_url")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise FetchRefused("bad_url") from None
    if parts.scheme.lower() != "https":
        raise FetchRefused("not_https")
    if parts.username is not None or parts.password is not None:
        raise FetchRefused("userinfo")
    if port is not None and port != 443:
        raise FetchRefused("port")
    hostname = (parts.hostname or "").rstrip(".").lower()
    if not hostname or not hostname.isascii():
        raise FetchRefused("bad_host")
    try:
        parsed = httpx.URL(url)
    except Exception:
        raise FetchRefused("bad_url") from None
    return _FeedTarget(hostname=hostname, url=parsed)


def _check_declared_length(response: httpx.Response, cap: int) -> None:
    declared = response.headers.get("content-length")
    if declared is None:
        return
    try:
        size = int(declared)
    except ValueError:
        raise FetchRefused("bad_length") from None
    # Content-Length is the encoded size; only refuse when even that is over.
    if size < 0 or size > cap:
        raise FetchRefused("too_large")


def _decoder(content_encoding: str):
    """A zlib decompressor for one gzip/deflate encoding, None for identity."""
    encoding = content_encoding.strip().lower()
    if encoding in ("", "identity"):
        return None
    if encoding in ("gzip", "x-gzip"):
        return zlib.decompressobj(16 + zlib.MAX_WBITS)
    if encoding == "deflate":
        return zlib.decompressobj()
    raise FetchRefused("content_encoding")


async def _read_capped(response: httpx.Response, cap: int) -> bytes:
    """The decoded body, never holding more than ``cap + 1`` decoded bytes.
    httpx's own decoding is bypassed (``aiter_raw``): it inflates a whole
    network chunk at once, before any cap could be checked."""
    decoder = _decoder(response.headers.get("content-encoding", ""))
    body = bytearray()
    raw_total = 0
    try:
        async for chunk in response.aiter_raw(CHUNK_BYTES):
            # The encoded bytes are capped too, whatever the encoding.
            raw_total += len(chunk)
            if raw_total > cap:
                raise FetchRefused("too_large")
            if decoder is not None and decoder.eof:
                # Bytes after the end of the compressed stream (a second gzip
                # member or junk) would pile up in unused_data: refuse them.
                raise FetchRefused("trailing_data")
            if decoder is None:
                body.extend(chunk)
                if len(body) > cap:
                    raise FetchRefused("too_large")
                continue
            data = chunk
            while data:
                body.extend(decoder.decompress(data, cap - len(body) + 1))
                if len(body) > cap:
                    raise FetchRefused("too_large")
                data = decoder.unconsumed_tail
            if decoder.unused_data:
                raise FetchRefused("trailing_data")
        if decoder is not None:
            if not decoder.eof:
                raise FetchRefused("truncated")
            body.extend(decoder.flush())
            if len(body) > cap:
                raise FetchRefused("too_large")
    except zlib.error:
        raise FetchRefused("bad_encoding") from None
    return bytes(body)


async def _get_once(
    client: httpx.AsyncClient, target: _FeedTarget, resolver: Resolver, cap: int
) -> tuple:
    """(body, None) on 200, or (None, next_url) on a redirect."""
    address = await _vetted_address(target.hostname, resolver)
    request = client.build_request(
        "GET",
        target.url.copy_with(host=str(address)),
        headers={
            "Host": target.hostname,
            "Accept": "application/xml, text/xml, text/csv, application/json, */*;q=0.5",
            "Accept-Encoding": "gzip, deflate",
            "User-Agent": "MagicMirror-B2B-FeedSync/1",
        },
        # TLS SNI and certificate verification use the hostname, not the IP.
        extensions={"sni_hostname": target.hostname},
    )
    response = await client.send(request, stream=True)
    try:
        if response.status_code in _REDIRECT_CODES:
            location = response.headers.get("location")
            if not location:
                raise FetchRefused("redirect_without_location")
            return None, urljoin(str(target.url), location)
        if response.status_code != 200:
            raise FetchRefused(f"http_{response.status_code}")
        _check_declared_length(response, cap)
        return await _read_capped(response, cap), None
    finally:
        await response.aclose()


async def fetch_feed(
    url: str,
    *,
    resolver: Optional[Resolver] = None,
    transport: Optional[httpx.AsyncBaseTransport] = None,
    max_bytes: Optional[int] = None,
) -> bytes:
    """The raw feed body, or ``FeedFetchFailed``. ``resolver`` and
    ``transport`` are injectable for tests."""
    cap = int(max_bytes or get_settings().B2B_FEED_MAX_BYTES)
    resolve = resolver or system_resolve
    try:
        with anyio.fail_after(TOTAL_TIMEOUT_SECONDS):
            async with httpx.AsyncClient(
                follow_redirects=False,
                trust_env=False,
                timeout=HTTP_TIMEOUT,
                transport=transport,
            ) as client:
                current = url
                for _hop in range(MAX_REDIRECTS + 1):
                    target = _parse_feed_target(current)
                    body, next_url = await _get_once(client, target, resolve, cap)
                    if body is not None:
                        return body
                    current = next_url
                raise FetchRefused("too_many_redirects")
    except FetchRefused as exc:
        reason = exc.reason
    except TimeoutError:
        reason = "timeout"
    except httpx.DecodingError:
        reason = "bad_encoding"
    except (httpx.HTTPError, httpx.InvalidURL, httpx.StreamError) as exc:
        # The exception text can contain the URL; keep only its class name.
        reason = type(exc).__name__
    logger.warning("B2B catalog feed fetch failed: %s", reason)
    raise FeedFetchFailed(reason)


__all__ = ["FeedFetchFailed", "MAX_REDIRECTS", "fetch_feed"]
