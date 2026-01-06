"""
System health and monitoring endpoints
"""

from fastapi import APIRouter, Depends, HTTPException, status
from typing import Dict, Any

from app.core.cache_decorators import CacheManager
from app.services.cache_service import cache_service
from app.api.dependencies.auth import get_current_user
from app.models.user import User

router = APIRouter()


@router.get(
    "/health",
    response_model=Dict[str, str],
    summary="Health check",
    description="Check API health status"
)
async def health_check():
    """API health check endpoint"""
    return {"status": "healthy", "service": "Fashion Insight API"}


@router.get(
    "/cache/health",
    response_model=Dict[str, Any],
    summary="Cache health check",
    description="Check cache system health and statistics"
)
async def cache_health():
    """Cache health check endpoint"""
    try:
        cache_health = await CacheManager.get_cache_health()
        return cache_health
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Cache service unavailable: {str(e)}"
        )


@router.get(
    "/cache/stats",
    response_model=Dict[str, Any],
    summary="Cache statistics",
    description="Get detailed cache statistics"
)
async def cache_stats(current_user: User = Depends(get_current_user)):
    """Get cache statistics - requires authentication"""
    try:
        stats = await cache_service.get_stats()
        return {
            "cache_stats": stats,
            "timestamp": "2025-01-03T21:30:00Z"
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to retrieve cache stats: {str(e)}"
        )


@router.post(
    "/cache/clear",
    response_model=Dict[str, Any],
    summary="Clear cache",
    description="Clear cache entries (admin only)"
)
async def clear_cache(
    pattern: str = "*",
    current_user: User = Depends(get_current_user)
):
    """Clear cache entries by pattern - requires authentication"""
    
    # Basic admin check (in production, implement proper role checking)
    if not current_user.email.endswith("@admin.com"):  # Simple admin check
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required"
        )
    
    try:
        cleared_count = await cache_service.clear_pattern(pattern)
        return {
            "status": "success",
            "pattern": pattern,
            "cleared_entries": cleared_count
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to clear cache: {str(e)}"
        )


@router.post(
    "/cache/warmup/{user_id}",
    response_model=Dict[str, str],
    summary="Warm up user cache",
    description="Pre-populate cache for a specific user"
)
async def warmup_user_cache(
    user_id: int,
    current_user: User = Depends(get_current_user)
):
    """Warm up cache for a specific user"""
    
    # Users can only warm up their own cache, or admin can warm up any
    if current_user.id != user_id and not current_user.email.endswith("@admin.com"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Can only warm up your own cache"
        )
    
    try:
        await CacheManager.warmup_user_cache(user_id)
        return {
            "status": "success",
            "message": f"Cache warmed up for user {user_id}"
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to warm up cache: {str(e)}"
        )