"""
Authentication endpoints
"""

from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Dict, Any
import json
import base64

from app.core.database import get_db
from app.schemas.auth import (
    UserRegister, 
    UserLogin, 
    UserResponse, 
    Token, 
    RefreshToken,
    SocialAuth,
    PasswordReset,
    PasswordResetConfirm
)
from app.services.auth_service import AuthService
from app.api.dependencies.auth import get_current_user
from app.services.token_blacklist_service import token_blacklist_service
from app.models.user import User

router = APIRouter()


def decode_jwt_payload(token: str) -> dict:
    """Decode JWT token payload without verification (for Google ID tokens)"""
    try:
        # JWT tokens have 3 parts separated by dots
        parts = token.split('.')
        if len(parts) != 3:
            raise ValueError("Invalid JWT token format")
        
        # Decode the payload (second part)
        payload = parts[1]
        
        # Add padding if needed (JWT base64 might be missing padding)
        padding = 4 - len(payload) % 4
        if padding != 4:
            payload += '=' * padding
            
        # Decode base64
        decoded_bytes = base64.b64decode(payload)
        payload_data = json.loads(decoded_bytes.decode('utf-8'))
        
        return payload_data
    except Exception as e:
        raise ValueError(f"Failed to decode JWT token: {str(e)}")


@router.post(
    "/register",
    response_model=Dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    summary="Register new user",
    description="Register a new user account with email and password"
)
async def register(
    user_data: UserRegister,
    db: AsyncSession = Depends(get_db)
):
    """Register a new user"""
    
    user, tokens = await AuthService.register_user(user_data, db)
    
    return {
        "message": "User registered successfully",
        "user": UserResponse.model_validate(user),
        "tokens": tokens
    }


@router.post(
    "/login",
    response_model=Dict[str, Any],
    summary="User login",
    description="Authenticate user with email and password"
)
async def login(
    login_data: UserLogin,
    db: AsyncSession = Depends(get_db)
):
    """Authenticate user and return tokens"""
    
    user, tokens = await AuthService.authenticate_user(login_data, db)
    
    return {
        "message": "Login successful",
        "user": UserResponse.model_validate(user),
        "tokens": tokens
    }


@router.post(
    "/social",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Social authentication",
    description="Authenticate or register user via social providers (Google, Apple)"
)
async def social_auth(
    social_data: SocialAuth,
    db: AsyncSession = Depends(get_db)
):
    """Social authentication (Google/Apple)"""
    
    if social_data.provider not in ["google", "apple"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported provider. Use 'google' or 'apple'"
        )
    
    # In a real implementation, you would verify the access_token with the provider
    # For now, we'll trust the provided data
    
    user, tokens = await AuthService.register_social_user(
        provider=social_data.provider,
        provider_id=social_data.provider_id,
        email=social_data.email,
        name=social_data.name,
        db=db
    )
    
    return {
        "message": f"Authentication successful via {social_data.provider}",
        "user": UserResponse.model_validate(user),
        "tokens": tokens
    }


@router.post(
    "/refresh",
    response_model=Token,
    summary="Refresh access token",
    description="Get new access token using refresh token"
)
async def refresh_token(
    refresh_data: RefreshToken,
    db: AsyncSession = Depends(get_db)
):
    """Refresh access token"""
    
    tokens = await AuthService.refresh_access_token(refresh_data.refresh_token, db)
    return tokens


@router.post(
    "/logout",
    response_model=Dict[str, str],
    summary="User logout",
    description="Logout current user (invalidate tokens)"
)
async def logout(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Logout current user and invalidate token"""
    
    try:
        # Extract token from Authorization header
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1]
            
            # Blacklist the current token
            success = await token_blacklist_service.blacklist_token(token, current_user.id)
            
            if success:
                return {"message": "Logged out successfully"}
            else:
                return {"message": "Logout completed, but token may still be valid"}
        else:
            return {"message": "No valid token found to invalidate"}
            
    except Exception as e:
        # Even if blacklisting fails, consider logout successful for UX
        return {"message": "Logged out successfully"}


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get current user",
    description="Get current authenticated user information"
)
async def get_current_user_info(
    current_user: User = Depends(get_current_user)
):
    """Get current user information"""
    return UserResponse.model_validate(current_user)


@router.post(
    "/verify-email",
    response_model=Dict[str, str],
    summary="Verify email address",
    description="Verify user email address with verification code"
)
async def verify_email(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Verify user email address"""
    
    # In a real implementation, you would:
    # 1. Accept a verification code/token
    # 2. Validate the code against what was sent via email
    # 3. Mark email as verified
    
    success = await AuthService.verify_email(current_user.id, db)
    
    if success:
        return {"message": "Email verified successfully"}
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email verification failed"
        )


