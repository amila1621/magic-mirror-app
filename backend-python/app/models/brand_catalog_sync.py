"""
Catalog sync run. See docs/B2B Implementation Plan.md section 3.7.

error is sanitised and never contains the feed URL.
"""

from datetime import datetime
from typing import Any, Dict, Optional

import sqlalchemy as sa
from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class BrandCatalogSync(Base):
    __tablename__ = "brand_catalog_syncs"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_catalog_syncs_brand_id"),
        nullable=False,
    )
    # admin | server_api | cron | manual_import
    trigger: Mapped[str] = mapped_column(String(16), nullable=False)
    # running | succeeded | failed
    status: Mapped[str] = mapped_column(
        String(12), nullable=False, default="running", server_default=sa.text("'running'")
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # {added, updated, unchanged, out_of_stock, tag_pending, tagged, tag_failed}
    counts: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=sa.text("'{}'::jsonb")
    )
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tag_batch_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    __table_args__ = (
        sa.Index("ix_bcs_brand_started", "brand_id", sa.text("started_at DESC")),
    )

    def __repr__(self) -> str:
        return f"<BrandCatalogSync(id={self.id}, brand_id={self.brand_id}, status='{self.status}')>"
