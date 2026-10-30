"""SSRF-safe catalog image fetch (app/core/safe_fetch.py; B2B Implementation
Plan, Phase 3 and section 8 "Phase 3").

No network: the resolver is a fake and the HTTP side is an
``httpx.MockTransport`` that records every request it would have sent. A
refusal must happen before the transport is reached wherever the URL or the
resolved address is the problem.
"""

import ipaddress
import logging
from io import BytesIO
from typing import Dict, List, Optional, Sequence

import httpx
import pytest
from PIL import Image
from pydantic import ValidationError

from app.core import safe_fetch
from app.core.b2b_errors import B2BError
from app.schemas.b2b import AdminCatalogImportRow, ProductIn

pytestmark = pytest.mark.asyncio

HOST = "img.shop.example"
URL = f"https://{HOST}/products/top-1.jpg?v=2"
HOSTS = [HOST]
PUBLIC_V4 = "93.184.216.34"
PUBLIC_V6 = "2606:2800:220:1::1"


def jpeg_bytes(size=(80, 60), exif: bool = False) -> bytes:
    img = Image.new("RGB", size, (20, 120, 200))
    buffer = BytesIO()
    if exif:
        data = Image.Exif()
        data[0x010F] = "SecretCam"  # Make
        img.save(buffer, "JPEG", exif=data.tobytes())
    else:
        img.save(buffer, "JPEG")
    return buffer.getvalue()


class FakeResolver:
    """Returns the queued answers in order (the last one repeats)."""

    def __init__(self, *answers: Sequence[str], error: Optional[Exception] = None):
        self.answers = [list(a) for a in answers] or [[PUBLIC_V4]]
        self.error = error
        self.calls: List[str] = []

    async def __call__(self, hostname: str) -> Sequence[str]:
        self.calls.append(hostname)
        if self.error is not None:
            raise self.error
        index = min(len(self.calls) - 1, len(self.answers) - 1)
        return self.answers[index]


class Recorder:
    """MockTransport handler that records requests and returns ``response``."""

    def __init__(self, response=None):
        self.requests: List[httpx.Request] = []
        self.response = response or (
            lambda request: httpx.Response(
                200, headers={"content-type": "image/jpeg"}, content=jpeg_bytes()
            )
        )

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.response(request)

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)


async def fetch(
    url: str = URL,
    hosts=HOSTS,
    resolver: Optional[FakeResolver] = None,
    recorder: Optional[Recorder] = None,
    **kwargs,
) -> bytes:
    return await safe_fetch.fetch_catalog_image(
        url,
        hosts,
        resolver=resolver or FakeResolver(),
        transport=(recorder or Recorder()).transport,
        **kwargs,
    )


async def assert_refused(caplog=None, **kwargs) -> B2BError:
    with pytest.raises(B2BError) as info:
        await fetch(**kwargs)
    error = info.value
    assert error.status_code == 502
    assert error.code == "image_fetch_failed"
    assert HOST not in error.message and "http" not in error.message
    if caplog is not None:
        assert HOST not in caplog.text
        assert "/products/" not in caplog.text
    return error


# --- Happy path -----------------------------------------------------------------


async def test_fetches_through_the_pinned_ip_with_sni_and_host_of_the_hostname():
    resolver = FakeResolver([PUBLIC_V4])
    recorder = Recorder()

    jpeg = await fetch(resolver=resolver, recorder=recorder)

    assert jpeg.startswith(b"\xff\xd8\xff")
    assert resolver.calls == [HOST]
    [request] = recorder.requests
    assert request.url.scheme == "https"
    assert request.url.host == PUBLIC_V4
    assert request.url.port is None
    assert request.url.path == "/products/top-1.jpg"
    assert request.url.query == b"v=2"
    assert request.headers["host"] == HOST
    assert request.extensions["sni_hostname"] == HOST
    assert request.method == "GET"


