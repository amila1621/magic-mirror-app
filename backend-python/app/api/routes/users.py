"""
User management endpoints
"""

from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, desc
from typing import Dict, Any, List
from datetime import datetime, timedelta

from app.core.database import get_db
from app.api.dependencies.auth import get_current_user
from app.models.user import User
from app.models.style_preference import StylePreference
from app.models.outfit import Outfit
from app.models.wardrobe_item import WardrobeItem
from app.schemas.user import (
    UserUpdate,
    UserProfile,
    StylePreferenceCreate,
    StylePreferenceUpdate,
    StylePreferenceResponse
)
from app.schemas.outfit import OutfitResponse

router = APIRouter()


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
    "/profile",
    response_model=Dict[str, str],
    summary="Delete user account",
    description="Permanently delete current user's account and all associated data"
)
async def delete_account(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Delete current user's account"""
    
    # In a real implementation, you might:
    # 1. Soft delete (mark as inactive)
    # 2. Schedule for hard deletion after a grace period
    # 3. Remove associated data (outfits, wardrobe, etc.)
    # 4. Send confirmation email
    
    # For now, mark as inactive
    current_user.is_active = False
    await db.commit()
    
    return {"message": "Account deletion initiated. You will receive a confirmation email."}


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
    """Get current user's style preferences"""
    
    stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
    result = await db.execute(stmt)
    preferences = result.scalar_one_or_none()
    
    if not preferences:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Style preferences not found. Please create your preferences first."
        )
    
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

    return {
        "user_id": current_user.id,
        "account_created": current_user.created_at,
        "is_premium": current_user.is_premium,
        "total_outfits": total_outfits,
        "total_wardrobe_items": total_wardrobe_items,
        "total_combinations": 0,  # TODO: Query actual count from combinations table
        "favorite_outfits": favorite_outfits,
        "analysis_count_this_month": 0,  # TODO: Query actual count with date filter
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

    # Count total analyzed outfits
    analyzed_outfits_stmt = select(func.count(Outfit.id)).where(Outfit.user_id == current_user.id)
    analyzed_outfits_result = await db.execute(analyzed_outfits_stmt)
    analyzed_outfits_count = analyzed_outfits_result.scalar() or 0

    # Count saved/favorite outfits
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's outfit analysis history"""

    # Base query
    stmt = select(Outfit).where(Outfit.user_id == current_user.id)

    # Apply time filters
    now = datetime.utcnow()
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

    # Order by most recent first
    stmt = stmt.order_by(desc(Outfit.created_at))

    # Execute query
    result = await db.execute(stmt)
    outfits = result.scalars().all()

    # Convert to response schema
    return [OutfitResponse.model_validate(outfit) for outfit in outfits]


@router.post(
    "/upgrade",
    response_model=Dict[str, Any],
    summary="Upgrade to premium",
    description="Upgrade current user to premium subscription"
)
async def upgrade_to_premium(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Upgrade user to premium subscription"""
    
    if current_user.is_premium:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is already premium"
        )
    
    # In a real implementation, you would:
    # 1. Process payment with Stripe/other payment processor
    # 2. Update user's premium status
    # 3. Set expiration date
    # 4. Send confirmation email
    
    # For now, just mark as premium
    current_user.is_premium = True
    await db.commit()
    
    return {
        "message": "Successfully upgraded to premium",
        "is_premium": True,
        "features_unlocked": [
            "Unlimited outfit analyses",
            "Advanced style recommendations",
            "Wardrobe organization tools",
            "Premium support"
        ]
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