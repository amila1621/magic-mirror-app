"""
Outfit Combination model
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, JSON, Text, Float
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, List, Dict, Any
import sqlalchemy as sa

from app.core.database import Base


class OutfitCombination(Base):
    """Outfit Combination model for AI-suggested outfit pairings"""
    
    __tablename__ = "outfit_combinations"

    # Foreign Keys
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    
    # Combination Details
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # AI Analysis
    style_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)  # AI confidence score 0-1
    color_harmony_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    occasion_appropriateness: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    overall_rating: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    
    # Metadata
    target_occasion: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    season: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    formality_level: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    style_category: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    
    # AI Generated Insights
    ai_analysis: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    ai_suggestions: Mapped[Optional[List[Dict[str, str]]]] = mapped_column(JSON, nullable=True)
    
    # User Interaction
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_worn: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    times_worn: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_worn_date: Mapped[Optional[sa.DateTime]] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    
    # User Rating and Feedback
    user_rating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 1-5 rating
    user_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Status
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    
    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    user: Mapped["User"] = relationship("User")
    items: Mapped[List["WardrobeItem"]] = relationship(
        "WardrobeItem", 
        secondary="combination_items", 
        back_populates="combinations"
    )
    
    def __repr__(self) -> str:
        return f"<OutfitCombination(id={self.id}, user_id={self.user_id}, name='{self.name}')>"
    
    @property
    def item_count(self) -> int:
        """Get the number of items in this combination"""
        return len(self.items)
    
    @property
    def display_name(self) -> str:
        """Get display name for the combination"""
        if self.name:
            return self.name
        
        # Generate name based on items
        if self.items:
            item_types = [item.item_type.title() for item in self.items[:3]]
            base_name = " + ".join(item_types)
            if len(self.items) > 3:
                base_name += f" + {len(self.items) - 3} more"
            return base_name
        
        return f"Outfit Combination {self.id}"
    
    def get_primary_colors(self) -> List[Dict[str, str]]:
        """Get primary colors from all items in the combination"""
        colors = []
        seen_colors = set()
        
        for item in self.items:
            if item.primary_color and item.primary_color.lower() not in seen_colors:
                color_dict = {"name": item.primary_color}
                if item.primary_color_hex:
                    color_dict["hex"] = item.primary_color_hex
                colors.append(color_dict)
                seen_colors.add(item.primary_color.lower())
                
        return colors
    
    def get_item_categories(self) -> List[str]:
        """Get all item categories in this combination"""
        return list(set([item.item_category for item in self.items if item.item_category]))
    
    def is_complete_outfit(self) -> bool:
        """Check if this combination represents a complete outfit"""
        categories = set([item.item_category.lower() for item in self.items if item.item_category])
        
        # Basic complete outfit should have at least tops and bottoms, or a dress
        has_top = any(cat in categories for cat in ['tops', 'top'])
        has_bottom = any(cat in categories for cat in ['bottoms', 'bottom', 'pants'])
        has_dress = any(item.item_type.lower() == 'dress' for item in self.items)
        
        return (has_top and has_bottom) or has_dress
    
    def calculate_overall_score(self) -> float:
        """Calculate overall score based on individual scores"""
        scores = [
            self.style_score,
            self.color_harmony_score,
            self.occasion_appropriateness
        ]
        
        valid_scores = [score for score in scores if score is not None]
        
        if not valid_scores:
            return 0.0
            
        return sum(valid_scores) / len(valid_scores)
    
    def mark_as_worn(self) -> None:
        """Mark combination as worn and update statistics"""
        self.is_worn = True
        self.times_worn += 1
        self.last_worn_date = sa.func.now()
        
        # Also update wear count for individual items
        for item in self.items:
            item.update_wear_count()
    
    def to_dict(self) -> dict:
        """Convert outfit combination to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "display_name": self.display_name,
            "description": self.description,
            "style_score": self.style_score,
            "color_harmony_score": self.color_harmony_score,
            "occasion_appropriateness": self.occasion_appropriateness,
            "overall_rating": self.overall_rating or self.calculate_overall_score(),
            "target_occasion": self.target_occasion,
            "season": self.season,
            "formality_level": self.formality_level,
            "style_category": self.style_category,
            "is_favorite": self.is_favorite,
            "is_worn": self.is_worn,
            "times_worn": self.times_worn,
            "last_worn_date": self.last_worn_date.isoformat() if self.last_worn_date else None,
            "user_rating": self.user_rating,
            "user_notes": self.user_notes,
            "item_count": self.item_count,
            "is_complete_outfit": self.is_complete_outfit(),
            "primary_colors": self.get_primary_colors(),
            "item_categories": self.get_item_categories(),
            "items": [item.to_dict() for item in self.items] if self.items else [],
            "ai_analysis": self.ai_analysis,
            "ai_suggestions": self.ai_suggestions,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


# Association table for combination items (many-to-many relationship)
combination_items = sa.Table(
    "combination_items",
    Base.metadata,
    sa.Column("combination_id", ForeignKey("outfit_combinations.id"), primary_key=True),
    sa.Column("wardrobe_item_id", ForeignKey("wardrobe_items.id"), primary_key=True),
)