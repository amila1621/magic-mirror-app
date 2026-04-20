"""
Redis caching service
"""

import json
import logging
from typing import Any, Optional, Dict, List, Union
from datetime import timedelta
import redis.asyncio as redis

from app.core.config import get_settings

settings = get_settings()
logger = logging.getLogger(__name__)


class CacheService:
    """Redis-based caching service"""
    
    def __init__(self):
        self.redis_client = None
        self._initialized = False
    
    async def initialize(self):
        """Initialize Redis connection"""
        if not self._initialized:
            try:
                self.redis_client = redis.from_url(
                    settings.REDIS_URL,
                    encoding="utf-8",
                    decode_responses=True,
                    socket_connect_timeout=5,
                    socket_timeout=5,
                    retry_on_timeout=True,
                    health_check_interval=30
                )
                
                # Test connection
                await self.redis_client.ping()
                self._initialized = True
                logger.info("Redis cache service initialized successfully")
                
            except Exception as e:
                logger.warning(f"Failed to initialize Redis cache: {str(e)}, running without cache")
                self.redis_client = None
                self._initialized = True  # Mark as initialized even without Redis
    
    async def close(self):
        """Close Redis connection"""
        if self.redis_client:
            await self.redis_client.close()
            self._initialized = False
    
    async def get(self, key: str) -> Optional[Any]:
        """
        Get value from cache
        
        Args:
            key: Cache key
            
        Returns:
            Cached value or None if not found
        """
        if not self._initialized:
            await self.initialize()
        
        if not self.redis_client:
            return None
        
        try:
            value = await self.redis_client.get(key)
            if value is None:
                return None
            
            # Try to deserialize JSON
            try:
                return json.loads(value)
            except json.JSONDecodeError:
                # Return as string if not JSON
                return value
                
        except Exception as e:
            logger.error(f"Cache GET error for key '{key}': {str(e)}")
            return None
    
    async def set(
        self, 
        key: str, 
        value: Any, 
        ttl: Optional[Union[int, timedelta]] = None
    ) -> bool:
        """
        Set value in cache
        
        Args:
            key: Cache key
            value: Value to cache
            ttl: Time to live (seconds or timedelta)
            
        Returns:
            True if successful, False otherwise
        """
        if not self._initialized:
            await self.initialize()
        
        if not self.redis_client:
            return False
        
        try:
            # Serialize complex types to JSON
            if isinstance(value, (dict, list, tuple)):
                serialized_value = json.dumps(value, default=str)
            else:
                serialized_value = str(value)
            
            # Convert timedelta to seconds
            if isinstance(ttl, timedelta):
                ttl = int(ttl.total_seconds())
            
            # Set value with optional TTL
            if ttl:
                result = await self.redis_client.setex(key, ttl, serialized_value)
            else:
                result = await self.redis_client.set(key, serialized_value)
            
            return bool(result)
            
        except Exception as e:
            logger.error(f"Cache SET error for key '{key}': {str(e)}")
            return False
    
    async def delete(self, key: str) -> bool:
        """
        Delete key from cache
        
        Args:
            key: Cache key to delete
            
        Returns:
            True if key was deleted, False otherwise
        """
        if not self._initialized:
            await self.initialize()
        
        try:
            result = await self.redis_client.delete(key)
            return result > 0
            
        except Exception as e:
            logger.error(f"Cache DELETE error for key '{key}': {str(e)}")
            return False
    
    async def exists(self, key: str) -> bool:
        """
        Check if key exists in cache
        
        Args:
            key: Cache key
            
        Returns:
            True if key exists, False otherwise
        """
        if not self._initialized:
            await self.initialize()
        
        try:
            result = await self.redis_client.exists(key)
            return result > 0
            
        except Exception as e:
            logger.error(f"Cache EXISTS error for key '{key}': {str(e)}")
            return False
    
    async def increment(self, key: str, amount: int = 1) -> Optional[int]:
        """
        Increment numeric value in cache

        Args:
            key: Cache key
            amount: Amount to increment by

        Returns:
            New value after increment, or None on error
        """
        if not self._initialized:
            await self.initialize()

        try:
            result = await self.redis_client.incrby(key, amount)
            return result

        except Exception as e:
            logger.error(f"Cache INCREMENT error for key '{key}': {str(e)}")
            return None

    async def increment_with_ttl(self, key: str, ttl: int, amount: int = 1) -> Optional[int]:
        """
        Atomically increment a key, setting TTL only on the first write.
        Uses SET NX (only-if-not-exists) for the first increment so the lockout
        window is fixed from the first failure — not sliding on every attempt.

        Args:
            key: Cache key
            ttl: Expiry in seconds — applied once when key is first created
            amount: Amount to increment by

        Returns:
            New value after increment, or None on error
        """
        if not self._initialized:
            await self.initialize()

        if not self.redis_client:
            return None

        try:
            # Try to set the key to '1' only if it doesn't exist (first failure)
            # If SET NX succeeds, the key is new — TTL is set atomically.
            # If SET NX fails, the key already exists — just INCR without touching TTL.
            pipe = self.redis_client.pipeline()
            pipe.set(key, 1, ex=ttl, nx=True)   # SET key 1 EX ttl NX
            pipe.incrby(key, amount)              # INCR always (returns new value)
            results = await pipe.execute()
            return results[1]  # INCRBY result
        except Exception as e:
            logger.error(f"Cache INCREMENT_WITH_TTL error for key '{key}': {str(e)}")
            return None
    
    async def sadd(self, key: str, *values: str) -> Optional[int]:
        """Add one or more members to a Redis set. Returns number of new members added."""
        if not self._initialized:
            await self.initialize()
        if not self.redis_client:
            return None
        try:
            return await self.redis_client.sadd(key, *values)
        except Exception as e:
            logger.error(f"Cache SADD error for key '{key}': {str(e)}")
            return None

    async def smembers(self, key: str) -> Optional[set]:
        """Return all members of a Redis set, or None on error."""
        if not self._initialized:
            await self.initialize()
        if not self.redis_client:
            return None
        try:
            return await self.redis_client.smembers(key)
        except Exception as e:
            logger.error(f"Cache SMEMBERS error for key '{key}': {str(e)}")
            return None

    async def expire(self, key: str, seconds: int) -> bool:
        """Set TTL on an existing key. Returns True if TTL was set."""
        if not self._initialized:
            await self.initialize()
        if not self.redis_client:
            return False
        try:
            result = await self.redis_client.expire(key, seconds)
            return bool(result)
        except Exception as e:
            logger.error(f"Cache EXPIRE error for key '{key}': {str(e)}")
            return False

    async def keys(self, pattern: str) -> list:
        """Return all keys matching a pattern. Use sparingly — scans entire keyspace."""
        if not self._initialized:
            await self.initialize()
        if not self.redis_client:
            return []
        try:
            result = []
            async for key in self.redis_client.scan_iter(match=pattern):
                result.append(key)
            return result
        except Exception as e:
            logger.error(f"Cache KEYS error for pattern '{pattern}': {str(e)}")
            return []

    async def get_many(self, keys: List[str]) -> Dict[str, Any]:
        """
        Get multiple values from cache
        
        Args:
            keys: List of cache keys
            
        Returns:
            Dictionary mapping keys to values
        """
        if not self._initialized:
            await self.initialize()
        
        result = {}
        
        try:
            values = await self.redis_client.mget(keys)
            
            for key, value in zip(keys, values):
                if value is not None:
                    try:
                        result[key] = json.loads(value)
                    except json.JSONDecodeError:
                        result[key] = value
                        
        except Exception as e:
            logger.error(f"Cache MGET error: {str(e)}")
        
        return result
    
    async def set_many(
        self, 
        mapping: Dict[str, Any], 
        ttl: Optional[Union[int, timedelta]] = None
    ) -> bool:
        """
        Set multiple key-value pairs in cache
        
        Args:
            mapping: Dictionary of key-value pairs
            ttl: Time to live for all keys
            
        Returns:
            True if successful, False otherwise
        """
        if not self._initialized:
            await self.initialize()
        
        try:
            # Serialize values
            serialized_mapping = {}
            for key, value in mapping.items():
                if isinstance(value, (dict, list, tuple)):
                    serialized_mapping[key] = json.dumps(value, default=str)
                else:
                    serialized_mapping[key] = str(value)
            
            # Use pipeline for atomic operation
            pipe = self.redis_client.pipeline()
            
            # Set all values
            pipe.mset(serialized_mapping)
            
            # Set TTL if provided
            if ttl:
                if isinstance(ttl, timedelta):
                    ttl = int(ttl.total_seconds())
                
                for key in mapping.keys():
                    pipe.expire(key, ttl)
            
            await pipe.execute()
            return True
            
        except Exception as e:
            logger.error(f"Cache MSET error: {str(e)}")
            return False
    
    async def clear_pattern(self, pattern: str) -> int:
        """
        Delete all keys matching a pattern
        
        Args:
            pattern: Redis pattern (e.g., "user:*", "outfit:123:*")
            
        Returns:
            Number of keys deleted
        """
        if not self._initialized:
            await self.initialize()
        
        try:
            keys = []
            async for key in self.redis_client.scan_iter(match=pattern):
                keys.append(key)
            
            if keys:
                deleted_count = await self.redis_client.delete(*keys)
                return deleted_count
            
            return 0
            
        except Exception as e:
            logger.error(f"Cache CLEAR_PATTERN error for pattern '{pattern}': {str(e)}")
            return 0
    
    async def get_stats(self) -> Dict[str, Any]:
        """
        Get Redis cache statistics
        
        Returns:
            Dictionary with cache statistics
        """
        if not self._initialized:
            await self.initialize()
        
        try:
            info = await self.redis_client.info()
            
            return {
                "connected_clients": info.get("connected_clients", 0),
                "used_memory": info.get("used_memory", 0),
                "used_memory_human": info.get("used_memory_human", "0B"),
                "total_commands_processed": info.get("total_commands_processed", 0),
                "keyspace_hits": info.get("keyspace_hits", 0),
                "keyspace_misses": info.get("keyspace_misses", 0),
                "hit_rate": self._calculate_hit_rate(
                    info.get("keyspace_hits", 0),
                    info.get("keyspace_misses", 0)
                )
            }
            
        except Exception as e:
            logger.error(f"Cache STATS error: {str(e)}")
            return {}
    
    def _calculate_hit_rate(self, hits: int, misses: int) -> float:
        """Calculate cache hit rate percentage"""
        total = hits + misses
        if total == 0:
            return 0.0
        return round((hits / total) * 100, 2)


