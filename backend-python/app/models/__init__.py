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
from .feature_quota import FeatureQuota, FeatureType, QuotaPeriod
from .feature_usage import FeatureUsage, UsageStatus, AIModel
from .style_profile import StyleProfile
from .contact_message import ContactMessage
from .fashion_tip import FashionTip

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
    "FeatureQuota",
    "FeatureUsage",
    "FeatureType",
    "QuotaPeriod",
    "UsageStatus",
    "AIModel",
    "StyleProfile",
    "ContactMessage",
    "FashionTip",
    "outfit_tags",
    "combination_items",
]