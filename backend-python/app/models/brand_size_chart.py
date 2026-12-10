"""
Brand size charts (size advice plan, S1-02; migration 024).

A chart gives centimetre ranges per size and measurement for one category
and audience of one brand. ``kind`` says whether the ranges are body
measurements (the usual shop chart) or garment measurements. Only
``approved`` charts are used for size advice: a wrong chart gives wrong
sizes, so an upload or an extraction starts ``pending`` (S1-03 adds review).

A product uses its own chart (``brand_products.size_chart_id``) when that one
is approved, otherwise the brand's default chart for the product's category
and audience, then the default for that category and audience ``all``
(app/services/size_chart_service.py, ``chart_for_product``). At most one
default per (brand, category, audience).

Every query filters by brand_id; rows are reached only through their chart.
"""

from decimal import Decimal
from typing import List, Optional

import sqlalchemy as sa
from sqlalchemy import Boolean, ForeignKey, Numeric, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

# Categories size advice covers (plan scope); shoes, bags, jewellery and
# accessories have no chart.
SIZED_CATEGORIES = ("top", "knitwear", "bottom", "dress", "jumpsuit", "outerwear")
CHART_AUDIENCES = ("women", "men", "unisex", "kids", "all")
MEASUREMENTS = ("chest", "waist", "hip", "shoulder", "inseam", "length", "sleeve")
CHART_KINDS = ("body", "garment")
CHART_SOURCES = ("upload", "extracted", "manual")
CHART_STATUSES = ("pending", "approved")


def _in(column: str, values) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class BrandSizeChart(Base):
    __tablename__ = "brand_size_charts"

    brand_id: Mapped[int] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE", name="fk_brand_size_charts_brand_id"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    audience: Mapped[str] = mapped_column(
        String(8), nullable=False, default="all", server_default=sa.text("'all'")
    )
    size_system: Mapped[Optional[str]] = mapped_column(String(3), nullable=True)
    kind: Mapped[str] = mapped_column(
        String(8), nullable=False, default="body", server_default=sa.text("'body'")
    )
    source: Mapped[str] = mapped_column(String(12), nullable=False)
    status: Mapped[str] = mapped_column(
        String(10), nullable=False, default="pending", server_default=sa.text("'pending'")
    )
    is_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=sa.text("false")
    )
    rows: Mapped[List["BrandSizeChartRow"]] = relationship(
        order_by="[BrandSizeChartRow.sort_order, BrandSizeChartRow.measurement]",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )

    __table_args__ = (
        sa.UniqueConstraint("brand_id", "name", name="uq_brand_size_charts_brand_name"),
        sa.CheckConstraint(_in("category", SIZED_CATEGORIES), name="ck_brand_size_charts_category"),
        sa.CheckConstraint(_in("audience", CHART_AUDIENCES), name="ck_brand_size_charts_audience"),
        sa.CheckConstraint(_in("kind", CHART_KINDS), name="ck_brand_size_charts_kind"),
        sa.CheckConstraint(_in("source", CHART_SOURCES), name="ck_brand_size_charts_source"),
        sa.CheckConstraint(_in("status", CHART_STATUSES), name="ck_brand_size_charts_status"),
        sa.Index(
            "uq_bsc_default",
            "brand_id",
            "category",
            "audience",
            unique=True,
            postgresql_where=sa.text("is_default"),
        ),
    )

    def __repr__(self) -> str:
        return f"<BrandSizeChart(id={self.id}, brand_id={self.brand_id}, name='{self.name}')>"


class BrandSizeChartRow(Base):
    __tablename__ = "brand_size_chart_rows"

    chart_id: Mapped[int] = mapped_column(
        ForeignKey(
            "brand_size_charts.id",
            ondelete="CASCADE",
            name="fk_brand_size_chart_rows_chart_id",
        ),
        nullable=False,
    )
    size_label: Mapped[str] = mapped_column(String(32), nullable=False)
    measurement: Mapped[str] = mapped_column(String(12), nullable=False)
    min_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    max_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    sort_order: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=0, server_default=sa.text("0")
    )

    __table_args__ = (
        sa.UniqueConstraint(
            "chart_id", "size_label", "measurement", name="uq_brand_size_chart_rows_cell"
        ),
        sa.CheckConstraint(
            _in("measurement", MEASUREMENTS), name="ck_brand_size_chart_rows_measurement"
        ),
        sa.CheckConstraint(
            "min_cm > 0 AND min_cm <= max_cm AND max_cm < 300",
            name="ck_brand_size_chart_rows_range",
        ),
    )

    def __repr__(self) -> str:
        return (
            f"<BrandSizeChartRow(chart_id={self.chart_id}, size_label='{self.size_label}', "
            f"measurement='{self.measurement}')>"
        )
