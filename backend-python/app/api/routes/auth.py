"""
Authentication endpoints
"""

import asyncio
import logging
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Dict, Any

from app.core.database import get_db
from app.core.config import get_settings
from app.schemas.auth import (
    UserRegister,
    UserLogin,
    UserResponse,
    Token,
    RefreshToken,
    SocialAuth,
    PasswordReset,
    PasswordResetConfirm,
    PasswordChange,
    LogoutRequest
)
from app.services.auth_service import AuthService
from app.api.dependencies.auth import get_current_user
from app.services.token_blacklist_service import token_blacklist_service
from app.models.user import User

router = APIRouter()
settings = get_settings()
logger = logging.getLogger(__name__)

from app.core.limiter import limiter


# ---------------------------------------------------------------------------
# Google ID token verification
# ---------------------------------------------------------------------------

async def verify_google_id_token(token: str) -> dict:
    """Verify Google ID token using Google's public keys"""
    try:
        from google.oauth2 import id_token as google_id_token
        from google.auth.transport import requests as google_requests

        client_ids = [
            settings.GOOGLE_CLIENT_ID_IOS,
            settings.GOOGLE_CLIENT_ID_ANDROID,
            settings.GOOGLE_CLIENT_ID_WEB,
        ]
        configured_ids = [cid for cid in client_ids if cid]

        if not configured_ids:
            raise ValueError("No Google client IDs configured on server")

        def _verify():
            request = google_requests.Request()
            last_error = None
            for client_id in configured_ids:
                try:
                    return google_id_token.verify_oauth2_token(token, request, client_id)
                except ValueError as e:
                    last_error = e
                    continue
            raise ValueError(f"Token audience does not match any client ID: {last_error}")

        payload = await asyncio.get_running_loop().run_in_executor(None, _verify)

        if not payload.get("email_verified", False):
            raise ValueError("Google account email is not verified")

        return payload
    except Exception as e:
        raise ValueError(f"Google token verification failed: {str(e)}")


# ---------------------------------------------------------------------------
# Apple ID token verification
# ---------------------------------------------------------------------------

APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys"
APPLE_ISSUER = "https://appleid.apple.com"


async def verify_apple_id_token(token: str) -> dict:
    """Verify Apple ID token using Apple's public JWKS"""
    import jwt
    from jwt import PyJWKClient
    from jwt.exceptions import InvalidTokenError

    if not settings.APPLE_CLIENT_ID:
        raise ValueError("APPLE_CLIENT_ID not configured on server")

    try:
        jwks_client = PyJWKClient(APPLE_JWKS_URL)
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=settings.APPLE_CLIENT_ID,
            issuer=APPLE_ISSUER,
        )
    except InvalidTokenError as e:
        raise ValueError(f"Apple token verification failed: {e}")

    return payload


# ---------------------------------------------------------------------------
# Auth endpoints
# ---------------------------------------------------------------------------

@router.post(
    "/register",
    response_model=Dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    summary="Register new user",
    description="Register a new user account with email and password"
)
@limiter.limit("5/minute")
async def register(
    request: Request,
    user_data: UserRegister,
    db: AsyncSession = Depends(get_db)
):
    """Register a new user"""
    user, tokens = await AuthService.register_user(user_data, db)
    from app.services.email_service import send_welcome_email, send_verification_email
    asyncio.create_task(send_welcome_email(user.email, user.name or user.email))
    try:
        code = await AuthService.generate_email_verification_code(user.id)
        await send_verification_email(user.email, code)
    except Exception as e:
        logger.error("Failed to send verification email to user %s: %s", user.id, e)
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
@limiter.limit("10/minute")
async def login(
    request: Request,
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
@limiter.limit("10/minute")
async def social_auth(
    request: Request,
    social_data: SocialAuth,
    db: AsyncSession = Depends(get_db)
):
    """Social authentication — delegates to provider-specific endpoints"""
    if social_data.provider == "google":
        return await google_oauth(request, social_data, db)
    elif social_data.provider == "apple":
        return await apple_oauth(request, social_data, db)
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported provider. Use 'google' or 'apple'"
        )


@router.post(
    "/refresh",
    response_model=Token,
    summary="Refresh access token",
    description="Get new access token using refresh token"
)
@limiter.limit("10/minute")
async def refresh_token(
    request: Request,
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
@limiter.limit("10/minute")
async def logout(
    request: Request,
    logout_data: LogoutRequest = LogoutRequest(),
    current_user: User = Depends(get_current_user)
):
    """Logout current user and invalidate token"""
    try:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1]
            success = await token_blacklist_service.blacklist_token(token, current_user.id)

            # Also blacklist the refresh token if one was provided
            if logout_data.refresh_token:
                await token_blacklist_service.blacklist_token(logout_data.refresh_token, current_user.id)

            if success:
                return {"message": "Logged out successfully"}
            else:
                return {"message": "Logout completed, but token may still be valid"}
        else:
            return {"message": "No valid token found to invalidate"}
    except Exception:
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
    "/send-verification",
    response_model=Dict[str, str],
    summary="Send email verification code",
    description="Send a 6-digit verification code to the current user's email"
)
@limiter.limit("3/hour")
async def send_verification(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Send email verification code"""
    from app.services.email_service import send_verification_email
    if current_user.email_verified_at is not None:
        return {"message": "Email is already verified"}
    code = await AuthService.generate_email_verification_code(current_user.id)
    await send_verification_email(current_user.email, code)
    return {"message": "Verification code sent to your email"}


@router.post(
    "/verify-email",
    response_model=Dict[str, str],
    summary="Verify email address",
    description="Verify user email address with 6-digit code"
)
@limiter.limit("10/hour")
async def verify_email(
    request: Request,
    body: Dict[str, str],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Verify user email with code"""
    code = body.get("code", "").strip()
    if not code or len(code) != 6 or not code.isdigit():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification code format"
        )
    success = await AuthService.confirm_email_verification(current_user.id, code, db)
    if success:
        return {"message": "Email verified successfully"}
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired verification code"
    )


