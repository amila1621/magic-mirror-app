"""
Application configuration settings
"""

from functools import lru_cache
from typing import Any, Dict, List, Optional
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

    # --- B2B (docs/B2B Implementation Plan.md section 7.4) ---
    # Kill switch: every /api/v1/b2b route answers 503 b2b_disabled while False.
    B2B_ENABLED: bool = Field(default=False, description="Enable the B2B API")
    # Optional so admin_api and tests import without them; brand_auth answers
    # 503 b2b_disabled when B2B is enabled but either one is missing or weak.
    B2B_SESSION_SECRET: Optional[str] = Field(
        default=None, description="HS256 secret for widget session tokens (>= 32 chars)"
    )
    B2B_RECOGNITION_SECRET: Optional[str] = Field(
        default=None,
        description="HS256 secret for recognition tokens (>= 32 chars, != session secret)",
    )
    B2B_SESSION_TTL_SECONDS: int = Field(default=7200, description="Session token lifetime")
    B2B_RECOGNITION_TTL_SECONDS: int = Field(
        default=600, description="Recognition token lifetime"
    )
    # Alert only: log a warning once a brand starts this many sessions in a UTC
    # day (counted from session_started events). Never refuses a session, since
    # the public widget key would let anyone lock a brand out. 0 disables.
    B2B_SESSIONS_PER_BRAND_ALERT_PER_DAY: int = Field(
        default=20000, description="Widget sessions per brand per UTC day that log a warning"
    )
    # Hard cap on POST /session per (brand, client IP) per UTC day, kept in the
    # shared rate-limit storage. 0 disables.
    B2B_SESSIONS_PER_BRAND_IP_PER_DAY: int = Field(
        default=200, description="Max widget sessions one client IP may start per brand per UTC day"
    )
    B2B_MATCHES_PER_RECOGNITION: int = Field(
        default=5, description="Max /match calls per recognition token"
    )
    B2B_CANDIDATE_LIMIT: int = Field(default=50, description="Max catalog candidates ranked")
    B2B_DEFAULT_ALLOWANCES: Dict[str, Dict[str, Any]] = Field(
        default_factory=lambda: {
            "styling": {"limit": 10000, "hard": False},
            "tryon": {"limit": 30, "hard": True},
        },
        description="Monthly allowances used when a brand has none for a feature (JSON)",
    )
    B2B_TRYON_DAILY_GLOBAL_CAP: int = Field(
        default=25, description="Try-ons per UTC day across all brands"
    )
    # Per-client daily try-on caps, counted in Postgres from tryon_started
    # events (see app/services/brand_tryon_service.py). 0 disables a cap.
    B2B_TRYON_PER_SESSION_PER_DAY: int = Field(
        default=3, description="Try-ons one widget session may start per UTC day"
    )
    B2B_TRYON_PER_IP_PER_DAY: int = Field(
        default=5, description="Try-ons one client IP (IPv6 /64) may start per UTC day"
    )
    # A brand may use at most this fraction of B2B_TRYON_DAILY_GLOBAL_CAP per
    # UTC day (at least 1 try-on), so one brand cannot use up every brand's.
    B2B_TRYON_BRAND_DAILY_SHARE: float = Field(
        default=0.5, ge=0, le=1, description="Max share of the global daily try-on cap per brand"
    )
    # Empty means fallback: recognition/ranking -> CLAUDE_MODEL, filter/tagging/size charts -> CLAUDE_FAST_MODEL
    B2B_RECOGNITION_MODEL: str = Field(default="", description="Override for recognition")
    B2B_RANKING_MODEL: str = Field(default="", description="Override for ranking")
    B2B_FILTER_MODEL: str = Field(default="", description="Override for filter extraction")
    B2B_TAGGING_MODEL: str = Field(default="", description="Override for catalog tagging")
    B2B_SIZE_CHART_MODEL: str = Field(default="", description="Override for size chart extraction (tool_choice auto, any current model)")
    B2B_FEED_MAX_BYTES: int = Field(default=20971520, description="Max catalog feed size")
    B2B_REPORTS_DIR: str = Field(
        default="/app/logs/b2b",
        description="Monthly rollup output (per-brand CSVs and HTML report)",
    )
    B2B_IMAGE_FETCH_MAX_BYTES: int = Field(
        default=8388608, description="Max product image size fetched for try-on"
    )
    # POST /session from a browser must come from this origin (Origin header).
    # Outside production http://localhost:5173 (the widget's Vite dev server)
    # is accepted as well.
    WIDGET_BASE_URL: str = Field(
        default="https://widget.magicmirror.live", description="Public widget origin"
    )

    # --- B2B brand portal (docs/B2B Implementation Plan.md section 11) ---
    # Portal routes answer 503 b2b_disabled while this is missing, weak, or
    # equal to SECRET_KEY / the session / recognition secret. Widget and server
    # routes are not affected.
    B2B_PORTAL_SECRET: Optional[str] = Field(
        default=None, description="HS256 secret for brand portal tokens (>= 32 chars)"
    )
    # The portal web app; links in invite and reset emails point here. Its
    # origin must also be listed in CORS_ORIGINS.
    PORTAL_BASE_URL: str = Field(
        default="https://portal.magicmirror.live", description="Brand portal web app"
    )
    B2B_PORTAL_ACCESS_TTL_SECONDS: int = Field(
        default=900, description="Portal access token lifetime"
    )
    B2B_PORTAL_REFRESH_TTL_SECONDS: int = Field(
        default=1209600, description="Portal refresh token lifetime (14 days)"
    )
    B2B_PORTAL_INVITE_TTL_SECONDS: int = Field(
        default=604800, description="Portal invite link lifetime (7 days)"
    )
    B2B_PORTAL_RESET_TTL_SECONDS: int = Field(
        default=3600, description="Portal password reset link lifetime"
    )

    # --- B2B platform admin (docs/B2B Implementation Plan.md section 12) ---
    # Magic Mirror staff who manage every brand from portal.magicmirror.live/admin.
    # Platform routes answer 503 b2b_disabled while either value is missing or
    # invalid. The secret must differ from every other signing secret. The TOTP
    # key is a Fernet key (python -c "from cryptography.fernet import Fernet;
    # print(Fernet.generate_key().decode())") that encrypts authenticator secrets
    # at rest; it is separate so rotating a JWT secret never locks admins out.
    B2B_PLATFORM_SECRET: Optional[str] = Field(
        default=None, description="HS256 secret for platform admin tokens (>= 32 chars)"
    )
    B2B_PLATFORM_TOTP_KEY: Optional[str] = Field(
        default=None, description="Fernet key encrypting admin authenticator secrets"
    )
    B2B_PLATFORM_ACCESS_TTL_SECONDS: int = Field(
        default=600, description="Platform admin access token lifetime"
    )
    B2B_PLATFORM_REFRESH_TTL_SECONDS: int = Field(
        default=43200, description="Platform admin refresh token lifetime (12 h)"
    )
    B2B_PLATFORM_SETUP_TTL_SECONDS: int = Field(
        default=86400, description="Platform admin setup link lifetime (24 h)"
    )

    @property
    def b2b_recognition_model(self) -> str:
        return self.B2B_RECOGNITION_MODEL or self.CLAUDE_MODEL

    @property
    def b2b_ranking_model(self) -> str:
        return self.B2B_RANKING_MODEL or self.CLAUDE_MODEL

    @property
    def b2b_filter_model(self) -> str:
        return self.B2B_FILTER_MODEL or self.CLAUDE_FAST_MODEL

    @property
    def b2b_tagging_model(self) -> str:
        return self.B2B_TAGGING_MODEL or self.CLAUDE_FAST_MODEL

    @property
    def b2b_size_chart_model(self) -> str:
        return self.B2B_SIZE_CHART_MODEL or self.CLAUDE_FAST_MODEL

    class Config:
        env_file = ".env"
        case_sensitive = True


@lru_cache()
def get_settings() -> Settings:
    """Get cached application settings"""
    return Settings()