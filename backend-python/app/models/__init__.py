"""
Database models for Fashion Insight App
"""

from .user import User
from .outfit import Outfit, outfit_tags
from .wardrobe_item import WardrobeItem
from .outfit_combination import OutfitCombination, combination_items
from .style_preference import StylePreference
from .tag import Tag
from .feedback import Feedback

# Import Base for migrations
from app.core.database import Base

__all__ = [
    "Base",
    "User", 
    "Outfit",
    "WardrobeItem", 
    "OutfitCombination",
    "StylePreference",
    "Tag",
    "Feedback",
    "outfit_tags",
    "combination_items",
]