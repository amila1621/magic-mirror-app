"""
Size charts (size advice plan, S1-02): CSV template import, approval, default
charts and lookup per product.

Acceptance: the import is idempotent; lookup falls back to the category
default (product audience first, then ``all``); only approved charts count.
"""

from decimal import Decimal

import pytest
from sqlalchemy import select

from app.core.b2b_errors import B2BError
from app.models.brand_product import BrandProduct
from app.models.brand_size_chart import BrandSizeChart, BrandSizeChartRow
from app.services import size_chart_service as svc

from .conftest import rows

TEMPLATE = svc.CHART_CSV_TEMPLATE.encode()


def _meta(name="Women tops", category="top", audience="women", **kw):
    return svc.chart_meta(name=name, category=category, audience=audience, **kw)


# --- CSV parsing ------------------------------------------------------------------


def test_template_parses_into_cells_in_size_order():
    cells = svc.parse_chart_csv(TEMPLATE)
    assert [(c.size_label, c.measurement) for c in cells[:3]] == [
        ("XS", "chest"),
        ("XS", "waist"),
        ("XS", "hip"),
    ]
    assert cells[0].min_cm == Decimal("80") and cells[0].max_cm == Decimal("84")
    assert {c.sort_order for c in cells} == {0, 1, 2}


def test_headers_aliases_single_values_and_decimal_commas():
    data = ("﻿Size,Bust (cm),Hips,Inside leg,\n" "38,88, ,78–80\n" '40,"92,5",98-102,\n').encode()
    cells = svc.parse_chart_csv(data)
    got = {(c.size_label, c.measurement): (c.min_cm, c.max_cm) for c in cells}
    assert got == {
        ("38", "chest"): (Decimal("88"), Decimal("88")),
        ("38", "inseam"): (Decimal("78"), Decimal("80")),
        ("40", "chest"): (Decimal("92.5"), Decimal("92.5")),
        ("40", "hip"): (Decimal("98"), Decimal("102")),
    }


@pytest.mark.parametrize(
    "data,needle",
    [
        (b"size,chest,colour\nM,90,red\n", "Unknown size chart columns (number 3)"),
        (b"chest,waist\n90,70\n", "exactly one size column"),
        (b"size,chest,bust\nM,90,90\n", "two columns"),
        (b"size,chest\n", "no size rows"),
        (b"size,chest\nM,90\nM,92\n", ": 2"),
        (b"size,chest\nM,90\nL,\n", ": 2"),
        (b"size,chest\nM,92-88\nL,abc\nXL,300\n", ": 1, 2, 3"),
        (b"\xff\xfe", "not UTF-8"),
    ],
)
def test_bad_files_are_rejected_whole(data, needle):
    with pytest.raises(B2BError) as err:
        svc.parse_chart_csv(data)
    assert err.value.status_code == 422
    assert needle in err.value.message
    assert "abc" not in err.value.message and "colour" not in err.value.message


def test_too_many_sizes_is_413():
    data = "size,chest\n" + "".join(f"S{i},{80 + i % 50}\n" for i in range(61))
    with pytest.raises(B2BError) as err:
        svc.parse_chart_csv(data.encode())
    assert err.value.status_code == 413


@pytest.mark.parametrize(
    "kw,needle",
    [
        ({"name": " "}, "needs a name"),
        ({"category": "shoes"}, "Size charts are for"),
        ({"audience": "pets"}, "Audience"),
        ({"size_system": "E1"}, "Size system"),
        ({"kind": "other"}, "kind"),
    ],
)
def test_bad_chart_fields_are_422(kw, needle):
    with pytest.raises(B2BError) as err:
        _meta(**kw)
    assert needle in err.value.message


def test_chart_fields_are_normalised():
    meta = _meta(name="  Tops ", category="Tops", audience="Ladies", size_system="eu")
    assert (meta.name, meta.category, meta.audience, meta.size_system) == (
        "Tops",
        "top",
        "women",
        "EU",
    )
    assert _meta(audience=None).audience == "all"


# --- Import -----------------------------------------------------------------------


@pytest.mark.asyncio
async def test_import_is_idempotent_and_a_change_needs_approval_again(pg, fresh, make_brand):
    brand = await make_brand("acme")
    chart, changed = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta())
    assert changed and chart.status == "pending" and chart.source == "upload"
    assert len(chart.rows) == 9

    chart = await svc.approve_chart(pg, brand, chart.id)
    again, changed = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta())
    assert not changed and again.id == chart.id and again.status == "approved"

    edited = TEMPLATE.replace(b"M,88-92", b"M,89-93")
    updated, changed = await svc.import_chart_csv(pg, brand, edited, _meta())
    assert changed and updated.id == chart.id and updated.status == "pending"
    await fresh.rollback()
    assert len(await rows(fresh, BrandSizeChartRow, chart_id=chart.id)) == 9
    [m_chest] = await rows(
        fresh, BrandSizeChartRow, chart_id=chart.id, size_label="M", measurement="chest"
    )
    assert (m_chest.min_cm, m_chest.max_cm) == (Decimal("89.0"), Decimal("93.0"))

    fewer = b"size,chest\nS,84-88\n"
    smaller, _ = await svc.import_chart_csv(pg, brand, fewer, _meta())
    assert [(r.size_label, r.measurement) for r in smaller.rows] == [("S", "chest")]


