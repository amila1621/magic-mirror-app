"""
Application configuration settings
"""

from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings
from pydantic import Field


class Settings(BaseSettings):
    """Application settings"""
    
    # Database
    DATABASE_URL: str = Field(..., description="Database connection URL")
    TEST_DATABASE_URL: str = Field(..., description="Test database connection URL")
    
    # Security
    SECRET_KEY: str = Field(..., description="Secret key for JWT token signing")
    ALGORITHM: str = Field(default="HS256", description="JWT algorithm")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=30, description="Token expiration time")
    
    # AI Services
    CLAUDE_API_KEY: str = Field(..., description="Claude AI API key")
    CLAUDE_MODEL: str = Field(default="claude-3-5-sonnet-20241022", description="Claude model")
    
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

    class Config:
        env_file = ".env"
        case_sensitive = True


@lru_cache()
def get_settings() -> Settings:
    """Get cached application settings"""
    return Settings()