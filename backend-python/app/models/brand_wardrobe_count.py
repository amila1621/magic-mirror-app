"""
Shopper Wardrobe Insights: anonymous monthly counters (design doc "Shopper
Wardrobe Insights", Phase 1).

One consented scan per widget session adds 1 to:

- ``kind='scan'``: ``item_a = item_b = ''`` (consented scans that month);
- ``kind='item'``: ``item_a`` = one garment key, ``item_b = ''``;
- ``kind='pair'``: ``item_a < item_b``, two garments worn together.

A garment key is ``category|sub_type|main_colour`` from the closed B2B
vocabulary (``sub_type`` may be empty). There is no per-scan row, no session
or visitor reference, and ``created_at`` / ``updated_at`` are always the
first day of ``month``, so a count cannot be traced back to a shopper.
"""

from datetime import date

import sqlalchemy as sa
from sqlalchemy import Date, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

ITEM_KEY_MAX = 64


class BrandWardrobeCount(Base):
    __tablename__ = "brand_wardrobe_counts"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey(
            "brands.id", ondelete="CASCADE", name="fk_brand_wardrobe_counts_brand_id"
        ),
        nullable=False,
    )
    month: Mapped[date] = mapped_column(Date, nullable=False)  # first day, UTC
    kind: Mapped[str] = mapped_column(String(8), nullable=False)  # scan | item | pair
    item_a: Mapped[str] = mapped_column(
        String(ITEM_KEY_MAX), nullable=False, server_default=sa.text("''")
    )
    item_b: Mapped[str] = mapped_column(
        String(ITEM_KEY_MAX), nullable=False, server_default=sa.text("''")
    )
    scans: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=sa.text("0")
    )

    __table_args__ = (
        sa.UniqueConstraint(
            "brand_id",
            "month",
            "kind",
            "item_a",
            "item_b",
            name="uq_brand_wardrobe_counts_cell",
        ),
        sa.CheckConstraint(
            "kind IN ('scan', 'item', 'pair')", name="ck_brand_wardrobe_counts_kind"
        ),
    )

    def __repr__(self) -> str:
        return f"<BrandWardrobeCount(brand_id={self.brand_id}, month={self.month}, kind='{self.kind}')>"
