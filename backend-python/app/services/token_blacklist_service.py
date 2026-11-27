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
        self.revoked_before_prefix = "tokens_revoked_before:"
    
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
    
    async def revoke_all_user_tokens(self, user_id: int) -> None:
        """
        Revoke every access and refresh token issued to the user up to now.

        Stores the current time (whole seconds) under tokens_revoked_before:<id>.
        is_issued_before_revocation then rejects any token whose iat is earlier,
        so tokens the server never saw again (a stolen refresh token) stop
        working too. The marker lives as long as the longest token.

        Raises RuntimeError when the marker cannot be written, so callers fail
        before they change the password instead of leaving old sessions alive.
        """
        key = self.revoked_before_prefix + str(user_id)
        ttl_seconds = settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600
        revoked_at = int(datetime.now(timezone.utc).timestamp())
        if not await self.cache_service.set(key, str(revoked_at), ttl_seconds):
            raise RuntimeError(f"Could not store token revocation for user {user_id}")

    async def is_issued_before_revocation(self, user_id: int, issued_at: Optional[int]) -> bool:
        """
        True when the user revoked all tokens after this token was issued.

        A token without iat (issued before iat was added) counts as revoked
        once the user has a revocation marker. A token issued in the same
        second as the revocation stays valid, so the tokens handed out right
        after a password change work.
        """
        revoked_before = await self.cache_service.get(self.revoked_before_prefix + str(user_id))
        if revoked_before is None:
            return False
        if issued_at is None:
            return True
        return int(issued_at) < int(revoked_before)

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