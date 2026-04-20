"""
Chat API Routes - Maya Style Advisor
POST /chat/discuss      — multi-turn conversation (outfit_id or image_base64 mode)
GET  /chat/starter/{id} — conversation opener for a saved outfit
GET  /chat/suggestions/{id} — quick suggestion chips for a saved outfit
"""

import json
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel, Field, model_validator
from typing import Optional, List

from app.api.dependencies.auth import get_current_user
from app.core.database import get_db
from app.core.limiter import limiter
from app.models.feature_quota import FeatureType
from app.models.user import User
from app.services.chat_service import ChatService
from app.services.feature_router import feature_router

router = APIRouter()
chat_service = ChatService()


def _get_language(request: Request) -> str:
    raw = request.headers.get("Accept-Language", "en")
    lang = raw.split(",")[0].split("-")[0].strip().lower()
    return lang if lang in {"en", "zh", "fi", "fr", "es", "si", "ja", "ko"} else "en"


class ChatDiscussRequest(BaseModel):
    outfit_id: Optional[str] = Field(None, max_length=100)
    message: str = Field(..., max_length=2000)
    conversation_history: Optional[List[dict]] = Field(default=[], max_length=50)
    outfit_data: Optional[dict] = None
    image_base64: Optional[str] = Field(None, max_length=10_000_000)  # ~7.5 MB raw image

    @model_validator(mode='after')
    def check_history_size(self) -> 'ChatDiscussRequest':
        if self.conversation_history:
            size = len(json.dumps(self.conversation_history))
            if size > 50_000:
                raise ValueError('conversation_history payload too large (max 50,000 chars)')
        return self


@router.post("/discuss")
@limiter.limit("20/minute")
async def discuss_outfit(
    request: Request,
    body: ChatDiscussRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Multi-turn AI chat about an outfit.
    - Pass outfit_id for a saved/analyzed outfit (Maya gets full context from DB)
    - Pass image_base64 for a fresh photo from camera preview (no DB record needed)
    """
    language = _get_language(request)
    quota = await feature_router._get_or_create_quota(
        db, current_user.id, FeatureType.CHAT, current_user.is_premium
    )
    if not quota.can_use_feature:
        raise HTTPException(
            status_code=429,
            detail={
                "error": "quota_exceeded",
                "feature": "chat",
                "used": quota.used_count,
                "limit": quota.quota_limit,
                "reset_at": quota.next_reset_at.isoformat() if quota.next_reset_at else None,
                "message": "Daily chat limit reached. Upgrade to premium for unlimited chats."
            }
        )

    response = await chat_service.discuss_outfit(
        outfit_id=body.outfit_id,
        message=body.message,
        conversation_history=body.conversation_history or [],
        outfit_data=body.outfit_data,
        image_base64=body.image_base64,
        db=db,
        current_user=current_user,
        language=language
    )

    quota.increment_usage()
    try:
        await db.commit()
    except Exception:
        import logging
        logging.getLogger(__name__).error(
            f"Failed to increment chat quota for user {current_user.id}"
        )

    return response


@router.get("/starter/{outfit_id}")
async def get_conversation_starter(
    outfit_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Generate a personalized opening message for a saved outfit."""
    language = _get_language(request)
    return await chat_service.get_conversation_starter(
        outfit_id=outfit_id,
        db=db,
        current_user=current_user,
        language=language
    )


@router.get("/suggestions/{outfit_id}")
async def get_quick_suggestions(
    outfit_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Return 4 context-aware quick suggestion chips for a saved outfit."""
    language = _get_language(request)
    return await chat_service.get_quick_suggestions(
        outfit_id=outfit_id,
        db=db,
        current_user=current_user,
        language=language
    )
