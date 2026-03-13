"""
Feedback model
"""

from sqlalchemy import String, Boolean, Integer, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from typing import Optional
import sqlalchemy as sa

from app.core.database import Base


class Feedback(Base):
    """Feedback model for user feedback on outfit analyses"""
    
    __tablename__ = "feedback"

    # Foreign Keys
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    outfit_id: Mapped[int] = mapped_column(ForeignKey("outfits.id"), nullable=False, index=True)
    
    # Feedback Content
    rating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 1-5 star rating
    feedback_type: Mapped[str] = mapped_column(String(50), nullable=False)  # helpful, not_helpful, incorrect, etc.
    comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    # Specific Feedback Areas
    accuracy_rating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # How accurate was the analysis
    helpfulness_rating: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # How helpful were suggestions
    
    # Feedback Metadata
    is_anonymous: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_processed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    
    # Timestamps (inherited from Base: created_at, updated_at)
    
    # Relationships
    user: Mapped["User"] = relationship("User")
    outfit: Mapped["Outfit"] = relationship("Outfit", back_populates="feedback")
    
    def __repr__(self) -> str:
        return f"<Feedback(id={self.id}, user_id={self.user_id}, outfit_id={self.outfit_id}, type='{self.feedback_type}')>"
    
    @property
    def is_positive(self) -> bool:
        """Check if feedback is positive"""
        if self.rating:
            return self.rating >= 4
        return self.feedback_type in ['helpful', 'accurate', 'excellent']
    
    @property
    def is_negative(self) -> bool:
        """Check if feedback is negative"""
        if self.rating:
            return self.rating <= 2
        return self.feedback_type in ['not_helpful', 'incorrect', 'poor']
    
    def to_dict(self) -> dict:
        """Convert feedback to dictionary"""
        return {
            "id": self.id,
            "user_id": self.user_id,
            "outfit_id": self.outfit_id,
            "rating": self.rating,
            "feedback_type": self.feedback_type,
            "comment": self.comment,
            "accuracy_rating": self.accuracy_rating,
            "helpfulness_rating": self.helpfulness_rating,
            "is_anonymous": self.is_anonymous,
            "is_processed": self.is_processed,
            "is_positive": self.is_positive,
            "is_negative": self.is_negative,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }