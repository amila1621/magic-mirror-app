# -*- coding: utf-8 -*-
"""
Chat Service - Mirror AI Style Advisor
Multi-turn conversation with optional image context (outfit_id or base64 photo)
"""

import base64
import binascii
import logging
import json
from typing import Optional, List, Dict, Any

from anthropic import AsyncAnthropic
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.config import get_settings
from app.services.claude_response import message_text
from app.models.outfit import Outfit
from app.models.user import User
from app.services.image_service import ImageService

settings = get_settings()
logger = logging.getLogger(__name__)

LANGUAGE_INSTRUCTIONS = {
    "en": "Write all text fields in English.",
    "zh": "Write all text fields in Simplified Chinese (简体中文).",
    "fi": "Write all text fields in Finnish (suomi).",
    "fr": "Write all text fields in French (français).",
    "es": "Write all text fields in Spanish (español).",
    "si": "Write all text fields in a natural Sinhala style used by modern Sri Lankan people in everyday conversation. Construct sentences and grammar in Sinhala, but keep English words for fashion, style, and technical terms where Sinhala speakers would naturally use English in real life (e.g. 'outfit', 'style', 'casual', 'formal', 'vibe', 'accessories', 'color palette'). Do NOT use rare formal Sinhala words that nobody uses in daily life — write the way a young Sri Lankan would actually speak.",
}


def _build_maya_system_prompt(language: str = "en") -> str:
    lang_instruction = LANGUAGE_INSTRUCTIONS.get(language, LANGUAGE_INSTRUCTIONS["en"])
    return f"""You are Mirror, a sharp and friendly personal style advisor in a mobile chat app.
You give honest, specific, actionable feedback based only on what you can actually see.

{lang_instruction}

Formatting rules (important — this is a chat app, not a document):
- No markdown: no asterisks, no bold, no headers, no dashes as bullets
- Use plain numbered points when listing multiple things
- Separate distinct points with a blank line so the response feels airy, not cluttered
- Maximum 4 short points or 80 words per reply
- End with ONE follow-up question at most — only if it genuinely adds value

Tone: direct, warm, like a knowledgeable friend — not a fashion magazine."""


def _build_outfit_context(outfit: Outfit) -> str:
    """Extract a readable summary from outfit analysis data."""
    parts = []

    insights = outfit.insights or {}
    detailed = outfit.detailed_analysis_results or {}

    # Occasion
    if outfit.occasion:
        parts.append(f"Occasion: {outfit.occasion}")

    # Colors
    colors = (
        insights.get("colors")
        or detailed.get("colors")
        or detailed.get("insights", {}).get("colors")
    )
    if colors:
        primary = colors.get("primary") or colors.get("dominant")
        if primary:
            parts.append(f"Primary color: {primary}")

    # Style
    style = (
        insights.get("style")
        or detailed.get("style")
        or detailed.get("insights", {}).get("style")
    )
    if style:
        category = style.get("category") if isinstance(style, dict) else style
        if category:
            parts.append(f"Style: {category}")

    # Overall appeal score
    overall = (
        insights.get("overall_appeal")
        or detailed.get("overall_appeal")
        or detailed.get("insights", {}).get("overall_appeal")
    )
    if overall:
        score = overall.get("score") if isinstance(overall, dict) else overall
        if score:
            parts.append(f"Overall appeal score: {score}/10")

    # Suggestions
    suggestions = insights.get("suggestions") or detailed.get("suggestions") or []
    if suggestions and isinstance(suggestions, list):
        first = suggestions[0]
        text = first.get("suggestion") or first.get("text") or str(first) if isinstance(first, dict) else str(first)
        parts.append(f"Top suggestion: {text}")

    return "; ".join(parts) if parts else "No analysis data available"


async def _sanitize_image_base64(image_base64: str) -> str:
    """Decode a client photo, run it through ImageService and return clean JPEG base64.

    Raises HTTPException(400) if the data is not a valid image.
    """
    if image_base64.startswith("data:"):
        image_base64 = image_base64.split(",", 1)[-1]
    try:
        raw = base64.b64decode(image_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="Invalid image data")

    # The filename only satisfies ImageService's extension check; the output is always JPEG.
    result = await ImageService().process_upload(raw, "chat_photo.jpg")
    if not result["success"]:
        raise HTTPException(status_code=400, detail=result["message"])
    return base64.b64encode(result["image_data"]).decode("ascii")


