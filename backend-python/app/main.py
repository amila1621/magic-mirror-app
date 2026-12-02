"""
Fashion Insight App - FastAPI Backend
Main application entry point
"""

import json
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, Depends, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import HTMLResponse
from contextlib import asynccontextmanager
from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.core.config import get_settings
from app.core.database import engine, create_db_and_tables
from app.core.cache_middleware import cache_lifespan, setup_cache_middleware
from app.api.routes import auth, users, outfits, wardrobe, health, system, analyze, insights, subscriptions, chat, proxy, contact, fashion_tips
from app.api.routes import b2b_platform, b2b_portal, b2b_server, b2b_widget
from app.api.dependencies.auth import get_current_user
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from app.core.limiter import limiter
from app.core.b2b_errors import install_b2b_error_handlers

settings = get_settings()

# Safety guard: wildcard CORS origin + credentials is a browser security hole.
# This fires at startup so a misconfigured env var fails loudly instead of silently.
assert "*" not in settings.CORS_ORIGINS, (
    "CORS_ORIGINS must not contain '*' when allow_credentials=True. "
    "Set explicit origins in CORS_ORIGINS."
)

# Jinja2 env for web (non-email) templates
_WEB_TEMPLATES_DIR = Path(__file__).parent / "templates" / "web"
_web_jinja = Environment(
    loader=FileSystemLoader(str(_WEB_TEMPLATES_DIR)),
    autoescape=select_autoescape(["html"]),
)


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
# B2B error envelope; validation and rate-limit errors elsewhere keep the defaults
install_b2b_error_handlers(app, path_prefix=f"{settings.API_V1_STR}/b2b/")

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With", "X-Platform-Code"],
)

# Add security middleware
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["*"] if settings.DEBUG else [
        "api.magicmirror.live",
        "magicmirror.live",
        "widget.magicmirror.live",  # B2B widget vhost proxies /api/v1/b2b/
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

# Add Unsplash proxy routes (keeps API key server-side, off the mobile bundle)
app.include_router(
    proxy.router,
    prefix=f"{settings.API_V1_STR}/proxy/unsplash",
    tags=["Proxy"]
)

# Contact form — public, rate-limited, no auth
app.include_router(
    contact.router,
    prefix=f"{settings.API_V1_STR}/contact",
    tags=["Contact"]
)

# Fashion tips — public, no auth, read-only
app.include_router(
    fashion_tips.router,
    prefix=f"{settings.API_V1_STR}/fashion-tips",
    tags=["Fashion Tips"]
)

# B2B (MagicMirror for Brands): widget and brand-server routes
app.include_router(
    b2b_widget.router,
    prefix=f"{settings.API_V1_STR}/b2b",
    tags=["B2B Widget"]
)
app.include_router(
    b2b_server.router,
    prefix=f"{settings.API_V1_STR}/b2b",
    tags=["B2B Server"]
)
# Brand portal: brand staff sign in with email + password (/b2b/portal/...)
app.include_router(
    b2b_portal.router,
    prefix=f"{settings.API_V1_STR}/b2b",
    tags=["B2B Portal"]
)
# Platform admin: Magic Mirror staff manage every brand (/b2b/platform/...)
app.include_router(
    b2b_platform.router,
    prefix=f"{settings.API_V1_STR}/b2b",
    tags=["B2B Platform"]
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


@app.get("/reset-password", response_class=HTMLResponse, include_in_schema=False)
@limiter.limit("10/minute")
async def reset_password_redirect(
    request: Request,
    token: str = Query(default="", max_length=512),
):
    """
    Web landing page for password reset deep links.
    Email sends https://api.magicmirror.live/reset-password?token=...
    This page immediately attempts to open the app via the custom URL scheme,
    with a fallback UI if the app is not installed.
    """
    safe_token = token.strip()
    has_token = bool(safe_token)
    deep_link = (
        f"fashioninsight:///reset-password?token={quote(safe_token, safe='')}"
        if has_token
        else "fashioninsight:///reset-password"
    )
    html = _web_jinja.get_template("reset_password.html").render(
        deep_link=deep_link,
        deep_link_json=json.dumps(deep_link),
        has_token_json=json.dumps(has_token),
    )
    return HTMLResponse(content=html)


@app.get("/")
async def root():
    """Root endpoint"""
    return {
        "message": "Fashion Insight API - Python Backend",
        "version": "2.0.0",
        "status": "running",
        "docs": "/docs"
    }


# Unprefixed liveness probe for container healthchecks (docker-compose.yml)
app.add_api_route("/health", health.health_check, methods=["GET"], include_in_schema=False)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.DEBUG,
        log_level="info"
    )