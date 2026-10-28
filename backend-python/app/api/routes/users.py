"""
User management endpoints
"""

import json
import logging
from fastapi import APIRouter, Depends, HTTPException, Request, status, Query
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, desc, delete
from sqlalchemy.exc import IntegrityError
from typing import Dict, Any, List
from datetime import datetime, timedelta, timezone

from app.core.config import get_settings
from app.core.database import get_db
from app.api.dependencies.auth import get_current_user
from app.models.user import User
from app.models.style_preference import StylePreference
from app.models.outfit import Outfit
from app.models.wardrobe_item import WardrobeItem
from app.models.feature_quota import FeatureQuota, FeatureType
from app.models.feature_usage import FeatureUsage, UsageStatus
from app.models.outfit_combination import OutfitCombination
from app.models.feedback import Feedback
from app.schemas.user import (
    UserUpdate,
    UserProfile,
    StylePreferenceCreate,
    StylePreferenceUpdate,
    StylePreferenceResponse
)
from app.schemas.outfit import OutfitResponse
from app.services.token_blacklist_service import token_blacklist_service
from app.services import email_service
from app.core.limiter import limiter
from app.models.style_profile import StyleProfile

router = APIRouter()


class PushTokenUpdate(BaseModel):
    push_token: str = Field(..., min_length=30, max_length=512)


@router.get(
    "/profile",
    response_model=UserProfile,
    summary="Get user profile",
    description="Get current user's complete profile information"
)
async def get_profile(
    current_user: User = Depends(get_current_user)
):
    """Get current user's profile"""
    return UserProfile.model_validate(current_user)


