"""
Application configuration settings
"""

from functools import lru_cache
from typing import List, Optional
from pydantic_settings import BaseSettings
from pydantic import Field


class Settings(BaseSettings):
    """Application settings"""
    
    # Database
    DATABASE_URL: str = Field(..., description="Database connection URL")
    TEST_DATABASE_URL: str = Field(default="", description="Test database connection URL")
    
    # Security
    SECRET_KEY: str = Field(..., description="Secret key for JWT token signing")
    ALGORITHM: str = Field(default="HS256", description="JWT algorithm")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=30, description="Token expiration time")
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=60, description="Refresh token expiration in days")
    
    # AI Services
    CLAUDE_API_KEY: str = Field(..., description="Claude AI API key")
    CLAUDE_MODEL: str = Field(default="claude-sonnet-4-6", description="Claude model")
    CLAUDE_FAST_MODEL: str = Field(
        default="claude-haiku-4-5-20251001",
        description="Fast/cheap Claude model for quick score, captions, tips and style profiles",
    )
    
    # AI Model Configuration
    FASHIONCLIP_ENDPOINT: str = Field(default="http://localhost:8001", description="FashionCLIP model endpoint")
    CATVTON_ENDPOINT: str = Field(default="http://localhost:8003", description="CatVTON model endpoint")
    FASHION_ANALYSIS_ENDPOINT: str = Field(default="http://localhost:8001", description="Fashion Analysis microservice endpoint (YOLOv8 + CLIP + color theory)")
    FASHION_ANALYSIS_TIMEOUT: int = Field(default=30, description="Fashion Analysis microservice HTTP timeout in seconds")

    # Model Availability
    ENABLE_FASHIONCLIP: bool = Field(default=True, description="Enable FashionCLIP model")
    ENABLE_CATVTON: bool = Field(default=True, description="Enable CatVTON model")
    
    # Default Quota Limits
    DEFAULT_QUICK_SCORE_QUOTA: int = Field(default=100, description="Daily quota for quick score")
    DEFAULT_DETAILED_ANALYSIS_QUOTA: int = Field(default=10, description="Daily quota for detailed analysis")
    DEFAULT_STYLE_SEARCH_QUOTA: int = Field(default=50, description="Daily quota for style search")
    DEFAULT_VIRTUAL_TRYON_QUOTA: int = Field(default=5, description="Daily quota for virtual try-on")
    
    # Cost Configuration
    CLAUDE_COST_PER_USE: float = Field(default=0.05, description="Claude cost per use")
    FASHIONCLIP_COST_PER_USE: float = Field(default=0.02, description="FashionCLIP cost per use")
    CATVTON_COST_PER_USE: float = Field(default=0.10, description="CatVTON cost per use")
    
    # Model Performance Settings
    MODEL_TIMEOUT_SECONDS: int = Field(default=30, description="Model timeout in seconds")
    MAX_CONCURRENT_REQUESTS: int = Field(default=10, description="Max concurrent requests per model")
    RETRY_ATTEMPTS: int = Field(default=2, description="Number of retry attempts on model failure")
    
    # Redis
    REDIS_URL: str = Field(default="redis://localhost:6379/0", description="Redis connection URL")
    
    # AWS S3 (Optional)
    AWS_ACCESS_KEY_ID: str = Field(default="", description="AWS access key")
    AWS_SECRET_ACCESS_KEY: str = Field(default="", description="AWS secret key")
    AWS_BUCKET_NAME: str = Field(default="", description="S3 bucket name")
    AWS_REGION: str = Field(default="us-east-1", description="AWS region")
    
    # Application
    DEBUG: bool = Field(default=False, description="Debug mode")
    ENVIRONMENT: str = Field(default="production", description="Environment")
    API_V1_STR: str = Field(default="/api/v1", description="API v1 prefix")
    CORS_ORIGINS: List[str] = Field(default=[], description="Allowed CORS origins")
    
    # Image Processing
    MAX_IMAGE_SIZE_MB: int = Field(default=10, description="Max image size in MB")
    SUPPORTED_IMAGE_FORMATS: List[str] = Field(
        default=["jpeg", "jpg", "png", "webp"], 
        description="Supported image formats"
    )
    
    # Celery
    CELERY_BROKER_URL: str = Field(default="redis://localhost:6379/1", description="Celery broker URL")
    CELERY_RESULT_BACKEND: str = Field(default="redis://localhost:6379/2", description="Celery result backend")

    # Stripe
    STRIPE_SECRET_KEY: Optional[str] = None
    STRIPE_WEBHOOK_SECRET: Optional[str] = None
    STRIPE_PUBLISHABLE_KEY: Optional[str] = None
    STRIPE_PRICE_MONTHLY: Optional[str] = None
    STRIPE_PRICE_ANNUAL: Optional[str] = None

    # RevenueCat
    REVENUECAT_WEBHOOK_SECRET: str = ""

    # Unsplash
    UNSPLASH_ACCESS_KEY: str = Field(default="", description="Unsplash API access key")

    # FASHN (virtual try-on). Empty key disables try-on (route returns 503).
    FASHN_API_KEY: str = Field(default="", description="FASHN API key")
    FASHN_TIMEOUT_SECONDS: int = Field(default=45, description="Max seconds to wait for a FASHN try-on")

    # Google OAuth Client IDs
    GOOGLE_CLIENT_ID_IOS: str = Field(default="", description="Google OAuth client ID for iOS")
    GOOGLE_CLIENT_ID_ANDROID: str = Field(default="", description="Google OAuth client ID for Android")
    GOOGLE_CLIENT_ID_WEB: str = Field(default="", description="Google OAuth client ID for Web")

    # Apple Sign In
    APPLE_CLIENT_ID: str = Field(default="", description="Apple Sign In client ID (bundle ID)")

    # Email (for verification and password reset)
    MAIL_USERNAME: str = Field(default="", description="SMTP username")
    MAIL_PASSWORD: str = Field(default="", description="SMTP password")
    MAIL_FROM: str = Field(default="contact@magicmirror.live", description="From email address")
    MAIL_SERVER: str = Field(default="smtp.zoho.com", description="SMTP server")
    MAIL_PORT: int = Field(default=587, description="SMTP port")
    MAIL_TLS: bool = Field(default=True, description="Use TLS for email")

    class Config:
        env_file = ".env"
        case_sensitive = True


@lru_cache()
def get_settings() -> Settings:
    """Get cached application settings"""
    return Settings()