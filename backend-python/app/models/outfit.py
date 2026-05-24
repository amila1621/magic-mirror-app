"""
Outfit model
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, JSON, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, List
import sqlalchemy as sa

from app.core.database import Base


class Outfit(Base):
    """Outfit model for storing outfit analysis results"""
    
    __tablename__ = "outfits"

    # Foreign Keys
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    
    # Image information (nullable for privacy - photos stored on user's device)
    image_path: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    uses_local_storage: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    local_photo_reference: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    privacy_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Analysis results (legacy - maintained for backward compatibility)
    insights: Mapped[dict] = mapped_column(JSON, nullable=False)
    suggestions: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    
    # Multi-AI Analysis Results
    quick_score_results: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)  # MMFashion results
    detailed_analysis_results: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)  # Claude results
    style_search_results: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)  # FashionCLIP results
    virtual_tryon_results: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)  # CatVTON results
    
    # AI Model Tracking
    models_used: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)  # List of AI models used
    primary_model: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # Primary model for this analysis
    
    # Processing Status per Feature
    processing_status: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)  # Status per AI feature
    
    # Metadata
    occasion: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    analysis_confidence: Mapped[Optional[float]] = mapped_column(sa.Float, nullable=True)
    
    # Overall confidence scores from different models
    confidence_scores: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    
    # AI processing status (legacy - maintained for backward compatibility)
    ai_processing_status: Mapped[str] = mapped_column(String(50), default="pending", nullable=False)  # pending, processing, completed, failed
    ai_processing_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Feature usage tracking
    total_processing_cost: Mapped[Optional[float]] = mapped_column(sa.Float, nullable=True, default=0.0)
    processing_time_ms: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    
    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="outfits")
    wardrobe_items: Mapped[List["WardrobeItem"]] = relationship("WardrobeItem", back_populates="outfit", cascade="all, delete-orphan")
    tags: Mapped[List["Tag"]] = relationship("Tag", secondary="outfit_tags", back_populates="outfits")
    feedback: Mapped[List["Feedback"]] = relationship("Feedback", back_populates="outfit", cascade="all, delete-orphan")
    
    def __repr__(self) -> str:
        return f"<Outfit(id={self.id}, user_id={self.user_id}, occasion='{self.occasion}')>"
    
    @property
    def image_url(self) -> str:
        """Get the full URL for the outfit image"""
        if not self.image_path:
            return ""
            
        # If the image_path already contains the full URL, return it
        if self.image_path.startswith('http'):
            return self.image_path
            
        # For local storage or relative paths, construct the URL
        # This would need to be adapted based on your storage configuration
        return f"/storage/{self.image_path}"
    
    @property
    def is_processed(self) -> bool:
        """Check if AI processing is completed"""
        return self.ai_processing_status == "completed"
    
    @property
    def has_failed(self) -> bool:
        """Check if AI processing failed"""
        return self.ai_processing_status == "failed"
    
    def get_primary_colors(self) -> List[dict]:
        """Extract primary colors from insights"""
        if not self.insights or 'colors' not in self.insights:
            return []
            
        colors = []
        color_data = self.insights['colors']
        
        # Add primary color
        if 'primary' in color_data:
            colors.append(color_data['primary'])
            
        # Add secondary colors
        if 'secondary' in color_data and isinstance(color_data['secondary'], list):
            colors.extend(color_data['secondary'])
            
        return colors
    
    def get_style_category(self) -> Optional[str]:
        """Extract style category from insights"""
        if not self.insights or 'style_personality' not in self.insights:
            return None
            
        return self.insights['style_personality'].get('style_category')
    
    def get_formality_level(self) -> Optional[str]:
        """Extract formality level from insights"""
        if not self.insights or 'occasion_appropriateness' not in self.insights:
            return None
            
        return self.insights['occasion_appropriateness'].get('formality_level')
    
    # Multi-AI result methods
    def get_results_by_feature(self, feature_type: str) -> Optional[dict]:
        """Get results for a specific AI feature"""
        feature_mapping = {
            "quick_score": self.quick_score_results,
            "detailed_analysis": self.detailed_analysis_results,
            "style_search": self.style_search_results,
            "virtual_tryon": self.virtual_tryon_results,
        }
        return feature_mapping.get(feature_type)
    
    def set_results_by_feature(self, feature_type: str, results: dict) -> None:
        """Set results for a specific AI feature"""
        if feature_type == "quick_score":
            self.quick_score_results = results
        elif feature_type == "detailed_analysis":
            self.detailed_analysis_results = results
        elif feature_type == "style_search":
            self.style_search_results = results
        elif feature_type == "virtual_tryon":
            self.virtual_tryon_results = results
    
    def get_processing_status(self, feature_type: str) -> Optional[str]:
        """Get processing status for a specific feature"""
        if not self.processing_status:
            return None
        return self.processing_status.get(feature_type)
    
    def set_processing_status(self, feature_type: str, status: str) -> None:
        """Set processing status for a specific feature"""
        if not self.processing_status:
            self.processing_status = {}
        self.processing_status[feature_type] = status
    
    def get_confidence_score(self, model_name: str) -> Optional[float]:
        """Get confidence score for a specific model"""
        if not self.confidence_scores:
            return None
        return self.confidence_scores.get(model_name)
    
    def set_confidence_score(self, model_name: str, score: float) -> None:
        """Set confidence score for a specific model"""
        if not self.confidence_scores:
            self.confidence_scores = {}
        self.confidence_scores[model_name] = score
    
    def add_model_used(self, model_name: str) -> None:
        """Add a model to the list of models used"""
        if not self.models_used:
            self.models_used = []
        if model_name not in self.models_used:
            self.models_used.append(model_name)
    
    @property
    def has_multi_ai_results(self) -> bool:
        """Check if outfit has any multi-AI results"""
        return any([
            self.quick_score_results,
            self.detailed_analysis_results, 
            self.style_search_results,
            self.virtual_tryon_results
        ])
    
    @property
    def completed_features(self) -> List[str]:
        """Get list of completed AI features"""
        completed = []
        if self.quick_score_results:
            completed.append("quick_score")
        if self.detailed_analysis_results:
            completed.append("detailed_analysis")
        if self.style_search_results:
            completed.append("style_search")
        if self.virtual_tryon_results:
            completed.append("virtual_tryon")
        return completed
    
    @property
    def overall_confidence(self) -> Optional[float]:
        """Calculate overall confidence from all models"""
        if not self.confidence_scores:
            return self.analysis_confidence
        
        scores = list(self.confidence_scores.values())
        if not scores:
            return self.analysis_confidence
        
        # Return weighted average, giving more weight to detailed analysis
        weights = {
            "claude_anthropic": 0.7,
            "fashionclip": 0.2,
            "catvton": 0.1
        }
        
        weighted_sum = 0.0
        total_weight = 0.0
        
        for model, score in self.confidence_scores.items():
            weight = weights.get(model, 0.25)  # Default weight
            weighted_sum += score * weight
            total_weight += weight
        
        return weighted_sum / total_weight if total_weight > 0 else None
    
    def to_dict(self) -> dict:
        """Convert outfit to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "image_url": self.image_url,
            "insights": self.insights,
            "suggestions": self.suggestions,
            
            # Multi-AI Results
            "quick_score_results": self.quick_score_results,
            "detailed_analysis_results": self.detailed_analysis_results,
            "style_search_results": self.style_search_results,
            "virtual_tryon_results": self.virtual_tryon_results,
            
            # AI Model Information
            "models_used": self.models_used,
            "primary_model": self.primary_model,
            "processing_status": self.processing_status,
            "confidence_scores": self.confidence_scores,
            
            # Metadata
            "occasion": self.occasion,
            "is_favorite": self.is_favorite,
            "analysis_confidence": self.analysis_confidence,
            "overall_confidence": self.overall_confidence,
            
            # Processing Information
            "ai_processing_status": self.ai_processing_status,
            "is_processed": self.is_processed,
            "has_multi_ai_results": self.has_multi_ai_results,
            "completed_features": self.completed_features,
            "total_processing_cost": self.total_processing_cost,
            "processing_time_ms": self.processing_time_ms,
            
            # Legacy fields for backward compatibility
            "primary_colors": self.get_primary_colors(),
            "style_category": self.get_style_category(),
            "formality_level": self.get_formality_level(),
            
            # Timestamps
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


# Association table for outfit tags (many-to-many relationship)
outfit_tags = sa.Table(
    "outfit_tags",
    Base.metadata,
    sa.Column("outfit_id", ForeignKey("outfits.id"), primary_key=True),
    sa.Column("tag_id", ForeignKey("tags.id"), primary_key=True),
)