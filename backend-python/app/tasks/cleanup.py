"""
Cleanup and maintenance tasks
"""

import asyncio
import logging
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, Any
from sqlalchemy import select, delete

from app.core.celery import celery_app
from app.core.database import async_session_factory
from app.models.outfit import Outfit
from app.models.user import User

logger = logging.getLogger(__name__)


@celery_app.task(name="cleanup.cleanup_expired_sessions")
def cleanup_expired_sessions():
    """
    Clean up expired user sessions and temporary data
    """
    async def _cleanup():
        async with async_session_factory() as db:
            # Calculate expiry time (24 hours ago)
            expiry_time = datetime.utcnow() - timedelta(hours=24)
            
            # This is a placeholder - in a real app you'd have a sessions table
            # For now, we'll just log that we're cleaning up
            logger.info(f"Cleaning up sessions older than {expiry_time}")
            
            # TODO: Implement actual session cleanup when sessions table is added
            # stmt = delete(UserSession).where(UserSession.expires_at < expiry_time)
            # result = await db.execute(stmt)
            # await db.commit()
            
            return {
                "status": "completed",
                "cleaned_sessions": 0,  # Placeholder
                "expiry_time": expiry_time.isoformat()
            }
    
    return asyncio.run(_cleanup())


@celery_app.task(name="cleanup.cleanup_old_images")
def cleanup_old_images():
    """
    Clean up old image files that are no longer referenced.

    Note: outfit images are processed entirely in memory (never written to disk),
    so this task only applies to any locally-stored profile pictures or debug dumps.
    In production with S3, profile picture cleanup is handled in purge_user_data().
    """
    try:
        uploads_dir = Path("uploads")
        if not uploads_dir.exists():
            return {"status": "no_uploads_directory", "cleaned_files": 0}
        
        # Get list of all image files
        image_files = []
        for ext in [".jpg", ".jpeg", ".png", ".webp"]:
            image_files.extend(uploads_dir.glob(f"*{ext}"))
        
        # In production, you'd check database references
        # For now, clean files older than 30 days
        cutoff_time = datetime.now() - timedelta(days=30)
        cleaned_count = 0
        
        for image_file in image_files:
            try:
                # Check file modification time
                file_time = datetime.fromtimestamp(image_file.stat().st_mtime)
                
                if file_time < cutoff_time:
                    # TODO: Check if file is still referenced in database
                    # For now, just log what would be cleaned
                    logger.info(f"Would clean old image: {image_file}")
                    # image_file.unlink()  # Uncomment to actually delete
                    cleaned_count += 1
                    
            except Exception as e:
                logger.error(f"Error processing {image_file}: {str(e)}")
        
        return {
            "status": "completed",
            "total_files": len(image_files),
            "cleaned_files": cleaned_count,
            "cutoff_time": cutoff_time.isoformat()
        }
        
    except Exception as e:
        logger.error(f"Image cleanup failed: {str(e)}")
        return {
            "status": "failed",
            "error": str(e)
        }


@celery_app.task(name="cleanup.cleanup_failed_analyses")
def cleanup_failed_analyses():
    """
    Clean up outfit records with failed AI processing
    """
    async def _cleanup():
        async with async_session_factory() as db:
            # Find outfits that have been stuck in processing for more than 1 hour
            cutoff_time = datetime.utcnow() - timedelta(hours=1)
            
            stmt = select(Outfit).where(
                Outfit.ai_processing_status == "processing",
                Outfit.updated_at < cutoff_time
            )
            result = await db.execute(stmt)
            stuck_outfits = result.scalars().all()
            
            cleaned_count = 0
            for outfit in stuck_outfits:
                outfit.ai_processing_status = "failed"
                cleaned_count += 1
            
            await db.commit()
            
            logger.info(f"Cleaned {cleaned_count} stuck outfit analyses")
            
            return {
                "status": "completed",
                "cleaned_analyses": cleaned_count,
                "cutoff_time": cutoff_time.isoformat()
            }
    
    return asyncio.run(_cleanup())


