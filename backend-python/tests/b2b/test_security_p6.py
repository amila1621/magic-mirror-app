"""
Phase 6 security fixes (P6-01):

- M1: product galleries are capped at MAX_GALLERY_IMAGES. Uploads and
  pushes over the cap fail the row; feeds are trimmed; duplicates are
  dropped in feed order without a quadratic scan.
- M2: the portal, platform and server-key audit loggers have their own
  stdout handler, so INFO lines reach the container logs even though the
  API configures no root handler. slowapi's IP-bearing warnings are off.
"""

import logging
import sys
import time

import pytest
from pydantic import ValidationError

from app.core import platform_audit, portal_audit
from app.api.routes import b2b_server
from app.schemas.b2b import MAX_GALLERY_IMAGES, AdminCatalogImportRow, ProductIn
from app.services.feed_parser import parse_google_xml

HOST = "https://cdn.example.com/"


def _row(**extra):
    return {
        "sku": "S1",
        "name": "Shirt",
        "url": "https://shop.example.com/s1",
        "image_url": HOST + "0.jpg",
        "in_stock": True,
        **extra,
    }


# --- M1 ---------------------------------------------------------------------


@pytest.mark.parametrize("model", [AdminCatalogImportRow, ProductIn])
def test_gallery_at_cap_is_accepted(model):
    urls = [f"{HOST}{i}.jpg" for i in range(MAX_GALLERY_IMAGES)]
    assert len(model.model_validate(_row(image_urls=urls)).image_urls) == MAX_GALLERY_IMAGES


@pytest.mark.parametrize("model", [AdminCatalogImportRow, ProductIn])
def test_gallery_over_cap_is_rejected(model):
    urls = [f"{HOST}{i}.jpg" for i in range(MAX_GALLERY_IMAGES + 1)]
    with pytest.raises(ValidationError):
        model.model_validate(_row(image_urls=urls))


def test_csv_cell_over_cap_is_rejected():
    cell = "|".join(f"{HOST}{i}.jpg" for i in range(1000))
    with pytest.raises(ValidationError):
        AdminCatalogImportRow.model_validate(_row(image_urls=cell))


def _feed(items: str) -> bytes:
    return (
        '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel>'
        + items
        + "</channel></rss>"
    ).encode()


def _item(sku: str, extra: int, group: str = "", image: str = "0.jpg") -> str:
    links = "".join(
        f"<g:additional_image_link>{HOST}{sku}-{i}.jpg</g:additional_image_link>"
        for i in range(extra)
    )
    grp = f"<g:item_group_id>{group}</g:item_group_id>" if group else ""
    return (
        f"<item><g:id>{sku}</g:id><title>T</title><link>https://shop.example.com/{sku}</link>"
        f"<g:image_link>{HOST}{image}</g:image_link><g:price>10.00 EUR</g:price>{grp}{links}</item>"
    )


def test_feed_item_gallery_is_trimmed_and_valid():
    (row, _raw, _skus), = parse_google_xml(_feed(_item("A", 5000)))
    assert len(row["image_urls"]) == MAX_GALLERY_IMAGES
    assert row["image_urls"][0] == HOST + "0.jpg"
    AdminCatalogImportRow.model_validate(row)


def test_feed_size_group_gallery_is_trimmed():
    items = "".join(_item(f"G{n}", 15, group="grp") for n in range(10))
    (row, _raw, skus), = parse_google_xml(_feed(items))
    assert len(skus) == 10
    assert len(row["image_urls"]) == MAX_GALLERY_IMAGES
    assert len(set(row["image_urls"])) == len(row["image_urls"])


def test_feed_gallery_dedupes_in_order():
    links = "".join(
        f"<g:additional_image_link>{HOST}{n}.jpg</g:additional_image_link>" for n in (1, 2, 1, 0, 3)
    )
    xml = _feed(
        "<item><g:id>A</g:id><title>T</title><link>https://shop.example.com/a</link>"
        f"<g:image_link>{HOST}0.jpg</g:image_link><g:price>1.00 EUR</g:price>{links}</item>"
    )
    (row, _raw, _skus), = parse_google_xml(xml)
    assert row["image_urls"] == [f"{HOST}{n}.jpg" for n in (0, 1, 2, 3)]


def test_huge_link_list_parses_fast():
    start = time.monotonic()
    parse_google_xml(_feed(_item("A", 50_000)))
    assert time.monotonic() - start < 5


# --- M2 ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "logger",
    [platform_audit.audit_logger, portal_audit.audit_logger, b2b_server.audit_logger],
    ids=["platform", "portal", "server"],
)
def test_audit_logger_writes_without_root_handler(logger, capsys, monkeypatch):
    monkeypatch.setattr(logging.getLogger(), "handlers", [])
    assert logger.propagate is False
    ours = [h for h in logger.handlers if getattr(h, "_mm_audit", False)]
    assert len(ours) == 1, "audit logger has no stdout handler of its own"
    # The handler captured sys.stdout at import; point it at pytest's capture.
    monkeypatch.setattr(ours[0], "stream", sys.stdout)
    logger.info('{"action": "probe"}')
    assert '"action": "probe"' in capsys.readouterr().out


def test_audit_logger_does_not_duplicate_handlers():
    from app.core.audit_log import audit_logger

    def ours():
        return [h for h in platform_audit.audit_logger.handlers if getattr(h, "_mm_audit", False)]

    audit_logger("b2b_platform_audit")
    assert len(ours()) == 1


def test_slowapi_warnings_with_ip_keys_are_off():
    assert not logging.getLogger("slowapi").isEnabledFor(logging.WARNING)


# --- L8 ---------------------------------------------------------------------


def test_brand_name_loses_line_breaks_and_control_characters():
    from app.schemas.b2b import AdminBrandCreate, AdminBrandPatch
    from app.schemas.b2b_portal import PortalBrandPatch

    dirty = "Acme\r\nBcc: x@evil.example‮\x00"
    assert "\n" not in AdminBrandPatch(name=dirty).name
    assert "\r" not in PortalBrandPatch(name=dirty).name
    created = AdminBrandCreate(slug="acme", name=dirty)
    assert created.name == "Acme Bcc: x@evil.example"


def test_invisible_only_brand_name_is_rejected():
    from app.schemas.b2b_portal import PortalBrandPatch

    with pytest.raises(ValidationError):
        PortalBrandPatch(name="​\x00")


@pytest.mark.asyncio
async def test_invite_subject_is_one_line(monkeypatch):
    from app.services import email_service

    seen = {}

    async def fake_send(template, subject, *args, **kwargs):
        seen["subject"] = subject
        return True

    monkeypatch.setattr(email_service, "_send_portal_link", fake_send)
    await email_service.send_brand_portal_invite_email("a@b.example", "Acme\r\nBcc: x@evil.example", "https://l")
    assert "\r" not in seen["subject"] and "\n" not in seen["subject"]
