"""
Brand catalog product. See docs/B2B Implementation Plan.md section 3.3.

Vocabulary fields (category, main_colour, pattern, ...) are VARCHAR / TEXT[]
holding the fixed values from app/b2b/vocabulary.py.
"""

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any, Dict, List, Optional

import sqlalchemy as sa
from sqlalchemy import CHAR, Boolean, DateTime, ForeignKey, Numeric, SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.brand_product_size import BrandProductSize


class BrandProduct(Base):
    __tablename__ = "brand_products"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_products_brand_id"),
        nullable=False,
    )
    sku: Mapped[str] = mapped_column(String(128), nullable=False)
    name: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # truncated to 1000
    url: Mapped[str] = mapped_column(Text, nullable=False)
    image_url: Mapped[str] = mapped_column(Text, nullable=False)
    # Full product gallery in feed order; image_url is the one chosen from it
    # for try-on (app.b2b.tryon_image.select_tryon_image). Backfilled to
    # [image_url] for rows imported before migration 019.
    image_urls: Mapped[List[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=sa.text("'{}'::text[]")
    )
    price: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 2), nullable=True)
    currency: Mapped[Optional[str]] = mapped_column(CHAR(3), nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    sub_type: Mapped[Optional[str]] = mapped_column(String(48), nullable=True)
    main_colour: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    colour_families: Mapped[List[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=sa.text("'{}'::text[]")
    )
    pattern: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    pattern_scale: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    formality: Mapped[Optional[int]] = mapped_column(SmallInteger, nullable=True)  # 1-5
    seasons: Mapped[List[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=sa.text("'{}'::text[]")
    )
    fabric: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)  # material
    # women | men | unisex | kids (migration 016)
    audience: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    # SS26, AW25, PF, RS, HO, core (migration 016)
    collection: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    fit: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)
    occasions: Mapped[List[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=sa.text("'{}'::text[]")
    )
    style_tags: Mapped[List[str]] = mapped_column(  # <= 8 (app check)
        ARRAY(Text), nullable=False, default=list, server_default=sa.text("'{}'::text[]")
    )
    # tops | bottoms | one-pieces | NULL (not tryable)
    tryon_category: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    # FASHN segmentation_free for this garment: NULL derives it from category
    # and sub-type (app.b2b.vocabulary.tryon_bulky_for); TRUE for layered or
    # bulky items such as coats, FALSE for items fitted to the body (migration 018)
    tryon_bulky: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    # An admin manually chose image_url from the gallery: a re-import keeps that
    # pick instead of re-running selection (migration 019).
    tryon_image_locked: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=sa.text("false")
    )
    in_stock: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=sa.text("true")
    )
    # pending | tagged | manual | failed
    tag_status: Mapped[str] = mapped_column(
        String(12), nullable=False, default="pending", server_default=sa.text("'pending'")
    )
    content_hash: Mapped[Optional[str]] = mapped_column(CHAR(64), nullable=True)
    raw: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_sync_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey(
            "brand_catalog_syncs.id", ondelete="SET NULL", name="fk_brand_products_last_sync_id"
        ),
        nullable=True,
    )
    # The product's own size chart (migration 024). NULL, or not approved:
    # the brand's default chart for the category and audience is used.
    size_chart_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey(
            "brand_size_charts.id",
            ondelete="SET NULL",
            name="fk_brand_products_size_chart_id",
        ),
        nullable=True,
    )
    # One row per size (migration 023). lazy="raise": load it explicitly with
    # selectinload; the catalog import is the only writer.
    sizes: Mapped[List["BrandProductSize"]] = relationship(
        order_by="BrandProductSize.sort_order",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )

    __table_args__ = (
        sa.UniqueConstraint("brand_id", "sku", name="uq_brand_products_brand_sku"),
        sa.CheckConstraint(
            "formality >= 1 AND formality <= 5", name="ck_brand_products_formality"
        ),
        sa.Index("ix_bp_brand_stock_cat", "brand_id", "in_stock", "category"),
        sa.Index("ix_bp_colours", "colour_families", postgresql_using="gin"),
        sa.Index("ix_bp_seasons", "seasons", postgresql_using="gin"),
        sa.Index("ix_bp_occasions", "occasions", postgresql_using="gin"),
        sa.Index("ix_bp_brand_tag", "brand_id", "tag_status"),
        sa.Index("ix_bp_last_sync", "last_sync_id"),
        sa.Index("ix_bp_size_chart", "size_chart_id"),
    )

    def __repr__(self) -> str:
        return f"<BrandProduct(id={self.id}, brand_id={self.brand_id}, sku='{self.sku}')>"
