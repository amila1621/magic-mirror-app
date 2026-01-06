"""
Authentication service
"""

from datetime import timedelta
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from fastapi import HTTPException, status
from typing import Optional, Tuple

from app.core.security import (
    verify_password, 
    get_password_hash, 
    create_access_token, 
    create_refresh_token,
    verify_token
)
from app.core.config import get_settings
from app.models.user import User
from app.schemas.auth import UserRegister, UserLogin, Token

settings = get_settings()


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
            provider="email",
            is_active=True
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
        
        # Check if user exists and password is correct
        if not user or not verify_password(login_data.password, user.password):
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
            # Verify refresh token
            user_id = verify_token(refresh_token)
            
            # Get user to verify they still exist and are active
            stmt = select(User).where(User.id == int(user_id))
            result = await db.execute(stmt)
            user = result.scalar_one_or_none()
            
            if not user or not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid refresh token"
                )
            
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
        email: str,
        name: str,
        db: AsyncSession
    ) -> Tuple[User, Token]:
        """Register user via social authentication"""
        
        # Check if user already exists by email
        stmt = select(User).where(User.email == email)
        result = await db.execute(stmt)
        existing_user = result.scalar_one_or_none()
        
        if existing_user:
            # Update existing user with social provider info
            if provider == "google" and not existing_user.google_id:
                existing_user.google_id = provider_id
            elif provider == "apple" and not existing_user.apple_id:
                existing_user.apple_id = provider_id
                
            if not existing_user.provider:
                existing_user.provider = provider
                
            await db.commit()
            user = existing_user
        else:
            # Create new user
            user_data = {
                "name": name,
                "email": email,
                "password": get_password_hash("social_auth_placeholder"),  # Random password
                "provider": provider,
                "is_active": True
            }
            
            if provider == "google":
                user_data["google_id"] = provider_id
            elif provider == "apple":
                user_data["apple_id"] = provider_id
                
            user = User(**user_data)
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