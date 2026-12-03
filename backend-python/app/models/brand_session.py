"""
Widget session. See docs/B2B Implementation Plan.md section 3.4.

visitor_hash is HMAC-SHA256(B2B_SESSION_SECRET, visitor_id); the raw visitor
id is never stored.
"""

from datetime import datetime
from typing import Optional

import sqlalchemy as sa
from sqlalchemy import CHAR, Boolean, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class BrandSession(Base):
    __tablename__ = "brand_sessions"

    public_id: Mapped[str] = mapped_column(String(32), nullable=False)  # uuid4().hex
    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_sessions_brand_id"),
        nullable=False,
    )
    visitor_hash: Mapped[Optional[str]] = mapped_column(CHAR(64), nullable=True)
    host_origin: Mapped[str] = mapped_column(String(255), nullable=False)
    language: Mapped[str] = mapped_column(String(8), nullable=False)
    consent_tryon_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_version: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    # Wardrobe Insights opt-in (separate from try-on). insights_recorded is a
    # flag, not a time, so the anonymous counts cannot be timed back to it.
    consent_insights_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_insights_version: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    insights_recorded: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=sa.text("false")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        sa.UniqueConstraint("public_id", name="uq_brand_sessions_public_id"),
        sa.Index("ix_bs_brand_created", "brand_id", "created_at"),
        sa.Index("ix_bs_expires", "expires_at"),
        sa.Index("ix_bs_brand_visitor", "brand_id", "visitor_hash"),
    )

    def __repr__(self) -> str:
        return f"<BrandSession(id={self.id}, brand_id={self.brand_id}, public_id='{self.public_id}')>"
