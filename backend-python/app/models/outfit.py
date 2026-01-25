"""
Outfit model
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, JSON, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, List
import sqlalchemy as sa

from app.core.database import Base


class Outfit(Base):
    """Outfit model for storing outfit analysis results"""
    
    __tablename__ = "outfits"

    # Foreign Keys
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    
    # Image information (nullable for privacy - photos stored on user's device)
    image_path: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    uses_local_storage: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    local_photo_reference: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    privacy_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Analysis results
    insights: Mapped[dict] = mapped_column(JSON, nullable=False)
    suggestions: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    
    # Metadata
    occasion: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    analysis_confidence: Mapped[Optional[float]] = mapped_column(sa.Float, nullable=True)
    
    # AI processing status
    ai_processing_status: Mapped[str] = mapped_column(String(50), default="pending", nullable=False)  # pending, processing, completed, failed
    ai_processing_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="outfits")
    wardrobe_items: Mapped[List["WardrobeItem"]] = relationship("WardrobeItem", back_populates="outfit", cascade="all, delete-orphan")
    tags: Mapped[List["Tag"]] = relationship("Tag", secondary="outfit_tags", back_populates="outfits")
    feedback: Mapped[List["Feedback"]] = relationship("Feedback", back_populates="outfit", cascade="all, delete-orphan")
    
    def __repr__(self) -> str:
        return f"<Outfit(id={self.id}, user_id={self.user_id}, occasion='{self.occasion}')>"
    
    @property
    def image_url(self) -> str:
        """Get the full URL for the outfit image"""
        if not self.image_path:
            return ""
            
        # If the image_path already contains the full URL, return it
        if self.image_path.startswith('http'):
            return self.image_path
            
        # For local storage or relative paths, construct the URL
        # This would need to be adapted based on your storage configuration
        return f"/storage/{self.image_path}"
    
    @property
    def is_processed(self) -> bool:
        """Check if AI processing is completed"""
        return self.ai_processing_status == "completed"
    
    @property
    def has_failed(self) -> bool:
        """Check if AI processing failed"""
        return self.ai_processing_status == "failed"
    
    def get_primary_colors(self) -> List[dict]:
        """Extract primary colors from insights"""
        if not self.insights or 'colors' not in self.insights:
            return []
            
        colors = []
        color_data = self.insights['colors']
        
        # Add primary color
        if 'primary' in color_data:
            colors.append(color_data['primary'])
            
        # Add secondary colors
        if 'secondary' in color_data and isinstance(color_data['secondary'], list):
            colors.extend(color_data['secondary'])
            
        return colors
    
    def get_style_category(self) -> Optional[str]:
        """Extract style category from insights"""
        if not self.insights or 'style_personality' not in self.insights:
            return None
            
        return self.insights['style_personality'].get('style_category')
    
    def get_formality_level(self) -> Optional[str]:
        """Extract formality level from insights"""
        if not self.insights or 'occasion_appropriateness' not in self.insights:
            return None
            
        return self.insights['occasion_appropriateness'].get('formality_level')
    
    def to_dict(self) -> dict:
        """Convert outfit to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "image_url": self.image_url,
            "insights": self.insights,
            "suggestions": self.suggestions,
            "occasion": self.occasion,
            "is_favorite": self.is_favorite,
            "analysis_confidence": self.analysis_confidence,
            "ai_processing_status": self.ai_processing_status,
            "is_processed": self.is_processed,
            "primary_colors": self.get_primary_colors(),
            "style_category": self.get_style_category(),
            "formality_level": self.get_formality_level(),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


# Association table for outfit tags (many-to-many relationship)
outfit_tags = sa.Table(
    "outfit_tags",
    Base.metadata,
    sa.Column("outfit_id", ForeignKey("outfits.id"), primary_key=True),
    sa.Column("tag_id", ForeignKey("tags.id"), primary_key=True),
)