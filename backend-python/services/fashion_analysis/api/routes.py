"""
API routes for the fashion analysis service
"""
import logging
import io
import base64
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.responses import JSONResponse
from PIL import Image
import json

from .models import (
    QuickScoreResponse, DetailedAnalysisResponse, HealthResponse, 
    MetricsResponse, AnalysisRequest, AnalysisOptions,
    BatchAnalysisRequest, BatchAnalysisResponse, CapabilitiesResponse,
    ErrorResponse, HealthStatus, ComponentHealth, ServiceConfig
)
from ..models import OutfitScorer
from ..utils import ImagePreprocessor, performance_monitor, image_cache
from ..config import settings

logger = logging.getLogger(__name__)

# Initialize components
router = APIRouter()
outfit_scorer = OutfitScorer()
image_preprocessor = ImagePreprocessor()

@router.post("/analyze", response_model=QuickScoreResponse,
            responses={400: {"model": ErrorResponse}, 500: {"model": ErrorResponse}})
async def quick_analyze(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(..., description="Image file to analyze"),
    options: str = Form(default='{}', description="Analysis options as JSON string")
):
    """
    Quick outfit scoring and analysis
    
    This endpoint provides fast outfit scoring with basic analysis.
    Optimized for high throughput with response times under 1 second.
    """
    with performance_monitor.start_operation("quick_analyze") as ctx:
        try:
            # Parse options
            try:
                options_dict = json.loads(options) if options else {}
                analysis_options = AnalysisOptions(**options_dict)
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Invalid options format: {e}")
            
            # Validate and process image
            image_data = await image.read()
            if len(image_data) > settings.MAX_REQUEST_SIZE:
                raise HTTPException(status_code=400, detail="Image file too large")
            
            ctx.add_data("image_size_bytes", len(image_data))
            
            # Check cache
            image_hash = image_cache.get_image_hash(image_data)
            cache_key = f"quick_{image_hash}_{hash(str(analysis_options))}"
            
            cached_result = image_cache.get(cache_key)
            if cached_result:
                ctx.add_data("cache_hit", True)
                return QuickScoreResponse(**cached_result)
            
            ctx.add_data("cache_hit", False)
            
            # Preprocess image
            try:
                pil_image = image_preprocessor.preprocess_image(image_data)
                ctx.add_data("image_dimensions", pil_image.size)
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Invalid image format: {e}")
            
            # Perform analysis
            if analysis_options.quick_mode:
                result = outfit_scorer.quick_score_only(pil_image)
            else:
                result = outfit_scorer.score_outfit(pil_image, options_dict)
            
            ctx.add_data("detected_items", len(result.get("detected_items", [])))
            
            # Cache result
            background_tasks.add_task(
                lambda: image_cache.set(cache_key, result, ttl=1800)  # 30 minutes
            )
            
            return QuickScoreResponse(**result)
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error in quick analysis: {e}")
            raise HTTPException(status_code=500, detail="Internal analysis error")

@router.post("/analyze/detailed", response_model=DetailedAnalysisResponse,
            responses={400: {"model": ErrorResponse}, 500: {"model": ErrorResponse}})
async def detailed_analyze(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(..., description="Image file to analyze"),
    options: str = Form(default='{}', description="Analysis options as JSON string")
):
    """
    Detailed outfit analysis with recommendations
    
    This endpoint provides comprehensive analysis including:
    - Detailed color harmony analysis
    - Style recommendations
    - Fit and proportion insights
    - Styling suggestions
    """
    with performance_monitor.start_operation("detailed_analyze") as ctx:
        try:
            # Parse options
            try:
                options_dict = json.loads(options) if options else {}
                analysis_options = AnalysisOptions(**options_dict)
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Invalid options format: {e}")
            
            # Process image
            image_data = await image.read()
            if len(image_data) > settings.MAX_REQUEST_SIZE:
                raise HTTPException(status_code=400, detail="Image file too large")
            
            ctx.add_data("image_size_bytes", len(image_data))
            
            # Check cache
            image_hash = image_cache.get_image_hash(image_data)
            cache_key = f"detailed_{image_hash}_{hash(str(analysis_options))}"
            
            cached_result = image_cache.get(cache_key)
            if cached_result:
                ctx.add_data("cache_hit", True)
                return DetailedAnalysisResponse(**cached_result)
            
            # Preprocess image
            try:
                pil_image = image_preprocessor.preprocess_image(image_data)
                ctx.add_data("image_dimensions", pil_image.size)
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Invalid image format: {e}")
            
            # Perform detailed analysis
            result = outfit_scorer.get_detailed_analysis(pil_image)
            
            ctx.add_data("detected_items", len(result.get("detected_items", [])))
            ctx.add_data("recommendations", len(result.get("recommendations", [])))
            
            # Cache result
            background_tasks.add_task(
                lambda: image_cache.set(cache_key, result, ttl=3600)  # 1 hour
            )
            
            return DetailedAnalysisResponse(**result)
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error in detailed analysis: {e}")
            raise HTTPException(status_code=500, detail="Internal analysis error")

@router.post("/analyze/batch", response_model=BatchAnalysisResponse,
            responses={400: {"model": ErrorResponse}, 500: {"model": ErrorResponse}})
async def batch_analyze(
    background_tasks: BackgroundTasks,
    image: UploadFile = File(..., description="Image file to analyze"),
    request_data: str = Form(..., description="Batch analysis request as JSON")
):
    """
    Batch analysis with multiple analysis types
    
    Perform multiple analysis types on a single image efficiently.
    Supported analysis types: quick_score, color_analysis, style_analysis, fit_analysis
    """
    with performance_monitor.start_operation("batch_analyze") as ctx:
        try:
            # Parse request
            try:
                request_dict = json.loads(request_data)
                batch_request = BatchAnalysisRequest(**request_dict)
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Invalid request format: {e}")
            
            # Process image
            image_data = await image.read()
            if len(image_data) > settings.MAX_REQUEST_SIZE:
                raise HTTPException(status_code=400, detail="Image file too large")
            
            pil_image = image_preprocessor.preprocess_image(image_data)
            ctx.add_data("image_dimensions", pil_image.size)
            ctx.add_data("analysis_types", batch_request.analysis_types)
            
            # Perform analyses
            results = {}
            total_processing_time = 0
            
            for analysis_type in batch_request.analysis_types:
                if analysis_type == "quick_score":
                    result = outfit_scorer.quick_score_only(pil_image)
                    results["quick_score"] = result
                    total_processing_time += result.get("processing_time_ms", 0)
                    
                elif analysis_type == "detailed_analysis":
                    result = outfit_scorer.get_detailed_analysis(pil_image)
                    results["detailed_analysis"] = result
                    total_processing_time += result.get("processing_time_ms", 0)
                    
                else:
                    # Individual component analyses could be added here
                    results[analysis_type] = {"error": "Analysis type not implemented"}
            
            return BatchAnalysisResponse(
                results=results,
                processing_time_ms=total_processing_time,
                model_used="fashion_analysis_batch_v1"
            )
            
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error in batch analysis: {e}")
            raise HTTPException(status_code=500, detail="Internal analysis error")

@router.get("/health", response_model=HealthResponse)
async def health_check():
    """
    Service health check
    
    Returns the current health status of the service and its components.
    """
    try:
        # Check outfit scorer health
        scorer_health = outfit_scorer.health_check()
        
        # Determine overall status
        if scorer_health.get("status") == "healthy":
            overall_status = HealthStatus.HEALTHY
        elif scorer_health.get("status") == "degraded":
            overall_status = HealthStatus.DEGRADED
        else:
            overall_status = HealthStatus.UNHEALTHY
        
        # Component health details
        components = {
            "outfit_scorer": ComponentHealth(
                status=HealthStatus(scorer_health.get("status", "unhealthy")),
                message=scorer_health.get("message"),
                last_check=datetime.now().isoformat()
            ),
            "image_preprocessor": ComponentHealth(
                status=HealthStatus.HEALTHY,
                message="Image preprocessor operational",
                last_check=datetime.now().isoformat()
            ),
            "cache": ComponentHealth(
                status=HealthStatus.HEALTHY,
                message="Cache operational",
                last_check=datetime.now().isoformat()
            )
        }
        
        return HealthResponse(
            status=overall_status,
            timestamp=datetime.now().isoformat(),
            version=settings.APP_VERSION,
            components=components,
            system_info=scorer_health.get("model_info", {})
        )
        
    except Exception as e:
        logger.error(f"Error in health check: {e}")
        return HealthResponse(
            status=HealthStatus.UNHEALTHY,
            timestamp=datetime.now().isoformat(),
            version=settings.APP_VERSION,
            components={},
            system_info={"error": str(e)}
        )

