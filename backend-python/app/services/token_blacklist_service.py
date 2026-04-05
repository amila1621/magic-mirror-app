"""
Token blacklist service for managing invalidated JWT tokens
"""

import asyncio
from datetime import datetime, timezone, timedelta
from typing import Optional, Set
import redis.asyncio as redis
import jwt
from jwt.exceptions import InvalidTokenError as JWTError

import logging
from app.core.config import get_settings
from app.services.cache_service import CacheService

logger = logging.getLogger(__name__)

settings = get_settings()


class TokenBlacklistService:
    """Service for managing blacklisted JWT tokens using Redis"""
    
    def __init__(self):
        self.cache_service = CacheService()
        self.blacklist_prefix = "blacklisted_token:"
        self.user_tokens_prefix = "user_tokens:"
    
    async def blacklist_token(self, token: str, user_id: int) -> bool:
        """
        Add a token to the blacklist
        
        Args:
            token: JWT token to blacklist
            user_id: User ID associated with the token
            
        Returns:
            bool: True if successfully blacklisted
        """
        try:
            # Decode token to get expiration time
            payload = jwt.decode(
                token, 
                settings.SECRET_KEY, 
                algorithms=[settings.ALGORITHM]
            )
            
            # Calculate TTL based on token expiration
            exp_timestamp = payload.get('exp')
            if exp_timestamp:
                exp_datetime = datetime.fromtimestamp(exp_timestamp, tz=timezone.utc)
                ttl_seconds = int((exp_datetime - datetime.now(timezone.utc)).total_seconds())
                
                # Only blacklist if token hasn't already expired
                if ttl_seconds > 0:
                    # Store token hash to save space
                    token_key = self.blacklist_prefix + self._hash_token(token)
                    user_tokens_key = self.user_tokens_prefix + str(user_id)
                    
                    # Add token to blacklist with expiration
                    await self.cache_service.set(token_key, "1", ttl_seconds)
                    
                    # Track user's tokens for bulk invalidation
                    await self.cache_service.sadd(user_tokens_key, token_key)
                    await self.cache_service.expire(user_tokens_key, ttl_seconds)
                    
                    return True
            
            return False
            
        except JWTError:
            # Invalid token format, but still blacklist it
            token_key = self.blacklist_prefix + self._hash_token(token)
            # Use default expiration for malformed tokens
            await self.cache_service.set(token_key, "1", 3600)  # 1 hour
            return True
        except Exception as e:
            logger.error("Failed to blacklist token for user %s: %s", user_id, e)
            return False

    async def is_token_blacklisted(self, token: str) -> bool:
        """
        Check if a token is blacklisted.
        Raises on Redis errors — callers must handle and return 503.

        Args:
            token: JWT token to check

        Returns:
            bool: True if token is blacklisted
        """
        token_key = self.blacklist_prefix + self._hash_token(token)
        result = await self.cache_service.get(token_key)
        return result is not None
    
    async def blacklist_all_user_tokens(self, user_id: int) -> int:
        """
        Blacklist all tokens for a specific user
        
        Args:
            user_id: User ID whose tokens to blacklist
            
        Returns:
            int: Number of tokens blacklisted
        """
        try:
            user_tokens_key = self.user_tokens_prefix + str(user_id)
            token_keys = await self.cache_service.smembers(user_tokens_key)
            
            if token_keys:
                # Blacklist all tokens
                for token_key in token_keys:
                    await self.cache_service.set(token_key, "1", 7 * 24 * 3600)  # 7 days = max refresh token lifetime

                # Clear the user tokens set
                await self.cache_service.delete(user_tokens_key)
                
                return len(token_keys)
            
            return 0
            
        except Exception:
            return 0
    
    async def cleanup_expired_tokens(self) -> int:
        """
        Clean up expired blacklisted tokens (called by background job)
        
        Returns:
            int: Number of tokens cleaned up
        """
        try:
            # Redis automatically handles expiration, so this is mainly for monitoring
            pattern = self.blacklist_prefix + "*"
            keys = await self.cache_service.keys(pattern)
            return len(keys)
        except Exception:
            return 0
    
    def _hash_token(self, token: str) -> str:
        """
        Create a hash of the token for storage efficiency
        
        Args:
            token: JWT token to hash
            
        Returns:
            str: Hashed token
        """
        import hashlib
        return hashlib.sha256(token.encode()).hexdigest()


# Global instance
token_blacklist_service = TokenBlacklistService()