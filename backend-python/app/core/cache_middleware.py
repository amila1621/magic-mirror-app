"""
Cache middleware for FastAPI
"""

import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

from app.services.cache_service import cache_service

logger = logging.getLogger(__name__)


@asynccontextmanager
async def cache_lifespan(app: FastAPI):
    """Lifespan manager for cache service"""
    try:
        # Initialize cache service on startup
        await cache_service.initialize()
        logger.info("Cache service initialized")
        yield
    finally:
        # Close cache service on shutdown
        await cache_service.close()
        logger.info("Cache service closed")


class CacheMiddleware(BaseHTTPMiddleware):
    """Middleware for cache-related functionality"""
    
    async def dispatch(self, request: Request, call_next):
        # Add cache headers for cacheable responses
        response = await call_next(request)
        
        # Set cache-control headers for specific endpoints
        if self._should_cache_response(request):
            response.headers["Cache-Control"] = "public, max-age=300"  # 5 minutes
        else:
            response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        
        return response
    
    def _should_cache_response(self, request: Request) -> bool:
        """Determine if response should be cached"""
        
        # Don't cache POST, PUT, DELETE requests
        if request.method != "GET":
            return False
        
        # Don't cache authentication endpoints
        if "/auth/" in request.url.path:
            return False
        
        # Don't cache user-specific data
        if "/users/" in request.url.path and request.url.path.endswith("/me"):
            return False
        
        # Cache static data endpoints
        cacheable_endpoints = [
            "/health",
            "/wardrobe/categories/list",
            "/system/stats"
        ]
        
        return any(endpoint in request.url.path for endpoint in cacheable_endpoints)


class CacheStatsMiddleware(BaseHTTPMiddleware):
    """Middleware to track cache statistics"""
    
    def __init__(self, app, track_hits: bool = True):
        super().__init__(app)
        self.track_hits = track_hits
    
    async def dispatch(self, request: Request, call_next):
        # Track cache hits/misses if enabled
        if self.track_hits:
            cache_status = getattr(request.state, "cache_hit", "miss")
            
            # Increment cache statistics
            try:
                stats_key = f"cache_stats:{request.url.path}:{cache_status}"
                await cache_service.increment(stats_key)
            except Exception as e:
                logger.error(f"Failed to track cache stats: {str(e)}")
        
        response = await call_next(request)
        return response


def setup_cache_middleware(app: FastAPI):
    """Setup cache-related middleware"""
    
    # Add cache middleware
    app.add_middleware(CacheMiddleware)
    
    # Add cache stats middleware in development
    from app.core.config import get_settings
    settings = get_settings()
    
    if settings.DEBUG:
        app.add_middleware(CacheStatsMiddleware, track_hits=True)