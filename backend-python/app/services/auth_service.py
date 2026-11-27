"""
Authentication service
"""

import logging
from datetime import timedelta, datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from fastapi import HTTPException, status
from typing import Optional, Tuple

from app.core.security import (
    verify_password,
    get_password_hash,
    create_access_token,
    create_refresh_token,
    verify_token,
    verify_refresh_token_claims,
)
from app.core.config import get_settings
from app.models.user import User
from app.schemas.auth import UserRegister, UserLogin, Token
from app.services.token_blacklist_service import token_blacklist_service

settings = get_settings()
logger = logging.getLogger(__name__)


class AuthService:
    """Service for handling authentication operations"""

    @staticmethod
    async def register_user(
        user_data: UserRegister, 
        db: AsyncSession
    ) -> Tuple[User, Token]:
        """Register a new user"""
        
        # Check if user already exists
        stmt = select(User).where(User.email == user_data.email)
        result = await db.execute(stmt)
        existing_user = result.scalar_one_or_none()
        
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email already registered"
            )
        
        # Hash password
        hashed_password = get_password_hash(user_data.password)
        
        # Create new user
        user = User(
            name=user_data.name,
            email=user_data.email,
            password=hashed_password,
            phone_number=user_data.phone_number,
            preferred_language=user_data.preferred_language,
            preferred_currency=user_data.preferred_currency,
            gender=user_data.gender,
            provider="email",
            is_active=True,
            privacy_settings={
                "profile_visible": True,
                "data_sharing": "minimal",
                "analytics": False,
            },
        )
        
        db.add(user)
        await db.commit()
        await db.refresh(user)
        
        # Create tokens
        access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        access_token = create_access_token(
            subject=str(user.id), 
            expires_delta=access_token_expires
        )
        refresh_token = create_refresh_token(subject=str(user.id))
        
        tokens = Token(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        )
        
        return user, tokens

    @staticmethod
    async def authenticate_user(
        login_data: UserLogin, 
        db: AsyncSession
    ) -> Tuple[User, Token]:
        """Authenticate user and return tokens"""
        
        # Get user by email
        stmt = select(User).where(User.email == login_data.email)
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()
        
        # Check if user exists and has a password (social auth users have no password)
        if not user or not user.password or not verify_password(login_data.password, user.password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password"
            )
        
        # Check if user is active
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account is disabled"
            )

        # Require email verification before allowing login
        if not user.email_verified_at:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please verify your email address before logging in"
            )

        # Create tokens
        access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        access_token = create_access_token(
            subject=str(user.id), 
            expires_delta=access_token_expires
        )
        refresh_token = create_refresh_token(subject=str(user.id))
        
        tokens = Token(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        )
        
        return user, tokens

    @staticmethod
    async def refresh_access_token(
        refresh_token: str, 
        db: AsyncSession
    ) -> Token:
        """Refresh access token using refresh token"""
        
        try:
            # Check blacklist before verifying the token signature
            is_blacklisted = await token_blacklist_service.is_token_blacklisted(refresh_token)
            if is_blacklisted:
                raise HTTPException(status_code=401, detail="Refresh token has been revoked")

            # Verify refresh token (also validates type claim)
            claims = verify_refresh_token_claims(refresh_token)
            
            # Get user to verify they still exist and are active
            stmt = select(User).where(User.id == int(claims["sub"]))
            result = await db.execute(stmt)
            user = result.scalar_one_or_none()
            
            if not user or not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid refresh token"
                )

            # Password changed or reset after this refresh token was issued
            if await token_blacklist_service.is_issued_before_revocation(user.id, claims.get("iat_ms")):
                raise HTTPException(status_code=401, detail="Refresh token has been revoked")
            
            # Blacklist the old refresh token so it can't be reused
            await token_blacklist_service.blacklist_token(refresh_token, user.id)

            # Create new tokens
            access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
            access_token = create_access_token(
                subject=str(user.id),
                expires_delta=access_token_expires
            )
            new_refresh_token = create_refresh_token(subject=str(user.id))

            return Token(
                access_token=access_token,
                refresh_token=new_refresh_token,
                token_type="bearer",
                expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
            )
            
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token"
            )

    @staticmethod
    async def register_social_user(
        provider: str,
        provider_id: str,
        email: Optional[str],
        name: str,
        db: AsyncSession
    ) -> Tuple[User, Token, bool]:
        """Register user via social authentication. Third return value is True for new users.

        email must be a provider-signed, provider-verified address, or None.
        The account is found by provider id first, then by email; with no email
        there is no email match (Apple users get a private relay placeholder).
        """

        id_column = User.google_id if provider == "google" else User.apple_id
        result = await db.execute(select(User).where(id_column == provider_id))
        existing_user = result.scalar_one_or_none()

        if existing_user is None and email:
            result = await db.execute(select(User).where(User.email == email))
            existing_user = result.scalar_one_or_none()

        if existing_user is None and not email:
            email = f"{provider_id}@privaterelay.appleid.com"

        if existing_user:
            if not existing_user.email_verified_at:
                # Nobody proved they own this address when the row was created,
                # so its password and tokens may belong to someone who
                # registered the victim's email first (account pre-hijacking).
                # The provider has now proven ownership: drop that password and
                # revoke every token issued so far before linking.
                await AuthService._revoke_all_tokens_or_503(existing_user.id)
                existing_user.password = None

            # Update existing user with social provider info
            if provider == "google" and not existing_user.google_id:
                existing_user.google_id = provider_id
            elif provider == "apple" and not existing_user.apple_id:
                existing_user.apple_id = provider_id

            if not existing_user.provider:
                existing_user.provider = provider

            if not existing_user.email_verified_at:
                existing_user.email_verified_at = datetime.now(timezone.utc)

            await db.commit()
            user = existing_user
            is_new_user = False
        else:
            # Create new user
            user_data = {
                "name": name,
                "email": email,
                "password": None,
                "provider": provider,
                "is_active": True,
                "email_verified_at": datetime.now(timezone.utc),
                "privacy_settings": {
                    "profile_visible": True,
                    "data_sharing": "minimal",
                    "analytics": False,
                },
            }
            
            if provider == "google":
                user_data["google_id"] = provider_id
            elif provider == "apple":
                user_data["apple_id"] = provider_id
                
            user = User(**user_data)
            db.add(user)
            await db.commit()
            await db.refresh(user)
            is_new_user = True

        # Create tokens
        access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        access_token = create_access_token(
            subject=str(user.id),
            expires_delta=access_token_expires
        )
        refresh_token = create_refresh_token(subject=str(user.id))

        tokens = Token(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        )

        return user, tokens, is_new_user

    @staticmethod
    async def get_user_by_email(email: str, db: AsyncSession) -> Optional[User]:
        """Get user by email"""
        stmt = select(User).where(User.email == email)
        result = await db.execute(stmt)
        return result.scalar_one_or_none()

    @staticmethod
    async def verify_email(user_id: int, db: AsyncSession) -> bool:
        """Mark user email as verified"""
        stmt = select(User).where(User.id == user_id)
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()

        if not user:
            return False

        import sqlalchemy as sa
        user.email_verified_at = sa.func.now()  # Set current timestamp
        await db.commit()
        return True

    @staticmethod
    async def generate_email_verification_code(user_id: int) -> str:
        """Generate a 6-digit email verification code and store in Redis with 15-minute TTL"""
        import secrets
        from app.services.cache_service import CacheService
        cache = CacheService()
        code = str(secrets.randbelow(1000000)).zfill(6)
        cache_key = f"email_verify:{user_id}"
        await cache.set(cache_key, code, 900)  # 15 minutes
        return code

    @staticmethod
    async def confirm_email_verification(user_id: int, code: str, db: AsyncSession) -> bool:
        """Verify the 6-digit code and mark email as verified.
        Locks the user out after 5 failed attempts for 1 hour."""
        from app.services.cache_service import CacheService
        cache = CacheService()
        cache_key = f"email_verify:{user_id}"
        attempts_key = f"email_verify_attempts:{user_id}"

        # Check lockout
        attempts_raw = await cache.get(attempts_key)
        if attempts_raw and int(attempts_raw) >= 5:
            return False

        stored_code = await cache.get(cache_key)
        if not stored_code or str(stored_code) != code:
            # Atomic increment + TTL reset in one pipeline — no race condition
            await cache.increment_with_ttl(attempts_key, 3600)
            return False

        # Success — clean up both keys
        await cache.delete(cache_key)
        await cache.delete(attempts_key)
        stmt = select(User).where(User.id == user_id)
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()
        if not user:
            return False
        user.email_verified_at = datetime.now(timezone.utc)
        await db.commit()
        return True

    @staticmethod
    async def create_password_reset_token(email: str, db: AsyncSession) -> Optional[str]:
        """Create a time-limited password reset token stored in Redis (1 hour TTL)"""
        import secrets
        import hashlib
        from app.services.cache_service import CacheService
        stmt = select(User).where(User.email == email)
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()
        if not user:
            return None  # Caller must NOT reveal whether user exists
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        cache = CacheService()
        await cache.set(f"password_reset:{token_hash}", str(user.id), 3600)
        return raw_token

    @staticmethod
    async def _revoke_all_tokens_or_503(user_id: int) -> None:
        """Revoke all of the user's tokens; 503 if the revocation cannot be stored."""
        try:
            await token_blacklist_service.revoke_all_user_tokens(user_id)
        except Exception:
            logger.exception("Token revocation failed for user %s", user_id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service temporarily unavailable",
            )

    @staticmethod
    async def change_password(
        user_id: int, current_password: str, new_password: str, db: AsyncSession
    ) -> Optional[Token]:
        """Verify current password then update to new password.

        Revokes every existing token (all devices) and returns a fresh token
        pair for the caller's session, or None if the current password is wrong.
        """
        stmt = select(User).where(User.id == user_id)
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()
        if not user or not user.password:
            return None
        if not verify_password(current_password, user.password):
            return None
        # Revoke first: if Redis is down the password stays unchanged (503)
        await AuthService._revoke_all_tokens_or_503(user.id)
        user.password = get_password_hash(new_password)
        await db.commit()
        return Token(
            access_token=create_access_token(
                subject=str(user.id),
                expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
            ),
            refresh_token=create_refresh_token(subject=str(user.id)),
            token_type="bearer",
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        )

    @staticmethod
    async def confirm_password_reset(token: str, new_password: str, db: AsyncSession) -> bool:
        """Verify reset token, update password, and invalidate all user tokens"""
        import hashlib
        from app.services.cache_service import CacheService
        from app.services.token_blacklist_service import token_blacklist_service
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        cache = CacheService()
        user_id_str = await cache.get(f"password_reset:{token_hash}")
        if not user_id_str:
            return False
        await cache.delete(f"password_reset:{token_hash}")
        stmt = select(User).where(User.id == int(user_id_str))
        result = await db.execute(stmt)
        user = result.scalar_one_or_none()
        if not user:
            return False
        # Revoke first: if Redis is down the password stays unchanged (503)
        await AuthService._revoke_all_tokens_or_503(user.id)
        user.password = get_password_hash(new_password)
        await db.commit()
        return True