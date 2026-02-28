"""
Multi-AI Analysis Routes
Feature-based AI routing system for fashion analysis
"""

from fastapi import APIRouter, Depends, File, UploadFile, Form, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session
from typing import Optional, List, Dict, Any
import json
import asyncio
from datetime import datetime, timedelta
import uuid
import logging

from ...core.database import get_db
from ...core.security import get_current_user
from ...services.feature_router import FeatureRouter, AnalysisFeature, RoutingStrategy
from ...services.ai_analysis_service import AIAnalysisService
from ...models.user import User
from ...models.feature_quota import FeatureQuota, FeatureUsage
from ...schemas.analysis import *

logger = logging.getLogger(__name__)
router = APIRouter()

# Initialize feature router
feature_router = FeatureRouter()

@router.post("/analyze/quick")
async def quick_score_analysis(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(...),
    options: str = Form(default="{}"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Quick Score Analysis - Fast fashion scoring using MMFashion
    Performance target: 0.5-1 second
    """
    try:
        logger.info(f"Quick score analysis requested by user {current_user.id}")
        start_time = datetime.now()
        
        # Parse options
        analysis_options = json.loads(options) if options else {}
        
        # Check user quota
        quota_check = await feature_router.check_user_quota(
            user_id=current_user.id,
            feature=AnalysisFeature.QUICK_SCORE,
            db=db
        )
        
        if not quota_check.allowed:
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "quota_exceeded",
                    "message": f"Daily quota exceeded. Limit: {quota_check.limit}, Used: {quota_check.used}",
                    "reset_time": quota_check.reset_time.isoformat() if quota_check.reset_time else None
                }
            )
        
        # Route to MMFashion service
        analysis_request = await feature_router.route_analysis_request(
            feature=AnalysisFeature.QUICK_SCORE,
            user_id=current_user.id,
            image_data=await image.read(),
            options=analysis_options,
            db=db
        )
        
        if not analysis_request.success:
            raise HTTPException(
                status_code=503,
                detail={
                    "error": "service_unavailable", 
                    "message": "MMFashion service temporarily unavailable",
                    "retry_after": 30
                }
            )
        
        # Get AI analysis service
        ai_service = AIAnalysisService()
        
        # Process with MMFashion quick scoring
        quick_result = await ai_service.quick_fashion_score(
            image_data=await image.read(),
            options={
                **analysis_options,
                "user_preferences": current_user.style_preferences or [],
                "speed_priority": True
            }
        )
        
        # Record usage
        await feature_router.record_usage(
            user_id=current_user.id,
            feature=AnalysisFeature.QUICK_SCORE,
            processing_time_ms=analysis_request.estimated_cost_ms,
            db=db
        )
        
        processing_time = (datetime.now() - start_time).total_seconds() * 1000
        
        # Format response
        response = {
            "feature_type": "quick_score",
            "scores": {
                "overall": {
                    "value": quick_result.get("overall_score", 0),
                    "confidence": quick_result.get("confidence", 0),
                    "percentile": quick_result.get("percentile", 0)
                },
                "color_harmony": {
                    "value": quick_result.get("color_harmony", 0),
                    "analysis": quick_result.get("color_analysis", "")
                },
                "style_cohesion": {
                    "value": quick_result.get("style_cohesion", 0),
                    "analysis": quick_result.get("style_analysis", "")
                },
                "fit_proportion": {
                    "value": quick_result.get("fit_proportion", 0),
                    "analysis": quick_result.get("fit_analysis", "")
                }
            },
            "detected_items": quick_result.get("detected_items", []),
            "quick_insights": quick_result.get("insights", []),
            "processing_time_ms": int(processing_time),
            "ai_model": "mmfashion",
            "quota_remaining": quota_check.remaining - 1,
            "timestamp": datetime.now().isoformat()
        }
        
        logger.info(f"Quick analysis completed in {processing_time:.1f}ms")
        return response
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Quick analysis error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail={"error": "analysis_failed", "message": "Quick analysis failed"}
        )


@router.post("/analyze/detailed") 
async def detailed_analysis(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(...),
    analysis_context: str = Form(default="{}"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Detailed Analysis - Comprehensive insights using Claude AI + MMFashion context
    Performance target: 3-5 seconds
    """
    try:
        logger.info(f"Detailed analysis requested by user {current_user.id}")
        start_time = datetime.now()
        
        # Parse context
        context = json.loads(analysis_context) if analysis_context else {}
        
        # Check user quota (premium feature)
        quota_check = await feature_router.check_user_quota(
            user_id=current_user.id,
            feature=AnalysisFeature.DETAILED_ANALYSIS,
            db=db
        )
        
        if not quota_check.allowed:
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "quota_exceeded",
                    "message": f"Daily quota exceeded. Limit: {quota_check.limit}, Used: {quota_check.used}",
                    "reset_time": quota_check.reset_time.isoformat() if quota_check.reset_time else None
                }
            )
        
        # Route to AI services
        analysis_request = await feature_router.route_analysis_request(
            feature=AnalysisFeature.DETAILED_ANALYSIS,
            user_id=current_user.id,
            image_data=await image.read(),
            options=context,
            db=db
        )
        
        ai_service = AIAnalysisService()
        
        # Get MMFashion context first for enhanced Claude analysis
        mmfashion_context = None
        if context.get("include_mmfashion_context", True):
            try:
                mmfashion_context = await ai_service.quick_fashion_score(
                    image_data=await image.read(),
                    options={"context_only": True}
                )
            except Exception as e:
                logger.warning(f"MMFashion context failed: {e}")
        
        # Process with Claude AI for detailed insights
        detailed_result = await ai_service.detailed_fashion_analysis(
            image_data=await image.read(),
            mmfashion_context=mmfashion_context,
            user_context={
                **context.get("user_context", {}),
                "user_id": current_user.id,
                "subscription_tier": getattr(current_user, 'subscription_tier', 'free'),
                "style_preferences": current_user.style_preferences or []
            }
        )
        
        # Record usage
        await feature_router.record_usage(
            user_id=current_user.id,
            feature=AnalysisFeature.DETAILED_ANALYSIS,
            processing_time_ms=analysis_request.estimated_cost_ms,
            db=db
        )
        
        processing_time = (datetime.now() - start_time).total_seconds() * 1000
        
        # Format response
        response = {
            "feature_type": "detailed_analysis",
            "general_impression": detailed_result.get("general_impression", ""),
            "style_breakdown": detailed_result.get("style_breakdown", {}),
            "color_analysis": detailed_result.get("color_analysis", {}),
            "fit_analysis": detailed_result.get("fit_analysis", {}),
            "suggestions": detailed_result.get("suggestions", []),
            "trend_alignment": detailed_result.get("trend_alignment", {}),
            "occasion_suitability": detailed_result.get("occasion_suitability", {}),
            "confidence_score": detailed_result.get("confidence", 0),
            "processing_time_ms": int(processing_time),
            "ai_model": "claude_with_mmfashion",
            "quota_remaining": quota_check.remaining - 1,
            "timestamp": datetime.now().isoformat()
        }
        
        logger.info(f"Detailed analysis completed in {processing_time:.1f}ms")
        return response
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Detailed analysis error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail={"error": "analysis_failed", "message": "Detailed analysis failed"}
        )


