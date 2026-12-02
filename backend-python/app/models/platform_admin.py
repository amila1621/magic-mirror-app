"""
Platform admins: Magic Mirror staff who manage every brand from the portal's
admin area (docs/B2B Implementation Plan.md section 12).

``platform_admins``: email (lowercased, unique), bcrypt password hash, the
authenticator secret encrypted with B2B_PLATFORM_TOTP_KEY (Fernet), and
``last_totp_step`` so a code is accepted at most once. Every platform JWT
carries ``ver``, which must equal ``token_version``.

``platform_admin_tokens``: single-use setup links (first sign-in or a reset by
the server command). Only the sha256 hex is stored.

Not linked to brands: a platform admin is never a brand user and the two token
types are signed with different secrets. Names match
migrations/versions/021_b2b_platform_admins.py.
"""

from datetime import datetime
from typing import Optional

import sqlalchemy as sa
from sqlalchemy import BigInteger, Boolean, CHAR, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

ADMIN_STATUSES = ("invited", "active", "disabled")


class PlatformAdmin(Base):
    __tablename__ = "platform_admins"

    email: Mapped[str] = mapped_column(String(254), nullable=False)  # lowercased
    name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    totp_secret_enc: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=sa.text("false")
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="invited", server_default=sa.text("'invited'")
    )
    token_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=sa.text("0")
    )
    last_totp_step: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (sa.UniqueConstraint("email", name="uq_platform_admins_email"),)

    def __repr__(self) -> str:
        return f"<PlatformAdmin(id={self.id}, status='{self.status}')>"


class PlatformAdminToken(Base):
    __tablename__ = "platform_admin_tokens"

    admin_id: Mapped[int] = mapped_column(
        ForeignKey(
            "platform_admins.id",
            ondelete="CASCADE",
            name="fk_platform_admin_tokens_admin_id",
        ),
        nullable=False,
    )
    purpose: Mapped[str] = mapped_column(String(16), nullable=False)  # setup
    token_hash: Mapped[str] = mapped_column(CHAR(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        sa.UniqueConstraint("token_hash", name="uq_platform_admin_tokens_hash"),
        sa.Index("ix_platform_admin_tokens_admin", "admin_id"),
    )
