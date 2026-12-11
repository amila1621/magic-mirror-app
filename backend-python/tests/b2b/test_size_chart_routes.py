"""
Size chart extraction and routes (size advice plan, S1-03).

- Extraction: an image or PDF goes to Claude once (no retry, bounded
  timeout) with the strict ``record_size_chart`` tool; cells are parsed with
  the CSV rules, inches converted, bad cells dropped and counted; the chart
  is saved ``pending`` / ``extracted``. API failure is 503, unreadable 422,
  a used name 409 before any AI call.
- Portal: viewers read, admins upload, edit, approve, set default, delete;
  another brand's chart is 404.
- Server key: upload and list.
"""

import io
from decimal import Decimal

import pytest
from PIL import Image

from app.core.b2b_errors import B2BError
from app.prompts.b2b import size_chart_extract as prompt
from app.services import b2b_ai_client
from app.services import size_chart_service as svc
from tests.fakes.anthropic_fake import (
    FakeAnthropicClient,
    make_response,
    status_error,
    tool_use_block,
)

from .conftest import B2B, bearer, brand_key, error_code
from .test_portal import PORTAL, make_user, signed_in  # noqa: F401  (fixture)

pytestmark = pytest.mark.asyncio

CSV = svc.CHART_CSV_TEMPLATE.encode()
PDF = b"%PDF-1.4\n% fake chart\n"


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (400, 300), "white").save(buffer, format="PNG")
    return buffer.getvalue()


def _tool(**overrides):
    data = {
        "readable": True,
        "unit": "cm",
        "kind": "body",
        "sizes": [
            {
                "size_label": "S",
                "measurements": [
                    {"measurement": "chest", "value": "84-88"},
                    {"measurement": "waist", "value": "66"},
                ],
            },
            {
                "size_label": "M",
                "measurements": [
                    {"measurement": "chest", "value": "88–92"},
                    {"measurement": "waist", "value": "about 70"},
                ],
            },
        ],
    }
    data.update(overrides)
    return make_response([tool_use_block(prompt.TOOL_NAME, data)])


@pytest.fixture
def claude(monkeypatch) -> FakeAnthropicClient:
    fake = FakeAnthropicClient()
    monkeypatch.setattr(b2b_ai_client, "_get_client", lambda: fake)
    return fake


def _meta(name="Women tops", **kw):
    values = {"category": "top", "audience": "women"}
    values.update(kw)
    return svc.chart_meta(name=name, **values)


# --- cells_from_tool ----------------------------------------------------------


async def test_tool_cells_are_parsed_and_bad_ones_counted():
    cells, kind, dropped = svc.cells_from_tool(_tool().content[0].input)
    assert kind == "body" and dropped == 1  # "about 70"
    assert [(c.size_label, c.measurement, c.min_cm, c.max_cm) for c in cells] == [
        ("S", "chest", Decimal("84"), Decimal("88")),
        ("S", "waist", Decimal("66"), Decimal("66")),
        ("M", "chest", Decimal("88"), Decimal("92")),
    ]


async def test_inches_are_converted_to_cm():
    data = {
        "readable": True,
        "unit": "in",
        "kind": "garment",
        "sizes": [
            {"size_label": "30", "measurements": [{"measurement": "waist", "value": "30-31"}]}
        ],
    }
    [cell], kind, _ = svc.cells_from_tool(data)
    assert kind == "garment"
    assert (cell.min_cm, cell.max_cm) == (Decimal("76.2"), Decimal("78.7"))


@pytest.mark.parametrize(
    "data",
    [
        None,
        {"readable": False, "unit": "cm", "kind": "body", "sizes": []},
        {"readable": True, "unit": "cm", "kind": "body", "sizes": []},
        {
            "readable": True,
            "unit": "cm",
            "kind": "body",
            "sizes": [
                {"size_label": "M", "measurements": [{"measurement": "neck", "value": "40"}]}
            ],
        },
    ],
)
async def test_unreadable_tool_output_is_422(data):
    with pytest.raises(B2BError) as err:
        svc.cells_from_tool(data)
    assert err.value.status_code == 422


async def test_upload_kind_sniffs_bytes_not_names():
    assert svc.upload_kind(PDF) == "pdf"
    assert svc.upload_kind(_png()) == "image"
    assert svc.upload_kind(CSV) == "csv"


@pytest.mark.parametrize(
    "data", [b"PK\x03\x04\x14\x00\x06\x00", b"GIF89a\x01\x00\x00", b"size,chest\nM,\xff\xfe90\n"]
)
async def test_other_binary_files_are_415(data):
    with pytest.raises(B2BError) as err:
        svc.upload_kind(data)
    assert err.value.status_code == 415


async def test_a_reply_without_the_tool_is_unreadable(pg, make_brand, claude):
    brand = await make_brand("acme")
    claude.queue("I cannot read this chart.")
    with pytest.raises(B2BError) as err:
        await svc.extract_chart(pg, brand, PDF, _meta())
    assert err.value.status_code == 422


async def test_ai_reads_have_a_brand_budget_csv_does_not(pg, make_brand, claude, monkeypatch):
    brand = await make_brand("acme")
    monkeypatch.setattr(svc, "take_size_chart_read", lambda brand_id: 120)
    with pytest.raises(B2BError) as err:
        await svc.upload_chart(pg, brand, PDF, _meta(), replace=False)
    assert (err.value.status_code, err.value.retry_after) == (429, 120)
    assert claude.calls == []
    chart, _, _, fmt = await svc.upload_chart(pg, brand, CSV, _meta(), replace=False)
    assert fmt == "csv" and chart.status == "pending"


async def test_deleting_a_chart_unlinks_its_products(pg, make_brand, make_product):
    brand = await make_brand("acme")
    chart, _ = await svc.import_chart_csv(pg, brand, CSV, _meta())
    product = await make_product(brand, "SKU-1", size_chart_id=chart.id)
    await svc.delete_chart(pg, brand, chart.id)
    await pg.refresh(product)
    assert product.size_chart_id is None


# --- extract_chart ---------------------------------------------------------------


async def test_pdf_extraction_saves_a_pending_extracted_chart(pg, make_brand, claude):
    brand = await make_brand("acme")
    claude.queue(_tool())
    chart, changed, dropped = await svc.extract_chart(pg, brand, PDF, _meta(size_system="eu"))

    assert changed and dropped == 1
    assert (chart.source, chart.status, chart.size_system) == ("extracted", "pending", "EU")
    assert len(chart.rows) == 3
    call = claude.last_call
    assert call["tools"][0]["name"] == prompt.TOOL_NAME and call["tools"][0]["strict"] is True
    assert call["tool_choice"] == {"type": "auto"}  # forced choice is refused by newer models
    content = call["messages"][0]["content"]
    assert content[0]["type"] == "document"
    assert content[0]["source"]["media_type"] == "application/pdf"
    assert "Size system: EU" in content[1]["text"]
    assert claude.options == [{"timeout": svc.EXTRACT_TIMEOUT_SECONDS, "max_retries": 0}]


async def test_image_is_reencoded_before_extraction(pg, make_brand, claude):
    brand = await make_brand("acme")
    claude.queue(_tool())
    await svc.extract_chart(pg, brand, _png(), _meta())
    block = claude.last_call["messages"][0]["content"][0]
    assert block["type"] == "image" and block["source"]["media_type"] == "image/jpeg"


@pytest.mark.parametrize("status,expected", [(529, 503), (500, 503), (400, 422)])
async def test_api_errors_map_to_503_or_422(pg, make_brand, claude, status, expected):
    brand = await make_brand("acme")
    claude.queue_error(status_error(status))
    with pytest.raises(B2BError) as err:
        await svc.extract_chart(pg, brand, PDF, _meta())
    assert err.value.status_code == expected


async def test_a_used_name_is_409_before_any_ai_call(pg, make_brand, claude):
    brand = await make_brand("acme")
    await svc.import_chart_csv(pg, brand, CSV, _meta())
    with pytest.raises(B2BError) as err:
        await svc.extract_chart(pg, brand, PDF, _meta())
    assert err.value.status_code == 409 and err.value.code == "chart_name_taken"
    assert claude.calls == []


async def test_too_large_upload_is_413(pg, make_brand, claude):
    brand = await make_brand("acme")
    with pytest.raises(B2BError) as err:
        await svc.extract_chart(pg, brand, PDF + b"0" * svc.MAX_CHART_UPLOAD_BYTES, _meta())
    assert err.value.status_code == 413


# --- Portal routes -----------------------------------------------------------------


@pytest.fixture
def portal_as(api, make_brand, make_user):
    async def factory(role="admin", slug="acme"):
        brand = await make_brand(slug)
        user = await make_user(brand, role)
        tokens = await signed_in(api, user)
        return brand, bearer(tokens["access_token"])

    return factory


def _form(name="Women tops", **fields):
    data = {"name": name, "category": "Tops", "audience": "women"}
    data.update(fields)
    return data


async def test_portal_csv_upload_edit_approve_default_delete(api, portal_as):
    brand, headers = await portal_as("admin")
    up = await api.post(
        f"{PORTAL}/size-charts",
        files={"file": ("chart.csv", CSV, "text/csv")},
        data=_form(),
        headers=headers,
    )
    assert up.status_code == 201, up.text
    body = up.json()
    assert (body["status"], body["source"], body["changed"], body["dropped_cells"]) == (
        "pending",
        "upload",
        True,
        0,
    )
    assert body["sizes"][0] == {
        "size_label": "XS",
        "measurements": {"chest": [80.0, 84.0], "waist": [62.0, 66.0], "hip": [86.0, 90.0]},
    }
    chart_id = body["id"]

    again = await api.post(
        f"{PORTAL}/size-charts",
        files={"file": ("chart.csv", CSV, "text/csv")},
        data=_form(),
        headers=headers,
    )
    assert again.status_code == 409 and error_code(again) == "chart_name_taken"

    approved = await api.post(f"{PORTAL}/size-charts/{chart_id}/approve", headers=headers)
    assert approved.json()["status"] == "approved"

    edit = {
        "name": "Women tops 2026",
        "category": "top",
        "audience": "women",
        "size_system": "eu",
        "kind": "body",
        "sizes": [
            {"size_label": "S", "values": {"chest": "84-88", "waist": ""}},
            {"size_label": "M", "values": {"chest": "88,5-92"}},
        ],
    }
    put = await api.put(f"{PORTAL}/size-charts/{chart_id}", json=edit, headers=headers)
    assert put.status_code == 200, put.text
    assert (put.json()["name"], put.json()["status"], put.json()["size_system"]) == (
        "Women tops 2026",
        "pending",
        "EU",
    )
    assert [s["size_label"] for s in put.json()["sizes"]] == ["S", "M"]

    bad = dict(edit, sizes=[{"size_label": "S", "values": {"chest": "big"}}])
    response = await api.put(f"{PORTAL}/size-charts/{chart_id}", json=bad, headers=headers)
    assert response.status_code == 422 and "big" not in response.text

    default = await api.post(f"{PORTAL}/size-charts/{chart_id}/default", headers=headers)
    assert default.json()["is_default"] is True

    listed = await api.get(f"{PORTAL}/size-charts", headers=headers)
    assert [c["id"] for c in listed.json()] == [chart_id]

    template = await api.get(f"{PORTAL}/size-charts/template.csv", headers=headers)
    assert template.status_code == 200 and template.text.startswith("size,chest")

    deleted = await api.delete(f"{PORTAL}/size-charts/{chart_id}", headers=headers)
    assert deleted.status_code == 204
    assert (await api.get(f"{PORTAL}/size-charts/{chart_id}", headers=headers)).status_code == 404


async def test_portal_image_upload_is_extracted(api, portal_as, claude):
    _, headers = await portal_as("admin")
    claude.queue(_tool())
    response = await api.post(
        f"{PORTAL}/size-charts",
        # The name says CSV: the bytes decide.
        files={"file": ("chart.csv", _png(), "text/csv")},
        data=_form(),
        headers=headers,
    )
    assert response.status_code == 201, response.text
    assert (response.json()["source"], response.json()["dropped_cells"]) == ("extracted", 1)


async def test_viewer_and_other_brand(api, pg, portal_as, make_brand):
    brand, headers = await portal_as("viewer")
    chart, _ = await svc.import_chart_csv(pg, brand, CSV, _meta())
    other = await make_brand("other")
    foreign, _ = await svc.import_chart_csv(pg, other, CSV, _meta())

    assert (await api.get(f"{PORTAL}/size-charts/{chart.id}", headers=headers)).status_code == 200
    assert (await api.get(f"{PORTAL}/size-charts/{foreign.id}", headers=headers)).status_code == 404
    for method, path in (
        ("post", f"{PORTAL}/size-charts/{chart.id}/approve"),
        ("post", f"{PORTAL}/size-charts/{chart.id}/default"),
        ("delete", f"{PORTAL}/size-charts/{chart.id}"),
    ):
        assert (await getattr(api, method)(path, headers=headers)).status_code == 403
    upload = await api.post(
        f"{PORTAL}/size-charts",
        files={"file": ("chart.csv", CSV, "text/csv")},
        data=_form(name="New"),
        headers=headers,
    )
    assert upload.status_code == 403


# --- Server routes -----------------------------------------------------------------


async def test_server_key_uploads_and_lists(api, make_brand, make_key):
    brand = await make_brand("acme")
    server = brand_key((await make_key(brand, "server")).key)
    widget = brand_key((await make_key(brand, "widget")).key)

    response = await api.post(
        f"{B2B}/catalog/size-charts",
        files={"file": ("chart.csv", CSV, "text/csv")},
        data=_form(),
        headers=server,
    )
    assert response.status_code == 201, response.text
    assert response.json()["status"] == "pending"

    replaced = await api.post(
        f"{B2B}/catalog/size-charts",
        files={"file": ("chart.csv", CSV, "text/csv")},
        data=_form(replace="true"),
        headers=server,
    )
    assert replaced.status_code == 201 and replaced.json()["changed"] is False

    listed = await api.get(f"{B2B}/catalog/size-charts", headers=server)
    assert [c["name"] for c in listed.json()] == ["Women tops"]

    refused = await api.get(f"{B2B}/catalog/size-charts", headers=widget)
    assert refused.status_code == 403
