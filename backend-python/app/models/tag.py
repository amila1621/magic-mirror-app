"""
Tag model
"""

from sqlalchemy import String, Boolean, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, List
import sqlalchemy as sa

from app.core.database import Base


class Tag(Base):
    """Tag model for categorizing outfits and items"""
    
    __tablename__ = "tags"

    # Tag Information
    name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True, index=True)
    slug: Mapped[str] = mapped_column(String(100), nullable=False, unique=True, index=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Tag Properties
    category: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # style, occasion, color, etc.
    color: Mapped[Optional[str]] = mapped_column(String(7), nullable=True)  # Hex color for display
    is_system_tag: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)  # Created by system vs user
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    
    # Usage Statistics
    usage_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    
    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    outfits: Mapped[List["Outfit"]] = relationship(
        "Outfit", 
        secondary="outfit_tags", 
        back_populates="tags"
    )
    
    def __repr__(self) -> str:
        return f"<Tag(id={self.id}, name='{self.name}', category='{self.category}')>"
    
    @classmethod
    def create_slug(cls, name: str) -> str:
        """Create a URL-friendly slug from tag name"""
        import re
        slug = name.lower()
        slug = re.sub(r'[^a-z0-9]+', '-', slug)
        slug = slug.strip('-')
        return slug
    
    def increment_usage(self) -> None:
        """Increment usage count when tag is applied"""
        self.usage_count += 1
    
    def decrement_usage(self) -> None:
        """Decrement usage count when tag is removed"""
        if self.usage_count > 0:
            self.usage_count -= 1
    
    def to_dict(self) -> dict:
        """Convert tag to dictionary"""
        return {
            "id": self.id,
            "name": self.name,
            "slug": self.slug,
            "description": self.description,
            "category": self.category,
            "color": self.color,
            "is_system_tag": self.is_system_tag,
            "is_active": self.is_active,
            "usage_count": self.usage_count,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }