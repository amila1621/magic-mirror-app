"""
Caching decorators and utilities
"""

import hashlib
import json
import logging
from functools import wraps
from typing import Any, Callable, Optional, Union
from datetime import timedelta

from app.services.cache_service import cache_service

logger = logging.getLogger(__name__)


def cache_result(
    ttl: Optional[Union[int, timedelta]] = 3600,
    key_prefix: str = "",
    key_generator: Optional[Callable] = None,
    skip_cache_condition: Optional[Callable] = None
):
    """
    Decorator to cache function results
    
    Args:
        ttl: Time to live for cached result
        key_prefix: Prefix for cache key
        key_generator: Custom function to generate cache key
        skip_cache_condition: Function to determine if cache should be skipped
    """
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        async def wrapper(*args, **kwargs):
            # Check if we should skip cache
            if skip_cache_condition and skip_cache_condition(*args, **kwargs):
                return await func(*args, **kwargs)
            
            # Generate cache key
            if key_generator:
                cache_key = key_generator(*args, **kwargs)
            else:
                cache_key = _generate_default_cache_key(func.__name__, key_prefix, *args, **kwargs)
            
            # Try to get from cache
            try:
                cached_result = await cache_service.get(cache_key)
                if cached_result is not None:
                    logger.debug(f"Cache HIT for key: {cache_key}")
                    return cached_result
            except Exception as e:
                logger.error(f"Cache GET error: {str(e)}")
            
            # Execute function and cache result
            logger.debug(f"Cache MISS for key: {cache_key}")
            result = await func(*args, **kwargs)
            
            # Cache the result
            try:
                await cache_service.set(cache_key, result, ttl)
                logger.debug(f"Cached result for key: {cache_key}")
            except Exception as e:
                logger.error(f"Cache SET error: {str(e)}")
            
            return result
        
        return wrapper
    return decorator


def invalidate_cache(
    key_patterns: list = None,
    key_generator: Optional[Callable] = None
):
    """
    Decorator to invalidate cache after function execution
    
    Args:
        key_patterns: List of cache key patterns to invalidate
        key_generator: Custom function to generate cache keys to invalidate
    """
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        async def wrapper(*args, **kwargs):
            # Execute function first
            result = await func(*args, **kwargs)
            
            # Generate keys to invalidate
            if key_generator:
                keys_to_invalidate = key_generator(*args, **kwargs)
            elif key_patterns:
                keys_to_invalidate = key_patterns
            else:
                keys_to_invalidate = []
            
            # Invalidate cache keys
            for pattern in keys_to_invalidate:
                try:
                    if "*" in pattern:
                        # Pattern with wildcards
                        deleted_count = await cache_service.clear_pattern(pattern)
                        logger.debug(f"Invalidated {deleted_count} keys matching pattern: {pattern}")
                    else:
                        # Exact key
                        await cache_service.delete(pattern)
                        logger.debug(f"Invalidated cache key: {pattern}")
                except Exception as e:
                    logger.error(f"Cache invalidation error for pattern '{pattern}': {str(e)}")
            
            return result
        
        return wrapper
    return decorator


def rate_limit(
    max_requests: int = 100,
    window_seconds: int = 3600,
    key_generator: Optional[Callable] = None
):
    """
    Decorator to implement rate limiting using Redis
    
    Args:
        max_requests: Maximum number of requests allowed
        window_seconds: Time window in seconds
        key_generator: Custom function to generate rate limit key
    """
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        async def wrapper(*args, **kwargs):
            # Generate rate limit key
            if key_generator:
                rate_limit_key = key_generator(*args, **kwargs)
            else:
                rate_limit_key = f"rate_limit:{func.__name__}:{_get_user_identifier(*args, **kwargs)}"
            
            try:
                # Get current request count
                current_count = await cache_service.get(rate_limit_key) or 0
                
                if current_count >= max_requests:
                    from fastapi import HTTPException, status
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=f"Rate limit exceeded. Maximum {max_requests} requests per {window_seconds} seconds."
                    )
                
                # Increment request count
                new_count = await cache_service.increment(rate_limit_key)
                
                # Set TTL on first request
                if new_count == 1:
                    await cache_service.set(rate_limit_key, 1, window_seconds)
                
            except Exception as e:
                logger.error(f"Rate limiting error: {str(e)}")
                # Continue execution on rate limiting errors
            
            return await func(*args, **kwargs)
        
        return wrapper
    return decorator


def cache_if_successful(
    ttl: Optional[Union[int, timedelta]] = 3600,
    key_prefix: str = "",
    success_condition: Optional[Callable] = None
):
    """
    Cache function result only if it's successful
    
    Args:
        ttl: Time to live for cached result
        key_prefix: Prefix for cache key
        success_condition: Function to determine if result should be cached
    """
    def decorator(func: Callable) -> Callable:
        @wraps(func)
        async def wrapper(*args, **kwargs):
            cache_key = _generate_default_cache_key(func.__name__, key_prefix, *args, **kwargs)
            
            # Try to get from cache first
            try:
                cached_result = await cache_service.get(cache_key)
                if cached_result is not None:
                    return cached_result
            except Exception as e:
                logger.error(f"Cache GET error: {str(e)}")
            
            # Execute function
            result = await func(*args, **kwargs)
            
            # Check if we should cache the result
            should_cache = True
            if success_condition:
                should_cache = success_condition(result)
            else:
                # Default success condition: no exceptions and not None
                should_cache = result is not None
            
            # Cache successful results
            if should_cache:
                try:
                    await cache_service.set(cache_key, result, ttl)
                except Exception as e:
                    logger.error(f"Cache SET error: {str(e)}")
            
            return result
        
        return wrapper
    return decorator


def _generate_default_cache_key(func_name: str, prefix: str, *args, **kwargs) -> str:
    """Generate a default cache key from function name and arguments"""
    
    # Create a string representation of arguments
    key_parts = [func_name]
    if prefix:
        key_parts.append(prefix)
    
    # Add positional arguments (skip 'self' if present)
    start_idx = 1 if args and hasattr(args[0], func_name) else 0
    for arg in args[start_idx:]:
        if hasattr(arg, 'id'):
            key_parts.append(f"id_{arg.id}")
        else:
            key_parts.append(str(arg))
    
    # Add keyword arguments
    for key, value in sorted(kwargs.items()):
        if key not in ['db', 'current_user']:  # Skip database and user objects
            key_parts.append(f"{key}_{value}")
    
    # Create hash of the key parts
    key_string = ":".join(str(part) for part in key_parts)
    key_hash = hashlib.md5(key_string.encode()).hexdigest()[:16]
    
    return f"{func_name}:{key_hash}"


def _get_user_identifier(*args, **kwargs) -> str:
    """Extract user identifier from function arguments"""
    
    # Look for current_user in kwargs
    if 'current_user' in kwargs and hasattr(kwargs['current_user'], 'id'):
        return str(kwargs['current_user'].id)
    
    # Look for user_id in kwargs
    if 'user_id' in kwargs:
        return str(kwargs['user_id'])
    
    # Look for user object in args
    for arg in args:
        if hasattr(arg, 'id') and hasattr(arg, 'email'):  # Likely a user object
            return str(arg.id)
    
    return "anonymous"


class CacheManager:
    """Utility class for cache management operations"""
    
    @staticmethod
    async def warmup_user_cache(user_id: int):
        """Pre-populate cache for a user"""
        try:
            from app.services.cache_service import CacheKeys
            
            # Cache user preferences
            # TODO: Implement user preference loading
            
            # Cache wardrobe stats
            # TODO: Implement wardrobe stats calculation
            
            logger.info(f"Cache warmed up for user {user_id}")
            
        except Exception as e:
            logger.error(f"Cache warmup failed for user {user_id}: {str(e)}")
    
    @staticmethod
    async def clear_user_cache(user_id: int):
        """Clear all cache entries for a user"""
        try:
            patterns = [
                f"user:*:{user_id}",
                f"user:*:{user_id}:*",
                f"outfit:*:user:{user_id}",
                f"wardrobe:*:{user_id}:*"
            ]
            
            total_cleared = 0
            for pattern in patterns:
                cleared = await cache_service.clear_pattern(pattern)
                total_cleared += cleared
            
            logger.info(f"Cleared {total_cleared} cache entries for user {user_id}")
            return total_cleared
            
        except Exception as e:
            logger.error(f"Failed to clear cache for user {user_id}: {str(e)}")
            return 0
    
    @staticmethod
    async def get_cache_health() -> dict:
        """Get cache health status"""
        try:
            stats = await cache_service.get_stats()
            
            health = {
                "status": "healthy" if stats else "unhealthy",
                "hit_rate": stats.get("hit_rate", 0),
                "memory_usage": stats.get("used_memory_human", "Unknown"),
                "total_commands": stats.get("total_commands_processed", 0)
            }
            
            return health
            
        except Exception as e:
            logger.error(f"Failed to get cache health: {str(e)}")
            return {"status": "error", "error": str(e)}