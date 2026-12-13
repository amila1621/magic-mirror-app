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
from .brand import Brand
from .brand_api_key import BrandApiKey
from .brand_catalog_sync import BrandCatalogSync
from .brand_product import BrandProduct
from .brand_product_size import BrandProductSize
from .brand_product_fit import BrandProductFit
from .brand_size_chart import BrandSizeChart, BrandSizeChartRow
from .brand_session import BrandSession
from .brand_event import BrandEvent
from .brand_usage import BrandUsage
from .brand_user import BrandUser, BrandUserToken
from .brand_wardrobe_count import BrandWardrobeCount
from .platform_admin import PlatformAdmin, PlatformAdminToken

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
    "Brand",
    "BrandApiKey",
    "BrandCatalogSync",
    "BrandProduct",
    "BrandSession",
    "BrandEvent",
    "BrandUsage",
    "BrandUser",
    "BrandUserToken",
    "BrandWardrobeCount",
    "BrandProductFit",
    "BrandProductSize",
    "BrandSizeChart",
    "BrandSizeChartRow",
    "PlatformAdmin",
    "PlatformAdminToken",
    "outfit_tags",
    "combination_items",
]