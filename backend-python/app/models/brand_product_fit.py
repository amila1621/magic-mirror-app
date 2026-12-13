"""
How a brand catalog product fits (size advice plan, S1-04; migration 025).

One row per product at most. ``fit_shift`` says whether the product runs
small, true to size or large; ``notes`` holds a short note per widget
language ({"en": "...", "fi": "..."}). The widget shows the shift as a
translated label and the note in the shopper's language, else English.

``shift_steps`` is how many sizes to move from the shopper's usual size:
+1 for runs_small, -1 for runs_large, 0 otherwise (manual notes always set
these; the Phase 4 job may set 2 or -2).

``source`` is ``manual`` (set in the portal, Phase 1) or ``generated`` (the
Phase 4 fit-note job from return reasons and reviews). Manual notes are
never overwritten by generated ones. ``shift_steps``, ``note_key``,
``n_reviews`` and ``n_returns`` serve the size engine (S2-01) and the
Phase 4 job; no widget response carries them.

Every query filters by brand_id, like brand_products.
"""

from typing import Dict, Optional

import sqlalchemy as sa
from sqlalchemy import ForeignKey, Integer, SmallInteger, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

FIT_SHIFTS = ("runs_small", "true_to_size", "runs_large")
FIT_SOURCES = ("manual", "generated")
FIT_NOTE_MAX = 140  # like ProductCard.reason


def _in(column: str, values) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class BrandProductFit(Base):
    __tablename__ = "brand_product_fit"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_product_fit_brand_id"),
        nullable=False,
    )
    product_id: Mapped[int] = mapped_column(
        ForeignKey(
            "brand_products.id",
            ondelete="CASCADE",
            name="fk_brand_product_fit_product_id",
        ),
        nullable=False,
    )
    fit_shift: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    shift_steps: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=0, server_default=sa.text("0")
    )
    note_key: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    notes: Mapped[Dict[str, str]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=sa.text("'{}'::jsonb")
    )
    source: Mapped[str] = mapped_column(
        String(10), nullable=False, default="manual", server_default=sa.text("'manual'")
    )
    n_reviews: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=sa.text("0")
    )
    n_returns: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=sa.text("0")
    )

    __table_args__ = (
        sa.UniqueConstraint("product_id", name="uq_brand_product_fit_product"),
        sa.CheckConstraint(_in("fit_shift", FIT_SHIFTS), name="ck_brand_product_fit_shift"),
        sa.CheckConstraint(_in("source", FIT_SOURCES), name="ck_brand_product_fit_source"),
        sa.CheckConstraint(
            "shift_steps BETWEEN -2 AND 2", name="ck_brand_product_fit_steps"
        ),
        sa.Index("ix_bpf_brand", "brand_id"),
    )

    def __repr__(self) -> str:
        return (
            f"<BrandProductFit(product_id={self.product_id}, "
            f"fit_shift='{self.fit_shift}', source='{self.source}')>"
        )
