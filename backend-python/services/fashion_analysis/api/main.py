"""
FastAPI application for Fashion Analysis Service
"""
import logging
import sys
from pathlib import Path
from contextlib import asynccontextmanager

# Add parent directory to path for imports FIRST
sys.path.insert(0, str(Path(__file__).parent.parent))

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from prometheus_client import make_asgi_app, Counter, Histogram
import uvicorn

from .routes import router
from config import settings
from utils import performance_monitor, cleanup_all_caches

# Prometheus metrics
REQUEST_COUNT = Counter('requests_total', 'Total requests', ['method', 'endpoint', 'status'])
REQUEST_DURATION = Histogram('request_duration_seconds', 'Request duration')

# Configure logging
logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper()),
    format=settings.LOG_FORMAT,
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler('fashion_analysis.log') if not settings.DEBUG else logging.NullHandler()
    ]
)

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan management"""
    # Startup
    logger.info("Starting Fashion Analysis Service")
    logger.info(f"Device: {settings.DEVICE}")
    logger.info(f"Max image size: {settings.MAX_IMAGE_SIZE}")
    logger.info(f"Debug mode: {settings.DEBUG}")
    
    # Initialize models (they are lazy-loaded, but we can warm them up)
    try:
        from ..models import outfit_scorer
        health = outfit_scorer.health_check()
        logger.info(f"Models health check: {health.get('status', 'unknown')}")
    except Exception as e:
        logger.error(f"Error initializing models: {e}")
    
    yield
    
    # Shutdown
    logger.info("Shutting down Fashion Analysis Service")
    cleanup_all_caches()

# Create FastAPI application
app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="""
    ## Fashion Analysis Service
    
    A comprehensive fashion analysis service powered by PyTorch models for:
    - **Quick Outfit Scoring**: Fast compatibility analysis (< 1 second)
    - **Detailed Analysis**: Comprehensive styling insights and recommendations  
    - **Color Harmony**: Advanced color theory analysis
    - **Style Classification**: AI-powered style categorization
    - **Fit Analysis**: Proportion and fit assessment
    
    ### Key Features
    - High-performance PyTorch inference
    - Intelligent caching for optimal response times
    - Comprehensive performance monitoring
    - Production-ready with Docker support
    
    ### Models Used
    - **YOLO**: Clothing detection and classification
    - **CLIP**: Style analysis and semantic understanding
    - **Custom Color Analysis**: Color harmony algorithms
    - **Ensemble Scoring**: Combined multi-model analysis
    """,
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure appropriately for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Add compression middleware
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Add performance monitoring middleware
@app.middleware("http")
async def performance_middleware(request: Request, call_next):
    """Add performance monitoring to all requests"""
    method = request.method
    path = request.url.path
    
    with performance_monitor.start_operation(f"{method}_{path}") as ctx:
        ctx.add_data("method", method)
        ctx.add_data("path", path)
        
        try:
            response = await call_next(request)
            status_code = response.status_code
            
            # Record Prometheus metrics
            REQUEST_COUNT.labels(method=method, endpoint=path, status=status_code).inc()
            
            ctx.add_data("status_code", status_code)
            
            return response
            
        except Exception as e:
            # Record failed request
            REQUEST_COUNT.labels(method=method, endpoint=path, status="500").inc()
            raise

# Include API routes
app.include_router(router, prefix="/api/v1", tags=["Fashion Analysis"])

# Add Prometheus metrics endpoint
metrics_app = make_asgi_app()
app.mount("/metrics", metrics_app)

# Root endpoint
@app.get("/", tags=["Service Info"])
async def root():
    """Service information and status"""
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "running",
        "endpoints": {
            "quick_analysis": "/api/v1/analyze",
            "detailed_analysis": "/api/v1/analyze/detailed",
            "batch_analysis": "/api/v1/analyze/batch",
            "health": "/api/v1/health",
            "metrics": "/api/v1/metrics",
            "capabilities": "/api/v1/capabilities",
            "docs": "/docs"
        },
        "models": {
            "clothing_detector": "YOLO-based detection",
            "style_classifier": "CLIP-based classification", 
            "color_analyzer": "Custom color theory analysis",
            "outfit_scorer": "Ensemble scoring system"
        }
    }

# Global exception handler
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global exception handler"""
    logger.error(f"Unhandled exception in {request.method} {request.url.path}: {exc}", exc_info=True)
    
    return JSONResponse(
        status_code=500,
        content={
            "error": "INTERNAL_SERVER_ERROR",
            "message": "An internal error occurred",
            "path": str(request.url.path),
            "method": request.method
        }
    )

# Health check endpoint at root level (for load balancers)
@app.get("/health", tags=["Health"])
async def health():
    """Simple health check for load balancers"""
    return {"status": "healthy", "service": settings.APP_NAME}

if __name__ == "__main__":
    # Development server
    uvicorn.run(
        "main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG,
        log_level=settings.LOG_LEVEL.lower(),
        workers=1 if settings.DEBUG else settings.MAX_WORKERS
    )