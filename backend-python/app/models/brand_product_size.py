"""
One size of a brand catalog product (size advice plan, S1-01; migration 023).

Feed sync merges the sizes of one garment into one brand_products row
(app/services/feed_parser.py, ``collapse_variant_rows``). This table keeps
each size: its label as the shop shows it, its size system, the variant SKU
the shop's cart knows, and whether that size is in stock. ``sort_order`` is
the order of the sizes in the source.

A product's sizes are replaced as a set whenever an import or sync row
supplies size data; a row without size data leaves them alone. Every query
filters by brand_id, like brand_products.
"""

from typing import Optional

import sqlalchemy as sa
from sqlalchemy import Boolean, ForeignKey, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

SIZE_LABEL_MAX = 32
SIZE_SYSTEM_MAX = 3  # Google size_system codes: US, UK, EU, DE, FR, JP, CN, IT, BR, MEX, AU


class BrandProductSize(Base):
    __tablename__ = "brand_product_sizes"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_product_sizes_brand_id"),
        nullable=False,
    )
    product_id: Mapped[int] = mapped_column(
        ForeignKey(
            "brand_products.id",
            ondelete="CASCADE",
            name="fk_brand_product_sizes_product_id",
        ),
        nullable=False,
    )
    variant_sku: Mapped[str] = mapped_column(String(128), nullable=False)
    size_label: Mapped[str] = mapped_column(String(SIZE_LABEL_MAX), nullable=False)
    size_system: Mapped[Optional[str]] = mapped_column(String(SIZE_SYSTEM_MAX), nullable=True)
    in_stock: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=sa.text("true")
    )
    sort_order: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=0, server_default=sa.text("0")
    )

    __table_args__ = (
        sa.UniqueConstraint(
            "product_id", "variant_sku", name="uq_brand_product_sizes_product_variant"
        ),
        sa.Index("ix_bps_brand_variant", "brand_id", "variant_sku"),
    )

    def __repr__(self) -> str:
        return (
            f"<BrandProductSize(product_id={self.product_id}, "
            f"variant_sku='{self.variant_sku}', size_label='{self.size_label}')>"
        )
