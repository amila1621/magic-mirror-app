"""
Feature-based AI Analysis endpoints

New endpoint structure:
- /api/analyze/quick - MMFashion quick scoring
- /api/analyze/detailed - Claude detailed analysis  
- /api/analyze/search - FashionCLIP style search
- /api/analyze/tryon - Virtual try-on processing
"""

from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, and_, func
from typing import Dict, Any, Literal, Optional, List
import json
import base64
import uuid
from pydantic import BaseModel, Field
from datetime import datetime, timezone

from app.core.config import get_settings
from app.core.database import get_db
from app.api.dependencies.auth import get_current_user
from app.models.user import User
from app.models.outfit import Outfit
from app.models.wardrobe_item import WardrobeItem
from app.models.feature_quota import FeatureType, FeatureQuota
from app.models.feature_usage import FeatureUsage, UsageStatus
from app.services.feature_router import (
    feature_router, 
    RoutingRequest, 
    RoutingStrategy, 
    ModelCapability
)
from app.services.ai_analysis_service import AIAnalysisService
from app.services.image_service import ImageService
from app.services.fashn_service import FashnService, TryOnError
from app.services.streak_service import StreakService
import logging

logger = logging.getLogger(__name__)
router = APIRouter()

from app.core.limiter import limiter


def _trunc(val, max_len):
    return str(val)[:max_len] if val else None


def _base_type(raw: str) -> str:
    """Extract the core garment noun — last word of the AI description.
    'Orange nike sneakers' → 'sneakers', 'slim fit jeans' → 'jeans'."""
    words = (raw or "").lower().strip().split()
    return words[-1] if words else "unknown"


def _base_color(raw: str) -> str:
    """Take the first color word to absorb 'bright orange' vs 'orange' variance."""
    words = (raw or "").lower().strip().split()
    return words[0] if words else "unknown"


async def _upsert_wardrobe_item_analyze(
    db: AsyncSession, user_id: int, item_data: dict, image_hash: str = None
) -> WardrobeItem:
    """Find existing wardrobe item by fuzzy identity and increment wear_count, or create new.
    Matches on category + base garment noun (last word of type) + base color (first word)."""
    raw_type = item_data.get("type") or item_data.get("item_type")
    if not raw_type:
        return None
    category = item_data.get("category", "other")
    base_t = _base_type(raw_type)       # e.g. "sneakers"
    base_c = _base_color(item_data.get("color") or "unknown")  # e.g. "orange"

    # Match: same category + stored item_type ends with the base noun + stored color starts with base color
    result = await db.execute(
        select(WardrobeItem).where(
            and_(
                WardrobeItem.user_id == user_id,
                WardrobeItem.item_category == category,
                func.lower(WardrobeItem.item_type).like(f"%{base_t}"),
                func.lower(WardrobeItem.primary_color).like(f"{base_c}%"),
            )
        ).limit(1)
    )
    existing = result.scalar_one_or_none()
    if existing:
        existing.wear_count = (existing.wear_count or 0) + 1
        existing.last_worn_date = datetime.now(timezone.utc)
        return existing
    raw_pattern = item_data.get("pattern", "solid") or "solid"
    simple_pattern = raw_pattern.split()[0].rstrip(",;—-").lower() if raw_pattern else "solid"
    item = WardrobeItem(
        user_id=user_id,
        item_type=_trunc(raw_type, 100),
        item_category=_trunc(category, 100),
        primary_color=_trunc(item_data.get("color", "unknown"), 50),
        primary_color_hex=_trunc(item_data.get("color_hex"), 7),
        pattern=_trunc(simple_pattern, 50),
        material=_trunc(item_data.get("material_estimate") or item_data.get("material"), 100),
        formality_level=_trunc(item_data.get("formality", "casual"), 50),
        fit_style=_trunc(item_data.get("fit_style", "regular"), 50),
        ai_attributes={"confidence": item_data.get("confidence", 0.8)},
        wear_count=1,
        last_worn_date=datetime.now(timezone.utc),
        image_hash=image_hash,
    )
    db.add(item)
    return item


async def _maybe_trigger_style_profile(db, user_id: int):
    """Enqueue style profile generation every 5th completed analysis."""
    try:
        stmt = (
            select(func.count(FeatureUsage.id))
            .where(
                and_(
                    FeatureUsage.user_id == user_id,
                    FeatureUsage.status == UsageStatus.COMPLETED,
                    FeatureUsage.feature_type.in_([
                        FeatureType.QUICK_SCORE,
                        FeatureType.DETAILED_ANALYSIS,
                    ]),
                )
            )
        )
        result = await db.execute(stmt)
        total = result.scalar_one()
        if total >= 5 and total % 5 == 0:
            from app.tasks.style_profile import generate_style_profile
            generate_style_profile.delay(user_id)
            logger.info("Enqueued style profile generation for user %s (total=%d)", user_id, total)
    except Exception as e:
        logger.warning("style profile trigger failed for user %s: %s", user_id, e)