@router.post("/analyze/search")
async def style_search(
    background_tasks: BackgroundTasks,
    query: str = Form(...),
    filters: str = Form(default="{}"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Style Search - Find similar outfits using FashionCLIP
    Performance target: 1-3 seconds
    """
    try:
        logger.info(f"Style search requested by user {current_user.id}")
        start_time = datetime.now()
        
        # Parse filters
        search_filters = json.loads(filters) if filters else {}
        
        # Check user quota
        quota_check = await feature_router.check_user_quota(
            user_id=current_user.id,
            feature=AnalysisFeature.STYLE_SEARCH,
            db=db
        )
        
        if not quota_check.allowed:
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "quota_exceeded",
                    "message": f"Daily quota exceeded. Limit: {quota_check.limit}, Used: {quota_check.used}",
                    "reset_time": quota_check.reset_time.isoformat() if quota_check.reset_time else None
                }
            )
        
        # Route to FashionCLIP service
        analysis_request = await feature_router.route_analysis_request(
            feature=AnalysisFeature.STYLE_SEARCH,
            user_id=current_user.id,
            query=query,
            options=search_filters,
            db=db
        )
        
        ai_service = AIAnalysisService()
        
        # Process with FashionCLIP
        search_result = await ai_service.style_search(
            query=query,
            filters={
                **search_filters,
                "user_preferences": current_user.style_preferences or [],
                "max_results": search_filters.get("max_results", 20)
            }
        )
        
        # Record usage
        await feature_router.record_usage(
            user_id=current_user.id,
            feature=AnalysisFeature.STYLE_SEARCH,
            processing_time_ms=analysis_request.estimated_cost_ms,
            db=db
        )
        
        processing_time = (datetime.now() - start_time).total_seconds() * 1000
        
        # Format response
        response = {
            "feature_type": "style_search",
            "query": query,
            "results": search_result.get("results", []),
            "total_found": search_result.get("total_found", 0),
            "search_metadata": search_result.get("metadata", {}),
            "processing_time_ms": int(processing_time),
            "ai_model": "fashionclip",
            "quota_remaining": quota_check.remaining - 1,
            "timestamp": datetime.now().isoformat()
        }
        
        logger.info(f"Style search completed in {processing_time:.1f}ms")
        return response
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Style search error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail={"error": "search_failed", "message": "Style search failed"}
        )


@router.post("/analyze/tryon")
async def virtual_tryon(
    background_tasks: BackgroundTasks,
    person_image: UploadFile = File(...),
    garment_image: UploadFile = File(...),
    options: str = Form(default="{}"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Virtual Try-On - Generate try-on using CatVTON
    Performance target: 10-20 seconds (premium feature)
    """
    try:
        logger.info(f"Virtual try-on requested by user {current_user.id}")
        start_time = datetime.now()
        
        # Parse options
        tryon_options = json.loads(options) if options else {}
        
        # Check user quota (premium feature)
        quota_check = await feature_router.check_user_quota(
            user_id=current_user.id,
            feature=AnalysisFeature.VIRTUAL_TRYON,
            db=db
        )
        
        if not quota_check.allowed:
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "quota_exceeded",
                    "message": f"Daily quota exceeded. Limit: {quota_check.limit}, Used: {quota_check.used}",
                    "reset_time": quota_check.reset_time.isoformat() if quota_check.reset_time else None
                }
            )
        
        # Route to CatVTON service
        analysis_request = await feature_router.route_analysis_request(
            feature=AnalysisFeature.VIRTUAL_TRYON,
            user_id=current_user.id,
            person_image=await person_image.read(),
            garment_image=await garment_image.read(),
            options=tryon_options,
            db=db
        )
        
        ai_service = AIAnalysisService()
        
        # Process with CatVTON (async job)
        tryon_job = await ai_service.virtual_tryon(
            person_image=await person_image.read(),
            garment_image=await garment_image.read(),
            options={
                **tryon_options,
                "user_id": current_user.id,
                "quality": tryon_options.get("quality", "high")
            }
        )
        
        # Record usage
        await feature_router.record_usage(
            user_id=current_user.id,
            feature=AnalysisFeature.VIRTUAL_TRYON,
            processing_time_ms=analysis_request.estimated_cost_ms,
            db=db
        )
        
        processing_time = (datetime.now() - start_time).total_seconds() * 1000
        
        # Return job status (async processing)
        response = {
            "feature_type": "virtual_tryon",
            "job_id": tryon_job.get("job_id"),
            "status": tryon_job.get("status", "processing"),
            "estimated_completion": tryon_job.get("estimated_completion"),
            "result_url": tryon_job.get("result_url"),
            "processing_time_ms": int(processing_time),
            "ai_model": "catvton",
            "quota_remaining": quota_check.remaining - 1,
            "timestamp": datetime.now().isoformat()
        }
        
        logger.info(f"Virtual try-on job created in {processing_time:.1f}ms")
        return response
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Virtual try-on error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail={"error": "tryon_failed", "message": "Virtual try-on failed"}
        )


@router.get("/quota/status")
async def get_quota_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get user's quota status for all features
    """
    try:
        quotas = []
        
        for feature in AnalysisFeature:
            quota_check = await feature_router.check_user_quota(
                user_id=current_user.id,
                feature=feature,
                db=db
            )
            
            quotas.append({
                "feature_type": feature.value,
                "quota_limit": quota_check.limit,
                "used_count": quota_check.used,
                "remaining": quota_check.remaining,
                "reset_time": quota_check.reset_time.isoformat() if quota_check.reset_time else None,
                "next_reset_date": (datetime.now() + timedelta(days=1)).replace(hour=0, minute=0, second=0).isoformat()
            })
        
        return {
            "user_id": current_user.id,
            "subscription_tier": getattr(current_user, 'subscription_tier', 'free'),
            "quotas": quotas,
            "timestamp": datetime.now().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Quota status error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail={"error": "quota_check_failed", "message": "Failed to get quota status"}
        )


@router.post("/analyze/batch")
async def batch_analysis(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(...),
    features: str = Form(...),  # JSON array of feature types
    context: str = Form(default="{}"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Batch Analysis - Run multiple AI features on single image
    """
    try:
        logger.info(f"Batch analysis requested by user {current_user.id}")
        start_time = datetime.now()
        
        # Parse parameters
        feature_list = json.loads(features)
        analysis_context = json.loads(context)
        
        # Validate features
        valid_features = []
        for feature_str in feature_list:
            try:
                feature = AnalysisFeature(feature_str)
                valid_features.append(feature)
            except ValueError:
                continue
        
        if not valid_features:
            raise HTTPException(
                status_code=400,
                detail={"error": "invalid_features", "message": "No valid features specified"}
            )
        
        # Check quotas for all features
        quota_checks = {}
        for feature in valid_features:
            quota_check = await feature_router.check_user_quota(
                user_id=current_user.id,
                feature=feature,
                db=db
            )
            quota_checks[feature] = quota_check
            
            if not quota_check.allowed:
                raise HTTPException(
                    status_code=429,
                    detail={
                        "error": "quota_exceeded",
                        "feature": feature.value,
                        "message": f"Quota exceeded for {feature.value}"
                    }
                )
        
        # Process features in parallel
        ai_service = AIAnalysisService()
        image_data = await image.read()
        
        async def run_feature(feature: AnalysisFeature):
            try:
                if feature == AnalysisFeature.QUICK_SCORE:
                    return await ai_service.quick_fashion_score(image_data, analysis_context)
                elif feature == AnalysisFeature.DETAILED_ANALYSIS:
                    return await ai_service.detailed_fashion_analysis(image_data, None, analysis_context)
                elif feature == AnalysisFeature.STYLE_SEARCH:
                    # Convert image to search query
                    return await ai_service.style_search(image_data, analysis_context)
                else:
                    return {"error": f"Feature {feature.value} not supported in batch mode"}
            except Exception as e:
                logger.error(f"Batch feature {feature.value} failed: {e}")
                return {"error": str(e)}
        
        # Run features concurrently
        tasks = [run_feature(feature) for feature in valid_features]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        
        # Record usage for successful features
        for i, feature in enumerate(valid_features):
            if not isinstance(results[i], Exception) and "error" not in results[i]:
                await feature_router.record_usage(
                    user_id=current_user.id,
                    feature=feature,
                    processing_time_ms=100,  # Estimated
                    db=db
                )
        
        processing_time = (datetime.now() - start_time).total_seconds() * 1000
        
        # Format response
        feature_results = {}
        for i, feature in enumerate(valid_features):
            feature_results[feature.value] = {
                "result": results[i] if not isinstance(results[i], Exception) else {"error": str(results[i])},
                "quota_remaining": quota_checks[feature].remaining - (1 if not isinstance(results[i], Exception) else 0)
            }
        
        response = {
            "feature_type": "batch_analysis",
            "requested_features": [f.value for f in valid_features],
            "results": feature_results,
            "processing_time_ms": int(processing_time),
            "timestamp": datetime.now().isoformat()
        }
        
        logger.info(f"Batch analysis completed in {processing_time:.1f}ms")
        return response
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Batch analysis error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail={"error": "batch_failed", "message": "Batch analysis failed"}
        )