async def test_ipv6_answer_is_pinned_too():
    recorder = Recorder()
    await fetch(resolver=FakeResolver([PUBLIC_V6]), recorder=recorder)
    assert recorder.requests[0].url.host == PUBLIC_V6


async def test_host_match_is_case_insensitive_and_ignores_a_trailing_dot():
    recorder = Recorder()
    await fetch(
        url="https://IMG.Shop.Example./a.png",
        hosts=["img.shop.example"],
        recorder=recorder,
    )
    assert recorder.requests[0].headers["host"] == HOST


async def test_explicit_port_443_is_allowed():
    await fetch(url=f"https://{HOST}:443/a.jpg")


async def test_output_is_re_encoded_without_metadata():
    raw = jpeg_bytes(exif=True)
    assert b"SecretCam" in raw
    recorder = Recorder(
        lambda r: httpx.Response(
            200, headers={"content-type": "image/jpeg"}, content=raw
        )
    )
    jpeg = await fetch(recorder=recorder)
    assert b"SecretCam" not in jpeg
    assert Image.open(BytesIO(jpeg)).getexif() == {}


@pytest.mark.parametrize(
    "fmt, content_type", [("PNG", "image/png"), ("WEBP", "image/webp")]
)
async def test_png_and_webp_are_accepted(fmt, content_type):
    buffer = BytesIO()
    Image.new("RGB", (30, 30), (1, 2, 3)).save(buffer, fmt)
    recorder = Recorder(
        lambda r: httpx.Response(
            200,
            headers={"content-type": f"{content_type}; charset=binary"},
            content=buffer.getvalue(),
        )
    )
    assert (await fetch(recorder=recorder)).startswith(b"\xff\xd8\xff")


# --- URL policy -------------------------------------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        f"http://{HOST}/a.jpg",
        "http://localhost:5173/demo-products/a.jpg",  # the dev seed's image base
        "http://127.0.0.1/a.jpg",
        f"ftp://{HOST}/a.jpg",
        "file:///etc/passwd",
        f"//{HOST}/a.jpg",
        f"https://user:pw@{HOST}/a.jpg",
        f"https://{HOST}@evil.example/a.jpg",
        f"https://{HOST}:8443/a.jpg",
        f"https://{HOST}:80/a.jpg",
        f"https://{HOST}/a b.jpg",
        f"https://{HOST}\\@evil.example/a.jpg",
        "",
        "https:///a.jpg",
    ],
)
async def test_refuses_urls_before_any_network_activity(url, caplog):
    resolver, recorder = FakeResolver(), Recorder()
    await assert_refused(url=url, resolver=resolver, recorder=recorder)
    assert resolver.calls == []
    assert recorder.requests == []


@pytest.mark.parametrize(
    "url, hosts",
    [
        (URL, []),
        (URL, None),
        (URL, ["shop.example"]),  # no wildcard / parent-domain match
        (URL, ["other.example"]),
        ("https://evil.example/a.jpg", HOSTS),
        (f"https://{HOST}.evil.example/a.jpg", HOSTS),
        (f"https://x{HOST}/a.jpg", HOSTS),
    ],
)
async def test_refuses_hosts_not_in_image_hosts(url, hosts):
    resolver, recorder = FakeResolver(), Recorder()
    await assert_refused(url=url, hosts=hosts, resolver=resolver, recorder=recorder)
    assert resolver.calls == []
    assert recorder.requests == []


# --- Address policy -----------------------------------------------------------------