def _get_language(request: Request) -> str:
    raw = request.headers.get("Accept-Language", "en")
    lang = raw.split(",")[0].split("-")[0].strip().lower()
    return lang if lang in {"en", "zh", "fi", "fr", "es", "si", "ja", "ko"} else "en"


# Pydantic models for requests and responses
class BaseAnalysisRequest(BaseModel):
    """Base analysis request"""
    occasion: Optional[str] = Field(None, max_length=100, description="Occasion for the outfit")
    style_preferences: Optional[Dict[str, Any]] = Field(None, description="User style preferences")
    routing_strategy: RoutingStrategy = Field(RoutingStrategy.LOAD_BALANCED, description="Routing strategy")
    max_cost: Optional[float] = Field(None, ge=0, description="Maximum cost per analysis")
    max_processing_time_ms: Optional[int] = Field(None, ge=0, description="Maximum processing time in ms")
    session_id: Optional[str] = Field(None, max_length=128, description="Session ID for tracking")
    priority: int = Field(5, ge=1, le=10, description="Request priority 1-10")


class QuickScoreRequest(BaseAnalysisRequest):
    """Quick score analysis request"""
    include_colors: bool = Field(True, description="Include color analysis")
    include_patterns: bool = Field(True, description="Include pattern recognition")


class DetailedAnalysisRequest(BaseAnalysisRequest):
    """Detailed analysis request"""
    include_suggestions: bool = Field(True, description="Include styling suggestions")
    include_fabric_analysis: bool = Field(False, description="Include fabric detection")
    analysis_depth: str = Field("standard", max_length=50, description="Analysis depth: basic, standard, comprehensive")


class StyleSearchRequest(BaseAnalysisRequest):
    """Style search request"""
    search_query: Optional[str] = Field(None, max_length=500, description="Text search query")
    style_tags: Optional[List[str]] = Field(None, description="Style tags to search for")
    max_results: int = Field(20, ge=1, le=100, description="Maximum number of results")


class VirtualTryOnRequest(BaseAnalysisRequest):
    """Virtual try-on request"""
    category: Literal["auto", "tops", "bottoms", "one-pieces"] = Field(
        "auto", description="Garment category; auto lets FASHN detect it")
    garment_photo_type: Literal["auto", "flat-lay", "model"] = Field(
        "auto", description="flat-lay for product shots, model for photos of someone wearing it")
    segmentation_free: bool = Field(
        False,
        description="FASHN segmentation_free. false (default): remove the clothes in the "
                    "person photo first, so the garment follows the body even over a coat or "
                    "baggy clothes. true: fit without removing them, for coats and other "
                    "bulky or layered garments")


class CaptionRequest(BaseModel):
    """Request body for AI social media caption generation"""
    score: Optional[float] = Field(None, ge=0, le=10, description="Overall outfit score 0-10")
    style_category: Optional[str] = Field(None, max_length=100, description="Primary style category")
    occasion: Optional[str] = Field(None, max_length=100, description="Best-suited occasion")
    impression_text: Optional[str] = Field(None, max_length=500, description="Overall impression sentence")
    style_elements: Optional[List[str]] = Field(default_factory=list, max_length=10, description="Style elements")
    tones: Optional[List[str]] = Field(default_factory=list, max_length=5, description="Mood/tone keywords")
    aesthetic_keywords: Optional[List[str]] = Field(default_factory=list, max_length=10, description="Aesthetic keywords")


class CaptionResponse(BaseModel):
    """Response for AI caption generation"""
    caption: str = Field(..., description="AI-generated social media caption")
    model_used: str = Field(..., description="Model that generated the caption")
    processing_time_ms: int = Field(..., description="Processing time in milliseconds")


class AnalysisResponse(BaseModel):
    """Analysis response"""
    request_id: str = Field(..., description="Unique request ID")
    feature_type: str = Field(..., description="Type of analysis performed")
    model_used: str = Field(..., description="AI model used")
    status: str = Field(..., description="Processing status")
    results: Optional[Dict[str, Any]] = Field(None, description="Analysis results")
    processing_time_ms: Optional[int] = Field(None, description="Processing time")
    cost: Optional[float] = Field(None, description="Analysis cost")
    confidence_score: Optional[float] = Field(None, description="Model confidence score")
    routing_info: Dict[str, Any] = Field(..., description="Routing decision information")
    quota_remaining: int = Field(..., description="Remaining quota for this feature")
    streak: Optional[Dict[str, Any]] = Field(None, description="Streak info after analysis")


