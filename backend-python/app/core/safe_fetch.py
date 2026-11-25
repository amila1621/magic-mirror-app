"""
SSRF-safe fetch of a brand's catalog image for try-on (B2B Implementation
Plan, Phase 3, P3-01, and the "carried over from the Phase 2 security
review" block).

``fetch_catalog_image(url, image_hosts)`` returns the image as a clean JPEG
(re-encoded by ``app.services.b2b_image``) or raises 502
``image_fetch_failed``. The rules, all enforced here and none relaxed in
development:

- https only, default port (443) only, no userinfo; anything else is refused
  before any network activity. A ``http://localhost`` image_url (allowed in
  catalog imports for the local seed) is therefore never fetched.
- The host must be in the brand's ``image_hosts`` (exact, case-insensitive).
- The host is resolved here, once. EVERY resolved address must be public:
  loopback, private (incl. IPv6 ULA), link-local, multicast, reserved,
  unspecified, shared/CGNAT and any other non-global address is refused, and
  so is every IPv6 form that embeds an IPv4 address (IPv4-mapped,
  IPv4-compatible, 6to4, Teredo, NAT64 ``64:ff9b::/96`` and
  ``64:ff9b:1::/48``), whatever that IPv4 address is.
- The connection goes to the vetted address (the request URL carries the IP)
  while TLS SNI, certificate verification and the Host header use the
  hostname. A second DNS answer (rebinding) is never consulted.
- No redirects (any 3xx is a failure); no proxies from the environment
  (``trust_env=False``); connect/read timeouts plus an overall deadline.
- The body is streamed with a hard cap of ``B2B_IMAGE_FETCH_MAX_BYTES``
  (a larger Content-Length is refused before reading; decoded bytes are
  counted, so a compressed body cannot expand past the cap).
- The Content-Type must be image/jpeg, image/png or image/webp, and the
  bytes then go through ``b2b_image.decode_upload`` (worker thread, shared
  decode limiter): the real format is sniffed, pixels and metadata are
  capped, and the output is a metadata-free JPEG.

The URL, hostname and resolved addresses are never logged or returned; logs
carry a short reason only.
"""

import asyncio
import ipaddress
import logging
import socket
from dataclasses import dataclass
from typing import Awaitable, Callable, Iterable, List, Optional, Sequence, Union
from urllib.parse import urlsplit

import anyio
import httpx

from app.core.b2b_errors import B2BError
from app.core.config import get_settings

logger = logging.getLogger(__name__)

IPAddress = Union[ipaddress.IPv4Address, ipaddress.IPv6Address]
Resolver = Callable[[str], Awaitable[Sequence[str]]]

ALLOWED_CONTENT_TYPES = frozenset(("image/jpeg", "image/png", "image/webp"))
# Catalog images may be larger than a widget photo (3 MB / 12 MP); the byte
# cap (B2B_IMAGE_FETCH_MAX_BYTES) bounds them first.
MAX_CATALOG_IMAGE_PIXELS = 24_000_000
RESOLVE_TIMEOUT_SECONDS = 5.0
TOTAL_TIMEOUT_SECONDS = 20.0
HTTP_TIMEOUT = httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)
CHUNK_BYTES = 64 * 1024

_NAT64_NETWORKS = (
    ipaddress.ip_network("64:ff9b::/96"),
    ipaddress.ip_network("64:ff9b:1::/48"),
)


