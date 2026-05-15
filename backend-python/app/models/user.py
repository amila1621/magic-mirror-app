"""
User model
"""

from sqlalchemy import String, Boolean, DateTime, Text, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional, List
import sqlalchemy as sa

from app.core.database import Base


class User(Base):
    """User model"""
    
    __tablename__ = "users"

    # User information
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    email_verified_at: Mapped[Optional[sa.DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    password: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    
    # Profile information
    phone_number: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    date_of_birth: Mapped[Optional[sa.Date]] = mapped_column(sa.Date, nullable=True)
    gender: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    
    # Location
    country: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    city: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    timezone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    
    # Preferences
    preferred_language: Mapped[str] = mapped_column(String(10), default="en", nullable=False)
    preferred_currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    
    # Authentication
    google_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, unique=True)
    apple_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, unique=True)
    provider: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # google, apple, email
    
    # Account status
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_premium: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    premium_expires_at: Mapped[Optional[sa.DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    
    # Subscription
    stripe_customer_id: Mapped[Optional[str]] = mapped_column(String(255), unique=True, nullable=True)
    stripe_subscription_id: Mapped[Optional[str]] = mapped_column(String(255), unique=True, nullable=True)
    subscription_tier: Mapped[str] = mapped_column(String(20), nullable=False, default="free")
    subscription_status: Mapped[str] = mapped_column(String(20), nullable=False, default="none")

    # Streak tracking
    current_streak: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)
    longest_streak: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)
    last_analysis_date: Mapped[Optional[sa.Date]] = mapped_column(sa.Date, nullable=True)
    total_analyses_count: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)

    # Role-based access control
    role: Mapped[str] = mapped_column(String(20), nullable=False, server_default='user')

    # Tokens
    remember_token: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    
    # Privacy settings
    privacy_settings: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    # Push notifications
    push_token: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    push_notifications_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    outfits: Mapped[List["Outfit"]] = relationship("Outfit", back_populates="user", cascade="all, delete-orphan")
    wardrobe_items: Mapped[List["WardrobeItem"]] = relationship("WardrobeItem", back_populates="user", cascade="all, delete-orphan")
    style_preferences: Mapped[Optional["StylePreference"]] = relationship("StylePreference", back_populates="user", uselist=False, cascade="all, delete-orphan")
    feature_quotas: Mapped[List["FeatureQuota"]] = relationship("FeatureQuota", back_populates="user", cascade="all, delete-orphan")
    style_profile: Mapped[Optional["StyleProfile"]] = relationship("StyleProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<User(id={self.id}, email='{self.email}', name='{self.name}')>"
    
    @property
    def is_verified(self) -> bool:
        """Check if user email is verified"""
        return self.email_verified_at is not None
    
    @property
    def full_name(self) -> str:
        """Get user's full name"""
        return self.name
    
    def to_dict(self) -> dict:
        """Convert user to dictionary (excluding sensitive data)"""
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "is_verified": self.is_verified,
            "is_premium": self.is_premium,
            "phone_number": self.phone_number,
            "gender": self.gender,
            "country": self.country,
            "city": self.city,
            "preferred_language": self.preferred_language,
            "preferred_currency": self.preferred_currency,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }