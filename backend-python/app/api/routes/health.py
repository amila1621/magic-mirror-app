"""
Health check endpoints
"""

import logging
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
import sqlalchemy as sa
from datetime import datetime

from app.core.database import get_db

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/")
async def health_check():
    """Basic health check endpoint"""
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "service": "Fashion Insight API",
        "version": "2.0.0"
    }


@router.get("/db")
async def health_check_db(db: AsyncSession = Depends(get_db)):
    """Database connectivity health check"""
    try:
        # Simple database query to check connection
        result = await db.execute(sa.text("SELECT 1"))
        result.fetchone()
        
        return {
            "status": "healthy",
            "database": "connected",
            "timestamp": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.exception("Health check database connectivity failed: %s", e)
        return {
            "status": "unhealthy",
            "database": "disconnected",
            "error": "Health check failed",
            "timestamp": datetime.utcnow().isoformat()
        }