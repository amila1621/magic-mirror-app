"""
Wardrobe Item model
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, JSON, Text, Float
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, List, Dict, Any
import sqlalchemy as sa

from app.core.database import Base


class WardrobeItem(Base):
    """Wardrobe Item model for individual clothing pieces"""
    
    __tablename__ = "wardrobe_items"

    # Foreign Keys
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    outfit_id: Mapped[Optional[int]] = mapped_column(ForeignKey("outfits.id"), nullable=True, index=True)
    
    # Item Classification
    item_type: Mapped[str] = mapped_column(String(100), nullable=False, index=True)  # shirt, pants, dress, etc.
    item_category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)  # tops, bottoms, outerwear, etc.
    
    # Brand and Details
    brand: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    
    # Color Information
    primary_color: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    primary_color_hex: Mapped[Optional[str]] = mapped_column(String(7), nullable=True)  # #RRGGBB format
    secondary_colors: Mapped[Optional[List[Dict[str, str]]]] = mapped_column(JSON, nullable=True)
    
    # Style Properties
    style_category: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # casual, formal, sporty, etc.
    pattern: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # solid, striped, floral, etc.
    material: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # cotton, silk, denim, etc.
    fit_style: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # slim, regular, loose, etc.
    
    # Occasion and Context
    suitable_occasions: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    formality_level: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # casual, semi-formal, formal
    season: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # spring, summer, fall, winter, all-season
    
    # AI-Generated Data
    ai_attributes: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    embedding_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)  # For vector similarity
    image_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)  # For duplicate detection
    
    # User Preferences
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    user_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Usage Statistics
    wear_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_worn_date: Mapped[Optional[sa.DateTime]] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    
    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="wardrobe_items")
    outfit: Mapped[Optional["Outfit"]] = relationship("Outfit", back_populates="wardrobe_items")
    combinations: Mapped[List["OutfitCombination"]] = relationship(
        "OutfitCombination", 
        secondary="combination_items", 
        back_populates="items"
    )
    
    def __repr__(self) -> str:
        return f"<WardrobeItem(id={self.id}, item_type='{self.item_type}', color='{self.primary_color}')>"
    
    @property
    def display_name(self) -> str:
        """Generate a descriptive name for this item"""
        parts = []
        
        if self.primary_color:
            parts.append(self.primary_color.title())
            
        if self.pattern and self.pattern != 'solid':
            parts.append(self.pattern.title())
            
        if self.material:
            parts.append(self.material.title())
            
        if self.item_type:
            parts.append(self.item_type.title())
            
        return " ".join(parts) if parts else f"Wardrobe Item {self.id}"
    
    def is_suitable_for(self, occasion: str) -> bool:
        """Check if this item is suitable for a specific occasion"""
        if not self.suitable_occasions:
            return False
        return occasion.lower() in [occ.lower() for occ in self.suitable_occasions]
    
    def get_matching_types(self) -> List[str]:
        """Get clothing types that typically match with this item type"""
        matches = {
            'shirt': ['pants', 'jeans', 'skirt', 'jacket', 'blazer'],
            'pants': ['shirt', 't-shirt', 'blouse', 'sweater', 'jacket'],
            'jeans': ['shirt', 't-shirt', 'blouse', 'sweater', 'jacket'],
            't-shirt': ['pants', 'jeans', 'skirt', 'jacket', 'cardigan'],
            'dress': ['jacket', 'blazer', 'cardigan', 'shoes', 'accessories'],
            'skirt': ['shirt', 'blouse', 't-shirt', 'sweater', 'jacket'],
            'jacket': ['shirt', 'pants', 'jeans', 't-shirt', 'dress'],
            'blazer': ['shirt', 'pants', 'jeans', 'dress', 'skirt'],
            'shoes': [],  # Shoes match with everything
            'accessories': [],  # Accessories match with everything
        }
        return matches.get(self.item_type.lower(), [])
    
    def get_color_palette(self) -> List[Dict[str, str]]:
        """Get all colors associated with this item"""
        colors = []
        
        # Add primary color
        if self.primary_color:
            color_dict = {"name": self.primary_color}
            if self.primary_color_hex:
                color_dict["hex"] = self.primary_color_hex
            colors.append(color_dict)
        
        # Add secondary colors
        if self.secondary_colors:
            colors.extend(self.secondary_colors)
            
        return colors
    
    def update_wear_count(self) -> None:
        """Increment wear count and update last worn date"""
        self.wear_count += 1
        self.last_worn_date = sa.func.now()
    
    def to_dict(self) -> dict:
        """Convert wardrobe item to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "outfit_id": self.outfit_id,
            "item_type": self.item_type,
            "item_category": self.item_category,
            "brand": self.brand,
            "primary_color": self.primary_color,
            "primary_color_hex": self.primary_color_hex,
            "secondary_colors": self.secondary_colors,
            "style_category": self.style_category,
            "pattern": self.pattern,
            "material": self.material,
            "fit_style": self.fit_style,
            "suitable_occasions": self.suitable_occasions,
            "formality_level": self.formality_level,
            "season": self.season,
            "display_name": self.display_name,
            "is_favorite": self.is_favorite,
            "is_active": self.is_active,
            "user_notes": self.user_notes,
            "wear_count": self.wear_count,
            "last_worn_date": self.last_worn_date.isoformat() if self.last_worn_date else None,
            "color_palette": self.get_color_palette(),
            "matching_types": self.get_matching_types(),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }