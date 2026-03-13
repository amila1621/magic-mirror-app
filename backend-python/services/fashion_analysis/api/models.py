"""
API models and schemas for the fashion analysis service
"""
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field, validator
from enum import Enum

class AnalysisOptions(BaseModel):
    """Options for outfit analysis"""
    include_colors: bool = Field(default=True, description="Include color harmony analysis")
    include_patterns: bool = Field(default=True, description="Include pattern analysis")
    include_style: bool = Field(default=True, description="Include style analysis")
    include_fit: bool = Field(default=True, description="Include fit analysis")
    quick_mode: bool = Field(default=False, description="Use quick analysis mode")
    
class DetectedItem(BaseModel):
    """Detected clothing item"""
    category: str = Field(..., description="Clothing category")
    type: str = Field(..., description="Specific clothing type")
    color: Optional[str] = Field(None, description="Dominant color")
    confidence: float = Field(..., ge=0, le=1, description="Detection confidence")
    bbox: Optional[List[float]] = Field(None, description="Bounding box coordinates")

class ScoreDetail(BaseModel):
    """Detailed score with analysis"""
    value: float = Field(..., ge=0, le=10, description="Score value (0-10)")
    confidence: Optional[float] = Field(None, ge=0, le=1, description="Confidence in score")
    analysis: Optional[str] = Field(None, description="Human-readable analysis")

class OutfitScores(BaseModel):
    """Outfit scoring results"""
    overall: ScoreDetail
    color_harmony: ScoreDetail
    style_cohesion: ScoreDetail
    fit_proportion: ScoreDetail

class ColorInfo(BaseModel):
    """Color information"""
    rgb: List[int] = Field(..., description="RGB values")
    hex: str = Field(..., description="Hex color code")
    color_name: str = Field(..., description="Color name")
    percentage: float = Field(..., description="Percentage in image")

class StyleInfo(BaseModel):
    """Style classification information"""
    primary_style: str = Field(..., description="Primary style category")
    confidence: float = Field(..., ge=0, le=1, description="Classification confidence")
    compatible_styles: List[str] = Field(default=[], description="Compatible style categories")

class QuickScoreResponse(BaseModel):
    """Response model for quick scoring endpoint"""
    scores: OutfitScores
    detected_items: List[DetectedItem]
    processing_time_ms: float = Field(..., description="Processing time in milliseconds")
    model_used: str = Field(..., description="Model version used")
    
class DetailedAnalysisResponse(BaseModel):
    """Response model for detailed analysis endpoint"""
    scores: OutfitScores
    detected_items: List[DetectedItem]
    color_analysis: Optional[Dict[str, Any]] = None
    style_analysis: Optional[Dict[str, Any]] = None
    recommendations: Optional[List[Dict[str, Any]]] = None
    insights: Optional[Dict[str, Any]] = None
    processing_time_ms: float = Field(..., description="Processing time in milliseconds")
    model_used: str = Field(..., description="Model version used")

class HealthStatus(str, Enum):
    """Health status enumeration"""
    HEALTHY = "healthy"
    DEGRADED = "degraded"
    UNHEALTHY = "unhealthy"

class ComponentHealth(BaseModel):
    """Individual component health"""
    status: HealthStatus
    message: Optional[str] = None
    last_check: Optional[str] = None
    
class HealthResponse(BaseModel):
    """Health check response"""
    status: HealthStatus
    timestamp: str
    version: str
    components: Dict[str, ComponentHealth]
    system_info: Optional[Dict[str, Any]] = None

class PerformanceMetrics(BaseModel):
    """Performance metrics"""
    total_requests: int
    successful_requests: int
    failed_requests: int
    avg_processing_time_ms: float
    success_rate: float
    uptime_minutes: float

class MetricsResponse(BaseModel):
    """Metrics endpoint response"""
    performance: PerformanceMetrics
    cache_stats: Dict[str, Any]
    system_metrics: Dict[str, Any]
    alerts: List[Dict[str, Any]]

class ErrorResponse(BaseModel):
    """Error response model"""
    error: str = Field(..., description="Error type")
    message: str = Field(..., description="Error message")
    details: Optional[Dict[str, Any]] = Field(None, description="Additional error details")
    timestamp: str = Field(..., description="Error timestamp")

# Request models
class AnalysisRequest(BaseModel):
    """Base analysis request"""
    options: Optional[AnalysisOptions] = Field(default_factory=AnalysisOptions)
    
    @validator('options', pre=True)
    def set_default_options(cls, v):
        if v is None:
            return AnalysisOptions()
        return v

class BatchAnalysisRequest(BaseModel):
    """Batch analysis request"""
    analysis_types: List[str] = Field(..., description="Types of analysis to perform")
    options: Optional[AnalysisOptions] = Field(default_factory=AnalysisOptions)
    
    @validator('analysis_types')
    def validate_analysis_types(cls, v):
        valid_types = ["quick_score", "color_analysis", "style_analysis", "fit_analysis"]
        for analysis_type in v:
            if analysis_type not in valid_types:
                raise ValueError(f"Invalid analysis type: {analysis_type}")
        return v

class BatchAnalysisResponse(BaseModel):
    """Batch analysis response"""
    results: Dict[str, Any] = Field(..., description="Results for each analysis type")
    processing_time_ms: float = Field(..., description="Total processing time")
    model_used: str = Field(..., description="Model version used")

# Model capability information
class ModelCapability(BaseModel):
    """Model capability description"""
    name: str
    description: str
    accuracy: Optional[float] = None
    processing_time_ms: Optional[float] = None

class ModelInfo(BaseModel):
    """Model information"""
    name: str
    version: str
    capabilities: List[ModelCapability]
    supported_formats: List[str]
    max_image_size: int
    device: str

class CapabilitiesResponse(BaseModel):
    """Model capabilities response"""
    models: List[ModelInfo]
    service_info: Dict[str, Any]
    
# Configuration models
class ServiceConfig(BaseModel):
    """Service configuration"""
    max_image_size: int
    supported_formats: List[str]
    cache_enabled: bool
    performance_monitoring: bool
    rate_limits: Dict[str, int]