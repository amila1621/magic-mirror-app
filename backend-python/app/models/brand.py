"""
Brand model (B2B tenant). See docs/B2B Implementation Plan.md section 3.1.

Enum-like fields are plain VARCHAR validated in code, never PG enums.
Index and constraint names match migrations/versions/015_b2b_core.py so that
create_all and the migration produce the same schema.
"""

from typing import Any, Dict, List, Optional

import sqlalchemy as sa
from sqlalchemy import SmallInteger, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

DEFAULT_ENABLED_FEATURES: Dict[str, bool] = {
    "complete_look": True,
    "style_owned": False,
    "tryon": False,
    # Shopper Wardrobe Insights: counts what consenting shoppers wear. Off
    # until legal has approved the consent text for the brand.
    "wardrobe_insights": False,
}
DEFAULT_ALLOWANCES: Dict[str, Dict[str, Any]] = {
    "styling": {"limit": 10000, "hard": False},
    "tryon": {"limit": 30, "hard": True},
}


class Brand(Base):
    __tablename__ = "brands"

    slug: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    # active | paused | offboarded
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="active", server_default=sa.text("'active'")
    )
    # pilot | license | small
    plan: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pilot", server_default=sa.text("'pilot'")
    )
    tone_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # <= 4000 chars (app check)
    branding: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=sa.text("'{}'::jsonb")
    )
    enabled_features: Mapped[Dict[str, bool]] = mapped_column(
        JSONB,
        nullable=False,
        default=lambda: dict(DEFAULT_ENABLED_FEATURES),
        server_default=sa.text(
            """'{"complete_look": true, "style_owned": false, "tryon": false}'::jsonb"""
        ),
    )
    allowed_origins: Mapped[List[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=sa.text("'{}'::text[]")
    )
    image_hosts: Mapped[List[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=sa.text("'{}'::text[]")
    )
    default_language: Mapped[str] = mapped_column(
        String(8), nullable=False, default="en", server_default=sa.text("'en'")
    )
    languages: Mapped[List[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=lambda: ["en"], server_default=sa.text("'{en}'::text[]")
    )
    allowances: Mapped[Dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=lambda: {k: dict(v) for k, v in DEFAULT_ALLOWANCES.items()},
        server_default=sa.text(
            """'{"styling": {"limit": 10000, "hard": false}, "tryon": {"limit": 30, "hard": true}}'::jsonb"""
        ),
    )
    feed_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # sensitive: never log
    feed_format: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)  # csv | json | google_xml
    privacy_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    consent_version: Mapped[str] = mapped_column(
        String(16), nullable=False, default="2026-11", server_default=sa.text("'2026-11'")
    )
    min_age: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=16, server_default=sa.text("16")
    )

    __table_args__ = (
        sa.UniqueConstraint("slug", name="uq_brands_slug"),
        sa.Index("ix_brands_status", "status"),
    )

    def __repr__(self) -> str:
        return f"<Brand(id={self.id}, slug='{self.slug}', status='{self.status}')>"
