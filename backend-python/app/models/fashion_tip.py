"""
Fashion tips for loading screen display.
"""
from sqlalchemy import String, Text, Boolean, Integer
from sqlalchemy.orm import Mapped, mapped_column
from typing import Optional

from app.core.database import Base


class FashionTip(Base):
    __tablename__ = "fashion_tips"

    tip_text: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(50), nullable=False, default="loading")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    language: Mapped[Optional[str]] = mapped_column(String(10), nullable=True, default="en")

    def __repr__(self) -> str:
        return f"<FashionTip(id={self.id}, category='{self.category}')>"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "tip_text": self.tip_text,
            "category": self.category,
            "is_active": self.is_active,
            "display_order": self.display_order,
            "language": self.language,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