class FetchRefused(Exception):
    """Internal: why a fetch was refused (a short reason, never the URL)."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def image_fetch_failed() -> B2BError:
    return B2BError(502, "image_fetch_failed", "The product image could not be loaded")


# --- Address policy -----------------------------------------------------------


def _embeds_ipv4(ip: ipaddress.IPv6Address) -> bool:
    """True for IPv6 forms that carry an IPv4 address: IPv4-mapped,
    IPv4-compatible (``::a.b.c.d``), 6to4, Teredo and NAT64
    (``64:ff9b::/96``, ``64:ff9b:1::/48``)."""
    return (
        ip.ipv4_mapped is not None
        or ip.sixtofour is not None
        or ip.teredo is not None
        or ip.packed[:12] == bytes(12)
        or any(ip in net for net in _NAT64_NETWORKS)
    )


def is_public_address(ip: IPAddress) -> bool:
    """True only for a globally routable unicast address.

    Every IPv6 form that embeds an IPv4 address is refused outright, whatever
    the IPv4 address: a catalog CDN answers with native addresses, and the
    ``ipaddress`` flags alone miss some translated private targets
    (``64:ff9b::7f00:1``, NAT64 for 127.0.0.1, counts as global)."""
    if isinstance(ip, ipaddress.IPv6Address):
        if _embeds_ipv4(ip) or ip.is_site_local:
            return False
    return bool(
        ip.is_global
        and not ip.is_private
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_multicast
        and not ip.is_reserved
        and not ip.is_unspecified
    )


# --- URL policy ---------------------------------------------------------------


@dataclass(frozen=True)
class _Target:
    hostname: str
    url: httpx.URL


def _parse_target(url: str, image_hosts: Iterable[str]) -> _Target:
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
    allowed = {str(h).strip().rstrip(".").lower() for h in (image_hosts or []) if h}
    if hostname not in allowed:
        raise FetchRefused("host_not_allowed")
    try:
        parsed = httpx.URL(url)
    except Exception:
        raise FetchRefused("bad_url") from None
    return _Target(hostname=hostname, url=parsed)


# --- Resolution ---------------------------------------------------------------


async def system_resolve(hostname: str) -> Sequence[str]:
    """Every address the system resolver returns for ``hostname`` (TCP)."""
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(
        hostname, 443, type=socket.SOCK_STREAM, proto=socket.IPPROTO_TCP
    )
    return [info[4][0] for info in infos]


async def _vetted_address(hostname: str, resolver: Resolver) -> IPAddress:
    """The first resolved address, after checking that every one is public."""
    try:
        literal: Optional[IPAddress] = ipaddress.ip_address(hostname.strip("[]"))
    except ValueError:
        literal = None
    if literal is not None:
        addresses: List[IPAddress] = [literal]
    else:
        try:
            with anyio.fail_after(RESOLVE_TIMEOUT_SECONDS):
                raw = await resolver(hostname)
        except TimeoutError:
            raise FetchRefused("dns_timeout") from None
        except (OSError, UnicodeError):
            raise FetchRefused("dns_failed") from None
        addresses = []
        for value in raw or ():
            try:
                # Scoped IPv6 ("fe80::1%eth0") is link-local anyway.
                addresses.append(ipaddress.ip_address(str(value).split("%", 1)[0]))
            except ValueError:
                raise FetchRefused("dns_bad_address") from None
    if not addresses:
        raise FetchRefused("dns_empty")
    if not all(is_public_address(ip) for ip in addresses):
        raise FetchRefused("non_public_address")
    return addresses[0]


# --- Fetch --------------------------------------------------------------------


def _media_type(value: Optional[str]) -> str:
    return (value or "").split(";", 1)[0].strip().lower()


def _check_declared_length(response: httpx.Response, cap: int) -> None:
    declared = response.headers.get("content-length")
    if declared is None:
        return
    try:
        size = int(declared)
    except ValueError:
        raise FetchRefused("bad_length") from None
    if size < 0 or size > cap:
        raise FetchRefused("too_large")


async def _read_capped(response: httpx.Response, cap: int) -> bytes:
    """Only called after any non-identity Content-Encoding was refused, so
    httpx decodes nothing and the cap counts the bytes sent on the wire (no
    decompression-bomb expansion)."""
    body = bytearray()
    async for chunk in response.aiter_bytes(CHUNK_BYTES):
        body.extend(chunk)
        if len(body) > cap:
            raise FetchRefused("too_large")
    return bytes(body)


async def _download(
    target: _Target,
    address: IPAddress,
    cap: int,
    transport: Optional[httpx.AsyncBaseTransport],
) -> bytes:
    pinned = target.url.copy_with(host=str(address))
    async with httpx.AsyncClient(
        follow_redirects=False,
        trust_env=False,
        timeout=HTTP_TIMEOUT,
        transport=transport,
    ) as client:
        request = client.build_request(
            "GET",
            pinned,
            headers={
                "Host": target.hostname,
                "Accept": ", ".join(sorted(ALLOWED_CONTENT_TYPES)),
                "Accept-Encoding": "identity",
                "User-Agent": "MagicMirror-B2B-ImageFetch/1",
            },
            # TLS SNI and certificate verification use the hostname, not the IP.
            extensions={"sni_hostname": target.hostname},
        )
        response = await client.send(request, stream=True)
        try:
            if 300 <= response.status_code < 400:
                raise FetchRefused("redirect")
            if response.status_code != 200:
                raise FetchRefused("http_status")
            if _media_type(response.headers.get("content-type")) not in (
                ALLOWED_CONTENT_TYPES
            ):
                raise FetchRefused("content_type")
            # We asked for identity; any other encoding is refused, not decoded.
            if response.headers.get(
                "content-encoding", "identity"
            ).strip().lower() not in (
                "",
                "identity",
            ):
                raise FetchRefused("content_encoding")
            _check_declared_length(response, cap)
            return await _read_capped(response, cap)
        finally:
            await response.aclose()


async def _decode(raw: bytes) -> bytes:
    # Imported here: b2b_image pulls in Pillow, which app.core need not load.
    from app.services import b2b_image

    try:
        return await b2b_image.decode_upload(raw, MAX_CATALOG_IMAGE_PIXELS)
    except B2BError as exc:
        raise FetchRefused(f"decode_{exc.code}") from None


async def fetch_catalog_image(
    url: str,
    image_hosts: Iterable[str],
    *,
    resolver: Optional[Resolver] = None,
    transport: Optional[httpx.AsyncBaseTransport] = None,
    max_bytes: Optional[int] = None,
) -> bytes:
    """The catalog image at ``url`` as a clean JPEG, or 502
    image_fetch_failed. ``resolver`` and ``transport`` are injectable for
    tests; production uses the system resolver and httpx's TLS transport."""
    cap = int(max_bytes or get_settings().B2B_IMAGE_FETCH_MAX_BYTES)
    try:
        target = _parse_target(url, image_hosts)
        with anyio.fail_after(TOTAL_TIMEOUT_SECONDS):
            address = await _vetted_address(target.hostname, resolver or system_resolve)
            raw = await _download(target, address, cap, transport)
        return await _decode(raw)
    except FetchRefused as exc:
        logger.warning("B2B catalog image fetch refused: %s", exc.reason)
        raise image_fetch_failed() from None
    except TimeoutError:
        logger.warning("B2B catalog image fetch refused: timeout")
        raise image_fetch_failed() from None
    except (httpx.HTTPError, httpx.InvalidURL, httpx.StreamError) as exc:
        logger.warning("B2B catalog image fetch failed: %s", type(exc).__name__)
        raise image_fetch_failed() from None


__all__ = [
    "ALLOWED_CONTENT_TYPES",
    "MAX_CATALOG_IMAGE_PIXELS",
    "fetch_catalog_image",
    "image_fetch_failed",
    "is_public_address",
    "system_resolve",
]
