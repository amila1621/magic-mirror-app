"""
Feature Quota model for managing user AI feature quotas and limits
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, JSON, Text, Float, Enum as SQLAEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, Dict, Any
import sqlalchemy as sa
from enum import Enum

from app.core.database import Base


class FeatureType(str, Enum):
    """AI feature types supported by the system"""
    QUICK_SCORE = "quick_score"          # MMFashion quick scoring
    DETAILED_ANALYSIS = "detailed_analysis"  # Claude detailed analysis
    STYLE_SEARCH = "style_search"        # FashionCLIP style search
    VIRTUAL_TRYON = "virtual_tryon"      # CatVTON virtual try-on
    CHAT = "chat"                        # Maya AI chat (Talk to the Mirror)


class QuotaPeriod(str, Enum):
    """Quota reset periods"""
    DAILY = "daily"
    WEEKLY = "weekly"
    MONTHLY = "monthly"
    YEARLY = "yearly"
    LIFETIME = "lifetime"


class FeatureQuota(Base):
    """Model for managing user quotas per AI feature"""
    
    __tablename__ = "feature_quotas"

    # Foreign Keys
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    
    # Feature Configuration
    feature_type: Mapped[FeatureType] = mapped_column(
        SQLAEnum(FeatureType), 
        nullable=False,
        index=True
    )
    
    # Quota Settings
    quota_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    used_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reset_period: Mapped[QuotaPeriod] = mapped_column(
        SQLAEnum(QuotaPeriod), 
        nullable=False, 
        default=QuotaPeriod.MONTHLY
    )
    
    # Reset Tracking
    last_reset_at: Mapped[Optional[sa.DateTime]] = mapped_column(
        sa.DateTime(timezone=True), 
        nullable=True
    )
    next_reset_at: Mapped[Optional[sa.DateTime]] = mapped_column(
        sa.DateTime(timezone=True), 
        nullable=True
    )
    
    # Cost Management
    cost_per_use: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=0.0)
    total_cost: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=0.0)
    budget_limit: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    
    # Feature Status
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_premium_feature: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    
    # Additional Settings
    priority: Mapped[int] = mapped_column(Integer, default=5, nullable=False)  # 1-10, higher = more priority
    settings: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    
    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="feature_quotas")
    usage_logs: Mapped[list["FeatureUsage"]] = relationship(
        "FeatureUsage", 
        back_populates="quota",
        cascade="all, delete-orphan",
        order_by="FeatureUsage.created_at.desc()"
    )
    
    # Unique constraint to prevent duplicate quotas per user/feature
    __table_args__ = (
        sa.UniqueConstraint('user_id', 'feature_type', name='_user_feature_quota'),
        sa.Index('idx_feature_quotas_user_feature', 'user_id', 'feature_type'),
        sa.Index('idx_feature_quotas_reset', 'next_reset_at', 'is_enabled'),
    )
    
    def __repr__(self) -> str:
        return f"<FeatureQuota(id={self.id}, user_id={self.user_id}, feature='{self.feature_type}', used={self.used_count}/{self.quota_limit})>"
    
    @property
    def remaining_quota(self) -> int:
        """Get remaining quota for this feature"""
        return max(0, self.quota_limit - self.used_count)
    
    @property
    def usage_percentage(self) -> float:
        """Get usage percentage (0-100)"""
        if self.quota_limit == 0:
            return 0.0
        return min(100.0, (self.used_count / self.quota_limit) * 100)
    
    @property
    def is_quota_exceeded(self) -> bool:
        """Check if quota is exceeded"""
        return self.used_count >= self.quota_limit
    
    @property
    def is_budget_exceeded(self) -> bool:
        """Check if budget limit is exceeded"""
        if not self.budget_limit:
            return False
        return (self.total_cost or 0) >= self.budget_limit
    
    @property
    def can_use_feature(self) -> bool:
        """Check if user can use this feature"""
        return (
            self.is_enabled and 
            not self.is_quota_exceeded and 
            not self.is_budget_exceeded
        )
    
    @property
    def average_cost_per_use(self) -> float:
        """Calculate average cost per use"""
        if self.used_count == 0:
            return 0.0
        return (self.total_cost or 0) / self.used_count
    
    def increment_usage(self, cost: Optional[float] = None) -> None:
        """Increment usage count and update costs"""
        self.used_count += 1
        if cost is not None:
            self.total_cost = (self.total_cost or 0) + cost

    def refund_usage(self, cost: Optional[float] = None) -> None:
        """Undo one increment_usage, e.g. when the attempt failed"""
        self.used_count = max(0, self.used_count - 1)
        if cost is not None:
            self.total_cost = max(0.0, (self.total_cost or 0) - cost)

    def reset_quota(self) -> None:
        """Reset quota counters"""
        from datetime import datetime, timedelta, timezone
        now = datetime.now(timezone.utc)

        self.used_count = 0
        self.total_cost = 0.0
        self.last_reset_at = now

        # Calculate next reset based on period
        if self.reset_period != QuotaPeriod.LIFETIME:
            if self.reset_period == QuotaPeriod.DAILY:
                self.next_reset_at = now + timedelta(days=1)
            elif self.reset_period == QuotaPeriod.WEEKLY:
                self.next_reset_at = now + timedelta(weeks=1)
            elif self.reset_period == QuotaPeriod.MONTHLY:
                self.next_reset_at = now + timedelta(days=30)
            elif self.reset_period == QuotaPeriod.YEARLY:
                self.next_reset_at = now + timedelta(days=365)
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert quota to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "feature_type": self.feature_type.value,
            "quota_limit": self.quota_limit,
            "used_count": self.used_count,
            "remaining_quota": self.remaining_quota,
            "usage_percentage": self.usage_percentage,
            "reset_period": self.reset_period.value,
            "last_reset_at": self.last_reset_at.isoformat() if self.last_reset_at else None,
            "next_reset_at": self.next_reset_at.isoformat() if self.next_reset_at else None,
            "cost_per_use": self.cost_per_use,
            "total_cost": self.total_cost,
            "budget_limit": self.budget_limit,
            "average_cost_per_use": self.average_cost_per_use,
            "is_enabled": self.is_enabled,
            "is_premium_feature": self.is_premium_feature,
            "can_use_feature": self.can_use_feature,
            "is_quota_exceeded": self.is_quota_exceeded,
            "is_budget_exceeded": self.is_budget_exceeded,
            "priority": self.priority,
            "settings": self.settings,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }