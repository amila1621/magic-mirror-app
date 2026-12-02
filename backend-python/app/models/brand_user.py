"""
Brand portal users and their single-use tokens
(docs/B2B Implementation Plan.md section 11.2).

``brand_users``: brand staff who log in to the portal. One brand per user; the
email (stored lowercased) is unique across all brands. ``password_hash`` is
NULL until the invite is accepted. Every portal JWT carries ``ver``, which
must equal ``token_version``; bumping it ends all of the user's tokens.

``brand_user_tokens``: invite and password-reset links. Only the sha256 hex of
the token is stored; the token itself is emailed once.

Enum-like fields are plain VARCHAR validated in code. Names match
migrations/versions/020_b2b_portal_users.py.
"""

from datetime import datetime
from typing import Optional

import sqlalchemy as sa
from sqlalchemy import CHAR, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

PORTAL_ROLES = ("viewer", "admin", "owner")  # ascending privilege
USER_STATUSES = ("invited", "active", "disabled")
TOKEN_PURPOSES = ("invite", "reset")


class BrandUser(Base):
    __tablename__ = "brand_users"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_users_brand_id"),
        nullable=False,
    )
    email: Mapped[str] = mapped_column(String(254), nullable=False)  # lowercased
    name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="invited", server_default=sa.text("'invited'")
    )
    token_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=sa.text("0")
    )
    last_login_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    password_changed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        sa.UniqueConstraint("email", name="uq_brand_users_email"),
        sa.Index("ix_brand_users_brand_id", "brand_id"),
    )

    def __repr__(self) -> str:
        return f"<BrandUser(id={self.id}, brand_id={self.brand_id}, role='{self.role}')>"


class BrandUserToken(Base):
    __tablename__ = "brand_user_tokens"

    user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "brand_users.id", ondelete="CASCADE", name="fk_brand_user_tokens_user_id"
        ),
        nullable=False,
    )
    brand_id: Mapped[int] = mapped_column(
        ForeignKey(
            "brands.id", ondelete="CASCADE", name="fk_brand_user_tokens_brand_id"
        ),
        nullable=False,
    )
    purpose: Mapped[str] = mapped_column(String(16), nullable=False)  # invite | reset
    token_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False)  # sha256 hex
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        sa.UniqueConstraint("token_hash", name="uq_brand_user_tokens_hash"),
        sa.Index("ix_brand_user_tokens_user_purpose", "user_id", "purpose"),
    )

    def __repr__(self) -> str:
        return f"<BrandUserToken(id={self.id}, user_id={self.user_id}, purpose='{self.purpose}')>"