@router.put(
    "/profile", 
    response_model=UserProfile,
    summary="Update user profile",
    description="Update current user's profile information"
)
async def update_profile(
    profile_update: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Update current user's profile"""
    
    # Update only provided fields
    update_data = profile_update.model_dump(exclude_unset=True)
    
    for field, value in update_data.items():
        if hasattr(current_user, field):
            setattr(current_user, field, value)
    
    await db.commit()
    await db.refresh(current_user)
    
    return UserProfile.model_validate(current_user)


@router.delete(
    "/account",
    response_model=Dict[str, str],
    summary="Delete user account",
    description="Permanently delete current user's account and all associated data (GDPR-compliant)"
)
async def delete_account(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Permanently delete current user's account and all associated data"""
    user_id = current_user.id

    # Delete all related data (child tables first to respect FK constraints), then the user
    await db.execute(delete(FeatureUsage).where(FeatureUsage.user_id == user_id))
    await db.execute(delete(FeatureQuota).where(FeatureQuota.user_id == user_id))
    await db.execute(delete(OutfitCombination).where(OutfitCombination.user_id == user_id))
    await db.execute(delete(Feedback).where(Feedback.user_id == user_id))
    await db.execute(delete(WardrobeItem).where(WardrobeItem.user_id == user_id))
    await db.execute(delete(Outfit).where(Outfit.user_id == user_id))
    await db.execute(delete(StylePreference).where(StylePreference.user_id == user_id))
    await db.execute(delete(User).where(User.id == user_id))
    await db.commit()

    # Blacklist the token AFTER successful deletion so retries aren't blocked by a stuck token
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ")[1]
        try:
            await token_blacklist_service.blacklist_token(token, user_id)
        except Exception:
            pass  # Non-fatal — account is already deleted

    return {"message": "Account deleted successfully. All your data has been permanently removed."}


@router.put(
    "/push-token",
    response_model=Dict[str, str],
    summary="Update push token",
    description="Store the device push notification token for the current user"
)
@limiter.limit("5/minute")
async def update_push_token(
    request: Request,
    token_data: PushTokenUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Store push token and enable push notifications for this user"""
    if not token_data.push_token.startswith("ExponentPushToken"):
        raise HTTPException(status_code=400, detail="Invalid Expo push token format")
    current_user.push_token = token_data.push_token
    current_user.push_notifications_enabled = True
    await db.commit()
    return {"message": "Push token updated successfully"}


@router.delete(
    "/push-token",
    response_model=Dict[str, str],
    summary="Remove push token",
    description="Remove the device push notification token for the current user"
)
async def remove_push_token(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove this device's push token (e.g. on logout).

    Keeps push_notifications_enabled as the user's preference, so the app can
    re-register after the next login; opting out goes through PUT /user/profile.
    Without a token the user gets no pushes either way.
    """
    current_user.push_token = None
    await db.commit()
    return {"message": "Push token removed successfully"}


# Bump when the try-on consent text in the app changes, so users are asked again.
TRYON_CONSENT_VERSION = 1


@router.post(
    "/tryon-consent",
    response_model=Dict[str, Any],
    summary="Accept virtual try-on processing",
    description="Record the user's consent to send try-on photos to the try-on provider (FASHN)"
)
@limiter.limit("10/minute")
async def accept_tryon_consent(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    consent = {
        "version": TRYON_CONSENT_VERSION,
        "accepted_at": datetime.now(timezone.utc).isoformat(),
    }
    # Reassign rather than mutate so SQLAlchemy detects the JSON change
    current_user.privacy_settings = {**(current_user.privacy_settings or {}), "tryon_consent": consent}
    await db.commit()
    return {"tryon_consent": consent}


@router.delete(
    "/tryon-consent",
    response_model=Dict[str, str],
    summary="Withdraw virtual try-on consent",
    description="Withdraw consent; try-on is blocked until the user accepts again"
)
@limiter.limit("10/minute")
async def withdraw_tryon_consent(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    settings_ = dict(current_user.privacy_settings or {})
    settings_.pop("tryon_consent", None)
    current_user.privacy_settings = settings_
    await db.commit()
    return {"message": "Try-on consent withdrawn"}


async def _build_export_data(current_user: User, db: AsyncSession) -> Dict[str, Any]:
    """Build complete GDPR export data for the given user."""
    # Style preferences
    pref_stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
    pref_result = await db.execute(pref_stmt)
    preferences = pref_result.scalar_one_or_none()

    # Outfits
    outfit_stmt = select(Outfit).where(Outfit.user_id == current_user.id).order_by(desc(Outfit.created_at))
    outfit_result = await db.execute(outfit_stmt)
    outfits = outfit_result.scalars().all()

    # Wardrobe items
    wardrobe_stmt = select(WardrobeItem).where(WardrobeItem.user_id == current_user.id).order_by(desc(WardrobeItem.created_at))
    wardrobe_result = await db.execute(wardrobe_stmt)
    wardrobe_items = wardrobe_result.scalars().all()

    # Outfit combinations
    combo_stmt = select(OutfitCombination).where(OutfitCombination.user_id == current_user.id).order_by(desc(OutfitCombination.created_at))
    combo_result = await db.execute(combo_stmt)
    combinations = combo_result.scalars().all()

    # Feedback
    feedback_stmt = select(Feedback).where(Feedback.user_id == current_user.id).order_by(desc(Feedback.created_at))
    feedback_result = await db.execute(feedback_stmt)
    feedbacks = feedback_result.scalars().all()

    # Feature quotas
    quota_stmt = select(FeatureQuota).where(FeatureQuota.user_id == current_user.id)
    quota_result = await db.execute(quota_stmt)
    quotas = quota_result.scalars().all()

    # Feature usage summary
    total_usage_stmt = select(func.count(FeatureUsage.id)).where(FeatureUsage.user_id == current_user.id)
    total_usage_result = await db.execute(total_usage_stmt)
    total_usage = total_usage_result.scalar() or 0

    completed_usage_stmt = select(func.count(FeatureUsage.id)).where(
        FeatureUsage.user_id == current_user.id,
        FeatureUsage.status == UsageStatus.COMPLETED,
    )
    completed_usage_result = await db.execute(completed_usage_stmt)
    completed_usage = completed_usage_result.scalar() or 0

    failed_usage_stmt = select(func.count(FeatureUsage.id)).where(
        FeatureUsage.user_id == current_user.id,
        FeatureUsage.status == UsageStatus.FAILED,
    )
    failed_usage_result = await db.execute(failed_usage_stmt)
    failed_usage = failed_usage_result.scalar() or 0

    return {
        "export_created_at": datetime.utcnow().isoformat(),
        "user": {
            "id": current_user.id,
            "name": current_user.name,
            "email": current_user.email,
            "phone_number": current_user.phone_number,
            "gender": current_user.gender,
            "date_of_birth": current_user.date_of_birth.isoformat() if current_user.date_of_birth else None,
            "country": current_user.country,
            "city": current_user.city,
            "preferred_language": current_user.preferred_language,
            "preferred_currency": current_user.preferred_currency,
            "provider": current_user.provider,
            "is_premium": current_user.is_premium,
            "privacy_settings": current_user.privacy_settings,
            "created_at": current_user.created_at.isoformat() if current_user.created_at else None,
        },
        "style_preferences": preferences.to_dict() if preferences else None,
        "outfits": [
            {
                "id": outfit.id,
                "occasion": outfit.occasion,
                "is_favorite": outfit.is_favorite,
                "insights": outfit.insights,
                "suggestions": outfit.suggestions,
                "analysis_confidence": outfit.analysis_confidence,
                "created_at": outfit.created_at.isoformat() if outfit.created_at else None,
            }
            for outfit in outfits
        ],
        "wardrobe_items": [
            {
                "id": item.id,
                "item_type": item.item_type,
                "item_category": item.item_category,
                "brand": item.brand,
                "primary_color": item.primary_color,
                "style_category": item.style_category,
                "pattern": item.pattern,
                "material": item.material,
                "suitable_occasions": item.suitable_occasions,
                "formality_level": item.formality_level,
                "season": item.season,
                "is_favorite": item.is_favorite,
                "wear_count": item.wear_count,
                "user_notes": item.user_notes,
                "created_at": item.created_at.isoformat() if item.created_at else None,
            }
            for item in wardrobe_items
        ],
        "outfit_combinations": [
            {
                "id": combo.id,
                "name": combo.name,
                "description": combo.description,
                "style_score": combo.style_score,
                "overall_rating": combo.overall_rating,
                "target_occasion": combo.target_occasion,
                "season": combo.season,
                "is_favorite": combo.is_favorite,
                "times_worn": combo.times_worn,
                "user_rating": combo.user_rating,
                "user_notes": combo.user_notes,
                "created_at": combo.created_at.isoformat() if combo.created_at else None,
            }
            for combo in combinations
        ],
        "feedback": [
            {
                "id": fb.id,
                "outfit_id": fb.outfit_id,
                "rating": fb.rating,
                "feedback_type": fb.feedback_type,
                "comment": fb.comment,
                "accuracy_rating": fb.accuracy_rating,
                "helpfulness_rating": fb.helpfulness_rating,
                "created_at": fb.created_at.isoformat() if fb.created_at else None,
            }
            for fb in feedbacks
        ],
        "feature_quotas": [quota.to_dict() for quota in quotas],
        "feature_usage_summary": {
            "total": total_usage,
            "completed": completed_usage,
            "failed": failed_usage,
        },
    }


@router.get(
    "/export",
    response_model=Dict[str, Any],
    summary="Export user data",
    description="Export all personal data associated with this account (GDPR data portability)"
)
@limiter.limit("3/hour")
async def export_user_data(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Return a full export of the user's personal data"""
    return await _build_export_data(current_user, db)


@router.post(
    "/export/email",
    response_model=Dict[str, str],
    summary="Email data export",
    description="Send a complete GDPR data export as a JSON attachment to the user's registered email"
)
@limiter.limit("3/hour")
async def email_user_data_export(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Build and email the full GDPR export to the user's registered email address"""
    export_data = await _build_export_data(current_user, db)
    await email_service.send_data_export_email(current_user.email, current_user.name, export_data)
    return {"message": "Your data export has been sent to your email address."}


@router.get(
    "/style-preferences",
    response_model=StylePreferenceResponse,
    summary="Get style preferences", 
    description="Get current user's style preferences and fashion settings"
)
async def get_style_preferences(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get current user's style preferences, creating an empty record if none exists"""

    stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
    result = await db.execute(stmt)
    preferences = result.scalar_one_or_none()

    if not preferences:
        preferences = StylePreference(user_id=current_user.id)
        db.add(preferences)
        try:
            await db.commit()
            await db.refresh(preferences)
        except IntegrityError:
            # A concurrent request created the row first (user_id is unique)
            await db.rollback()
            result = await db.execute(stmt)
            preferences = result.scalar_one()

    return StylePreferenceResponse.model_validate(preferences)


@router.post(
    "/style-preferences",
    response_model=StylePreferenceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create style preferences",
    description="Create style preferences for current user"
)
async def create_style_preferences(
    preferences_data: StylePreferenceCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Create style preferences for current user"""
    
    # Check if preferences already exist
    stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
    result = await db.execute(stmt)
    existing_preferences = result.scalar_one_or_none()
    
    if existing_preferences:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Style preferences already exist. Use PUT to update them."
        )
    
    # Create new preferences
    preferences = StylePreference(
        user_id=current_user.id,
        **preferences_data.model_dump(exclude_unset=True)
    )
    
    db.add(preferences)
    await db.commit()
    await db.refresh(preferences)
    
    return StylePreferenceResponse.model_validate(preferences)


@router.put(
    "/style-preferences",
    response_model=StylePreferenceResponse,
    summary="Update style preferences",
    description="Update current user's style preferences"
)
async def update_style_preferences(
    preferences_update: StylePreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Update current user's style preferences"""
    
    # Get existing preferences
    stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
    result = await db.execute(stmt)
    preferences = result.scalar_one_or_none()
    
    if not preferences:
        # Create if doesn't exist
        preferences = StylePreference(
            user_id=current_user.id,
            **preferences_update.model_dump(exclude_unset=True)
        )
        db.add(preferences)
    else:
        # Update existing preferences
        update_data = preferences_update.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            if hasattr(preferences, field):
                setattr(preferences, field, value)
    
    await db.commit()
    await db.refresh(preferences)
    
    return StylePreferenceResponse.model_validate(preferences)


@router.delete(
    "/style-preferences",
    response_model=Dict[str, str],
    summary="Delete style preferences",
    description="Delete current user's style preferences"
)
async def delete_style_preferences(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Delete current user's style preferences"""
    
    stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
    result = await db.execute(stmt)
    preferences = result.scalar_one_or_none()
    
    if not preferences:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Style preferences not found"
        )
    
    await db.delete(preferences)
    await db.commit()
    
    return {"message": "Style preferences deleted successfully"}


@router.get(
    "/stats",
    response_model=Dict[str, Any],
    summary="Get user statistics",
    description="Get current user's activity statistics and metrics"
)
async def get_user_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get current user's statistics"""

    # Query actual counts from database
    total_outfits_stmt = select(func.count(Outfit.id)).where(Outfit.user_id == current_user.id)
    total_outfits_result = await db.execute(total_outfits_stmt)
    total_outfits = total_outfits_result.scalar() or 0

    favorite_outfits_stmt = select(func.count(Outfit.id)).where(
        Outfit.user_id == current_user.id,
        Outfit.is_favorite == True
    )
    favorite_outfits_result = await db.execute(favorite_outfits_stmt)
    favorite_outfits = favorite_outfits_result.scalar() or 0

    total_wardrobe_items_stmt = select(func.count(WardrobeItem.id)).where(WardrobeItem.user_id == current_user.id)
    total_wardrobe_items_result = await db.execute(total_wardrobe_items_stmt)
    total_wardrobe_items = total_wardrobe_items_result.scalar() or 0

    now = datetime.now(timezone.utc)
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    total_combinations_stmt = select(func.count(OutfitCombination.id)).where(
        OutfitCombination.user_id == current_user.id
    )
    total_combinations_result = await db.execute(total_combinations_stmt)
    total_combinations = total_combinations_result.scalar() or 0

    analysis_count_stmt = select(func.count(FeatureUsage.id)).where(
        FeatureUsage.user_id == current_user.id,
        FeatureUsage.status == UsageStatus.COMPLETED,
        FeatureUsage.created_at >= start_of_month,
    )
    analysis_count_result = await db.execute(analysis_count_stmt)
    analysis_count_this_month = analysis_count_result.scalar() or 0

    # Average score from last 10 completed analyses — reads from FeatureUsage to cover all routes
    recent_usage_stmt = (
        select(FeatureUsage.feature_type, FeatureUsage.output_data)
        .where(
            FeatureUsage.user_id == current_user.id,
            FeatureUsage.status == UsageStatus.COMPLETED,
            FeatureUsage.feature_type.in_([
                FeatureType.QUICK_SCORE,
                FeatureType.DETAILED_ANALYSIS,
            ]),
            FeatureUsage.output_data.isnot(None),
        )
        .order_by(desc(FeatureUsage.created_at))
        .limit(10)
    )
    recent_usage_result = await db.execute(recent_usage_stmt)
    recent_usage_rows = recent_usage_result.all()

    scores = []
    for feature_type, output_data in recent_usage_rows:
        score = None
        try:
            data = output_data or {}
            if feature_type == FeatureType.QUICK_SCORE:
                score = data.get("scores", {}).get("overall", {}).get("value")
            elif feature_type == FeatureType.DETAILED_ANALYSIS:
                score = (
                    data.get("analysis", {})
                        .get("overall_impression", {})
                        .get("vibe_score")
                )
        except Exception:
            pass
        if score is not None:
            try:
                scores.append(float(score))
            except (TypeError, ValueError):
                pass

    average_score = round(sum(scores) / len(scores), 2) if scores else 0.0

    return {
        "user_id": current_user.id,
        "account_created": current_user.created_at,
        "is_premium": current_user.is_premium,
        "total_outfits": total_outfits,
        "total_wardrobe_items": total_wardrobe_items,
        "total_combinations": total_combinations,
        "favorite_outfits": favorite_outfits,
        "analysis_count_this_month": analysis_count_this_month,
        "average_score": average_score,
        "scores_used_for_average": len(scores),
    }


@router.get(
    "/activity",
    response_model=Dict[str, Any],
    summary="Get user activity",
    description="Get current user's fashion activity metrics for profile display"
)
async def get_user_activity(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get current user's activity data - used by frontend ProfileScreen"""

    # Count total completed analyses across all routes (quick-score + detailed-analysis + legacy outfit analysis)
    analyzed_stmt = select(func.count(FeatureUsage.id)).where(
        FeatureUsage.user_id == current_user.id,
        FeatureUsage.status == UsageStatus.COMPLETED,
        FeatureUsage.feature_type.in_([
            FeatureType.QUICK_SCORE,
            FeatureType.DETAILED_ANALYSIS,
        ]),
    )
    analyzed_result = await db.execute(analyzed_stmt)
    analyzed_outfits_count = analyzed_result.scalar() or 0

    # Count saved/favorite outfits (still from Outfit table — only saved outfits are stored there)
    saved_outfits_stmt = select(func.count(Outfit.id)).where(
        Outfit.user_id == current_user.id,
        Outfit.is_favorite == True
    )
    saved_outfits_result = await db.execute(saved_outfits_stmt)
    saved_outfits_count = saved_outfits_result.scalar() or 0

    return {
        "analyzedOutfitsCount": analyzed_outfits_count,
        "savedOutfitsCount": saved_outfits_count,
        "user_id": current_user.id
    }


@router.get(
    "/history",
    response_model=List[OutfitResponse],
    summary="Get user history",
    description="Get user's outfit analysis history with optional filtering"
)
async def get_activity_history(
    filter: str = Query("all", description="Filter history by: all, today, week, month"),
    limit: int = Query(20, ge=1, le=50, description="Items per page (max 50)"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's outfit analysis history"""

    # Base query
    stmt = select(Outfit).where(Outfit.user_id == current_user.id)

    # Apply time filters
    now = datetime.now(timezone.utc)
    if filter == "today":
        start_of_day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        stmt = stmt.where(Outfit.created_at >= start_of_day)
    elif filter == "week":
        start_of_week = now - timedelta(days=7)
        stmt = stmt.where(Outfit.created_at >= start_of_week)
    elif filter == "month":
        start_of_month = now - timedelta(days=30)
        stmt = stmt.where(Outfit.created_at >= start_of_month)
    # "all" doesn't add any filter

    # Order by most recent first, then paginate
    stmt = stmt.order_by(desc(Outfit.created_at)).limit(limit).offset(offset)

    # Execute query
    result = await db.execute(stmt)
    outfits = result.scalars().all()

    # Convert to response schema
    return [OutfitResponse.model_validate(outfit) for outfit in outfits]


@router.get(
    "/score-history",
    response_model=Dict[str, Any],
    summary="Get style score history",
    description="Returns per-analysis style scores over time for charting"
)
async def get_score_history(
    limit: int = Query(30, ge=1, le=100, description="Max data points to return"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Return style score history from completed analyses (oldest-first for charting)"""
    from sqlalchemy import and_

    stmt = (
        select(FeatureUsage)
        .where(
            and_(
                FeatureUsage.user_id == current_user.id,
                FeatureUsage.status == UsageStatus.COMPLETED,
                FeatureUsage.feature_type.in_([
                    FeatureType.QUICK_SCORE,
                    FeatureType.DETAILED_ANALYSIS,
                ]),
                FeatureUsage.output_data.isnot(None),
            )
        )
        .order_by(desc(FeatureUsage.created_at))
        .limit(limit)
    )

    result = await db.execute(stmt)
    usages = result.scalars().all()

    history = []
    for usage in usages:
        score = None
        try:
            data = usage.output_data or {}
            if usage.feature_type == FeatureType.QUICK_SCORE:
                score = data.get("scores", {}).get("overall", {}).get("value")
            elif usage.feature_type == FeatureType.DETAILED_ANALYSIS:
                score = (
                    data.get("analysis", {})
                        .get("overall_impression", {})
                        .get("vibe_score")
                )
        except Exception:
            pass

        if score is not None:
            wardrobe_item_ids = data.get("wardrobe_item_ids", [])
            history.append({
                "date": usage.created_at.strftime("%b %d"),
                "score": round(float(score), 1),
                "feature_type": usage.feature_type.value,
                "wardrobe_item_ids": wardrobe_item_ids,
                "ts": int(usage.created_at.timestamp() * 1000),
            })

    # Reverse so oldest entry is first (left side of chart)
    history.reverse()
    return {"history": history}


@router.get(
    "/style-score",
    response_model=Dict[str, Any],
    summary="Get style score",
    description="Get the user's running style score calculated via EWMA over their last 30 analyses"
)
@limiter.limit("30/minute")
async def get_style_score(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Calculate the user's EWMA style score from their last 30 completed analyses."""
    from sqlalchemy import and_

    PERIOD_DAYS = 30
    LAMBDA = 0.3
    MIN_ANALYSES = 5

    stmt = (
        select(FeatureUsage)
        .where(
            and_(
                FeatureUsage.user_id == current_user.id,
                FeatureUsage.status == UsageStatus.COMPLETED,
                FeatureUsage.feature_type.in_([
                    FeatureType.QUICK_SCORE,
                    FeatureType.DETAILED_ANALYSIS,
                ]),
                FeatureUsage.output_data.isnot(None),
            )
        )
        .order_by(desc(FeatureUsage.created_at))
        .limit(PERIOD_DAYS)
    )
    result = await db.execute(stmt)
    usages = result.scalars().all()

    scored: list[tuple[float, datetime]] = []
    for usage in usages:
        score = None
        try:
            data = usage.output_data or {}
            if usage.feature_type == FeatureType.QUICK_SCORE:
                score = data.get("scores", {}).get("overall", {}).get("value")
            elif usage.feature_type == FeatureType.DETAILED_ANALYSIS:
                score = (
                    data.get("analysis", {})
                        .get("overall_impression", {})
                        .get("vibe_score")
                )
        except Exception:
            pass

        if score is not None:
            try:
                scored.append((float(score), usage.created_at))
            except (TypeError, ValueError):
                pass

    sample_size = len(scored)

    if sample_size < MIN_ANALYSES:
        return {
            "score": None,
            "sample_size": sample_size,
            "confidence": "insufficient",
        }

    if sample_size >= 25:
        confidence = "high"
    elif sample_size >= 10:
        confidence = "medium"
    else:
        confidence = "low"

    scores_oldest_first = [s for s, _ in reversed(scored)]
    ewma = scores_oldest_first[0]
    for s in scores_oldest_first[1:]:
        ewma = (1 - LAMBDA) * ewma + LAMBDA * s
    final_score = round(ewma)

    now = datetime.now(timezone.utc)
    cutoff_recent = now - timedelta(days=7)
    cutoff_prev = now - timedelta(days=14)

    def _aware(ts: datetime) -> datetime:
        return ts.replace(tzinfo=timezone.utc) if ts.tzinfo is None else ts

    recent_scores = [s for s, ts in scored if ts is not None and _aware(ts) >= cutoff_recent]
    prev_scores = [
        s for s, ts in scored
        if ts is not None and cutoff_prev <= _aware(ts) < cutoff_recent
    ]

    if recent_scores and prev_scores:
        trend = round(sum(recent_scores) / len(recent_scores) - sum(prev_scores) / len(prev_scores))
    else:
        trend = 0

    if trend > 0:
        trend_direction = "up"
    elif trend < 0:
        trend_direction = "down"
    else:
        trend_direction = "stable"

    return {
        "score": final_score,
        "trend": trend,
        "trend_direction": trend_direction,
        "confidence": confidence,
        "sample_size": sample_size,
        "period_days": PERIOD_DAYS,
    }


@router.get(
    "/preferences/recommendations",
    response_model=Dict[str, Any],
    summary="Get recommendation settings",
    description="Get user's AI recommendation preferences and settings"
)
async def get_recommendation_preferences(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's recommendation preferences"""
    
    stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
    result = await db.execute(stmt)
    preferences = result.scalar_one_or_none()
    
    if not preferences:
        return {
            "ai_analysis_enabled": True,
            "feedback_frequency": "normal",
            "recommendation_types": ["style", "color", "occasion"],
            "privacy_level": "standard"
        }
    
    ai_prefs = preferences.ai_analysis_preferences or {}
    feedback_prefs = preferences.feedback_preferences or {}
    
    return {
        "ai_analysis_enabled": ai_prefs.get("enabled", True),
        "feedback_frequency": feedback_prefs.get("frequency", "normal"),
        "recommendation_types": ai_prefs.get("types", ["style", "color", "occasion"]),
        "privacy_level": ai_prefs.get("privacy_level", "standard"),
        "style_preferences": preferences.preferred_styles,
        "color_preferences": preferences.favorite_colors
    }


@router.get(
    "/style-profile",
    response_model=Dict[str, Any],
    summary="Get style DNA profile",
    description="Returns the cached AI-generated personal style profile for the current user"
)
@limiter.limit("30/minute")
async def get_style_profile(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Return the user's Style DNA profile (null if not yet generated)."""
    result = await db.execute(
        select(StyleProfile).where(StyleProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        return {"profile": None}
    return {"profile": profile.to_dict()}


@router.get(
    "/weekly-report",
    response_model=Dict[str, Any],
    summary="Get weekly style report",
)
@limiter.limit("30/minute")
async def get_weekly_report(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns weekly style report for the current user.
    Uses data from the last 7 days.
    """
    from collections import Counter
    from app.services.ai_analysis_service import AIAnalysisService

    week_ago = datetime.now(timezone.utc) - timedelta(days=7)

    result = await db.execute(
        select(Outfit)
        .where(
            Outfit.user_id == current_user.id,
            Outfit.created_at >= week_ago,
            Outfit.quick_score_results.isnot(None)
        )
        .order_by(desc(Outfit.created_at))
    )
    weekly_outfits = result.scalars().all()

    if not weekly_outfits:
        return {"has_data": False, "message": "No outfits analysed this week"}

    best_outfit = max(
        weekly_outfits,
        key=lambda o: float(o.quick_score_results.get('overall_score', 0))
        if isinstance(o.quick_score_results, dict) else 0
    )
    best_score = float(best_outfit.quick_score_results.get('overall_score', 0)) \
        if isinstance(best_outfit.quick_score_results, dict) else 0

    scores = [
        float(o.quick_score_results.get('overall_score', 0))
        for o in weekly_outfits
        if isinstance(o.quick_score_results, dict)
        and o.quick_score_results.get('overall_score') is not None
    ]
    avg_score = round(sum(scores) / len(scores), 1) if scores else 0

    colors = []
    for outfit in weekly_outfits:
        if outfit.insights and isinstance(outfit.insights, dict):
            primary = outfit.insights.get('colors', {})
            if isinstance(primary, dict):
                color = primary.get('primary') or primary.get('dominant')
                if color:
                    colors.append(color)

    most_used_color = Counter(colors).most_common(1)[0][0] if colors else None

    summary_text = (
        f"User analysed {len(weekly_outfits)} outfits this week. "
        f"Average score: {avg_score}/10. Best score: {best_score}/10. "
        f"Most worn color: {most_used_color or 'varied'}. "
        f"Streak: {current_user.current_streak} days."
    )

    ai_service = AIAnalysisService()
    tip_prompt = (
        f"{summary_text} "
        f"Give ONE short, specific, actionable style tip for next week (max 25 words). "
        f"Make it warm, practical, and based on the data. No jargon."
    )

    try:
        weekly_tip = await ai_service._make_claude_text_request(
            prompt=tip_prompt,
            model=get_settings().CLAUDE_FAST_MODEL,
            max_tokens=60,
        )
    except Exception as e:
        logger.warning(f"Claude API failed for weekly tip (user {current_user.id}): {e}")
        weekly_tip = "Try mixing your most successful color combination from this week into a new outfit."

    return {
        "has_data": True,
        "outfits_analysed": len(weekly_outfits),
        "average_score": avg_score,
        "best_score": best_score,
        "best_outfit_id": best_outfit.id,
        "most_used_color": most_used_color,
        "current_streak": current_user.current_streak,
        "weekly_tip": weekly_tip.strip(),
    }