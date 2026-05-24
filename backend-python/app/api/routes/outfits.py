"""
Outfit analysis endpoints
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, and_, func
from typing import Dict, Any, Optional, List
from datetime import datetime, timezone
import json
import base64
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.core.limiter import limiter
from app.api.dependencies.auth import get_current_user
from app.models.user import User
from app.models.outfit import Outfit
from app.models.wardrobe_item import WardrobeItem
from app.models.style_preference import StylePreference
from app.schemas.outfit import (
    OutfitAnalysisRequest,
    OutfitAnalysisResponse,
    OutfitCreate,
    OutfitUpdate,
    OutfitResponse,
    OutfitListResponse,
    ImageUploadResponse
)
from app.services.ai_analysis_service import AIAnalysisService
from app.services.image_service import ImageService
from app.models.feature_quota import FeatureQuota, FeatureType, QuotaPeriod

logger = logging.getLogger(__name__)
router = APIRouter()


def _base_type(raw: str) -> str:
    """Extract core garment noun — last word of AI description.
    'Orange nike sneakers' → 'sneakers', 'slim fit jeans' → 'jeans'."""
    words = (raw or '').lower().strip().split()
    return words[-1] if words else 'unknown'


def _base_color(raw: str) -> str:
    """Take first color word to absorb 'bright orange' vs 'orange' variance."""
    words = (raw or '').lower().strip().split()
    return words[0] if words else 'unknown'


async def _upsert_wardrobe_item(
    db: AsyncSession, user_id: int, outfit_id: int, item_data: dict, image_hash: str = None
) -> WardrobeItem:
    """Find existing wardrobe item by fuzzy identity and increment wear_count, or create new.
    Matches on category + base garment noun (last word of type) + base color (first word)."""
    raw_type = item_data.get('type') or item_data.get('item_type', '')
    base_t = _base_type(raw_type)
    base_c = _base_color(item_data.get('color') or 'unknown')
    result = await db.execute(
        select(WardrobeItem).where(
            and_(
                WardrobeItem.user_id == user_id,
                WardrobeItem.item_category == item_data['category'],
                func.lower(WardrobeItem.item_type).like(f'%{base_t}'),
                func.lower(WardrobeItem.primary_color).like(f'{base_c}%'),
            )
        ).limit(1)
    )
    existing = result.scalar_one_or_none()
    if existing:
        existing.wear_count = (existing.wear_count or 0) + 1
        existing.last_worn_date = datetime.now(timezone.utc)
        return existing
    item = WardrobeItem(
        user_id=user_id,
        outfit_id=outfit_id,
        item_type=item_data.get('type', raw_type),
        item_category=item_data['category'],
        primary_color=item_data.get('color', 'unknown'),
        primary_color_hex=item_data.get('color_hex'),
        pattern=item_data.get('pattern', 'solid'),
        material=item_data.get('material_estimate'),
        formality_level=item_data.get('formality', 'casual'),
        fit_style=item_data.get('fit_style', 'regular'),
        ai_attributes={'confidence': item_data.get('confidence', 0.8)},
        wear_count=1,
        last_worn_date=datetime.now(timezone.utc),
        image_hash=image_hash,
    )
    db.add(item)
    return item


async def _find_existing_outfit(db: AsyncSession, user_id: int, image_hash: str) -> Optional[Outfit]:
    """Return an existing Outfit with the same image_hash for this user, or None."""
    if not image_hash:
        return None
    result = await db.execute(
        select(Outfit).where(
            Outfit.user_id == user_id,
            Outfit.image_hash == image_hash
        ).order_by(Outfit.created_at.desc()).limit(1)
    )
    return result.scalars().first()


# --- Quota limits for outfit analysis ---
OUTFIT_ANALYSIS_DAILY_LIMIT_FREE = 5
OUTFIT_ANALYSIS_DAILY_LIMIT_PREMIUM = 50


async def _check_and_increment_outfit_quota(db: AsyncSession, user: User) -> int:
    """
    Check and increment the daily outfit analysis quota for a user.
    Returns remaining quota after increment.
    Raises HTTPException 429 if quota is exceeded.
    """
    limit = OUTFIT_ANALYSIS_DAILY_LIMIT_PREMIUM if user.is_premium else OUTFIT_ANALYSIS_DAILY_LIMIT_FREE

    result = await db.execute(
        select(FeatureQuota).where(
            and_(
                FeatureQuota.user_id == user.id,
                FeatureQuota.feature_type == FeatureType.DETAILED_ANALYSIS
            )
        )
    )
    quota = result.scalar_one_or_none()

    if quota:
        # Auto-reset if period has passed
        if quota.next_reset_at and datetime.now(timezone.utc) >= quota.next_reset_at:
            quota.reset_quota()
        # Sync limit in case tier changed
        if quota.quota_limit != limit:
            quota.quota_limit = limit
    else:
        quota = FeatureQuota(
            user_id=user.id,
            feature_type=FeatureType.DETAILED_ANALYSIS,
            quota_limit=limit,
            reset_period=QuotaPeriod.DAILY,
            is_premium_feature=False,
            cost_per_use=0.05,
        )
        quota.reset_quota()
        db.add(quota)
        await db.commit()
        await db.refresh(quota)

    if quota.is_quota_exceeded:
        raise HTTPException(
            status_code=429,
            detail={
                "error": "quota_exceeded",
                "feature": "outfit_analysis",
                "message": f"Daily outfit analysis limit reached ({limit}/day). Resets tomorrow.",
                "used": quota.used_count,
                "limit": quota.quota_limit,
                "reset_at": quota.next_reset_at.isoformat() if quota.next_reset_at else None,
                "upgrade_message": "Upgrade to Premium for 50 analyses per day.",
            }
        )

    quota.increment_usage(0.05)
    await db.commit()
    return quota.remaining_quota


def _build_outfit_insights(analysis_data: dict, confidence_score: float) -> dict:
    """Map Claude's analysis response keys to the OutfitInsights schema."""
    style_breakdown = analysis_data.get('style_breakdown', {})
    color_info = analysis_data.get('color_analysis', {})
    fit_proportion = analysis_data.get('fit_proportion', {})
    trend_alignment = analysis_data.get('trend_alignment', {})
    occasions_suited = analysis_data.get('occasions_suited', [])
    palette_colors = color_info.get('palette', {}).get('colors', [])

    primary = palette_colors[0] if palette_colors else {}
    primary_hex = primary.get('hex', '#000000')
    if not primary_hex or len(primary_hex) != 7:
        primary_hex = '#000000'

    accents = []
    for c in palette_colors[1:]:
        h = c.get('hex', '#000000')
        if h and len(h) == 7:
            accents.append({'name': c.get('name', 'unknown'), 'hex': h})

    keywords = style_breakdown.get('aesthetic_keywords', [])
    occasion_names = [o.get('name', '') for o in occasions_suited if o.get('name')]
    combined = ' '.join(keywords + occasion_names).lower()
    if any(w in combined for w in ['formal', 'black tie', 'gala']):
        formality = 'formal'
    elif any(w in combined for w in ['business', 'professional', 'office', 'work']):
        formality = 'business'
    elif any(w in combined for w in ['smart casual', 'smart', 'semi']):
        formality = 'smart-casual'
    else:
        formality = 'casual'

    fashion_score = trend_alignment.get('fashion_forward_score', 7.0)
    longevity_score = trend_alignment.get('longevity_score', 7.0)
    first_occasion_score = occasions_suited[0].get('score', 8.0) if occasions_suited else 8.0

    return {
        'style_assessment': {
            'primary_style': style_breakdown.get('primary_category', 'casual'),
            'style_confidence': round(min(confidence_score, 1.0), 2),
            'style_notes': ', '.join(keywords),
        },
        'color_analysis': {
            'primary_color': {'name': primary.get('name', 'unknown'), 'hex': primary_hex},
            'accent_colors': accents,
            'color_harmony': round(min(fashion_score / 10.0, 1.0), 2),
            'color_notes': color_info.get('color_theory', {}).get('explanation', ''),
        },
        'fit_analysis': {
            'fit_rating': round(min(longevity_score / 10.0, 1.0), 2),
            'silhouette': fit_proportion.get('silhouette', 'standard'),
            'fit_notes': fit_proportion.get('analysis', ''),
        },
        'occasion_analysis': {
            'formality_level': formality,
            'suitable_occasions': occasion_names,
            'season': 'all-season',
            'appropriateness_rating': round(min(first_occasion_score / 10.0, 1.0), 2),
        },
    }


@router.post(
    "/analyze",
    response_model=OutfitAnalysisResponse,
    summary="Analyze outfit from image",
    description="Upload an image and get AI-powered fashion analysis with style insights and suggestions"
)
@limiter.limit("10/minute")
async def analyze_outfit(
    request: Request,
    image: UploadFile = File(..., description="Outfit image file"),
    analysis_request: str = Form(..., description="JSON string with analysis parameters"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Analyze outfit from uploaded image"""
    
    try:
        # Parse analysis parameters
        try:
            request_data = json.loads(analysis_request)
            analysis_params = OutfitAnalysisRequest(**request_data)
        except (json.JSONDecodeError, ValueError) as e:
            logger.warning("Failed to parse analysis parameters: %s", e)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid analysis parameters."
            )

        # Validate image file
        if not image.content_type or not image.content_type.startswith('image/'):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File must be an image"
            )

        # Check daily quota before doing any AI work
        await _check_and_increment_outfit_quota(db, current_user)

        # Read image data
        image_data = await image.read()

        # Process image
        image_service = ImageService()
        upload_result = await image_service.process_upload(image_data, image.filename or "outfit.jpg")

        if not upload_result['success']:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=upload_result['message']
            )
        
        # Get user style preferences if requested
        user_preferences = None
        if analysis_params.use_preferences:
            stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
            result = await db.execute(stmt)
            prefs = result.scalar_one_or_none()
            if prefs:
                user_preferences = {
                    'preferred_styles': prefs.preferred_styles,
                    'favorite_colors': prefs.favorite_colors,
                    'common_occasions': prefs.common_occasions,
                    'lifestyle': prefs.lifestyle
                }
        
        # Perform AI analysis (using in-memory image data)
        ai_service = AIAnalysisService()
        analysis_result = await ai_service.analyze_outfit(upload_result['image_data'], user_preferences)
        
        if not analysis_result['success']:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=analysis_result['message']
            )
        
        # Save outfit record to database (NO IMAGE PATH - privacy first)
        image_hash = analysis_result.get('image_hash')
        existing_outfit = await _find_existing_outfit(db, current_user.id, image_hash)

        if existing_outfit:
            existing_outfit.insights = analysis_result['analysis'].get('insights', {})
            existing_outfit.suggestions = analysis_result['analysis'].get('suggestions', [])
            existing_outfit.analysis_confidence = analysis_result['confidence_score']
            outfit = existing_outfit
        else:
            outfit = Outfit(
                user_id=current_user.id,
                image_path=None,  # No storage - photos stay on user's device
                occasion=analysis_params.occasion,
                insights=analysis_result['analysis'].get('insights', {}),
                suggestions=analysis_result['analysis'].get('suggestions', []),
                analysis_confidence=analysis_result['confidence_score'],
                ai_processing_status='completed',
                uses_local_storage=True,
                image_hash=image_hash,
            )
            db.add(outfit)

        await db.commit()
        await db.refresh(outfit)

        # Upsert wardrobe items — same physical garment seen again increments wear_count
        for item_data in analysis_result['wardrobe_items']:
            await _upsert_wardrobe_item(db, current_user.id, outfit.id, item_data, image_hash=image_hash)

        await db.commit()

        # Format response — map Claude's keys to the OutfitAnalysisResponse schema
        analysis_data = analysis_result['analysis']
        vibe_score = analysis_data.get('overall_impression', {}).get('vibe_score', 7.0)
        return OutfitAnalysisResponse(
            success=True,
            outfit_detected=analysis_data.get('outfit_detected', True),
            overall_rating=round(min(vibe_score / 10.0, 1.0), 2),
            confidence_score=analysis_result['confidence_score'],
            insights=_build_outfit_insights(analysis_data, analysis_result['confidence_score']),
            wardrobe_items=analysis_result['wardrobe_items'],
            suggestions=analysis_data.get('suggestions', []),
            processing_info=analysis_result.get('processing_info'),
            outfit_id=outfit.id
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Outfit analysis failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Analysis failed. Please try again."
        )


@router.get(
    "/",
    response_model=OutfitListResponse,
    summary="List user's outfits",
    description="Get paginated list of user's outfit analyses"
)
async def get_outfits(
    page: int = 1,
    per_page: int = 20,
    occasion: Optional[str] = None,
    is_favorite: Optional[bool] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's outfit analyses with filtering and pagination"""
    
    # Build query
    stmt = select(Outfit).where(Outfit.user_id == current_user.id)
    
    # Apply filters
    if occasion:
        stmt = stmt.where(Outfit.occasion == occasion)
    if is_favorite is not None:
        stmt = stmt.where(Outfit.is_favorite == is_favorite)
    
    # Count total
    count_stmt = select(Outfit).where(Outfit.user_id == current_user.id)
    if occasion:
        count_stmt = count_stmt.where(Outfit.occasion == occasion)
    if is_favorite is not None:
        count_stmt = count_stmt.where(Outfit.is_favorite == is_favorite)
    
    count_result = await db.execute(count_stmt)
    total = len(count_result.scalars().all())
    
    # Apply pagination and ordering
    offset = (page - 1) * per_page
    stmt = stmt.order_by(desc(Outfit.created_at)).offset(offset).limit(per_page)
    
    result = await db.execute(stmt)
    outfits = result.scalars().all()
    
    return OutfitListResponse(
        outfits=[OutfitResponse.model_validate(outfit) for outfit in outfits],
        total=total,
        page=page,
        per_page=per_page,
        has_next=total > page * per_page
    )


class SaveToLookbookRequest(BaseModel):
    image_url: Optional[str] = Field(None, max_length=2048)
    style: Optional[str] = Field(None, max_length=100)
    style_elements: Optional[List[str]] = Field(default_factory=list)
    colors: Optional[List[Any]] = []  # accepts both strings and {name, hex} objects
    suggestions: Optional[List[str]] = Field(default_factory=list)
    overall_score: Optional[float] = Field(None, ge=0, le=10)
    overall_impression: Optional[str] = Field(None, max_length=2000)  # narrative text from Claude
    overall_tone: Optional[List[str]] = Field(default_factory=list)
    occasions_suited: Optional[List[str]] = Field(default_factory=list)
    feature_type: Optional[str] = Field(None, max_length=50)  # 'quick_score' or 'detailed_analysis'
    outfit_id: Optional[int] = Field(None, description="ID of existing outfit from analysis — avoids duplicate creation")
    image_hash: Optional[str] = Field(None, max_length=64)
    wardrobe_items: Optional[List[dict]] = Field(default_factory=list)


@router.post(
    "/save",
    response_model=Dict[str, Any],
    summary="Save outfit to lookbook",
    description="Save an outfit directly to the lookbook without running AI analysis"
)
async def save_outfit_to_lookbook(
    save_request: SaveToLookbookRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Save an outfit record directly to the lookbook (no image analysis)"""
    new_insights = {
        "style": {
            "category": save_request.style or "Saved Outfit",
            "elements": save_request.style_elements or [],
        },
        "colors": {"secondary": save_request.colors or []},
        "suggestions": save_request.suggestions or [],
        "overall_score": save_request.overall_score,
        "overall_impression": save_request.overall_impression,
        "overall_tone": save_request.overall_tone or [],
        "occasions_suited": save_request.occasions_suited or [],
        "feature_type": save_request.feature_type,
    }

    outfit: Optional[Outfit] = None

    # Step 1: look up by outfit_id supplied by the caller (most reliable path)
    if save_request.outfit_id is not None:
        result = await db.execute(
            select(Outfit).where(
                Outfit.id == save_request.outfit_id,
                Outfit.user_id == current_user.id,
            )
        )
        outfit = result.scalar_one_or_none()
        if outfit:
            outfit.is_favorite = True
            if save_request.image_url:
                outfit.local_photo_reference = save_request.image_url
            # Overwrite insights only when the incoming data is richer
            existing_score = (outfit.insights or {}).get("overall_score")
            incoming_score = save_request.overall_score
            if incoming_score is not None and (existing_score is None or incoming_score >= existing_score):
                outfit.insights = new_insights
                outfit.suggestions = save_request.suggestions or []

    # Step 2: fall back to image_hash dedup when no outfit_id was provided or not found
    if outfit is None and save_request.image_hash:
        outfit = await _find_existing_outfit(db, current_user.id, save_request.image_hash)
        if outfit:
            outfit.is_favorite = True
            if save_request.image_url:
                outfit.local_photo_reference = save_request.image_url
            existing_score = (outfit.insights or {}).get("overall_score")
            incoming_score = save_request.overall_score
            if incoming_score is not None and (existing_score is None or incoming_score >= existing_score):
                outfit.insights = new_insights
                outfit.suggestions = save_request.suggestions or []

    # Step 3: only create a new record when no existing outfit was located
    if outfit is None:
        outfit = Outfit(
            user_id=current_user.id,
            image_path=None,
            local_photo_reference=save_request.image_url,
            uses_local_storage=True,
            is_favorite=True,
            ai_processing_status="completed",
            image_hash=save_request.image_hash,
            insights=new_insights,
            suggestions=save_request.suggestions or [],
        )
        db.add(outfit)

    await db.commit()
    await db.refresh(outfit)

    # Upsert wardrobe items supplied by the caller (if any)
    for item_data in (save_request.wardrobe_items or []):
        await _upsert_wardrobe_item(
            db, current_user.id, outfit.id, item_data,
            image_hash=save_request.image_hash,
        )

    await db.commit()
    return {"success": True, "outfit_id": outfit.id, "is_favorite": True}


@router.get(
    "/lookbook",
    response_model=Dict[str, Any],
    summary="Get user's outfit lookbook",
    description="Get a curated lookbook of user's favorite outfits and style combinations"
)
async def get_lookbook(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's outfit lookbook"""
    
    # Get favorite outfits
    stmt = select(Outfit).where(
        Outfit.user_id == current_user.id,
        Outfit.is_favorite == True
    ).order_by(desc(Outfit.created_at)).limit(20)
    
    result = await db.execute(stmt)
    favorite_outfits = result.scalars().all()
    
    # Get recent outfits
    recent_stmt = select(Outfit).where(
        Outfit.user_id == current_user.id
    ).order_by(desc(Outfit.created_at)).limit(10)
    
    recent_result = await db.execute(recent_stmt)
    recent_outfits = recent_result.scalars().all()
    
    return {
        "favorites": [OutfitResponse.model_validate(outfit) for outfit in favorite_outfits],
        "recent": [OutfitResponse.model_validate(outfit) for outfit in recent_outfits],
        "total_favorites": len(favorite_outfits),
        "total_outfits": len(recent_outfits)
    }


@router.get(
    "/{outfit_id}",
    response_model=OutfitResponse,
    summary="Get specific outfit",
    description="Get detailed information about a specific outfit analysis"
)
async def get_outfit(
    outfit_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get specific outfit analysis"""
    
    stmt = select(Outfit).where(
        Outfit.id == outfit_id,
        Outfit.user_id == current_user.id
    )
    result = await db.execute(stmt)
    outfit = result.scalar_one_or_none()
    
    if not outfit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Outfit not found"
        )
    
    return OutfitResponse.model_validate(outfit)


@router.put(
    "/{outfit_id}",
    response_model=OutfitResponse,
    summary="Update outfit",
    description="Update outfit details like occasion, favorite status, or notes"
)
async def update_outfit(
    outfit_id: int,
    outfit_update: OutfitUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Update outfit details"""
    
    stmt = select(Outfit).where(
        Outfit.id == outfit_id,
        Outfit.user_id == current_user.id
    )
    result = await db.execute(stmt)
    outfit = result.scalar_one_or_none()
    
    if not outfit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Outfit not found"
        )
    
    # Update fields
    update_data = outfit_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if hasattr(outfit, field):
            setattr(outfit, field, value)
    
    await db.commit()
    await db.refresh(outfit)
    
    return OutfitResponse.model_validate(outfit)


@router.delete(
    "/{outfit_id}",
    response_model=Dict[str, str],
    summary="Delete outfit",
    description="Delete an outfit analysis and associated wardrobe items"
)
async def delete_outfit(
    outfit_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Delete outfit analysis"""
    
    stmt = select(Outfit).where(
        Outfit.id == outfit_id,
        Outfit.user_id == current_user.id
    )
    result = await db.execute(stmt)
    outfit = result.scalar_one_or_none()
    
    if not outfit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Outfit not found"
        )
    
    # Delete associated wardrobe items
    wardrobe_stmt = select(WardrobeItem).where(WardrobeItem.outfit_id == outfit_id)
    wardrobe_result = await db.execute(wardrobe_stmt)
    wardrobe_items = wardrobe_result.scalars().all()
    
    for item in wardrobe_items:
        await db.delete(item)
    
    # Delete outfit
    await db.delete(outfit)
    await db.commit()
    
    # Clean up image file
    if outfit.image_path:
        image_service = ImageService()
        await image_service.delete_image(outfit.image_path)
    
    return {"message": "Outfit deleted successfully"}


@router.post(
    "/{outfit_id}/favorite",
    response_model=Dict[str, Any],
    summary="Toggle outfit favorite",
    description="Add or remove outfit from favorites"
)
async def toggle_favorite(
    outfit_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Toggle outfit favorite status"""
    
    stmt = select(Outfit).where(
        Outfit.id == outfit_id,
        Outfit.user_id == current_user.id
    )
    result = await db.execute(stmt)
    outfit = result.scalar_one_or_none()
    
    if not outfit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Outfit not found"
        )
    
    outfit.is_favorite = not outfit.is_favorite
    await db.commit()
    
    return {
        "message": f"Outfit {'added to' if outfit.is_favorite else 'removed from'} favorites",
        "is_favorite": outfit.is_favorite
    }


@router.get(
    "/{outfit_id}/wardrobe-items",
    response_model=List[Dict[str, Any]],
    summary="Get outfit wardrobe items",
    description="Get individual wardrobe items identified in this outfit"
)
async def get_outfit_wardrobe_items(
    outfit_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get wardrobe items from outfit analysis"""
    
    # Verify outfit ownership
    outfit_stmt = select(Outfit).where(
        Outfit.id == outfit_id,
        Outfit.user_id == current_user.id
    )
    outfit_result = await db.execute(outfit_stmt)
    outfit = outfit_result.scalar_one_or_none()
    
    if not outfit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Outfit not found"
        )
    
    # Get wardrobe items
    stmt = select(WardrobeItem).where(WardrobeItem.outfit_id == outfit_id)
    result = await db.execute(stmt)
    items = result.scalars().all()
    
    return [item.to_dict() for item in items]


@router.post(
    "/upload-image",
    response_model=ImageUploadResponse,
    summary="Upload image for analysis",
    description="Upload an image file and get upload confirmation"
)
async def upload_image(
    image: UploadFile = File(..., description="Image file to upload"),
    current_user: User = Depends(get_current_user)
):
    """Upload image file for outfit analysis"""
    
    # Validate image file
    if not image.content_type or not image.content_type.startswith('image/'):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File must be an image"
        )
    
    try:
        # Read and process image
        image_data = await image.read()
        
        image_service = ImageService()
        result = await image_service.process_upload(image_data, image.filename or "outfit.jpg")
        
        if not result['success']:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=result['message']
            )
        
        return ImageUploadResponse(
            success=True,
            file_id=result['file_id'],
            filename=result['filename'],
            file_size=result['file_size'],
            image_url=image_service.get_image_url(result['relative_path']),
            message="Image uploaded successfully"
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Image upload failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Image upload failed. Please try again."
        )


class Base64AnalysisRequest(BaseModel):
    image_data: str = Field(..., max_length=10_000_000)  # ~7.5 MB raw image
    occasion: Optional[str] = Field(None, max_length=100)
    use_preferences: bool = True


@router.post(
    "/analyze-base64",
    response_model=OutfitAnalysisResponse,
    summary="Analyze outfit from base64 image",
    description="Upload base64 encoded image and get AI-powered fashion analysis"
)
@limiter.limit("10/minute")
async def analyze_outfit_base64(
    request: Request,
    body: Base64AnalysisRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Analyze outfit from base64 encoded image"""

    try:
        # Check daily quota before doing any AI work
        await _check_and_increment_outfit_quota(db, current_user)

        # Decode base64 image
        try:
            if ',' in body.image_data:
                # Remove data URL prefix if present
                base64_data = body.image_data.split(',')[1]
            else:
                base64_data = body.image_data
                
            image_bytes = base64.b64decode(base64_data)
        except Exception as e:
            logger.warning("Invalid base64 image data: %s", e)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid base64 image data."
            )
        
        # Process image
        image_service = ImageService()
        upload_result = await image_service.process_upload(image_bytes, "outfit_base64.jpg")
        
        if not upload_result['success']:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=upload_result['message']
            )
        
        # Get user style preferences if requested
        user_preferences = None
        if body.use_preferences:
            stmt = select(StylePreference).where(StylePreference.user_id == current_user.id)
            result = await db.execute(stmt)
            prefs = result.scalar_one_or_none()
            if prefs:
                user_preferences = {
                    'preferred_styles': prefs.preferred_styles,
                    'favorite_colors': prefs.favorite_colors,
                    'common_occasions': prefs.common_occasions,
                    'lifestyle': prefs.lifestyle
                }

        # Perform AI analysis
        ai_service = AIAnalysisService()
        analysis_result = await ai_service.analyze_outfit(image_bytes, user_preferences)

        if not analysis_result['success']:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=analysis_result['message']
            )

        # Save outfit record to database
        image_hash = analysis_result.get('image_hash') or upload_result.get('file_hash')
        existing_outfit = await _find_existing_outfit(db, current_user.id, image_hash)

        if existing_outfit:
            existing_outfit.insights = analysis_result['analysis'].get('insights', {})
            existing_outfit.suggestions = analysis_result['analysis'].get('suggestions', [])
            existing_outfit.analysis_confidence = analysis_result['confidence_score']
            outfit = existing_outfit
        else:
            outfit = Outfit(
                user_id=current_user.id,
                image_path=upload_result['storage_path'],
                occasion=body.occasion,
                insights=analysis_result['analysis'].get('insights', {}),
                suggestions=analysis_result['analysis'].get('suggestions', []),
                analysis_confidence=analysis_result['confidence_score'],
                ai_processing_status='completed',
                uses_local_storage=True,
                image_hash=image_hash,
            )
            db.add(outfit)

        await db.commit()
        await db.refresh(outfit)

        # Upsert wardrobe items — same physical garment seen again increments wear_count
        for item_data in analysis_result['wardrobe_items']:
            await _upsert_wardrobe_item(db, current_user.id, outfit.id, item_data, image_hash=image_hash)

        await db.commit()

        # Format response — map Claude's keys to the OutfitAnalysisResponse schema
        analysis_data = analysis_result['analysis']
        vibe_score = analysis_data.get('overall_impression', {}).get('vibe_score', 7.0)
        return OutfitAnalysisResponse(
            success=True,
            outfit_detected=analysis_data.get('outfit_detected', True),
            overall_rating=round(min(vibe_score / 10.0, 1.0), 2),
            confidence_score=analysis_result['confidence_score'],
            insights=_build_outfit_insights(analysis_data, analysis_result['confidence_score']),
            wardrobe_items=analysis_result['wardrobe_items'],
            suggestions=analysis_data.get('suggestions', []),
            processing_info=analysis_result.get('processing_info'),
            outfit_id=outfit.id
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Base64 outfit analysis failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Analysis failed. Please try again."
        )