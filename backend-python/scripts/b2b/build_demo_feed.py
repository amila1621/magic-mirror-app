"""
Build a Google Shopping (Merchant Center) RSS feed for the Saaristo demo shop
from the demo-brand seed catalog (seed_data/b2b/demo_brand_products.json).

The feed carries no tags on purpose: a shop created from it starts with every
product 'pending', so a sync runs the whole path (fetch, parse, AI tagging).
The demo-brand seed keeps its hand-made 'manual' tags, which makes the two
shops a side-by-side check of tagging quality.

Mapping: sku -> g:id, name without the "Demo " prefix -> title (as the
storefront shows it), description, price -> g:price "29.00 EUR",
in_stock -> g:availability (default in stock). Product links point at the
storefront product page and images at the widget host's /demo-products/.
Products whose image is an SVG (illustrations, not photos) are left out:
the AI tagger cannot read SVG, so they would only end up 'failed'.
A second photo, widget/public/demo-products/<sku>-2.jpg, becomes
g:additional_image_link when the file exists.

Sizes (size advice S1-05): a product with a ``sizes`` list becomes one item
per size, as shops send variants: g:id is the size's variant_sku,
g:item_group_id the product sku, g:size the size label (g:size_system when
set) and g:availability that size's stock, all with the product's image.
The import merges them back into one product with the shortest id as its
sku, so one size must carry the product sku itself (checked here and in
seed_demo_brand.py); otherwise a re-sync would rename every product.

Usage (from backend-python/):
    python scripts/b2b/build_demo_feed.py
    python scripts/b2b/build_demo_feed.py --out ../widget/dev/demo-shop/feed.xml \\
        --shop-base https://shop.magicmirror.live/ \\
        --image-base https://widget.magicmirror.live/demo-products/

Standard library only; writes the file and prints the item count.
"""

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List
from urllib.parse import quote
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PRODUCTS = ROOT / "seed_data" / "b2b" / "demo_brand_products.json"
DEMO_IMAGES = ROOT.parent / "widget" / "public" / "demo-products"
DEFAULT_OUT = ROOT.parent / "widget" / "dev" / "demo-shop" / "feed.xml"
DEFAULT_SHOP_BASE = "https://shop.magicmirror.live/"
DEFAULT_IMAGE_BASE = "https://widget.magicmirror.live/demo-products/"
IMAGE_BASE_TOKEN = "{IMAGE_BASE}"
GOOGLE_NS = "http://base.google.com/ns/1.0"
NAME_PREFIX = "Demo "


def _base(url: str) -> str:
    if not url.startswith("https://"):
        raise SystemExit(f"Base URLs must be https (catalog fetches refuse anything else): {url}")
    return url if url.endswith("/") else url + "/"


def _g(tag: str) -> str:
    return f"{{{GOOGLE_NS}}}{tag}"


def _items(
    product: Dict[str, Any], shop_base: str, image_base: str, images_dir: Path
) -> List[ET.Element]:
    """One item, or one per size when the product lists sizes."""
    sizes = product.get("sizes") or []
    if not sizes:
        return [_item(product, shop_base, image_base, images_dir)]
    sku = str(product["sku"])
    variants = [str(size["variant_sku"]) for size in sizes]
    if sku not in variants or len(set(variants)) != len(variants):
        raise SystemExit(f"{sku}: one size must use the product sku, and no sku may repeat")
    items = []
    for size in sizes:
        item = _item(
            {**product, "in_stock": size.get("in_stock", True)},
            shop_base,
            image_base,
            images_dir,
        )
        item.find(_g("id")).text = str(size["variant_sku"])
        ET.SubElement(item, _g("item_group_id")).text = sku
        ET.SubElement(item, _g("size")).text = str(size["size_label"])
        if size.get("size_system"):
            ET.SubElement(item, _g("size_system")).text = str(size["size_system"])
        items.append(item)
    return items


def _item(
    product: Dict[str, Any], shop_base: str, image_base: str, images_dir: Path
) -> ET.Element:
    g = _g
    sku = str(product["sku"])
    name = str(product["name"])
    if name.startswith(NAME_PREFIX):
        name = name[len(NAME_PREFIX):]
    item = ET.Element("item")
    ET.SubElement(item, g("id")).text = sku
    ET.SubElement(item, "title").text = name
    if product.get("description"):
        ET.SubElement(item, "description").text = str(product["description"])
    ET.SubElement(item, "link").text = f"{shop_base}product.html?sku={quote(sku)}"
    ET.SubElement(item, g("image_link")).text = str(product["image_url"]).replace(
        IMAGE_BASE_TOKEN, image_base
    )
    second = f"{sku}-2.jpg"
    if (images_dir / second).is_file():
        ET.SubElement(item, g("additional_image_link")).text = f"{image_base}{quote(second)}"
    if product.get("price") is not None:
        currency = str(product.get("currency") or "EUR").upper()
        ET.SubElement(item, g("price")).text = f"{float(product['price']):.2f} {currency}"
    in_stock = product.get("in_stock", True)
    ET.SubElement(item, g("availability")).text = "in_stock" if in_stock else "out_of_stock"
    ET.SubElement(item, g("condition")).text = "new"
    ET.SubElement(item, g("brand")).text = "Saaristo"
    return item


def build_feed(
    products: List[Dict[str, Any]],
    shop_base: str,
    image_base: str,
    images_dir: Path = DEMO_IMAGES,
) -> bytes:
    ET.register_namespace("g", GOOGLE_NS)
    rss = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = "Saaristo"
    ET.SubElement(channel, "link").text = shop_base
    ET.SubElement(channel, "description").text = "Saaristo demo shop product feed"
    for product in products:
        channel.extend(_items(product, shop_base, image_base, images_dir))
    ET.indent(rss)
    return ET.tostring(rss, encoding="utf-8", xml_declaration=True) + b"\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--products", type=Path, default=DEFAULT_PRODUCTS)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--shop-base", default=DEFAULT_SHOP_BASE)
    parser.add_argument("--image-base", default=DEFAULT_IMAGE_BASE)
    args = parser.parse_args()

    products = [
        p
        for p in json.loads(args.products.read_text(encoding="utf-8"))["products"]
        if not str(p["image_url"]).lower().endswith(".svg")
    ]
    data = build_feed(products, _base(args.shop_base), _base(args.image_base))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(data)
    items = data.count(b"<item>")
    print(f"Wrote {len(products)} products as {items} items to {args.out}")


if __name__ == "__main__":
    main()