@pytest.mark.asyncio
async def test_same_chart_name_in_two_brands_does_not_collide(pg, make_brand):
    acme, other = await make_brand("acme"), await make_brand("other")
    a, _ = await svc.import_chart_csv(pg, acme, TEMPLATE, _meta())
    b, _ = await svc.import_chart_csv(pg, other, TEMPLATE, _meta())
    assert a.id != b.id
    with pytest.raises(B2BError) as err:
        await svc.get_chart(pg, other, a.id)
    assert err.value.status_code == 404


@pytest.mark.asyncio
async def test_one_default_per_category_and_audience(pg, fresh, make_brand):
    brand = await make_brand("acme")
    first, _ = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta(name="A"))
    second, _ = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta(name="B"))
    men, _ = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta(name="C", audience="men"))
    for chart in (first, second, men):
        await svc.set_default_chart(pg, brand, chart.id)

    await fresh.rollback()
    defaults = {
        c.name
        for c in (
            await fresh.execute(
                select(BrandSizeChart).where(
                    BrandSizeChart.brand_id == brand.id, BrandSizeChart.is_default.is_(True)
                )
            )
        ).scalars()
    }
    assert defaults == {"B", "C"}

    # Moving a default chart to another audience drops its default flag.
    moved, _ = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta(name="B", audience="kids"))
    assert moved.is_default is False


# --- Lookup -----------------------------------------------------------------------


async def _approved_default(pg, brand, name, category="top", audience="women"):
    chart, _ = await svc.import_chart_csv(
        pg, brand, TEMPLATE, _meta(name=name, category=category, audience=audience)
    )
    await svc.approve_chart(pg, brand, chart.id)
    return await svc.set_default_chart(pg, brand, chart.id)


@pytest.mark.asyncio
async def test_lookup_order_own_then_audience_then_all(pg, make_brand, make_product):
    brand = await make_brand("acme")
    product = await make_product(brand, "TEE-1", category="top", audience="women")

    assert await svc.chart_for_product(pg, brand, product) is None

    everyone = await _approved_default(pg, brand, "All tops", audience=None)
    assert (await svc.chart_for_product(pg, brand, product)).id == everyone.id

    women = await _approved_default(pg, brand, "Women tops")
    found = await svc.chart_for_product(pg, brand, product)
    assert found.id == women.id and len(found.rows) == 9

    own, _ = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta(name="Tee chart"))
    product.size_chart_id = own.id
    await pg.commit()
    # Not approved yet: the default still applies.
    assert (await svc.chart_for_product(pg, brand, product)).id == women.id
    await svc.approve_chart(pg, brand, own.id)
    assert (await svc.chart_for_product(pg, brand, product)).id == own.id


@pytest.mark.asyncio
async def test_lookup_ignores_pending_other_categories_and_other_brands(
    pg, make_brand, make_product
):
    brand, other = await make_brand("acme"), await make_brand("other")
    await _approved_default(pg, other, "Other tops", audience=None)
    await _approved_default(pg, brand, "Bottoms", category="bottom", audience=None)
    pending, _ = await svc.import_chart_csv(
        pg, brand, TEMPLATE, _meta(name="Pending", audience=None)
    )
    await svc.set_default_chart(pg, brand, pending.id)

    tee = await make_product(brand, "TEE-1", category="top", audience="men")
    shoe = await make_product(brand, "SHOE-1", category="shoes")
    untagged = await make_product(brand, "NEW-1")
    for product in (tee, shoe, untagged):
        assert await svc.chart_for_product(pg, brand, product) is None

    other_product = await make_product(other, "TEE-9", category="top")
    with pytest.raises(ValueError):
        await svc.chart_for_product(pg, brand, other_product)


@pytest.mark.asyncio
async def test_deleting_a_chart_clears_products_and_rows(pg, fresh, make_brand, make_product):
    brand = await make_brand("acme")
    chart, _ = await svc.import_chart_csv(pg, brand, TEMPLATE, _meta())
    product = await make_product(brand, "TEE-1", category="top", size_chart_id=chart.id)

    await pg.delete(await svc.get_chart(pg, brand, chart.id))
    await pg.commit()

    await fresh.rollback()
    [stored] = await rows(fresh, BrandProduct, id=product.id)
    assert stored.size_chart_id is None
    assert await rows(fresh, BrandSizeChartRow, chart_id=chart.id) == []
