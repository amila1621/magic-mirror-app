"""
Feature Usage model for tracking AI feature usage, costs, and performance metrics
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, JSON, Text, Float, Enum as SQLAEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, Dict, Any, List
import sqlalchemy as sa
from enum import Enum

from app.core.database import Base
from app.models.feature_quota import FeatureType


class UsageStatus(str, Enum):
    """Status of feature usage"""
    PENDING = "pending"
    PROCESSING = "processing" 
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class AIModel(str, Enum):
    """AI models available in the system"""
    CLAUDE_ANTHROPIC = "claude_anthropic"
    FASHIONCLIP = "fashionclip"
    CATVTON = "catvton"  # Legacy placeholder — kept for DB backward compat only, no longer routed
    FASHN = "fashn"
    FALLBACK = "fallback"
    MMFASHION = "mmfashion"  # Legacy — kept for DB backward compat only, no longer routed


class FeatureUsage(Base):
    """Model for tracking detailed usage of AI features"""
    
    __tablename__ = "feature_usage"

    # Foreign Keys
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    quota_id: Mapped[int] = mapped_column(ForeignKey("feature_quotas.id"), nullable=False, index=True)
    outfit_id: Mapped[Optional[int]] = mapped_column(ForeignKey("outfits.id"), nullable=True, index=True)
    
    # Usage Details
    feature_type: Mapped[FeatureType] = mapped_column(
        SQLAEnum(FeatureType), 
        nullable=False,
        index=True
    )
    ai_model_used: Mapped[AIModel] = mapped_column(
        SQLAEnum(AIModel), 
        nullable=False,
        index=True
    )
    status: Mapped[UsageStatus] = mapped_column(
        SQLAEnum(UsageStatus), 
        nullable=False, 
        default=UsageStatus.PENDING,
        index=True
    )
    
    # Request Information
    request_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, unique=True, index=True)
    session_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    
    # Input/Output Data
    input_data: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    output_data: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    
    # Performance Metrics
    processing_time_ms: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    model_confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    quality_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)  # 0-1 score
    
    # Cost Tracking
    cost: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=0.0)
    cost_currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    tokens_used: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    
    # Error Handling
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    error_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    
    # Timing Information
    started_at: Mapped[Optional[sa.DateTime]] = mapped_column(
        sa.DateTime(timezone=True), 
        nullable=True
    )
    completed_at: Mapped[Optional[sa.DateTime]] = mapped_column(
        sa.DateTime(timezone=True), 
        nullable=True
    )
    
    # Metadata
    user_agent: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(45), nullable=True)  # IPv6 compatible
    device_info: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    
    # Load Balancing and Routing
    model_endpoint: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    server_instance: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    routing_strategy: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    
    # Feature-specific metadata  
    feature_metadata: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    
    # Relationships
    user: Mapped["User"] = relationship("User")
    quota: Mapped["FeatureQuota"] = relationship("FeatureQuota", back_populates="usage_logs")
    outfit: Mapped[Optional["Outfit"]] = relationship("Outfit")
    
    # Indexes for performance
    __table_args__ = (
        sa.Index('idx_feature_usage_user_feature', 'user_id', 'feature_type'),
        sa.Index('idx_feature_usage_status_created', 'status', 'created_at'),
        sa.Index('idx_feature_usage_model_time', 'ai_model_used', 'processing_time_ms'),
        sa.Index('idx_feature_usage_cost_date', 'cost', 'created_at'),
        sa.Index('idx_feature_usage_session', 'session_id', 'created_at'),
    )
    
    def __repr__(self) -> str:
        return f"<FeatureUsage(id={self.id}, user_id={self.user_id}, feature='{self.feature_type}', model='{self.ai_model_used}', status='{self.status}')>"
    
    @property
    def is_completed(self) -> bool:
        """Check if usage is completed successfully"""
        return self.status == UsageStatus.COMPLETED
    
    @property
    def is_failed(self) -> bool:
        """Check if usage failed"""
        return self.status == UsageStatus.FAILED
    
    @property
    def is_processing(self) -> bool:
        """Check if usage is currently being processed"""
        return self.status in [UsageStatus.PENDING, UsageStatus.PROCESSING]
    
    @property
    def processing_time_seconds(self) -> Optional[float]:
        """Get processing time in seconds"""
        if self.processing_time_ms is None:
            return None
        return self.processing_time_ms / 1000.0
    
    @property
    def duration(self) -> Optional[float]:
        """Calculate total duration in seconds from start to completion"""
        if not self.started_at or not self.completed_at:
            return None
        return (self.completed_at - self.started_at).total_seconds()
    
    def mark_started(self) -> None:
        """Mark usage as started"""
        self.status = UsageStatus.PROCESSING
        self.started_at = sa.func.now()
    
    def mark_completed(
        self, 
        output_data: Optional[Dict[str, Any]] = None,
        processing_time_ms: Optional[int] = None,
        model_confidence: Optional[float] = None,
        quality_score: Optional[float] = None
    ) -> None:
        """Mark usage as completed with results"""
        self.status = UsageStatus.COMPLETED
        self.completed_at = sa.func.now()
        if output_data:
            self.output_data = output_data
        if processing_time_ms:
            self.processing_time_ms = processing_time_ms
        if model_confidence:
            self.model_confidence = model_confidence
        if quality_score:
            self.quality_score = quality_score
    
    def mark_failed(
        self, 
        error_message: str,
        error_code: Optional[str] = None
    ) -> None:
        """Mark usage as failed with error details"""
        self.status = UsageStatus.FAILED
        self.completed_at = sa.func.now()
        self.error_message = error_message
        self.error_code = error_code
    
    def increment_retry(self) -> None:
        """Increment retry count"""
        self.retry_count += 1
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert usage to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "quota_id": self.quota_id,
            "outfit_id": self.outfit_id,
            "feature_type": self.feature_type.value,
            "ai_model_used": self.ai_model_used.value,
            "status": self.status.value,
            "request_id": self.request_id,
            "session_id": self.session_id,
            "processing_time_ms": self.processing_time_ms,
            "processing_time_seconds": self.processing_time_seconds,
            "duration": self.duration,
            "model_confidence": self.model_confidence,
            "quality_score": self.quality_score,
            "cost": self.cost,
            "cost_currency": self.cost_currency,
            "tokens_used": self.tokens_used,
            "error_message": self.error_message,
            "error_code": self.error_code,
            "retry_count": self.retry_count,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "model_endpoint": self.model_endpoint,
            "server_instance": self.server_instance,
            "routing_strategy": self.routing_strategy,
            "is_completed": self.is_completed,
            "is_failed": self.is_failed,
            "is_processing": self.is_processing,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
    
    def to_analytics_dict(self) -> Dict[str, Any]:
        """Convert to dictionary for analytics (excluding sensitive data)"""
        return {
            "id": self.id,
            "feature_type": self.feature_type.value,
            "ai_model_used": self.ai_model_used.value,
            "status": self.status.value,
            "processing_time_ms": self.processing_time_ms,
            "model_confidence": self.model_confidence,
            "quality_score": self.quality_score,
            "cost": self.cost,
            "tokens_used": self.tokens_used,
            "retry_count": self.retry_count,
            "model_endpoint": self.model_endpoint,
            "server_instance": self.server_instance,
            "routing_strategy": self.routing_strategy,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }