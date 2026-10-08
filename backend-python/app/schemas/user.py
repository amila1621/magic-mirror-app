"""
User management schemas
"""

from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Annotated, Optional, List, Dict, Any
from datetime import datetime, date


class UserCreate(BaseModel):
    """Schema for creating a user (internal use)"""
    name: str = Field(..., min_length=2, max_length=255)
    email: EmailStr
    password: str = Field(..., min_length=8)
    phone_number: Optional[str] = Field(None, max_length=20)
    preferred_language: str = Field(default="en")
    preferred_currency: str = Field(default="USD")
    provider: Optional[str] = Field(None)
    google_id: Optional[str] = Field(None)
    apple_id: Optional[str] = Field(None)


class UserUpdate(BaseModel):
    """Schema for updating user profile"""
    name: Optional[str] = Field(None, min_length=2, max_length=255, description="Full name")
    phone_number: Optional[str] = Field(None, max_length=20, description="Phone number")
    date_of_birth: Optional[date] = Field(None, description="Date of birth")
    gender: Optional[str] = Field(None, max_length=50, description="Gender")
    country: Optional[str] = Field(None, max_length=100, description="Country")
    city: Optional[str] = Field(None, max_length=100, description="City")
    timezone: Optional[str] = Field(None, max_length=50, description="Timezone")
    preferred_language: Optional[str] = Field(None, max_length=10, description="Preferred language")
    preferred_currency: Optional[str] = Field(None, max_length=10, description="Preferred currency")
    privacy_settings: Optional[Dict[str, Any]] = Field(None, description="Privacy settings")
    push_notifications_enabled: Optional[bool] = Field(
        None, description="User's push notification preference (independent of the device token)"
    )

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "name": "John Doe",
                "phone_number": "+1234567890",
                "date_of_birth": "1990-01-01",
                "gender": "male",
                "country": "United States",
                "city": "New York",
                "timezone": "America/New_York",
                "preferred_language": "en",
                "preferred_currency": "USD",
                "privacy_settings": {
                    "public_profile": False,
                    "data_sharing": True
                }
            }
        }
    )


class UserProfile(BaseModel):
    """Schema for user profile response"""
    id: int
    name: str
    email: EmailStr
    phone_number: Optional[str]
    date_of_birth: Optional[date]
    gender: Optional[str]
    country: Optional[str]
    city: Optional[str]
    timezone: Optional[str]
    preferred_language: str
    preferred_currency: str
    is_verified: bool
    is_premium: bool
    is_active: bool
    push_notifications_enabled: bool = False
    provider: Optional[str]
    privacy_settings: Optional[Dict[str, Any]]
    subscription_tier: str = "free"
    subscription_status: str = "none"
    current_streak: int = 0
    longest_streak: int = 0
    total_analyses_count: int = 0
    created_at: datetime

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "name": "John Doe",
                "email": "john@example.com",
                "phone_number": "+1234567890",
                "date_of_birth": "1990-01-01",
                "gender": "male",
                "country": "United States",
                "city": "New York",
                "timezone": "America/New_York",
                "preferred_language": "en",
                "preferred_currency": "USD",
                "is_verified": True,
                "is_premium": False,
                "is_active": True,
                "push_notifications_enabled": True,
                "provider": "email",
                "privacy_settings": {
                    "public_profile": False,
                    "data_sharing": True
                },
                "subscription_tier": "free",
                "subscription_status": "none",
                "created_at": "2025-01-03T21:30:00Z"
            }
        }
    )


_BoundedStr = Annotated[str, Field(max_length=200)]