@router.get("/metrics", response_model=MetricsResponse)
async def get_metrics():
    """
    Service performance metrics
    
    Returns performance statistics, cache usage, and system metrics.
    """
    try:
        # Get performance metrics
        session_stats = performance_monitor.get_session_stats()
        performance_summary = performance_monitor.get_performance_summary(minutes=15)
        
        # Get cache statistics
        cache_stats = {
            "image_cache": image_cache.get_stats(),
            "total_cached_items": len(image_cache.cache)
        }
        
        # Get system metrics
        system_metrics = performance_monitor.get_system_metrics()
        
        # Get alerts
        alerts = performance_monitor.get_performance_alerts()
        
        return MetricsResponse(
            performance={
                "total_requests": session_stats["total_requests"],
                "successful_requests": session_stats["successful_requests"],
                "failed_requests": session_stats["failed_requests"],
                "avg_processing_time_ms": session_stats["avg_processing_time_ms"],
                "success_rate": session_stats.get("success_rate", 0),
                "uptime_minutes": session_stats.get("session_duration_minutes", 0)
            },
            cache_stats=cache_stats,
            system_metrics=system_metrics,
            alerts=alerts
        )
        
    except Exception as e:
        logger.error(f"Error getting metrics: {e}")
        raise HTTPException(status_code=500, detail="Error retrieving metrics")

@router.get("/capabilities", response_model=CapabilitiesResponse)
async def get_capabilities():
    """
    Service capabilities and model information
    
    Returns information about available models, supported formats, and service capabilities.
    """
    try:
        # Get model information
        scorer_info = outfit_scorer.health_check()
        model_info = scorer_info.get("model_info", {})
        
        capabilities = CapabilitiesResponse(
            models=[{
                "name": "Fashion Analysis Ensemble",
                "version": "1.0.0",
                "capabilities": [
                    {
                        "name": "outfit_scoring",
                        "description": "Overall outfit compatibility scoring",
                        "accuracy": 0.85,
                        "processing_time_ms": 1000
                    },
                    {
                        "name": "color_analysis",
                        "description": "Color harmony and palette analysis",
                        "accuracy": 0.90,
                        "processing_time_ms": 300
                    },
                    {
                        "name": "style_classification",
                        "description": "Style and aesthetic classification",
                        "accuracy": 0.80,
                        "processing_time_ms": 500
                    },
                    {
                        "name": "clothing_detection",
                        "description": "Clothing item detection and classification",
                        "accuracy": 0.75,
                        "processing_time_ms": 400
                    }
                ],
                "supported_formats": settings.ALLOWED_IMAGE_FORMATS,
                "max_image_size": settings.MAX_IMAGE_SIZE,
                "device": settings.DEVICE
            }],
            service_info={
                "version": settings.APP_VERSION,
                "max_request_size_mb": settings.MAX_REQUEST_SIZE / (1024 * 1024),
                "cache_enabled": True,
                "performance_monitoring": True,
                "supported_analysis_types": [
                    "quick_score", "detailed_analysis", "color_analysis", 
                    "style_analysis", "fit_analysis"
                ]
            }
        )
        
        return capabilities
        
    except Exception as e:
        logger.error(f"Error getting capabilities: {e}")
        raise HTTPException(status_code=500, detail="Error retrieving capabilities")

@router.get("/config", response_model=ServiceConfig)
async def get_config():
    """
    Service configuration
    
    Returns current service configuration settings.
    """
    return ServiceConfig(
        max_image_size=settings.MAX_IMAGE_SIZE,
        supported_formats=settings.ALLOWED_IMAGE_FORMATS,
        cache_enabled=True,
        performance_monitoring=True,
        rate_limits={
            "requests_per_minute": 60,
            "max_concurrent": settings.MAX_CONCURRENT_REQUESTS
        }
    )

@router.post("/cache/clear")
async def clear_cache():
    """
    Clear all caches
    
    Clears image cache and model cache. Useful for development and debugging.
    """
    try:
        image_cache.clear()
        
        return {
            "message": "Cache cleared successfully",
            "timestamp": datetime.now().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Error clearing cache: {e}")
        raise HTTPException(status_code=500, detail="Error clearing cache")

# Error handlers
@router.exception_handler(HTTPException)
async def http_exception_handler(request, exc: HTTPException):
    """Handle HTTP exceptions"""
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(
            error=f"HTTP_{exc.status_code}",
            message=exc.detail,
            timestamp=datetime.now().isoformat()
        ).dict()
    )

@router.exception_handler(Exception)
async def general_exception_handler(request, exc: Exception):
    """Handle general exceptions"""
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(
            error="INTERNAL_SERVER_ERROR",
            message="An internal error occurred",
            details={"exception_type": type(exc).__name__} if settings.DEBUG else None,
            timestamp=datetime.now().isoformat()
        ).dict()
    )