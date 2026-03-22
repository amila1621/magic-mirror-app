"""
Chat API Routes - Maya Style Advisor
POST /chat/discuss      — multi-turn conversation (outfit_id or image_base64 mode)
GET  /chat/starter/{id} — conversation opener for a saved outfit
GET  /chat/suggestions/{id} — quick suggestion chips for a saved outfit
"""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel
from typing import Optional, List

from app.api.dependencies.auth import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.services.chat_service import ChatService

router = APIRouter()
chat_service = ChatService()


class ChatDiscussRequest(BaseModel):
    outfit_id: Optional[str] = None
    message: str
    conversation_history: Optional[List[dict]] = []
    outfit_data: Optional[dict] = None
    image_base64: Optional[str] = None  # photo-preview mode: raw base64, no outfit_id needed


@router.post("/discuss")
async def discuss_outfit(
    request: ChatDiscussRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Multi-turn AI chat about an outfit.
    - Pass outfit_id for a saved/analyzed outfit (Maya gets full context from DB)
    - Pass image_base64 for a fresh photo from camera preview (no DB record needed)
    """
    return await chat_service.discuss_outfit(
        outfit_id=request.outfit_id,
        message=request.message,
        conversation_history=request.conversation_history or [],
        outfit_data=request.outfit_data,
        image_base64=request.image_base64,
        db=db,
        current_user=current_user
    )


@router.get("/starter/{outfit_id}")
async def get_conversation_starter(
    outfit_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Generate a personalized opening message for a saved outfit."""
    return await chat_service.get_conversation_starter(
        outfit_id=outfit_id,
        db=db,
        current_user=current_user
    )


@router.get("/suggestions/{outfit_id}")
async def get_quick_suggestions(
    outfit_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Return 4 context-aware quick suggestion chips for a saved outfit."""
    return await chat_service.get_quick_suggestions(
        outfit_id=outfit_id,
        db=db,
        current_user=current_user
    )
