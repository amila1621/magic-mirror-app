"""
Outfit analysis schemas
"""

from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional, List, Dict, Any, Union
from datetime import datetime


class OutfitAnalysisRequest(BaseModel):
    """Schema for outfit analysis request"""
    occasion: Optional[str] = Field(None, max_length=100, description="Target occasion for the outfit")
    use_preferences: bool = Field(True, description="Whether to use user style preferences")
    
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "occasion": "work",
                "use_preferences": True
            }
        }
    )


class ColorInfo(BaseModel):
    """Color information with name and hex code"""
    name: str = Field(..., description="Color name")
    hex: str = Field(..., pattern=r"^#[0-9A-Fa-f]{6}$", description="Hex color code")


class StyleAssessment(BaseModel):
    """Style assessment details"""
    primary_style: str = Field(..., description="Primary style category")
    style_confidence: float = Field(..., ge=0.0, le=1.0, description="Confidence in style assessment")
    style_notes: str = Field(..., description="Notes about the style")


class ColorAnalysis(BaseModel):
    """Color analysis results"""
    primary_color: ColorInfo = Field(..., description="Primary color in the outfit")
    accent_colors: List[ColorInfo] = Field(default=[], description="Accent colors")
    color_harmony: float = Field(..., ge=0.0, le=1.0, description="Color harmony score")
    color_notes: str = Field(..., description="Notes about color choices")


class FitAnalysis(BaseModel):
    """Fit and silhouette analysis"""
    fit_rating: float = Field(..., ge=0.0, le=1.0, description="Overall fit rating")
    silhouette: str = Field(..., description="Silhouette description")
    fit_notes: str = Field(..., description="Notes about fit and proportions")


class OccasionAnalysis(BaseModel):
    """Occasion appropriateness analysis"""
    formality_level: str = Field(..., description="Formality level (casual, smart-casual, business, formal)")
    suitable_occasions: List[str] = Field(..., description="List of suitable occasions")
    season: str = Field(..., description="Seasonal suitability")
    appropriateness_rating: float = Field(..., ge=0.0, le=1.0, description="Appropriateness score")


class OutfitInsights(BaseModel):
    """Comprehensive outfit insights"""
    style_assessment: StyleAssessment
    color_analysis: ColorAnalysis
    fit_analysis: FitAnalysis
    occasion_analysis: OccasionAnalysis


class WardrobeItemData(BaseModel):
    """Individual wardrobe item from analysis"""
    type: str = Field(..., description="Item type (shirt, pants, dress, etc.)")
    category: str = Field(..., description="Item category (tops, bottoms, outerwear, etc.)")
    color: str = Field(..., description="Primary color")
    color_hex: Optional[str] = Field(None, description="Hex color code")
    pattern: str = Field(default="solid", description="Pattern type")
    material_estimate: Optional[str] = Field(None, description="Estimated material")
    formality: str = Field(default="casual", description="Formality level")
    fit_style: str = Field(default="regular", description="Fit style")
    confidence: float = Field(default=0.8, ge=0.0, le=1.0, description="AI confidence score")


class OutfitSuggestion(BaseModel):
    """Styling suggestion"""
    category: str = Field(..., description="Suggestion category")
    priority: str = Field(..., description="Priority level (low, medium, high)")
    suggestion: str = Field(..., description="Specific suggestion text")


class OutfitAnalysisResponse(BaseModel):
    """Complete outfit analysis response"""
    success: bool = Field(..., description="Analysis success status")
    outfit_detected: bool = Field(..., description="Whether an outfit was detected")
    overall_rating: float = Field(..., ge=0.0, le=1.0, description="Overall outfit rating")
    confidence_score: float = Field(..., ge=0.0, le=1.0, description="AI confidence in analysis")
    insights: OutfitInsights = Field(..., description="Detailed analysis insights")
    wardrobe_items: List[WardrobeItemData] = Field(..., description="Individual garments identified")
    suggestions: List[OutfitSuggestion] = Field(..., description="Styling suggestions")
    processing_info: Optional[Dict[str, Any]] = Field(None, description="Image processing details")
    outfit_id: Optional[int] = Field(None, description="ID of the created outfit record")
    
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "success": True,
                "outfit_detected": True,
                "overall_rating": 0.85,
                "confidence_score": 0.9,
                "insights": {
                    "style_assessment": {
                        "primary_style": "modern casual",
                        "style_confidence": 0.9,
                        "style_notes": "Well-coordinated casual outfit with modern touches"
                    },
                    "color_analysis": {
                        "primary_color": {"name": "navy", "hex": "#1a237e"},
                        "accent_colors": [{"name": "white", "hex": "#ffffff"}],
                        "color_harmony": 0.9,
                        "color_notes": "Classic navy and white combination"
                    },
                    "fit_analysis": {
                        "fit_rating": 0.8,
                        "silhouette": "balanced",
                        "fit_notes": "Well-fitting pieces that complement body proportions"
                    },
                    "occasion_analysis": {
                        "formality_level": "smart-casual",
                        "suitable_occasions": ["work", "casual dining", "social events"],
                        "season": "all-season",
                        "appropriateness_rating": 0.9
                    }
                },
                "wardrobe_items": [
                    {
                        "type": "shirt", 
                        "category": "tops",
                        "color": "navy",
                        "color_hex": "#1a237e",
                        "pattern": "solid",
                        "material_estimate": "cotton",
                        "formality": "smart-casual",
                        "fit_style": "regular",
                        "confidence": 0.9
                    }
                ],
                "suggestions": [
                    {
                        "category": "accessories",
                        "priority": "medium", 
                        "suggestion": "Add a watch or bracelet for a polished finish"
                    }
                ]
            }
        }
    )


class OutfitCreate(BaseModel):
    """Schema for creating an outfit record"""
    occasion: Optional[str] = Field(None, max_length=100)
    is_favorite: bool = Field(default=False)
    user_notes: Optional[str] = Field(None, max_length=1000)


class OutfitUpdate(BaseModel):
    """Schema for updating an outfit"""
    occasion: Optional[str] = Field(None, max_length=100)
    is_favorite: Optional[bool] = Field(None)
    user_notes: Optional[str] = Field(None, max_length=1000)


class OutfitResponse(BaseModel):
    """Schema for outfit response"""
    id: int
    user_id: int
    image_url: str
    local_photo_reference: Optional[str] = None
    occasion: Optional[str]
    is_favorite: bool
    analysis_confidence: Optional[float]
    ai_processing_status: str
    insights: Optional[Dict[str, Any]]
    suggestions: Optional[Union[List[Dict[str, Any]], Dict[str, Any]]]
    created_at: datetime
    updated_at: datetime

    @field_validator('suggestions', mode='before')
    @classmethod
    def validate_suggestions(cls, v):
        """Convert suggestions list to dict if needed"""
        if isinstance(v, list):
            # Convert list of suggestions to a dict format
            return {"items": v}
        return v

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "user_id": 1,
                "image_url": "/static/uploads/abc123.jpg",
                "occasion": "work",
                "is_favorite": False,
                "analysis_confidence": 0.85,
                "ai_processing_status": "completed",
                "insights": {"style_assessment": "modern casual"},
                "suggestions": [{"category": "accessories", "suggestion": "Add a watch"}],
                "created_at": "2025-01-03T21:30:00Z",
                "updated_at": "2025-01-03T21:30:00Z"
            }
        }
    )


class OutfitListResponse(BaseModel):
    """Schema for outfit list response"""
    outfits: List[OutfitResponse]
    total: int
    page: int
    per_page: int
    has_next: bool


class ImageUploadResponse(BaseModel):
    """Response for image upload"""
    success: bool
    file_id: str
    filename: str
    file_size: int
    image_url: str
    message: Optional[str] = None