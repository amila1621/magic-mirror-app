"""
Brand API key model. See docs/B2B Implementation Plan.md section 3.2.

Only the sha256 hex of the full key is stored; the key itself is shown once.
"""

from datetime import datetime
from typing import Optional

import sqlalchemy as sa
from sqlalchemy import CHAR, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class BrandApiKey(Base):
    __tablename__ = "brand_api_keys"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_api_keys_brand_id"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(String(8), nullable=False)  # server | widget
    key_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    key_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False)  # sha256 hex
    label: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        sa.UniqueConstraint("key_prefix", name="uq_brand_api_keys_prefix"),
        sa.Index("ix_brand_api_keys_brand_kind", "brand_id", "kind"),
    )

    def __repr__(self) -> str:
        return f"<BrandApiKey(id={self.id}, brand_id={self.brand_id}, kind='{self.kind}', prefix='{self.key_prefix}')>"