class StylePreferenceCreate(BaseModel):
    """Schema for creating style preferences"""
    preferred_styles: Optional[List[_BoundedStr]] = Field(None, description="Preferred fashion styles")
    favorite_colors: Optional[List[_BoundedStr]] = Field(None, description="Favorite colors")
    least_favorite_colors: Optional[List[_BoundedStr]] = Field(None, description="Least favorite colors")
    body_type: Optional[str] = Field(None, max_length=50, description="Body type")
    preferred_fit: Optional[str] = Field(None, max_length=50, description="Preferred clothing fit")
    clothing_size: Optional[str] = Field(None, max_length=20, description="Clothing size")
    lifestyle: Optional[str] = Field(None, max_length=100, description="Lifestyle")
    common_occasions: Optional[List[_BoundedStr]] = Field(None, description="Common occasions for outfits")
    budget_range: Optional[str] = Field(None, max_length=50, description="Budget range")
    pattern_preferences: Optional[List[_BoundedStr]] = Field(None, description="Pattern preferences")
    material_preferences: Optional[List[_BoundedStr]] = Field(None, description="Material preferences")
    brand_preferences: Optional[List[_BoundedStr]] = Field(None, description="Brand preferences")
    style_goals: Optional[List[_BoundedStr]] = Field(None, description="Style goals")
    style_inspirations: Optional[List[_BoundedStr]] = Field(None, description="Style inspirations")
    fashion_priorities: Optional[List[_BoundedStr]] = Field(None, description="Fashion priorities")
    shopping_frequency: Optional[str] = Field(None, max_length=50, description="Shopping frequency")
    wardrobe_size: Optional[str] = Field(None, max_length=50, description="Wardrobe size")
    sustainability_preference: Optional[str] = Field(None, max_length=50, description="Sustainability preference")
    style_notes: Optional[str] = Field(None, max_length=2000, description="Personal style notes")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "preferred_styles": ["casual", "minimalist", "modern"],
                "favorite_colors": ["black", "white", "navy", "beige"],
                "least_favorite_colors": ["neon green", "hot pink"],
                "body_type": "athletic",
                "preferred_fit": "regular",
                "clothing_size": "M",
                "lifestyle": "professional",
                "common_occasions": ["work", "casual", "date night"],
                "budget_range": "mid-range",
                "pattern_preferences": ["solid", "stripes"],
                "material_preferences": ["cotton", "wool", "linen"],
                "style_goals": ["look professional", "feel confident"],
                "fashion_priorities": ["comfort", "versatility", "quality"],
                "shopping_frequency": "monthly",
                "wardrobe_size": "moderate",
                "sustainability_preference": "conscious",
                "style_notes": "I prefer classic pieces that can be mixed and matched"
            }
        }
    )


class StylePreferenceUpdate(StylePreferenceCreate):
    """Schema for updating style preferences (same as create)"""
    pass


class StylePreferenceResponse(BaseModel):
    """Schema for style preference response"""
    id: int
    user_id: int
    preferred_styles: Optional[List[str]]
    favorite_colors: Optional[List[str]]
    least_favorite_colors: Optional[List[str]]
    body_type: Optional[str]
    preferred_fit: Optional[str]
    clothing_size: Optional[str]
    lifestyle: Optional[str]
    common_occasions: Optional[List[str]]
    budget_range: Optional[str]
    pattern_preferences: Optional[List[str]]
    material_preferences: Optional[List[str]]
    brand_preferences: Optional[List[str]]
    style_goals: Optional[List[str]]
    style_inspirations: Optional[List[str]]
    fashion_priorities: Optional[List[str]]
    shopping_frequency: Optional[str]
    wardrobe_size: Optional[str]
    sustainability_preference: Optional[str]
    style_notes: Optional[str]
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "user_id": 1,
                "preferred_styles": ["casual", "minimalist"],
                "favorite_colors": ["black", "white", "navy"],
                "least_favorite_colors": ["neon green"],
                "body_type": "athletic",
                "preferred_fit": "regular",
                "clothing_size": "M",
                "lifestyle": "professional",
                "common_occasions": ["work", "casual"],
                "budget_range": "mid-range",
                "pattern_preferences": ["solid", "stripes"],
                "material_preferences": ["cotton", "wool"],
                "style_goals": ["look professional"],
                "fashion_priorities": ["comfort", "versatility"],
                "shopping_frequency": "monthly",
                "wardrobe_size": "moderate",
                "sustainability_preference": "conscious",
                "style_notes": "Classic pieces preferred",
                "created_at": "2025-01-03T21:30:00Z",
                "updated_at": "2025-01-03T21:30:00Z"
            }
        }
    )