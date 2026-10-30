"""
Widget analytics event. See docs/B2B Implementation Plan.md section 3.5.

payload holds whitelisted keys only (enforced in code).
"""

from typing import Any, Dict, Optional

import sqlalchemy as sa
from sqlalchemy import ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class BrandEvent(Base):
    __tablename__ = "brand_events"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_events_brand_id"),
        nullable=False,
    )
    session_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("brand_sessions.id", ondelete="SET NULL", name="fk_brand_events_session_id"),
        nullable=True,
    )
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    look_id: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    sku: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    payload: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSONB, nullable=True)

    __table_args__ = (
        sa.Index("ix_be_brand_created", "brand_id", "created_at"),
        sa.Index("ix_be_brand_type_created", "brand_id", "type", "created_at"),
        sa.Index("ix_be_session", "session_id"),
        # The try-on daily caps count today's tryon_started rows (migration 017).
        sa.Index(
            "ix_be_tryon_started_created",
            "created_at",
            postgresql_where=sa.text("type = 'tryon_started'"),
        ),
    )

    def __repr__(self) -> str:
        return f"<BrandEvent(id={self.id}, brand_id={self.brand_id}, type='{self.type}')>"