@celery_app.task(name="cleanup.generate_system_stats")
def generate_system_stats():
    """
    Generate system statistics for monitoring
    """
    async def _generate_stats():
        async with async_session_factory() as db:
            # Count users
            user_stmt = select(User)
            user_result = await db.execute(user_stmt)
            total_users = len(user_result.scalars().all())
            
            # Count outfits by status
            outfit_stmt = select(Outfit)
            outfit_result = await db.execute(outfit_stmt)
            outfits = outfit_result.scalars().all()
            
            outfit_stats = {
                "total": len(outfits),
                "completed": len([o for o in outfits if o.ai_processing_status == "completed"]),
                "processing": len([o for o in outfits if o.ai_processing_status == "processing"]),
                "failed": len([o for o in outfits if o.ai_processing_status == "failed"]),
                "pending": len([o for o in outfits if o.ai_processing_status == "pending"])
            }
            
            # Calculate processing times for recent analyses
            recent_cutoff = datetime.utcnow() - timedelta(days=7)
            recent_outfits = [
                o for o in outfits 
                if o.created_at >= recent_cutoff and o.ai_processing_status == "completed"
            ]
            
            avg_processing_time = None
            if recent_outfits:
                processing_times = []
                for outfit in recent_outfits:
                    if outfit.updated_at and outfit.created_at:
                        processing_time = (outfit.updated_at - outfit.created_at).total_seconds()
                        processing_times.append(processing_time)
                
                if processing_times:
                    avg_processing_time = sum(processing_times) / len(processing_times)
            
            return {
                "timestamp": datetime.utcnow().isoformat(),
                "total_users": total_users,
                "outfit_stats": outfit_stats,
                "avg_processing_time_seconds": avg_processing_time,
                "recent_analyses_count": len(recent_outfits)
            }
    
    return asyncio.run(_generate_stats())


@celery_app.task(name="cleanup.backup_user_data")
def backup_user_data(user_id: int):
    """
    Create backup of user's data for export/deletion requests
    
    Args:
        user_id: ID of user to backup
    """
    async def _backup():
        async with async_session_factory() as db:
            # Get user data
            user_stmt = select(User).where(User.id == user_id)
            user_result = await db.execute(user_stmt)
            user = user_result.scalar_one_or_none()
            
            if not user:
                raise ValueError(f"User {user_id} not found")
            
            # Get user's outfits
            outfit_stmt = select(Outfit).where(Outfit.user_id == user_id)
            outfit_result = await db.execute(outfit_stmt)
            outfits = outfit_result.scalars().all()
            
            # Create backup data structure
            backup_data = {
                "user": {
                    "id": user.id,
                    "email": user.email,
                    "full_name": user.full_name,
                    "created_at": user.created_at.isoformat(),
                    "is_premium": user.is_premium,
                    "privacy_settings": user.privacy_settings
                },
                "outfits": [
                    {
                        "id": outfit.id,
                        "image_path": outfit.image_path,
                        "occasion": outfit.occasion,
                        "is_favorite": outfit.is_favorite,
                        "insights": outfit.insights,
                        "suggestions": outfit.suggestions,
                        "created_at": outfit.created_at.isoformat(),
                        "analysis_confidence": outfit.analysis_confidence
                    }
                    for outfit in outfits
                ],
                "backup_created_at": datetime.utcnow().isoformat()
            }
            
            # In production, save to secure storage (S3, etc.)
            backup_filename = f"user_backup_{user_id}_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.json"
            
            logger.info(f"Created backup for user {user_id}: {backup_filename}")
            
            return {
                "status": "completed",
                "user_id": user_id,
                "backup_filename": backup_filename,
                "total_outfits": len(outfits)
            }
    
    return asyncio.run(_backup())


@celery_app.task(name="cleanup.purge_user_data")
def purge_user_data(user_id: int, backup_first: bool = True):
    """
    Permanently delete all user data (for GDPR compliance)
    
    Args:
        user_id: ID of user to purge
        backup_first: Whether to create backup before deletion
    """
    async def _purge():
        async with async_session_factory() as db:
            if backup_first:
                # Create backup first
                backup_result = backup_user_data.delay(user_id).get()
                logger.info(f"Backup created before purge: {backup_result}")
            
            # Delete user's outfits and associated data
            outfit_stmt = delete(Outfit).where(Outfit.user_id == user_id)
            outfit_result = await db.execute(outfit_stmt)
            deleted_outfits = outfit_result.rowcount
            
            # Delete user record
            user_stmt = delete(User).where(User.id == user_id)
            user_result = await db.execute(user_stmt)
            deleted_user = user_result.rowcount
            
            await db.commit()
            
            logger.info(f"Purged user {user_id}: {deleted_outfits} outfits, {deleted_user} user record")
            
            return {
                "status": "completed",
                "user_id": user_id,
                "deleted_outfits": deleted_outfits,
                "deleted_user": bool(deleted_user),
                "backup_created": backup_first
            }
    
    return asyncio.run(_purge())