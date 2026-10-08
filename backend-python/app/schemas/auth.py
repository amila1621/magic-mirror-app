"""
Authentication schemas
"""

from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Optional
from datetime import datetime


class UserRegister(BaseModel):
    """Schema for user registration"""
    name: str = Field(..., min_length=2, max_length=255, description="Full name")
    email: EmailStr = Field(..., description="Email address")
    password: str = Field(..., min_length=8, max_length=128, description="Password (min 8 characters)")
    phone_number: Optional[str] = Field(None, max_length=20, description="Phone number")
    preferred_language: str = Field(default="en", max_length=10, description="Preferred language")
    preferred_currency: str = Field(default="USD", max_length=10, description="Preferred currency")
    gender: Optional[str] = Field(None, max_length=50, description="Gender")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "name": "John Doe",
                "email": "john@example.com", 
                "password": "securepassword123",
                "phone_number": "+1234567890",
                "preferred_language": "en",
                "preferred_currency": "USD"
            }
        }
    )


class UserLogin(BaseModel):
    """Schema for user login"""
    email: EmailStr = Field(..., description="Email address")
    password: str = Field(..., description="Password")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "email": "john@example.com",
                "password": "securepassword123"
            }
        }
    )


class SocialAuth(BaseModel):
    """Schema for social authentication (Google/Apple)"""
    provider: Optional[str] = Field(None, max_length=50, description="Auth provider (google/apple)")
    access_token: Optional[str] = Field(None, max_length=8192, description="Provider access token")
    provider_id: Optional[str] = Field(None, max_length=500, description="User ID from provider")
    email: Optional[EmailStr] = Field(None, description="Email from provider")
    name: Optional[str] = Field(None, max_length=255, description="Name from provider")

    # Additional fields that Google Sign In might send
    id: Optional[str] = Field(None, max_length=500, description="User ID (alternative field)")
    idToken: Optional[str] = Field(None, max_length=8192, description="ID Token from Google")
    id_token: Optional[str] = Field(None, max_length=8192, description="ID Token from Google (alternative field)")
    accessToken: Optional[str] = Field(None, max_length=8192, description="Access Token (alternative field)")
    user: Optional[dict] = Field(None, description="User object from provider")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "provider": "google",
                "access_token": "ya29.a0...",
                "provider_id": "123456789",
                "email": "john@gmail.com",
                "name": "John Doe"
            }
        }
    )


class Token(BaseModel):
    """Schema for JWT token response"""
    access_token: str = Field(..., description="JWT access token")
    refresh_token: str = Field(..., description="Refresh token")
    token_type: str = Field(default="bearer", description="Token type")
    expires_in: int = Field(..., description="Token expiration time in seconds")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "refresh_token": "def50200...",
                "token_type": "bearer",
                "expires_in": 1800
            }
        }
    )


class RefreshToken(BaseModel):
    """Schema for token refresh request"""
    refresh_token: str = Field(..., max_length=4096, description="Refresh token")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "refresh_token": "def50200..."
            }
        }
    )


class TokenData(BaseModel):
    """Schema for token payload data"""
    user_id: int = Field(..., description="User ID")
    email: str = Field(..., description="User email")


class UserResponse(BaseModel):
    """Schema for user response (excluding sensitive data)"""
    id: int = Field(..., description="User ID")
    name: str = Field(..., description="Full name")
    email: EmailStr = Field(..., description="Email address")
    phone_number: Optional[str] = Field(None, description="Phone number")
    is_verified: bool = Field(..., description="Email verification status")
    is_premium: bool = Field(..., description="Premium subscription status")
    is_active: bool = Field(..., description="Account active status")
    preferred_language: str = Field(..., description="Preferred language")
    preferred_currency: str = Field(..., description="Preferred currency")
    gender: Optional[str] = Field(None, description="Gender")
    country: Optional[str] = Field(None, description="Country")
    city: Optional[str] = Field(None, description="City")
    provider: Optional[str] = Field(None, description="Authentication provider")
    subscription_tier: Optional[str] = "free"
    subscription_status: Optional[str] = "none"
    push_notifications_enabled: bool = False
    created_at: datetime = Field(..., description="Account creation date")

    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "example": {
                "id": 1,
                "name": "John Doe",
                "email": "john@example.com",
                "phone_number": "+1234567890",
                "is_verified": True,
                "is_premium": False,
                "is_active": True,
                "preferred_language": "en",
                "preferred_currency": "USD",
                "gender": "male",
                "country": "United States",
                "city": "New York",
                "provider": "email",
                "subscription_tier": "free",
                "subscription_status": "none",
                "created_at": "2025-01-03T21:30:00Z"
            }
        }
    )


class LogoutRequest(BaseModel):
    """Schema for logout request (optional refresh token to blacklist)"""
    refresh_token: Optional[str] = Field(None, max_length=4096, description="Refresh token to blacklist")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "refresh_token": "def50200..."
            }
        }
    )


class PasswordReset(BaseModel):
    """Schema for password reset request"""
    email: EmailStr = Field(..., description="Email address")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "email": "john@example.com"
            }
        }
    )


class PasswordResetConfirm(BaseModel):
    """Schema for password reset confirmation"""
    token: str = Field(..., max_length=256, description="Password reset token")
    password: str = Field(..., min_length=8, max_length=128, description="New password")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "token": "abc123...",
                "password": "newsecurepassword123"
            }
        }
    )


class PasswordChange(BaseModel):
    """Schema for changing password while logged in"""
    current_password: str = Field(..., description="Current password")
    password: str = Field(..., min_length=8, max_length=128, description="New password")
    password_confirmation: str = Field(..., min_length=8, max_length=128, description="New password confirmation")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "current_password": "oldpassword123",
                "password": "newpassword123",
                "password_confirmation": "newpassword123"
            }
        }
    )