class BatchAnalysisRequest(BaseModel):
    """Batch analysis request"""
    features: List[str] = Field(..., description="List of features to analyze")
    base_request: BaseAnalysisRequest = Field(..., description="Base request parameters")


class QuotaStatusResponse(BaseModel):
    """User quota status response"""
    user_id: int
    quotas: List[Dict[str, Any]]
    total_cost_today: float
    requests_today: int
    is_premium: bool = False


@router.post(
    "/quick",
    response_model=AnalysisResponse,
    summary="Quick outfit scoring",
    description="Fast AI-powered outfit scoring using MMFashion model"
)
@limiter.limit("30/minute")
async def quick_score_analysis(
    request: Request,
    image: UploadFile = File(..., description="Outfit image file"),
    request_data: str = Form(..., description="JSON string with analysis parameters"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Quick outfit scoring for rapid feedback"""
    language = _get_language(request)

    try:
        # Parse request data
        try:
            analysis_request = QuickScoreRequest.model_validate_json(request_data)
        except Exception as e:
            logger.warning("Invalid quick score request data from user %s: %s", current_user.id, e)
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Invalid request data. Please check your input and try again."
            )
        
        # Generate request ID
        request_id = str(uuid.uuid4())
        logger.info(f"Quick score request {request_id} from user {current_user.id}")
        
        # Prepare routing request
        required_capabilities = [ModelCapability.QUICK_SCORING]
        if analysis_request.include_colors:
            required_capabilities.append(ModelCapability.COLOR_ANALYSIS)
        if analysis_request.include_patterns:
            required_capabilities.append(ModelCapability.PATTERN_RECOGNITION)
        
        routing_request = RoutingRequest(
            user_id=current_user.id,
            feature_type=FeatureType.QUICK_SCORE,
            input_data={
                "occasion": analysis_request.occasion,
                "include_colors": analysis_request.include_colors,
                "include_patterns": analysis_request.include_patterns,
                "image_filename": image.filename
            },
            priority=analysis_request.priority,
            strategy=analysis_request.routing_strategy,
            max_cost=analysis_request.max_cost,
            max_processing_time_ms=analysis_request.max_processing_time_ms,
            required_capabilities=required_capabilities,
            session_id=analysis_request.session_id or request_id,
            is_premium=current_user.is_premium
        )
        
        # Route to appropriate model
        routing_result = await feature_router.route_request(db, routing_request)
        
        # Process image and analyze
        image_service = ImageService()
        ai_service = AIAnalysisService()
        
        # Read and process image
        image_content = await image.read()
        processed_image = await image_service.process_upload(image_content, image.filename)
        image_bytes = processed_image['image_data']

        # Mark usage as started
        await feature_router.mark_usage_started(
            db,
            routing_result.usage_record.id,
            "quick-score-server-1"
        )

        # Perform analysis based on selected model
        start_time = datetime.now(timezone.utc)
        try:
            results = await ai_service.quick_score(
                image_bytes,
                analysis_request.dict(),
                language=language
            )
            
            processing_time = int((datetime.now(timezone.utc) - start_time).total_seconds() * 1000)
            
            # Mark usage as completed
            await feature_router.mark_usage_completed(
                db,
                routing_result.usage_record.id,
                results,
                processing_time,
                results.get("confidence_score"),
                results.get("quality_score")
            )

            await _maybe_trigger_style_profile(db, current_user.id)

            streak_info = await StreakService.update_streak(current_user, db)

            return AnalysisResponse(
                request_id=request_id,
                feature_type="quick_score",
                model_used=routing_result.selected_model.name,
                status="completed",
                results=results,
                processing_time_ms=processing_time,
                cost=routing_result.estimated_cost,
                confidence_score=results.get("confidence_score"),
                routing_info={
                    "strategy": routing_result.routing_strategy.value,
                    "reason": routing_result.routing_reason,
                    "fallbacks_available": len(routing_result.fallback_models)
                },
                quota_remaining=routing_result.quota.remaining_quota,
                streak=streak_info
            )
            
        except Exception as analysis_error:
            logger.error(f"Analysis failed for request {request_id}: {analysis_error}")
            
            # Mark usage as failed
            await feature_router.mark_usage_failed(
                db,
                routing_result.usage_record.id,
                str(analysis_error),
                "ANALYSIS_ERROR"
            )
            
            # No fallback: there is no non-Claude model that can actually score an
            # outfit, so report the failure rather than return made-up scores
            logger.exception("Quick score analysis failed for request %s, user %s", request_id, current_user.id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Outfit analysis is temporarily unavailable. Please try again shortly. This attempt did not count against your quota."
            )

    except HTTPException:
        raise
    except ValueError as e:
        # Quota exceeded / feature disabled comes through as ValueError from feature_router
        err_str = str(e).lower()
        if "quota" in err_str or "exceeded" in err_str or "disabled" in err_str:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "error": "quota_exceeded",
                    "feature": "quick_score",
                    "message": "You have exceeded your quota for this feature.",
                    "upgrade_message": "Upgrade to Premium for unlimited analyses",
                }
            )
        logger.warning("Bad request in quick_score_analysis for user %s: %s", current_user.id, e)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid request. Please check your input.")
    except Exception as e:
        logger.error(f"Unexpected error in quick_score_analysis: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error"
        )


@router.post(
    "/detailed",
    response_model=AnalysisResponse,
    summary="Detailed outfit analysis",
    description="Comprehensive AI-powered outfit analysis using Claude Anthropic"
)
@limiter.limit("10/minute")
async def detailed_analysis(
    request: Request,
    image: UploadFile = File(..., description="Outfit image file"),
    request_data: str = Form(..., description="JSON string with analysis parameters"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Detailed outfit analysis with comprehensive insights"""
    language = _get_language(request)

    try:
        # Parse request
        analysis_request = DetailedAnalysisRequest.model_validate_json(request_data)
        request_id = str(uuid.uuid4())
        
        # Required capabilities for detailed analysis
        required_capabilities = [ModelCapability.DETAILED_ANALYSIS, ModelCapability.COLOR_ANALYSIS]
        if analysis_request.include_fabric_analysis:
            required_capabilities.append(ModelCapability.FABRIC_DETECTION)
        
        routing_request = RoutingRequest(
            user_id=current_user.id,
            feature_type=FeatureType.DETAILED_ANALYSIS,
            input_data={
                "occasion": analysis_request.occasion,
                "include_suggestions": analysis_request.include_suggestions,
                "include_fabric_analysis": analysis_request.include_fabric_analysis,
                "analysis_depth": analysis_request.analysis_depth,
                "image_filename": image.filename
            },
            strategy=analysis_request.routing_strategy,
            max_cost=analysis_request.max_cost,
            max_processing_time_ms=analysis_request.max_processing_time_ms,
            required_capabilities=required_capabilities,
            session_id=analysis_request.session_id or request_id,
            is_premium=current_user.is_premium
        )
        
        # Route and process
        routing_result = await feature_router.route_request(db, routing_request)
        
        # Process image
        image_service = ImageService()
        ai_service = AIAnalysisService()
        
        image_content = await image.read()
        processed_image = await image_service.process_upload(image_content, image.filename)
        image_bytes = processed_image['image_data']

        await feature_router.mark_usage_started(db, routing_result.usage_record.id)

        # Perform detailed analysis
        start_time = datetime.now(timezone.utc)
        try:
            results = await ai_service.detailed_analysis_with_claude(
                image_bytes,
                analysis_request.dict(),
                language=language
            )
            
            processing_time = int((datetime.now(timezone.utc) - start_time).total_seconds() * 1000)
            
            await feature_router.mark_usage_completed(
                db,
                routing_result.usage_record.id,
                results,
                processing_time,
                results.get("confidence_score")
            )

            await _maybe_trigger_style_profile(db, current_user.id)

            streak_info = await StreakService.update_streak(current_user, db)

            # Persist wardrobe items — upsert so the same garment increments wear_count instead of creating duplicates
            wardrobe_items = results.get("wardrobe_items", [])
            saved_wardrobe_ids = []
            db_items = []
            for item_data in wardrobe_items:
                item = await _upsert_wardrobe_item_analyze(db, current_user.id, item_data, image_hash=results.get('image_hash'))
                if item:
                    db_items.append(item)
            if db_items:
                try:
                    await db.flush()  # assigns IDs without committing
                    saved_wardrobe_ids = [item.id for item in db_items]
                    await db.commit()
                except Exception as save_err:
                    logger.warning("Failed to save wardrobe items for user %s: %s", current_user.id, save_err)
                    await db.rollback()
                    saved_wardrobe_ids = []
            # Pass item IDs back so frontend can link its local image
            results["wardrobe_item_ids"] = saved_wardrobe_ids

            # Patch output_data retroactively — mark_usage_completed ran before IDs were known
            try:
                usage_stmt = select(FeatureUsage).where(
                    FeatureUsage.id == routing_result.usage_record.id
                )
                usage_res = await db.execute(usage_stmt)
                usage_rec = usage_res.scalar_one_or_none()
                if usage_rec and isinstance(usage_rec.output_data, dict):
                    usage_rec.output_data = {
                        **usage_rec.output_data,
                        "wardrobe_item_ids": saved_wardrobe_ids,
                    }
                    await db.commit()
            except Exception as patch_err:
                logger.warning("Failed to patch wardrobe_item_ids in output_data: %s", patch_err)

            return AnalysisResponse(
                request_id=request_id,
                feature_type="detailed_analysis",
                model_used=routing_result.selected_model.name,
                status="completed",
                results=results,
                processing_time_ms=processing_time,
                cost=routing_result.estimated_cost,
                confidence_score=results.get("confidence_score"),
                routing_info={
                    "strategy": routing_result.routing_strategy.value,
                    "reason": routing_result.routing_reason
                },
                quota_remaining=routing_result.quota.remaining_quota,
                streak=streak_info
            )
            
        except Exception as analysis_error:
            logger.error(f"Detailed analysis failed for request {request_id}: {analysis_error}")

            await feature_router.mark_usage_failed(
                db,
                routing_result.usage_record.id,
                str(analysis_error),
                "ANALYSIS_ERROR"
            )

            # Try fallback model for detailed analysis
            fallback_result = await feature_router.get_fallback_model(
                db,
                routing_result.usage_record.id
            )

            if fallback_result:
                try:
                    logger.info(f"Attempting detailed analysis fallback for request {request_id}")
                    fallback_results = await ai_service.detailed_analysis_with_claude(
                        image_bytes,
                        analysis_request.dict(),
                        language=language
                    )

                    await feature_router.mark_usage_completed(
                        db,
                        fallback_result.usage_record.id,
                        fallback_results
                    )

                    return AnalysisResponse(
                        request_id=request_id,
                        feature_type="detailed_analysis",
                        model_used=fallback_result.selected_model.name + " (fallback)",
                        status="completed",
                        results=fallback_results,
                        cost=fallback_result.estimated_cost,
                        routing_info={
                            "strategy": "fallback",
                            "reason": fallback_result.routing_reason,
                        },
                        quota_remaining=fallback_result.quota.remaining_quota
                    )
                except Exception as fallback_err:
                    logger.warning("Detailed analysis fallback also failed for request %s: %s", request_id, fallback_err)
                    await feature_router.mark_usage_failed(
                        db,
                        fallback_result.usage_record.id,
                        str(fallback_err),
                        "FALLBACK_ERROR"
                    )

            logger.exception("Detailed analysis failed for request %s, user %s", request_id, current_user.id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Outfit analysis is temporarily unavailable. Please try again shortly. This attempt did not count against your quota."
            )

    except HTTPException:
        raise
    except ValueError as e:
        err_str = str(e).lower()
        if "quota" in err_str or "exceeded" in err_str or "disabled" in err_str:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "error": "quota_exceeded",
                    "feature": "detailed_analysis",
                    "message": "You have exceeded your quota for this feature.",
                    "upgrade_message": "Upgrade to Premium for unlimited analyses",
                }
            )
        logger.warning("Bad request in detailed_analysis for user %s: %s", current_user.id, e)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid request. Please check your input.")
    except Exception as e:
        logger.error(f"Unexpected error in detailed_analysis: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error"
        )


