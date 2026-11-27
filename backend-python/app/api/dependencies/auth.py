"""
Authentication dependencies
"""

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import Optional

from app.core.database import get_db
from app.core.security import verify_access_token_claims
from app.services.token_blacklist_service import token_blacklist_service
from app.models.user import User

security = HTTPBearer()


async def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db)
) -> Optional[User]:
    """Get current user from JWT token (optional - returns None if no token)"""
    if not credentials:
        return None
        
    try:
        # Check if token is blacklisted — on Redis failure return None (optional auth)
        try:
            is_blacklisted = await token_blacklist_service.is_token_blacklisted(credentials.credentials)
        except Exception:
            return None
        if is_blacklisted:
            return None
            
        claims = verify_access_token_claims(credentials.credentials)
        stmt = select(User).where(User.id == int(claims["sub"]))
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()
        
        if not user or not user.is_active:
            return None

        try:
            if await token_blacklist_service.is_issued_before_revocation(user.id, claims.get("iat_ms")):
                return None
        except Exception:
            return None
            
        return user
    except (ValueError, HTTPException):
        return None


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db)
) -> User:
    """Get current user from JWT token (required - raises 401 if no valid token)"""
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    try:
        # Check if token is blacklisted — fail closed: Redis failure = 503
        try:
            is_blacklisted = await token_blacklist_service.is_token_blacklisted(credentials.credentials)
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service temporarily unavailable",
            )
        if is_blacklisted:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token has been invalidated",
                headers={"WWW-Authenticate": "Bearer"},
            )

        claims = verify_access_token_claims(credentials.credentials)
        stmt = select(User).where(User.id == int(claims["sub"]))
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()
        
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found",
                headers={"WWW-Authenticate": "Bearer"},
            )
            
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account is disabled",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # Password changed or reset after this token was issued — fail closed
        try:
            revoked = await token_blacklist_service.is_issued_before_revocation(
                user.id, claims.get("iat_ms")
            )
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service temporarily unavailable",
            )
        if revoked:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token has been invalidated",
                headers={"WWW-Authenticate": "Bearer"},
            )
        
        return user
        
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token format",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_current_active_user(
    current_user: User = Depends(get_current_user)
) -> User:
    """Get current active user (alias for get_current_user for clarity)"""
    return current_user


async def get_current_premium_user(
    current_user: User = Depends(get_current_user)
) -> User:
    """Get current user and verify premium subscription"""
    if not current_user.is_premium:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Premium subscription required"
        )
    return current_user


async def verify_user_access(
    resource_user_id: int,
    current_user: User = Depends(get_current_user)
) -> User:
    """Verify that current user has access to resource belonging to specific user"""
    if current_user.id != resource_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied"
        )
    return current_user