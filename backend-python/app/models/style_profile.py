"""
StyleProfile model — cached AI-generated personal style DNA
"""

from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, JSON
from sqlalchemy.orm import relationship
from app.core.database import Base


class StyleProfile(Base):
    __tablename__ = "style_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)

    style_archetype = Column(String(200), nullable=True)
    fashion_sense = Column(Text, nullable=True)
    strengths = Column(JSON, nullable=True)
    improvements = Column(JSON, nullable=True)
    based_on = Column(Integer, default=0)
    generated_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="style_profile")

    def to_dict(self):
        return {
            "style_archetype": self.style_archetype,
            "fashion_sense": self.fashion_sense,
            "strengths": self.strengths or [],
            "improvements": self.improvements or [],
            "based_on": self.based_on,
            "generated_at": self.generated_at.isoformat() if self.generated_at else None,
        }