@router.post(
    "/search",
    response_model=AnalysisResponse,
    summary="Style search",
    description="Find similar styles using FashionCLIP"
)
@limiter.limit("15/minute")
async def style_search(
    request: Request,
    image: UploadFile = File(..., description="Outfit image file"),
    request_data: str = Form(..., description="JSON string with search parameters"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Style search using FashionCLIP for finding similar outfits"""
    language = _get_language(request)

    try:
        analysis_request = StyleSearchRequest.model_validate_json(request_data)
        request_id = str(uuid.uuid4())
        
        routing_request = RoutingRequest(
            user_id=current_user.id,
            feature_type=FeatureType.STYLE_SEARCH,
            input_data={
                "search_query": analysis_request.search_query,
                "style_tags": analysis_request.style_tags,
                "max_results": analysis_request.max_results,
                "image_filename": image.filename
            },
            strategy=analysis_request.routing_strategy,
            required_capabilities=[ModelCapability.STYLE_SEARCH],
            session_id=analysis_request.session_id or request_id,
            is_premium=current_user.is_premium
        )
        
        routing_result = await feature_router.route_request(db, routing_request)
        
        # Process and analyze
        image_service = ImageService()
        ai_service = AIAnalysisService()
        
        image_content = await image.read()
        processed_image = await image_service.process_upload(image_content, image.filename)
        image_bytes = processed_image['image_data']

        await feature_router.mark_usage_started(db, routing_result.usage_record.id)

        start_time = datetime.now(timezone.utc)
        try:
            results = await ai_service.style_search_with_fashionclip(
                image_bytes,
                analysis_request.dict(),
                language=language
            )
            
            processing_time = int((datetime.now(timezone.utc) - start_time).total_seconds() * 1000)
            
            await feature_router.mark_usage_completed(
                db,
                routing_result.usage_record.id,
                results,
                processing_time
            )
            
            return AnalysisResponse(
                request_id=request_id,
                feature_type="style_search",
                model_used=routing_result.selected_model.name,
                status="completed",
                results=results,
                processing_time_ms=processing_time,
                cost=routing_result.estimated_cost,
                routing_info={
                    "strategy": routing_result.routing_strategy.value,
                    "reason": routing_result.routing_reason
                },
                quota_remaining=routing_result.quota.remaining_quota
            )
            
        except Exception as analysis_error:
            await feature_router.mark_usage_failed(
                db,
                routing_result.usage_record.id,
                str(analysis_error)
            )
            logger.exception("Style search failed for request %s, user %s", request_id, current_user.id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Style search failed. Please try again."
            )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error in style_search: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error"
        )


@router.post(
    "/tryon",
    response_model=AnalysisResponse,
    summary="Virtual try-on",
    description="Virtual try-on via FASHN. Premium only; requires try-on consent."
)
@limiter.limit("5/minute")
async def virtual_tryon(
    request: Request,
    image: UploadFile = File(..., description="Person image file"),
    garment_image: UploadFile = File(..., description="Garment image file"),
    request_data: str = Form("{}", description="JSON string with try-on parameters"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Virtual try-on using FASHN. The result image is returned, never stored."""
    # Premium-only feature: block free users before any processing
    if not current_user.is_premium:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": "premium_required",
                "feature": "virtual_tryon",
                "message": "Virtual Try-On is available for Premium subscribers only.",
                "upgrade_message": "Upgrade to Premium to access Virtual Try-On."
            }
        )

    if not FashnService().is_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"error": "tryon_unavailable", "message": "Virtual try-on is temporarily unavailable."}
        )

    # Photos go to a third-party processor, so explicit consent is required first.
    if not (current_user.privacy_settings or {}).get("tryon_consent"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": "consent_required",
                "feature": "virtual_tryon",
                "message": "Please review and accept how try-on photos are processed."
            }
        )

    try:
        tryon_request = VirtualTryOnRequest.model_validate_json(request_data)
        request_id = str(uuid.uuid4())

        routing_request = RoutingRequest(
            user_id=current_user.id,
            feature_type=FeatureType.VIRTUAL_TRYON,
            input_data={"category": tryon_request.category},
            strategy=tryon_request.routing_strategy,
            required_capabilities=[ModelCapability.VIRTUAL_TRYON],
            session_id=tryon_request.session_id or request_id,
            is_premium=current_user.is_premium
        )

        routing_result = await feature_router.route_request(db, routing_request)

        # Resize and strip EXIF before anything leaves our server
        image_service = ImageService()
        processed_person = await image_service.process_upload(await image.read(), image.filename or "person.jpg")
        processed_garment = await image_service.process_upload(
            await garment_image.read(), garment_image.filename or "garment.jpg")
        for processed in (processed_person, processed_garment):
            if not processed['success']:
                await feature_router.mark_usage_failed(db, routing_result.usage_record.id, processed['message'])
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=processed['message'])

        await feature_router.mark_usage_started(db, routing_result.usage_record.id)

        start_time = datetime.now(timezone.utc)
        try:
            results = await AIAnalysisService().virtual_tryon(
                processed_person['image_data'],
                processed_garment['image_data'],
                category=tryon_request.category,
                garment_photo_type=tryon_request.garment_photo_type,
                segmentation_free=tryon_request.segmentation_free,
            )
        except TryOnError as tryon_error:
            await feature_router.mark_usage_failed(db, routing_result.usage_record.id, tryon_error.code)
            raise HTTPException(
                status_code=tryon_error.http_status,
                detail={"error": tryon_error.code, "message": tryon_error.user_message}
            )

        processing_time = int((datetime.now(timezone.utc) - start_time).total_seconds() * 1000)

        # Store metadata only: the generated image must never be persisted.
        await feature_router.mark_usage_completed(
            db,
            routing_result.usage_record.id,
            {"provider": results["provider"], "model": results["model"], "category": results["category"]},
            processing_time
        )

        return AnalysisResponse(
            request_id=request_id,
            feature_type="virtual_tryon",
            model_used=routing_result.selected_model.name,
            status="completed",
            results=results,
            processing_time_ms=processing_time,
            cost=routing_result.estimated_cost,
            routing_info={
                "strategy": routing_result.routing_strategy.value,
                "reason": routing_result.routing_reason
            },
            quota_remaining=routing_result.quota.remaining_quota
        )

    except HTTPException:
        raise
    except ValueError as e:
        err_str = str(e).lower()
        if "quota" in err_str or "exceeded" in err_str or "disabled" in err_str:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "error": "quota_exceeded",
                    "feature": "virtual_tryon",
                    "message": "You have used all your try-ons for this month.",
                }
            )
        logger.warning("Bad request in virtual_tryon for user %s: %s", current_user.id, e)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid request. Please check your input.")
    except Exception:
        logger.exception("Unexpected error in virtual_tryon for user %s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error"
        )


@router.post(
    "/batch",
    response_model=List[AnalysisResponse],
    summary="Batch analysis",
    description="Run multiple analysis types on the same image"
)
@limiter.limit("5/minute")
async def batch_analysis(
    request: Request,
    image: UploadFile = File(..., description="Outfit image file"),
    request_data: str = Form(..., description="JSON string with batch analysis parameters"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Run multiple analysis features on a single image"""
    language = _get_language(request)

    try:
        batch_request = BatchAnalysisRequest.model_validate_json(request_data)
        batch_id = str(uuid.uuid4())
        
        results = []
        image_content = await image.read()
        
        for feature in batch_request.features:
            try:
                feature_type = FeatureType(feature)
                
                routing_request = RoutingRequest(
                    user_id=current_user.id,
                    feature_type=feature_type,
                    input_data=batch_request.base_request.dict(),
                    strategy=batch_request.base_request.routing_strategy,
                    session_id=f"{batch_id}-{feature}"
                )
                
                routing_result = await feature_router.route_request(db, routing_request)
                
                # Process based on feature type
                ai_service = AIAnalysisService()
                image_service = ImageService()
                
                processed_image = await image_service.process_upload(image_content, image.filename)
                image_bytes = processed_image['image_data']

                await feature_router.mark_usage_started(db, routing_result.usage_record.id)

                start_time = datetime.now(timezone.utc)

                # Route to appropriate analysis method
                if feature_type == FeatureType.QUICK_SCORE:
                    analysis_results = await ai_service.quick_score(image_bytes, {}, language=language)
                elif feature_type == FeatureType.DETAILED_ANALYSIS:
                    analysis_results = await ai_service.detailed_analysis_with_claude(image_bytes, {}, language=language)
                elif feature_type == FeatureType.STYLE_SEARCH:
                    analysis_results = await ai_service.style_search_with_fashionclip(image_bytes, {}, language=language)
                else:
                    continue  # Skip unsupported features
                
                processing_time = int((datetime.now(timezone.utc) - start_time).total_seconds() * 1000)
                
                await feature_router.mark_usage_completed(
                    db,
                    routing_result.usage_record.id,
                    analysis_results,
                    processing_time
                )
                
                results.append(AnalysisResponse(
                    request_id=f"{batch_id}-{feature}",
                    feature_type=feature,
                    model_used=routing_result.selected_model.name,
                    status="completed",
                    results=analysis_results,
                    processing_time_ms=processing_time,
                    cost=routing_result.estimated_cost,
                    routing_info={
                        "strategy": routing_result.routing_strategy.value,
                        "reason": routing_result.routing_reason
                    },
                    quota_remaining=routing_result.quota.remaining_quota
                ))
                
            except Exception as feature_error:
                logger.exception("Batch feature %s failed for user %s: %s", feature, current_user.id, feature_error)
                results.append(AnalysisResponse(
                    request_id=f"{batch_id}-{feature}",
                    feature_type=feature,
                    model_used="error",
                    status="failed",
                    routing_info={
                        "error": "Feature analysis failed"
                    },
                    quota_remaining=0
                ))

        return results

    except Exception as e:
        logger.exception("Batch analysis failed for user %s: %s", current_user.id, e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Batch analysis failed. Please try again."
        )


@router.get(
    "/quota/status",
    response_model=QuotaStatusResponse,
    summary="Get user quota status",
    description="Get current quota status for all AI features"
)
@limiter.limit("30/minute")
async def get_quota_status(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's current quota status across all features"""
    
    try:
        # Get all quotas for user
        stmt = select(FeatureQuota).where(FeatureQuota.user_id == current_user.id)
        result = await db.execute(stmt)
        quotas = result.scalars().all()
        
        # Get today's usage statistics
        today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        usage_stmt = select(FeatureUsage).where(
            and_(
                FeatureUsage.user_id == current_user.id,
                FeatureUsage.created_at >= today_start
            )
        )
        usage_result = await db.execute(usage_stmt)
        today_usage = usage_result.scalars().all()
        
        total_cost_today = sum(usage.cost or 0 for usage in today_usage)
        requests_today = len(today_usage)
        
        # Sync quota limits against current tier for all feature types
        is_premium = bool(getattr(current_user, 'is_premium', False))
        for feature_type in FeatureType:
            await feature_router._get_or_create_quota(db, current_user.id, feature_type, is_premium)

        # Re-fetch after sync
        result = await db.execute(stmt)
        quotas = result.scalars().all()

        quota_data = []
        for quota in quotas:
            quota_data.append({
                "feature_type": quota.feature_type.value,
                "quota_limit": quota.quota_limit,
                "used_count": quota.used_count,
                "remaining": quota.remaining_quota,
                "usage_percentage": quota.usage_percentage,
                "reset_period": quota.reset_period.value,
                "next_reset": quota.next_reset_at.isoformat() if quota.next_reset_at else None,
                "is_enabled": quota.is_enabled,
                "cost_per_use": quota.cost_per_use,
                "total_cost": quota.total_cost,
                "budget_limit": quota.budget_limit,
                "can_use": quota.can_use_feature
            })
        
        return QuotaStatusResponse(
            user_id=current_user.id,
            quotas=quota_data,
            total_cost_today=total_cost_today,
            requests_today=requests_today,
            is_premium=is_premium
        )
        
    except Exception as e:
        logger.error(f"Failed to get quota status: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to retrieve quota status"
        )


@router.post(
    "/caption",
    response_model=CaptionResponse,
    summary="Generate social media caption",
    description="Generate an AI-written Instagram/TikTok caption from outfit analysis data. No image required."
)
@limiter.limit("20/minute")
async def generate_caption(
    request: Request,
    caption_request: CaptionRequest,
    current_user: User = Depends(get_current_user),
):
    """Generate AI social media caption from structured outfit data."""
    language = _get_language(request)
    request_id = str(uuid.uuid4())
    logger.info(f"Caption generation request {request_id} for user {current_user.id}")

    try:
        ai_service = AIAnalysisService()
        start_time = datetime.now(timezone.utc)
        caption = await ai_service.generate_share_caption(caption_request.model_dump())
        processing_time = int((datetime.now(timezone.utc) - start_time).total_seconds() * 1000)

        return CaptionResponse(
            caption=caption,
            model_used=get_settings().CLAUDE_FAST_MODEL,
            processing_time_ms=processing_time,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Caption generation failed for request {request_id}: {type(e).__name__}")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Caption generation temporarily unavailable"
        )


@router.get(
    "/score-context/{outfit_id}",
    summary="Get score change explanation",
)
@limiter.limit("30/minute")
async def get_score_context(
    outfit_id: int,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns a single Claude-generated sentence explaining why
    this outfit's score is higher/lower than the user's previous outfit.
    """
    # Get this outfit's score
    result = await db.execute(
        select(Outfit).where(
            Outfit.id == outfit_id,
            Outfit.user_id == current_user.id
        )
    )
    current_outfit = result.scalar_one_or_none()
    if not current_outfit:
        raise HTTPException(status_code=404, detail="Outfit not found")

    current_score = None
    if current_outfit.quick_score_results:
        current_score = current_outfit.quick_score_results.get('overall_score')

    # Get previous outfit score
    prev_result = await db.execute(
        select(Outfit)
        .where(
            Outfit.user_id == current_user.id,
            Outfit.id != outfit_id,
            Outfit.quick_score_results.isnot(None)
        )
        .order_by(desc(Outfit.created_at))
        .limit(1)
    )
    prev_outfit = prev_result.scalar_one_or_none()

    prev_score = None
    if prev_outfit and prev_outfit.quick_score_results:
        prev_score = prev_outfit.quick_score_results.get('overall_score')

    if current_score is None:
        return {"explanation": None}

    # Build prompt for Claude
    if prev_score is None:
        prompt = (
            f"A user got a fashion score of {current_score}/10 on their outfit. "
            f"The outfit analysis shows: {str(current_outfit.insights or {})[:500]}. "
            f"In ONE short sentence (max 20 words), explain what drives this score. "
            f"Be specific, warm, and use simple everyday words — no fashion jargon."
        )
    else:
        diff = round(float(current_score) - float(prev_score), 1)
        direction = "higher" if diff > 0 else "lower" if diff < 0 else "the same"
        prompt = (
            f"A user's outfit scored {current_score}/10, which is {abs(diff)} points {direction} "
            f"than their previous outfit ({prev_score}/10). "
            f"Current outfit analysis: {str(current_outfit.insights or {})[:400]}. "
            f"In ONE short sentence (max 25 words), explain WHY the score changed. "
            f"Be specific, warm, and use simple everyday language — no fashion jargon. "
            f"Start with 'Your score' or 'The score'."
        )

    language = _get_language(request)
    ai_service = AIAnalysisService()
    explanation = await ai_service._make_claude_text_request(
        prompt=prompt,
        model=get_settings().CLAUDE_FAST_MODEL,
        max_tokens=60,
    )

    return {
        "explanation": explanation.strip(),
        "current_score": current_score,
        "previous_score": prev_score,
        "score_change": round(float(current_score) - float(prev_score), 1) if prev_score else None
    }