@router.post(
    "/forgot-password",
    response_model=Dict[str, str],
    summary="Request password reset",
    description="Send password reset email"
)
@limiter.limit("3/minute")
async def forgot_password(
    request: Request,
    password_reset: PasswordReset,
    db: AsyncSession = Depends(get_db)
):
    """Request password reset — always returns success to prevent email enumeration"""
    from app.services.email_service import send_password_reset_email
    reset_token = await AuthService.create_password_reset_token(password_reset.email, db)
    if reset_token:
        await send_password_reset_email(password_reset.email, reset_token)
    return {"message": "If the email exists, a password reset link has been sent"}


@router.post(
    "/reset-password",
    response_model=Dict[str, str],
    summary="Reset password",
    description="Reset password with reset token"
)
@limiter.limit("5/minute")
async def reset_password(
    request: Request,
    reset_data: PasswordResetConfirm,
    db: AsyncSession = Depends(get_db)
):
    """Reset password with time-limited token"""
    success = await AuthService.confirm_password_reset(reset_data.token, reset_data.password, db)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token"
        )
    return {"message": "Password reset successfully"}


@router.post(
    "/change-password",
    response_model=Dict[str, Any],
    summary="Change password",
    description="Change password for authenticated user"
)
@limiter.limit("5/minute")
async def change_password(
    request: Request,
    body: PasswordChange,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Change password — requires current password.

    Every existing token (all devices) is revoked on success; the response
    carries a new token pair so this session stays signed in.
    """
    if body.password != body.password_confirmation:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Passwords do not match"
        )
    tokens = await AuthService.change_password(current_user.id, body.current_password, body.password, db)
    if tokens is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect"
        )
    return {"message": "Password changed successfully", "tokens": tokens}


@router.post(
    "/oauth/google",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Google OAuth authentication",
    description="Authenticate or register user via Google OAuth"
)
@limiter.limit("10/minute")
async def google_oauth(
    request: Request,
    social_data: SocialAuth,
    db: AsyncSession = Depends(get_db)
):
    """Google OAuth authentication with ID token verification"""
    id_token_str = social_data.idToken or social_data.id_token
    if not id_token_str:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google ID token is required"
        )
    try:
        payload = await verify_google_id_token(id_token_str)
    except ValueError as e:
        logger.exception("Google token verification failed: %s", e)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication failed. Please try again.")

    provider_id = payload.get("sub")
    email = payload.get("email")
    name = payload.get("name") or payload.get("given_name", "")

    if not provider_id or not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incomplete data in Google token"
        )

    user, tokens, is_new_user = await AuthService.register_social_user(
        provider="google",
        provider_id=provider_id,
        email=email,
        name=name,
        db=db
    )
    if is_new_user:
        from app.services.email_service import send_welcome_email
        asyncio.create_task(send_welcome_email(user.email, user.name or user.email))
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
    description="Authenticate or register user via Apple Sign In"
)
@limiter.limit("10/minute")
async def apple_oauth(
    request: Request,
    social_data: SocialAuth,
    db: AsyncSession = Depends(get_db)
):
    """Apple Sign In authentication with token verification"""
    id_token_str = social_data.idToken or social_data.id_token or social_data.access_token
    if not id_token_str:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Apple identity token is required"
        )
    try:
        payload = await verify_apple_id_token(id_token_str)
    except ValueError as e:
        logger.exception("Apple token verification failed: %s", e)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication failed. Please try again.")

    provider_id = payload.get("sub")
    # Only an email signed by Apple and marked verified may match or link an
    # existing account. Never fall back to social_data.email: it comes from
    # the client, and trusting it would let anyone sign in as any email.
    email = payload.get("email") if payload.get("email_verified") in (True, "true") else None
    name = social_data.name or ""

    if not provider_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing subject in Apple token"
        )

    user, tokens, is_new_user = await AuthService.register_social_user(
        provider="apple",
        provider_id=provider_id,
        email=email,
        name=name,
        db=db
    )
    if is_new_user:
        from app.services.email_service import send_welcome_email
        asyncio.create_task(send_welcome_email(user.email, user.name or user.email))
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
            {"name": "email", "display_name": "Email & Password", "enabled": True},
            {"name": "google", "display_name": "Google", "enabled": True},
            {"name": "apple", "display_name": "Apple", "enabled": True},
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