NON_PUBLIC = [
    "127.0.0.1",
    "127.1.2.3",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.1.10",
    "169.254.169.254",  # cloud metadata
    "0.0.0.0",
    "100.64.0.1",  # shared / CGNAT
    "192.0.0.8",
    "192.0.2.1",  # TEST-NET-1
    "198.18.0.1",  # benchmarking
    "224.0.0.1",  # multicast
    "240.0.0.1",  # reserved
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",  # link-local
    "fe80::1%eth0",
    "fc00::1",  # ULA
    "fd12:3456:789a::1",  # ULA
    "fec0::1",  # site-local (deprecated)
    "ff02::1",  # multicast
    "2001:db8::1",  # documentation
    "::ffff:127.0.0.1",  # IPv4-mapped
    "::ffff:10.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:" + PUBLIC_V4,  # translation forms are refused whatever they carry
    "::7f00:1",  # IPv4-compatible 127.0.0.1
    "2002:7f00:1::1",  # 6to4 of 127.0.0.1
    "2002:a00:1::1",  # 6to4 of 10.0.0.1
    "2002:5db8:d822::1",  # 6to4 of a public address
    "64:ff9b::7f00:1",  # NAT64 of 127.0.0.1
    "64:ff9b::a9fe:a9fe",  # NAT64 of 169.254.169.254
    "64:ff9b:1::a00:1",  # local-use NAT64
    "2001:0:4136:e378:8000:63bf:3fff:fdd2",  # Teredo
]


@pytest.mark.parametrize("address", NON_PUBLIC)
async def test_refuses_every_non_public_resolved_address(address, caplog):
    recorder = Recorder()
    await assert_refused(
        caplog=caplog, resolver=FakeResolver([address]), recorder=recorder
    )
    assert recorder.requests == []
    assert address.split("%")[0] not in caplog.text


@pytest.mark.parametrize("address", NON_PUBLIC)
async def test_is_public_address_is_false(address):
    assert not safe_fetch.is_public_address(ipaddress.ip_address(address.split("%")[0]))


@pytest.mark.parametrize("address", [PUBLIC_V4, "8.8.8.8", PUBLIC_V6, "2a00:1450::1"])
async def test_is_public_address_is_true_for_global_unicast(address):
    assert safe_fetch.is_public_address(ipaddress.ip_address(address))


@pytest.mark.parametrize("private", ["10.0.0.5", "::1", "fd00::5"])
async def test_one_private_address_among_public_ones_refuses_the_host(private):
    recorder = Recorder()
    await assert_refused(
        resolver=FakeResolver([PUBLIC_V4, private, PUBLIC_V6]), recorder=recorder
    )
    assert recorder.requests == []


@pytest.mark.parametrize("literal", ["127.0.0.1", "[::1]", "169.254.169.254"])
async def test_ip_literal_host_is_checked_even_when_allowlisted(literal):
    resolver, recorder = FakeResolver(), Recorder()
    await assert_refused(
        url=f"https://{literal}/a.jpg",
        hosts=[literal.strip("[]")],
        resolver=resolver,
        recorder=recorder,
    )
    assert recorder.requests == []


async def test_localhost_in_image_hosts_is_still_refused():
    """No dev exception: an allowlisted localhost resolves to loopback."""
    recorder = Recorder()
    await assert_refused(
        url="https://localhost/a.jpg",
        hosts=["localhost"],
        resolver=FakeResolver(["127.0.0.1", "::1"]),
        recorder=recorder,
    )
    assert recorder.requests == []


async def test_dns_rebinding_cannot_swap_the_address():
    """The resolver would answer a private address the second time; the
    host is resolved once and the connection goes to the vetted address."""
    resolver = FakeResolver([PUBLIC_V4], ["127.0.0.1"])
    recorder = Recorder()

    await fetch(resolver=resolver, recorder=recorder)

    assert resolver.calls == [HOST]
    assert [r.url.host for r in recorder.requests] == [PUBLIC_V4]


async def test_dns_rebinding_private_first_answer_is_refused():
    recorder = Recorder()
    await assert_refused(
        resolver=FakeResolver(["127.0.0.1"], [PUBLIC_V4]), recorder=recorder
    )
    assert recorder.requests == []


@pytest.mark.parametrize(
    "resolver",
    [
        FakeResolver([]),
        FakeResolver(["not-an-ip"]),
        FakeResolver(error=OSError("nodename nor servname provided")),
        FakeResolver(error=UnicodeError("label too long")),
    ],
)
async def test_resolution_failures_are_502(resolver):
    recorder = Recorder()
    await assert_refused(resolver=resolver, recorder=recorder)
    assert recorder.requests == []


