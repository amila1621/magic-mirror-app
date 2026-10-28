"""
Style DNA generation task — triggered every 5 completed analyses per user.
Pulls text-only summaries from FeatureUsage.output_data and calls Claude Haiku.
"""

import asyncio
import json
import logging
from typing import Optional
from datetime import datetime, timezone

from sqlalchemy import select, and_, desc, func
from celery import current_task

from app.core.celery import celery_app
from app.core.database import async_session_factory
from app.models.feature_usage import FeatureUsage, UsageStatus
from app.models.feature_quota import FeatureType
from app.models.style_profile import StyleProfile

logger = logging.getLogger(__name__)


@celery_app.task(name="style_profile.generate_style_profile")
def generate_style_profile(user_id: int):
    """Generate / refresh style DNA profile from last 30 outfit analyses."""
    return asyncio.run(_generate(user_id))


async def _generate(user_id: int):
    import anthropic
    from app.core.config import get_settings
    from app.services.claude_response import message_text
    settings = get_settings()

    async with async_session_factory() as db:
        # Fetch last 30 completed QUICK_SCORE + DETAILED_ANALYSIS records
        stmt = (
            select(FeatureUsage)
            .where(
                and_(
                    FeatureUsage.user_id == user_id,
                    FeatureUsage.status == UsageStatus.COMPLETED,
                    FeatureUsage.feature_type.in_([
                        FeatureType.QUICK_SCORE,
                        FeatureType.DETAILED_ANALYSIS,
                    ]),
                    FeatureUsage.output_data.isnot(None),
                )
            )
            .order_by(desc(FeatureUsage.created_at))
            .limit(30)
        )
        result = await db.execute(stmt)
        analyses = result.scalars().all()

        if len(analyses) < 5:
            logger.info("User %s has %d analyses — skipping profile generation", user_id, len(analyses))
            return {"status": "skipped", "reason": "insufficient_data"}

        # Build compressed text summaries (no images — token-efficient)
        summaries = [s for s in (_compress(a.output_data) for a in analyses) if s]
        if not summaries:
            return {"status": "skipped", "reason": "no_extractable_data"}

        prompt = _build_prompt(summaries)

        client = anthropic.Anthropic(api_key=settings.CLAUDE_API_KEY)
        message = client.messages.create(
            model=settings.CLAUDE_FAST_MODEL,
            max_tokens=600,
            messages=[{"role": "user", "content": prompt}],
        )
        profile_data = _parse(message_text(message))

        # Upsert
        existing = await db.execute(
            select(StyleProfile).where(StyleProfile.user_id == user_id)
        )
        profile = existing.scalar_one_or_none()
        now = datetime.now(timezone.utc)

        if profile:
            profile.style_archetype = profile_data.get("style_archetype")
            profile.fashion_sense = profile_data.get("fashion_sense")
            profile.strengths = profile_data.get("strengths", [])
            profile.improvements = profile_data.get("improvements", [])
            profile.based_on = len(analyses)
            profile.generated_at = now
        else:
            db.add(StyleProfile(
                user_id=user_id,
                style_archetype=profile_data.get("style_archetype"),
                fashion_sense=profile_data.get("fashion_sense"),
                strengths=profile_data.get("strengths", []),
                improvements=profile_data.get("improvements", []),
                based_on=len(analyses),
                generated_at=now,
            ))

        await db.commit()
        logger.info("Style profile generated for user %s (based on %d analyses)", user_id, len(analyses))
        return {"status": "completed", "user_id": user_id, "based_on": len(analyses)}


def _compress(output_data: dict) -> Optional[str]:
    """Extract a 50-100 token text summary from output_data. No images."""
    if not output_data:
        return None

    parts = []

    # ── DETAILED_ANALYSIS layout: output_data["analysis"][...] ──
    analysis = output_data.get("analysis") or {}

    overall = analysis.get("overall_impression") or {}
    if isinstance(overall, dict):
        score = overall.get("vibe_score")
        if score is not None:
            parts.append(f"Score: {score}")
        text = overall.get("text") or ""
        if text:
            parts.append(text[:120])
        tone = overall.get("tone") or []
        if tone:
            parts.append("Tone: " + ", ".join(str(t) for t in tone[:3]))

    breakdown = analysis.get("style_breakdown") or {}
    if isinstance(breakdown, dict):
        cat = breakdown.get("primary_category")
        if cat:
            parts.append(f"Style: {cat}")
        keywords = breakdown.get("aesthetic_keywords") or []
        if keywords:
            parts.append("Aesthetic: " + ", ".join(str(k) for k in keywords[:4]))

    # ── QUICK_SCORE layout: output_data["scores"][...] ──
    scores = output_data.get("scores") or {}
    if isinstance(scores, dict) and not parts:
        overall_score = (scores.get("overall") or {}).get("value")
        if overall_score is not None:
            parts.append(f"Score: {overall_score}")
        color = (scores.get("color_harmony") or {}).get("value")
        style_coh = (scores.get("style_cohesion") or {}).get("value")
        if color:
            parts.append(f"Color harmony: {color}")
        if style_coh:
            parts.append(f"Style cohesion: {style_coh}")

    # ── fallback: top-level fields ──
    if not parts:
        score = output_data.get("overall_score") or output_data.get("score")
        if score is not None:
            parts.append(f"Score: {score}")
        impression = output_data.get("overall_impression") or output_data.get("impression") or ""
        if isinstance(impression, str) and impression:
            parts.append(impression[:120])
        elif isinstance(impression, dict):
            t = impression.get("text") or ""
            if t:
                parts.append(t[:120])

    return " | ".join(parts) if parts else None


def _build_prompt(summaries: list) -> str:
    formatted = "\n".join(f"- {s}" for s in summaries)
    return (
        "You are a friendly personal stylist giving quick feedback on someone's outfits.\n\n"
        "Here are their recent outfit analyses:\n"
        f"{formatted}\n\n"
        "Write a JSON response with exactly these fields:\n"
        "{\n"
        '  "style_archetype": "2-3 word label for their style (e.g. Casual Cool, Soft Romantic, Street Chic)",\n'
        '  "fashion_sense": "1-2 short sentences, casual and friendly — like texting a friend. Simple words only, no fancy fashion jargon.",\n'
        '  "strengths": ["short phrase", "short phrase", "short phrase"],\n'
        '  "improvements": ["short actionable tip", "short actionable tip"]\n'
        "}\n\n"
        "Keep everything short and natural. Only return the JSON, no other text."
    )


def _parse(raw: str) -> dict:
    try:
        start = raw.find('{')
        end = raw.rfind('}') + 1
        if start >= 0 and end > start:
            return json.loads(raw[start:end])
    except Exception:
        pass
    return {
        "style_archetype": "Personal Style",
        "fashion_sense": "Your style is developing a unique personality through consistent outfit choices.",
        "strengths": ["Consistent aesthetic", "Good color choices", "Thoughtful combinations"],
        "improvements": ["Experiment with accessories", "Try new silhouettes"],
    }
