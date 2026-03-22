"""
Fashion Insight App - FastAPI Backend
Main application entry point
"""

from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from contextlib import asynccontextmanager

from app.core.config import get_settings
from app.core.database import engine, create_db_and_tables
from app.core.cache_middleware import cache_lifespan, setup_cache_middleware
from app.api.routes import auth, users, outfits, wardrobe, health, system, analyze, insights, subscriptions, chat
from app.api.dependencies.auth import get_current_user
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from app.core.limiter import limiter

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan events"""
    # Startup
    await create_db_and_tables()
    yield
    # Shutdown
    await engine.dispose()


# Create FastAPI application
_is_dev = settings.DEBUG or settings.ENVIRONMENT != "production"

app = FastAPI(
    title="Fashion Insight API",
    description="AI-powered fashion analysis and wardrobe management",
    version="2.0.0",
    docs_url="/docs" if _is_dev else None,
    redoc_url="/redoc" if _is_dev else None,
    openapi_url="/openapi.json" if _is_dev else None,
    lifespan=lifespan,
)

# Rate limiter state and handler
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With"],
)

# Add security middleware
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["*"] if settings.DEBUG else [
        "api.magicmirror.live",
        "magicmirror.live",
        "localhost",
        "127.0.0.1",
        "3.70.45.3",    # Current AWS Lightsail IP
        "3.70.225.95",  # Previous AWS server IP
        "44.219.188.106",  # Previous server IP for compatibility
        "10.0.2.2",  # Android emulator
    ],
)

# Setup cache middleware
setup_cache_middleware(app)

# Include API routes
app.include_router(
    health.router,
    prefix=f"{settings.API_V1_STR}/health",
    tags=["Health Check"]
)

app.include_router(
    auth.router,
    prefix=f"{settings.API_V1_STR}/auth",
    tags=["Authentication"]
)

app.include_router(
    users.router,
    prefix=f"{settings.API_V1_STR}/user",
    tags=["Users"]
)

app.include_router(
    outfits.router,
    prefix=f"{settings.API_V1_STR}/outfits",
    tags=["Outfits"]
)

app.include_router(
    wardrobe.router,
    prefix=f"{settings.API_V1_STR}/wardrobe",
    tags=["Wardrobe"]
)

app.include_router(
    system.router,
    prefix=f"{settings.API_V1_STR}/system",
    tags=["System"]
)

# Add new feature-based AI analysis routes
app.include_router(
    analyze.router,
    prefix=f"{settings.API_V1_STR}/analyze",
    tags=["AI Analysis"]
)

# Add fashion insights routes
app.include_router(
    insights.router,
    prefix=f"{settings.API_V1_STR}/insights",
    tags=["Fashion Insights"]
)

# Add subscription management routes
app.include_router(
    subscriptions.router,
    prefix="/api/v1/subscriptions",
    tags=["subscriptions"],
)

# Add Maya chat routes
app.include_router(
    chat.router,
    prefix=f"{settings.API_V1_STR}/chat",
    tags=["Chat"]
)

# Add single user route for compatibility with frontend
@app.get(f"{settings.API_V1_STR}/user/profile")
async def get_user_profile_compat(current_user = Depends(get_current_user)):
    """Compatibility endpoint for /user/profile"""
    from app.schemas.auth import UserResponse
    return UserResponse.model_validate(current_user)

@app.get(f"{settings.API_V1_STR}/user/activity") 
async def get_user_activity(current_user = Depends(get_current_user)):
    """Get user activity data"""
    return {
        "recent_activities": [],
        "stats": {
            "outfits_created": 0,
            "analyses_performed": 0,
            "wardrobe_items_added": 0
        },
        "timeline": []
    }


@app.get("/")
async def root():
    """Root endpoint"""
    return {
        "message": "Fashion Insight API - Python Backend",
        "version": "2.0.0",
        "status": "running",
        "docs": "/docs"
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.DEBUG,
        log_level="info"
    )