# Global cache service instance
cache_service = CacheService()


# Cache key generators
class CacheKeys:
    """Cache key patterns and generators"""
    
    # User-related keys
    USER_PROFILE = "user:profile:{user_id}"
    USER_PREFERENCES = "user:preferences:{user_id}"
    USER_WARDROBE_STATS = "user:wardrobe_stats:{user_id}"
    
    # Outfit-related keys
    OUTFIT_ANALYSIS = "outfit:analysis:{outfit_id}"
    OUTFIT_SUGGESTIONS = "outfit:suggestions:{outfit_id}"
    USER_OUTFITS = "user:outfits:{user_id}:{page}"
    
    # Wardrobe-related keys
    WARDROBE_ITEMS = "wardrobe:items:{user_id}:{filters_hash}"
    WARDROBE_CATEGORIES = "wardrobe:categories:{user_id}"
    COLOR_PALETTE = "wardrobe:colors:{user_id}"
    
    # AI analysis caching
    AI_ANALYSIS_RESULT = "ai:analysis:{image_hash}:{language}"
    AI_PROCESSING_STATUS = "ai:status:{outfit_id}"
    
    # System caches
    SYSTEM_STATS = "system:stats"
    API_RATE_LIMIT = "rate_limit:{user_id}:{endpoint}"
    
    @staticmethod
    def user_profile(user_id: int) -> str:
        return CacheKeys.USER_PROFILE.format(user_id=user_id)
    
    @staticmethod
    def user_preferences(user_id: int) -> str:
        return CacheKeys.USER_PREFERENCES.format(user_id=user_id)
    
    @staticmethod
    def outfit_analysis(outfit_id: int) -> str:
        return CacheKeys.OUTFIT_ANALYSIS.format(outfit_id=outfit_id)
    
    @staticmethod
    def ai_analysis_result(image_hash: str, language: str = "en") -> str:
        return f"ai:analysis:{image_hash}:{language}"
    
    @staticmethod
    def wardrobe_items(user_id: int, filters_hash: str) -> str:
        return CacheKeys.WARDROBE_ITEMS.format(user_id=user_id, filters_hash=filters_hash)
    
    @staticmethod
    def rate_limit(user_id: int, endpoint: str) -> str:
        return CacheKeys.API_RATE_LIMIT.format(user_id=user_id, endpoint=endpoint)