async def test_slow_resolution_is_502(monkeypatch):
    import anyio

    monkeypatch.setattr(safe_fetch, "RESOLVE_TIMEOUT_SECONDS", 0.05)

    async def slow(hostname):
        await anyio.sleep(5)
        return [PUBLIC_V4]

    with pytest.raises(B2BError) as info:
        await safe_fetch.fetch_catalog_image(
            URL, HOSTS, resolver=slow, transport=Recorder().transport
        )
    assert info.value.code == "image_fetch_failed"


async def test_system_resolver_is_the_default(monkeypatch):
    calls: List[str] = []

    async def fake_system(hostname):
        calls.append(hostname)
        return ["127.0.0.1"]

    monkeypatch.setattr(safe_fetch, "system_resolve", fake_system)
    with pytest.raises(B2BError):
        await safe_fetch.fetch_catalog_image(URL, HOSTS, transport=Recorder().transport)
    assert calls == [HOST]


# --- Response policy ----------------------------------------------------------------


@pytest.mark.parametrize("status", [301, 302, 303, 307, 308])
@pytest.mark.parametrize(
    "location",
    [
        f"https://{HOST}/other.jpg",
        "https://evil.example/a.jpg",
        "http://169.254.169.254/latest/meta-data/",
    ],
)
async def test_redirects_are_never_followed(status, location):
    recorder = Recorder(
        lambda r: httpx.Response(
            status, headers={"location": location, "content-type": "image/jpeg"}
        )
    )
    await assert_refused(recorder=recorder)
    assert len(recorder.requests) == 1


@pytest.mark.parametrize("status", [204, 206, 404, 403, 500, 502])
async def test_non_200_is_502(status):
    recorder = Recorder(
        lambda r: httpx.Response(
            status, headers={"content-type": "image/jpeg"}, content=jpeg_bytes()
        )
    )
    await assert_refused(recorder=recorder)


@pytest.mark.parametrize(
    "content_type",
    [
        None,
        "",
        "text/html",
        "image/svg+xml",
        "image/gif",
        "image/tiff",
        "application/octet-stream",
        "image/jpeg2000",
        "image/*",
    ],
)
async def test_wrong_content_type_is_502(content_type):
    headers = {} if content_type is None else {"content-type": content_type}
    recorder = Recorder(
        lambda r: httpx.Response(200, headers=headers, content=jpeg_bytes())
    )
    await assert_refused(recorder=recorder)


async def test_declared_type_is_not_trusted_the_bytes_must_be_an_image():
    recorder = Recorder(
        lambda r: httpx.Response(
            200, headers={"content-type": "image/jpeg"}, content=b"<html>hi</html>"
        )
    )
    await assert_refused(recorder=recorder)


async def test_gif_bytes_labelled_jpeg_are_refused():
    buffer = BytesIO()
    Image.new("RGB", (10, 10)).save(buffer, "GIF")
    recorder = Recorder(
        lambda r: httpx.Response(
            200, headers={"content-type": "image/jpeg"}, content=buffer.getvalue()
        )
    )
    await assert_refused(recorder=recorder)


async def test_declared_length_over_the_cap_is_refused_before_reading():
    body = jpeg_bytes()
    recorder = Recorder(
        lambda r: httpx.Response(
            200, headers={"content-type": "image/jpeg"}, content=body
        )
    )
    await assert_refused(recorder=recorder, max_bytes=len(body) - 1)


async def test_exact_cap_is_allowed():
    body = jpeg_bytes()
    recorder = Recorder(
        lambda r: httpx.Response(
            200, headers={"content-type": "image/jpeg"}, content=body
        )
    )
    await fetch(recorder=recorder, max_bytes=len(body))


