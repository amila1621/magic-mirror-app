"""
Monthly per-feature usage counter. See docs/B2B Implementation Plan.md section 3.6.

Incremented atomically with INSERT ... ON CONFLICT DO NOTHING followed by a
conditional UPDATE ... RETURNING on uq_brand_usage.
"""

import sqlalchemy as sa
from sqlalchemy import CHAR, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class BrandUsage(Base):
    __tablename__ = "brand_usage"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_usage_brand_id"),
        nullable=False,
    )
    period: Mapped[str] = mapped_column(CHAR(7), nullable=False)  # YYYY-MM (UTC)
    # styling | match | tryon | style_owned | tagging
    feature: Mapped[str] = mapped_column(String(16), nullable=False)
    count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=sa.text("0")
    )

    __table_args__ = (
        sa.UniqueConstraint("brand_id", "period", "feature", name="uq_brand_usage"),
    )

    def __repr__(self) -> str:
        return (
            f"<BrandUsage(brand_id={self.brand_id}, period='{self.period}', "
            f"feature='{self.feature}', count={self.count})>"
        )