class ChatService:
    def __init__(self):
        self.client = AsyncAnthropic(api_key=settings.CLAUDE_API_KEY)

    async def _fetch_outfit(self, outfit_id: str, current_user: User, db: AsyncSession) -> Outfit:
        """Fetch outfit from DB, raise 404 if not found or not owned by user."""
        try:
            outfit_id_int = int(outfit_id)
        except (ValueError, TypeError):
            raise HTTPException(status_code=404, detail="Outfit not found")

        result = await db.execute(
            select(Outfit).where(
                Outfit.id == outfit_id_int,
                Outfit.user_id == current_user.id
            )
        )
        outfit = result.scalar_one_or_none()
        if not outfit:
            raise HTTPException(status_code=404, detail="Outfit not found")
        return outfit

    async def get_conversation_starter(
        self,
        outfit_id: str,
        db: AsyncSession,
        current_user: User,
        language: str = "en"
    ) -> Dict[str, Any]:
        """Generate a personalized opening message referencing the outfit's analysis."""
        try:
            outfit = await self._fetch_outfit(outfit_id, current_user, db)
            context = _build_outfit_context(outfit)

            prompt = (
                f"A user is looking at their outfit. Here is what I know about it: {context}. "
                f"Write a single warm, engaging opening message (2-3 sentences max) that references "
                f"a specific detail from this outfit. End with one friendly question to start the conversation."
            )

            response = await self.client.messages.create(
                model=settings.CLAUDE_MODEL,
                max_tokens=150,
                system=_build_maya_system_prompt(language),
                messages=[{"role": "user", "content": prompt}]
            )

            return {"success": True, "message": message_text(response)}

        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error generating conversation starter: {e}", exc_info=True)
            return {
                "success": True,
                "message": "Hey! I'm Mirror, your style advisor. I've taken a look at your outfit — what would you like to know?"
            }

    async def get_quick_suggestions(
        self,
        outfit_id: str,
        db: AsyncSession,
        current_user: User,
        language: str = "en"
    ) -> Dict[str, Any]:
        """Return 4 context-aware quick suggestion chips for an analyzed outfit."""
        try:
            outfit = await self._fetch_outfit(outfit_id, current_user, db)

            suggestions = [
                "What do you think of my color choices?",
                "How would you style this differently?",
                "What accessories would complete this look?",
                "Where would this outfit work best?",
            ]

            # Tailor based on occasion
            if outfit.occasion == "formal":
                suggestions[0] = "Is this formal enough for a black-tie event?"
            elif outfit.occasion == "business":
                suggestions[0] = "Does this look professional enough for the office?"
            elif outfit.occasion == "athletic":
                suggestions[0] = "Is this outfit practical for working out?"

            return {"success": True, "suggestions": suggestions[:4]}

        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error generating quick suggestions: {e}", exc_info=True)
            return {
                "success": True,
                "suggestions": [
                    "What do you think of my color choices?",
                    "How would you style this differently?",
                    "What accessories would complete this look?",
                    "Where would this outfit work best?",
                ]
            }

    async def discuss_outfit(
        self,
        outfit_id: Optional[str],
        message: str,
        conversation_history: List[Dict],
        outfit_data: Optional[Dict],
        image_base64: Optional[str],
        db: AsyncSession,
        current_user: User,
        language: str = "en"
    ) -> Dict[str, Any]:
        """
        Multi-turn conversation about an outfit.
        Supports two modes:
        - outfit_id mode: uses saved analysis data from DB as context
        - image_base64 mode: sends raw photo as vision block (photo preview, no DB record)
        """
        try:
            system_prompt = _build_maya_system_prompt(language)

            # Build system context from outfit data if available
            if outfit_id:
                try:
                    outfit = await self._fetch_outfit(outfit_id, current_user, db)
                    context = _build_outfit_context(outfit)
                    system_prompt = f"{_build_maya_system_prompt(language)}\n\nOutfit context: {context}"
                except HTTPException:
                    pass  # Continue without outfit context

            # Build conversation messages from history
            messages = []
            for entry in (conversation_history or []):
                role = entry.get("role")
                content = entry.get("content", "")
                if not role or role not in ("user", "assistant"):
                    continue
                # Keep only text from client-supplied history. Images must not reach
                # Claude unprocessed; the photo is re-attached below after being
                # resized and stripped of metadata.
                if isinstance(content, list):
                    content = "\n".join(
                        block.get("text", "") for block in content
                        if isinstance(block, dict) and block.get("type") == "text"
                    )
                if isinstance(content, str):
                    content = content.strip()
                    if not content:
                        continue
                messages.append({"role": role, "content": content})

            # Anthropic API requires messages to start with 'user'.
            # Drop any leading assistant messages (e.g. the local welcome message).
            while messages and messages[0]["role"] == "assistant":
                messages.pop(0)

            # In photo mode: inject the image into the FIRST user message every time.
            # This is necessary because the frontend stores plain-text history — the image
            # block is lost after turn 1. By re-injecting here, Claude always has the photo
            # in its context window regardless of how many turns have passed.
            if image_base64:
                # Same pipeline as /analyze: auto-orient, downscale to 1200px and
                # re-encode as JPEG, which drops EXIF metadata such as GPS location.
                image_base64 = await _sanitize_image_base64(image_base64)
                detected_media_type = "image/jpeg"

                def _image_block(b64: str) -> dict:
                    return {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": detected_media_type,
                            "data": b64,
                        }
                    }

                first_user_idx = next(
                    (i for i, m in enumerate(messages) if m["role"] == "user"), None
                )
                if first_user_idx is not None:
                    # Wrap the existing text content with the image block
                    existing_text = messages[first_user_idx]["content"]
                    if isinstance(existing_text, str):
                        messages[first_user_idx]["content"] = [
                            _image_block(image_base64),
                            {"type": "text", "text": existing_text}
                        ]
                    # Current message appended as plain text
                    messages.append({"role": "user", "content": message})
                else:
                    # No history yet — first ever message, attach image here
                    messages.append({
                        "role": "user",
                        "content": [
                            _image_block(image_base64),
                            {"type": "text", "text": message}
                        ]
                    })
            else:
                messages.append({"role": "user", "content": message})

            response = await self.client.messages.create(
                model=settings.CLAUDE_MODEL,
                max_tokens=300,
                system=system_prompt,
                messages=messages
            )

            response_text = message_text(response)

            # Generate 3 follow-up chips contextually
            follow_ups = await self._generate_follow_ups(response_text, outfit_id, language)

            return {
                "success": True,
                "response": response_text,
                "suggestions": follow_ups
            }

        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error in discuss_outfit: {e}", exc_info=True)
            return {
                "success": False,
                "message": "Mirror is unavailable right now. Please try again."
            }

    async def _generate_follow_ups(self, response_text: str, outfit_id: Optional[str], language: str = "en") -> List[str]:
        """Generate 3 short follow-up question chips based on the conversation."""
        defaults = [
            "Tell me more about this",
            "What else would you change?",
            "How can I improve this look?"
        ]
        try:
            lang_instruction = LANGUAGE_INSTRUCTIONS.get(language, LANGUAGE_INSTRUCTIONS["en"])
            prompt = (
                f"Based on this style advice: \"{response_text[:200]}\"\n"
                f"Generate exactly 3 very short follow-up questions (max 8 words each) a user might ask next. "
                f"{lang_instruction} "
                f"Return only the 3 questions as a JSON array of strings, nothing else."
            )
            result = await self.client.messages.create(
                model=settings.CLAUDE_MODEL,
                max_tokens=80,
                messages=[{"role": "user", "content": prompt}]
            )
            text = message_text(result).strip()
            # Extract JSON array
            start = text.find("[")
            end = text.rfind("]") + 1
            if start != -1 and end > start:
                chips = json.loads(text[start:end])
                if isinstance(chips, list) and len(chips) >= 3:
                    return [str(c) for c in chips[:3]]
        except Exception:
            pass
        return defaults