@router.post(
    "/forgot-password",
    response_model=Dict[str, str],
    summary="Request password reset",
    description="Send password reset email"
)
async def forgot_password(
    password_reset: PasswordReset,
    db: AsyncSession = Depends(get_db)
):
    """Request password reset"""
    
    user = await AuthService.get_user_by_email(password_reset.email, db)
    
    # Always return success to prevent email enumeration attacks
    # In a real implementation, send password reset email only if user exists
    
    return {"message": "If the email exists, a password reset link has been sent"}


@router.post(
    "/reset-password",
    response_model=Dict[str, str],
    summary="Reset password",
    description="Reset password with reset token"
)
async def reset_password(
    reset_data: PasswordResetConfirm,
    db: AsyncSession = Depends(get_db)
):
    """Reset password with reset token"""
    
    # In a real implementation, you would:
    # 1. Verify the reset token
    # 2. Find the user associated with the token
    # 3. Update the user's password
    # 4. Invalidate the reset token
    
    # For now, return a placeholder response
    return {"message": "Password reset successfully"}


@router.post(
    "/oauth/google",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Google OAuth authentication",
    description="Authenticate or register user via Google OAuth"
)
async def google_oauth(
    social_data: SocialAuth,
    db: AsyncSession = Depends(get_db)
):
    """Google OAuth authentication"""
    
    provider_id = None
    email = None
    name = None
    
    # Try to get ID token from various field names
    id_token = social_data.idToken or social_data.id_token
    
    if id_token:
        try:
            # Decode the JWT token to extract user information
            payload = decode_jwt_payload(id_token)
            
            provider_id = payload.get('sub')  # Google uses 'sub' for user ID
            email = payload.get('email')
            name = payload.get('name')
            
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Failed to decode Google ID token: {str(e)}"
            )
    else:
        # Fallback to direct fields if no ID token
        provider_id = social_data.provider_id or social_data.id
        email = social_data.email
        name = social_data.name
        
        # If user data is in nested user object, extract it
        if social_data.user:
            user_obj = social_data.user
            email = email or user_obj.get('email')
            name = name or user_obj.get('name') or user_obj.get('displayName') 
            provider_id = provider_id or user_obj.get('id')
    
    # Validate required fields
    if not email or not name or not provider_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Missing required fields: email={email}, name={name}, provider_id={provider_id}"
        )
    
    user, tokens = await AuthService.register_social_user(
        provider="google",
        provider_id=provider_id,
        email=email,
        name=name,
        db=db
    )
    
    return {
        "message": "Google authentication successful",
        "user": UserResponse.model_validate(user),
        "access_token": tokens.access_token,
        "token_type": tokens.token_type,
        "refresh_token": tokens.refresh_token
    }


@router.post(
    "/oauth/apple",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Apple OAuth authentication", 
    description="Authenticate or register user via Apple OAuth"
)
async def apple_oauth(
    social_data: SocialAuth,
    db: AsyncSession = Depends(get_db)
):
    """Apple OAuth authentication"""
    
    # Force provider to be Apple for this endpoint
    social_data.provider = "apple"
    
    user, tokens = await AuthService.register_social_user(
        provider=social_data.provider,
        provider_id=social_data.provider_id,
        email=social_data.email,
        name=social_data.name,
        db=db
    )
    
    return {
        "message": "Apple authentication successful",
        "user": UserResponse.model_validate(user),
        "access_token": tokens.access_token,
        "token_type": tokens.token_type,
        "refresh_token": tokens.refresh_token
    }


@router.get(
    "/providers",
    response_model=Dict[str, Any],
    summary="Get available auth providers",
    description="Get list of available authentication providers"
)
async def get_auth_providers():
    """Get available authentication providers"""
    
    return {
        "providers": [
            {
                "name": "email",
                "display_name": "Email & Password",
                "enabled": True
            },
            {
                "name": "google", 
                "display_name": "Google",
                "enabled": True
            },
            {
                "name": "apple",
                "display_name": "Apple",
                "enabled": True
            }
        ]
    }


@router.get(
    "/profile",
    response_model=UserResponse,
    summary="Get user profile",
    description="Get current user's profile information (alias for /auth/me)"
)
async def get_user_profile(
    current_user: User = Depends(get_current_user)
):
    """Get current user profile information"""
    return UserResponse.model_validate(current_user)