async def test_streamed_body_over_the_cap_is_refused_without_content_length():
    sent: Dict[str, int] = {"chunks": 0}

    async def endless():
        for _ in range(10_000):
            sent["chunks"] += 1
            yield b"\xff" * 4096

    recorder = Recorder(
        lambda r: httpx.Response(
            200, headers={"content-type": "image/jpeg"}, content=endless()
        )
    )
    await assert_refused(recorder=recorder, max_bytes=64 * 1024)
    assert sent["chunks"] < 100  # stopped near the cap, not at the end


async def test_cap_defaults_to_the_setting(monkeypatch, b2b_settings):
    monkeypatch.setattr(b2b_settings, "B2B_IMAGE_FETCH_MAX_BYTES", 100)
    await assert_refused()


async def test_bad_content_length_header_is_refused():
    recorder = Recorder(
        lambda r: httpx.Response(
            200,
            headers={"content-type": "image/jpeg", "content-length": "abc"},
            content=jpeg_bytes(),
        )
    )
    await assert_refused(recorder=recorder)


async def test_transport_errors_are_502(caplog):
    def boom(request):
        raise httpx.ConnectError("connection refused")

    with caplog.at_level(logging.DEBUG):
        await assert_refused(caplog=caplog, recorder=Recorder(boom))


async def test_too_many_pixels_is_refused(monkeypatch):
    monkeypatch.setattr(safe_fetch, "MAX_CATALOG_IMAGE_PIXELS", 100)
    await assert_refused()


async def test_client_ignores_proxy_environment(monkeypatch):
    """trust_env=False: HTTPS_PROXY must not route the fetch elsewhere."""
    created: List[dict] = []
    real = httpx.AsyncClient

    def spy(*args, **kwargs):
        created.append(kwargs)
        return real(*args, **kwargs)

    monkeypatch.setenv("HTTPS_PROXY", "http://127.0.0.1:9")
    monkeypatch.setattr(safe_fetch.httpx, "AsyncClient", spy)
    await fetch()
    assert created and created[0]["trust_env"] is False
    assert created[0]["follow_redirects"] is False


# --- Schemas (carried-over security note) -------------------------------------------


async def test_product_in_image_url_is_https_only():
    base = dict(sku="A1", name="Tee", url="https://shop.example/a", in_stock=True)
    ProductIn(**base, image_url="https://cdn.shop.example/a.jpg")
    for bad in (
        "http://cdn.shop.example/a.jpg",
        "http://localhost:5173/a.jpg",
        "ftp://cdn.shop.example/a.jpg",
    ):
        with pytest.raises(ValidationError):
            ProductIn(**base, image_url=bad)


async def test_admin_import_keeps_the_dev_loopback_image_but_it_is_never_fetched():
    row = AdminCatalogImportRow(
        sku="A1",
        name="Tee",
        url="https://shop.example/a",
        image_url="http://localhost:5173/demo-products/a.jpg",
    )
    resolver, recorder = FakeResolver(["127.0.0.1"]), Recorder()
    await assert_refused(
        url=row.image_url, hosts=["localhost"], resolver=resolver, recorder=recorder
    )
    assert resolver.calls == [] and recorder.requests == []


# --- Content-Encoding (decompression bombs) ----------------------------------------


@pytest.mark.parametrize(
    "encoding", ["gzip", "deflate", "br", "GZIP", "gzip, identity"]
)
async def test_an_encoded_response_is_refused_not_decompressed(encoding):
    import gzip

    bomb = gzip.compress(b"\0" * (32 * 1024 * 1024))  # ~32 KB on the wire
    recorder = Recorder(
        lambda request: httpx.Response(
            200,
            headers={"content-type": "image/jpeg", "content-encoding": encoding},
            content=bomb,
        )
    )
    await assert_refused(recorder=recorder)


async def test_identity_encoding_is_accepted():
    recorder = Recorder(
        lambda request: httpx.Response(
            200,
            headers={"content-type": "image/jpeg", "content-encoding": "identity"},
            content=jpeg_bytes(),
        )
    )
    assert (await fetch(recorder=recorder)).startswith(b"\xff\xd8\xff")
