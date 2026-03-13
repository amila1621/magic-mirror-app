"""
Style Preference model
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, JSON, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, List, Dict, Any
import sqlalchemy as sa

from app.core.database import Base


class StylePreference(Base):
    """Style Preference model for user fashion preferences"""
    
    __tablename__ = "style_preferences"

    # Foreign Keys (One-to-one with User)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, unique=True, index=True)
    
    # Basic Style Preferences
    preferred_styles: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)  # casual, formal, bohemian, etc.
    favorite_colors: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    least_favorite_colors: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    
    # Body and Fit Preferences
    body_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    preferred_fit: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # slim, regular, loose, oversized
    clothing_size: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    
    # Lifestyle and Occasions
    lifestyle: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # professional, student, casual, etc.
    common_occasions: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    budget_range: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # budget, mid-range, luxury
    
    # Fashion Preferences
    pattern_preferences: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)  # solid, striped, floral, etc.
    material_preferences: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    brand_preferences: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    
    # Style Goals and Inspirations
    style_goals: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    style_inspirations: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)  # celebrities, influencers, etc.
    fashion_priorities: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)  # comfort, style, versatility, etc.
    
    # Wardrobe Management
    shopping_frequency: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    wardrobe_size: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # minimalist, moderate, extensive
    sustainability_preference: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    
    # AI Personalization Settings
    ai_analysis_preferences: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    feedback_preferences: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    
    # Seasonal Preferences
    spring_preferences: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    summer_preferences: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    fall_preferences: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    winter_preferences: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    
    # Personal Notes
    style_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="style_preferences")
    
    def __repr__(self) -> str:
        return f"<StylePreference(id={self.id}, user_id={self.user_id})>"
    
    def get_preferred_style_string(self) -> str:
        """Get comma-separated string of preferred styles"""
        if not self.preferred_styles:
            return "Not specified"
        return ", ".join([style.title() for style in self.preferred_styles])
    
    def get_favorite_colors_string(self) -> str:
        """Get comma-separated string of favorite colors"""
        if not self.favorite_colors:
            return "Not specified"
        return ", ".join([color.title() for color in self.favorite_colors])
    
    def is_color_preferred(self, color: str) -> bool:
        """Check if a color is in user's preferred colors"""
        if not self.favorite_colors:
            return False
        return color.lower() in [c.lower() for c in self.favorite_colors]
    
    def is_color_disliked(self, color: str) -> bool:
        """Check if a color is in user's least favorite colors"""
        if not self.least_favorite_colors:
            return False
        return color.lower() in [c.lower() for c in self.least_favorite_colors]
    
    def is_style_preferred(self, style: str) -> bool:
        """Check if a style is in user's preferred styles"""
        if not self.preferred_styles:
            return False
        return style.lower() in [s.lower() for s in self.preferred_styles]
    
    def get_seasonal_preference(self, season: str) -> Optional[Dict[str, Any]]:
        """Get preferences for a specific season"""
        season_map = {
            'spring': self.spring_preferences,
            'summer': self.summer_preferences,
            'fall': self.fall_preferences,
            'autumn': self.fall_preferences,  # alias for fall
            'winter': self.winter_preferences,
        }
        return season_map.get(season.lower())
    
    def update_preferences_from_outfit(self, outfit_analysis: Dict[str, Any]) -> None:
        """Update preferences based on user's outfit choices"""
        # This method could be used to learn from user behavior
        # For example, if user favorites an outfit, extract its attributes
        # and potentially add them to preferences
        pass
    
    def get_recommendation_filters(self) -> Dict[str, Any]:
        """Get filters for outfit recommendations based on preferences"""
        filters = {}
        
        if self.favorite_colors:
            filters['preferred_colors'] = self.favorite_colors
            
        if self.least_favorite_colors:
            filters['excluded_colors'] = self.least_favorite_colors
            
        if self.preferred_styles:
            filters['preferred_styles'] = self.preferred_styles
            
        if self.common_occasions:
            filters['common_occasions'] = self.common_occasions
            
        if self.pattern_preferences:
            filters['pattern_preferences'] = self.pattern_preferences
            
        return filters
    
    def to_dict(self) -> dict:
        """Convert style preference to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "preferred_styles": self.preferred_styles,
            "preferred_styles_string": self.get_preferred_style_string(),
            "favorite_colors": self.favorite_colors,
            "favorite_colors_string": self.get_favorite_colors_string(),
            "least_favorite_colors": self.least_favorite_colors,
            "body_type": self.body_type,
            "preferred_fit": self.preferred_fit,
            "clothing_size": self.clothing_size,
            "lifestyle": self.lifestyle,
            "common_occasions": self.common_occasions,
            "budget_range": self.budget_range,
            "pattern_preferences": self.pattern_preferences,
            "material_preferences": self.material_preferences,
            "brand_preferences": self.brand_preferences,
            "style_goals": self.style_goals,
            "style_inspirations": self.style_inspirations,
            "fashion_priorities": self.fashion_priorities,
            "shopping_frequency": self.shopping_frequency,
            "wardrobe_size": self.wardrobe_size,
            "sustainability_preference": self.sustainability_preference,
            "style_notes": self.style_notes,
            "seasonal_preferences": {
                "spring": self.spring_preferences,
                "summer": self.summer_preferences,
                "fall": self.fall_preferences,
                "winter": self.winter_preferences,
            },
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }