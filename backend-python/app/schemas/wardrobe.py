"""
Wardrobe item schemas
"""

from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List, Dict, Any
from datetime import datetime


class WardrobeItemResponse(BaseModel):
    """Schema for wardrobe item response"""
    id: int
    user_id: int
    outfit_id: Optional[int]
    item_type: str
    item_category: str
    primary_color: str
    primary_color_hex: Optional[str]
    pattern: str
    material: Optional[str]
    formality_level: str
    fit_style: str
    season: Optional[str]
    user_notes: Optional[str]
    ai_attributes: Optional[Dict[str, Any]]
    is_favorite: bool = False
    wear_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "user_id": 1,
                "outfit_id": 1,
                "item_type": "shirt",
                "item_category": "tops",
                "primary_color": "navy",
                "primary_color_hex": "#1a237e",
                "pattern": "solid",
                "material": "cotton",
                "formality_level": "casual",
                "fit_style": "regular",
                "season": "all-season",
                "user_notes": "Comfortable work shirt",
                "ai_attributes": {"confidence": 0.9},
                "created_at": "2025-01-03T21:30:00Z",
                "updated_at": "2025-01-03T21:30:00Z"
            }
        }
    )


class WardrobeItemUpdate(BaseModel):
    """Schema for updating wardrobe item"""
    user_notes: Optional[str] = Field(None, max_length=1000, description="User notes about the item")
    season: Optional[str] = Field(None, max_length=50, description="Seasonal usage")
    
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "user_notes": "Perfect for summer office wear",
                "season": "summer"
            }
        }
    )


class WardrobeItemListResponse(BaseModel):
    """Schema for wardrobe item list response"""
    items: List[WardrobeItemResponse]
    total: int
    page: int
    per_page: int
    has_next: bool


class WardrobeStatsResponse(BaseModel):
    """Schema for wardrobe statistics response"""
    total_items: int = Field(..., description="Total number of wardrobe items")
    items_by_category: Dict[str, int] = Field(..., description="Count of items by category")
    items_by_color: Dict[str, int] = Field(..., description="Count of items by color")
    items_by_formality: Dict[str, int] = Field(..., description="Count of items by formality level")
    most_common_type: str = Field(..., description="Most common item type")
    least_common_category: str = Field(..., description="Least common category")
    color_diversity_score: float = Field(..., ge=0.0, le=1.0, description="Color diversity score (0-1)")
    # Smart wardrobe fields
    outfit_combinations: int = Field(default=0, description="Possible outfit combinations (tops × bottoms × footwear)")
    color_palette: List[Dict[str, str]] = Field(default=[], description="Unique color swatches [{hex, name}]")
    never_worn_count: int = Field(default=0, description="Items with wear_count = 0")
    forgotten_count: int = Field(default=0, description="Items worn before but not in 30+ days")
    season_breakdown: Dict[str, int] = Field(default={}, description="Count of items by season")
    wardrobe_health_score: int = Field(default=0, ge=0, le=100, description="Composite wardrobe health score 0-100")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "total_items": 25,
                "items_by_category": {
                    "tops": 10,
                    "bottoms": 8,
                    "outerwear": 4,
                    "dresses": 3
                },
                "items_by_color": {
                    "navy": 6,
                    "black": 5,
                    "white": 4,
                    "gray": 3
                },
                "items_by_formality": {
                    "casual": 15,
                    "smart-casual": 8,
                    "formal": 2
                },
                "most_common_type": "shirt",
                "least_common_category": "dresses",
                "color_diversity_score": 0.72
            }
        }
    )


class WardrobeFilterRequest(BaseModel):
    """Schema for advanced wardrobe filtering"""
    categories: Optional[List[str]] = Field(None, description="Filter by categories")
    colors: Optional[List[str]] = Field(None, description="Filter by colors")
    formality_levels: Optional[List[str]] = Field(None, description="Filter by formality levels")
    patterns: Optional[List[str]] = Field(None, description="Filter by patterns")
    materials: Optional[List[str]] = Field(None, description="Filter by materials")
    seasons: Optional[List[str]] = Field(None, description="Filter by seasons")
    sort_by: str = Field(default="date_added", description="Sort criteria")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "categories": ["tops", "bottoms"],
                "colors": ["navy", "black"],
                "formality_levels": ["casual", "smart-casual"],
                "patterns": ["solid", "striped"],
                "materials": ["cotton", "wool"],
                "seasons": ["summer", "all-season"],
                "sort_by": "date_added"
            }
        }
    )


class WardrobeColorPalette(BaseModel):
    """Schema for color palette item"""
    name: str = Field(..., description="Color name")
    hex: Optional[str] = Field(None, description="Hex color code")
    count: int = Field(..., description="Number of items in this color")
    percentage: float = Field(..., description="Percentage of wardrobe")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "name": "navy",
                "hex": "#1a237e",
                "count": 6,
                "percentage": 24.0
            }
        }
    )