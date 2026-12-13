"""
Demo catalog with sizes (size advice plan, S1-05).

- The seed lists sizes for every product in a sized category, one of them
  carrying the product sku, and seed validation accepts it.
- build_demo_feed.py writes one item per size; parsing that feed gives back
  the seed's products with their own skus, sizes in order and per-size
  stock, so a re-sync of the feed shop renames nothing.
- The committed widget/dev/demo-shop/feed.xml is the builder's output.
- Importing the seed stores every size.
"""

import importlib.util
import json
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.models.brand_product_size import BrandProductSize
from app.models.brand_size_chart import SIZED_CATEGORIES
from app.services.feed_parser import parse_google_xml

from .test_recognize_match import (
    ACCESSORIES,
    SEED_PRODUCTS,
    claude,
    demo_shop,
)  # noqa: F401  (fixtures)

pytestmark = pytest.mark.asyncio

BACKEND = Path(__file__).resolve().parents[2]
SCRIPTS = BACKEND / "scripts" / "b2b"
SEED = BACKEND / "seed_data" / "b2b" / "demo_brand_products.json"
COMMITTED_FEED = BACKEND.parent / "widget" / "dev" / "demo-shop" / "feed.xml"


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _seed():
    return json.loads(SEED.read_text(encoding="utf-8"))["products"]


def _feed_products():
    return [p for p in _seed() if not p["image_url"].lower().endswith(".svg")]


def _build() -> bytes:
    feed = _load("build_demo_feed")
    return feed.build_feed(
        _feed_products(), feed.DEFAULT_SHOP_BASE, feed.DEFAULT_IMAGE_BASE
    )


async def test_every_sized_product_has_sizes_and_the_seed_validates():
    products = _seed()
    assert len(products) == SEED_PRODUCTS
    for p in products:
        assert bool(p.get("sizes")) == (p["category"] in SIZED_CATEGORIES), p["sku"]
        if p.get("sizes"):
            assert p["sku"] in [s["variant_sku"] for s in p["sizes"]]
    assert any(s.get("in_stock") is False for p in products for s in p.get("sizes", []))

    seed = _load("seed_demo_brand")
    _, rows = seed.load_products(seed.DEFAULT_PRODUCTS, "https://cdn.test/demo/")
    assert seed.validate_rows(rows) == []


async def test_seed_validation_rejects_sizes_without_the_product_sku():
    seed = _load("seed_demo_brand")
    _, rows = seed.load_products(seed.DEFAULT_PRODUCTS, "https://cdn.test/demo/")
    row = next(r for r in rows if r.get("sizes"))
    row["sizes"] = [dict(s, variant_sku=f"x-{s['variant_sku']}") for s in row["sizes"]]
    broken = next(r for r in rows if r.get("sizes") and r is not row)
    broken["sizes"] = [{"variant_sku": "", "size_label": "M"}]

    failures = seed.validate_rows(rows)

    assert any("no size has the product sku" in f for f in failures)
    assert any("invalid sizes" in f for f in failures)


async def test_the_feed_round_trips_to_the_seed_products_and_sizes():
    seed = {p["sku"]: p for p in _feed_products()}

    parsed = parse_google_xml(_build())

    assert [row["sku"] for row, _raw, _skus in parsed] == list(seed)
    for row, _raw, skus in parsed:
        product = seed[row["sku"]]
        expected = [
            (s["variant_sku"], s["size_label"], s.get("in_stock", True))
            for s in product["sizes"]
        ]
        got = [(s["variant_sku"], s["size_label"], s["in_stock"]) for s in row["sizes"]]
        assert got == expected, row["sku"]
        assert sorted(skus) == sorted(s["variant_sku"] for s in product["sizes"])
        assert row["in_stock"] is True  # in stock while any size is
        assert row["url"].endswith(f"sku={row['sku']}")


async def test_the_committed_demo_feed_is_current():
    """Run scripts/b2b/build_demo_feed.py after changing the seed."""
    assert COMMITTED_FEED.read_bytes() == _build()


async def test_importing_the_seed_stores_every_size(pg, demo_shop):
    brand, _auth = await demo_shop()

    stored = (
        await pg.execute(
            select(func.count())
            .select_from(BrandProductSize)
            .where(BrandProductSize.brand_id == brand.id)
        )
    ).scalar_one()
    out_of_stock = (
        await pg.execute(
            select(func.count())
            .select_from(BrandProductSize)
            .where(
                BrandProductSize.brand_id == brand.id,
                BrandProductSize.in_stock.is_(False),
            )
        )
    ).scalar_one()

    imported = _seed() + json.loads(ACCESSORIES.read_text(encoding="utf-8"))["products"]
    sizes = [s for p in imported for s in p.get("sizes", [])]
    assert stored == len(sizes)
    assert out_of_stock == sum(1 for s in sizes if s.get("in_stock") is False)
