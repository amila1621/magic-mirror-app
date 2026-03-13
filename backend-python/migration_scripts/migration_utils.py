"""
Migration utilities and helper functions
"""

import asyncio
import logging
import sys
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List
import json

# Add the app directory to Python path
sys.path.insert(0, str(Path(__file__).parent.parent))

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text

from app.core.database import async_session_factory
from app.models.user import User
from app.models.outfit import Outfit

logger = logging.getLogger(__name__)


class MigrationUtils:
    """Utility functions for migration tasks"""
    
    @staticmethod
    async def clean_python_database():
        """Clean all data from Python database (use with caution!)"""
        logger.warning("Cleaning Python database - ALL DATA WILL BE LOST!")
        
        confirm = input("Are you sure you want to delete all data? Type 'YES' to confirm: ")
        if confirm != 'YES':
            logger.info("Aborted")
            return
        
        async with async_session_factory() as db:
            # Delete in order to respect foreign key constraints
            await db.execute(text("DELETE FROM wardrobe_items"))
            await db.execute(text("DELETE FROM style_preferences"))
            await db.execute(text("DELETE FROM outfits"))
            await db.execute(text("DELETE FROM users"))
            await db.commit()
        
        logger.info("Python database cleaned")
    
    @staticmethod
    async def backup_python_database():
        """Create backup of Python database"""
        logger.info("Creating backup of Python database...")
        
        backup_data = {
            "users": [],
            "outfits": [],
            "wardrobe_items": [],
            "style_preferences": []
        }
        
        async with async_session_factory() as db:
            # Backup users
            stmt = select(User)
            result = await db.execute(stmt)
            users = result.scalars().all()
            
            for user in users:
                backup_data["users"].append({
                    "id": user.id,
                    "email": user.email,
                    "full_name": user.full_name,
                    "is_premium": user.is_premium,
                    "created_at": user.created_at.isoformat() if user.created_at else None
                })
            
            # Backup outfits
            stmt = select(Outfit)
            result = await db.execute(stmt)
            outfits = result.scalars().all()
            
            for outfit in outfits:
                backup_data["outfits"].append({
                    "id": outfit.id,
                    "user_id": outfit.user_id,
                    "image_path": outfit.image_path,
                    "occasion": outfit.occasion,
                    "is_favorite": outfit.is_favorite,
                    "created_at": outfit.created_at.isoformat() if outfit.created_at else None
                })
        
        # Save backup
        backup_file = Path(__file__).parent / f"python_db_backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(backup_file, 'w') as f:
            json.dump(backup_data, f, indent=2)
        
        logger.info(f"Backup saved to: {backup_file}")
        return backup_file
    
    @staticmethod
    async def get_migration_status():
        """Get current migration status"""
        status = {
            "python_database": {
                "users": 0,
                "outfits": 0,
                "wardrobe_items": 0,
                "style_preferences": 0
            }
        }
        
        async with async_session_factory() as db:
            # Count records in Python database
            from sqlalchemy import func
            from app.models.wardrobe_item import WardrobeItem
            from app.models.style_preference import StylePreference
            
            # Count users
            stmt = select(func.count(User.id))
            result = await db.execute(stmt)
            status["python_database"]["users"] = result.scalar()
            
            # Count outfits
            stmt = select(func.count(Outfit.id))
            result = await db.execute(stmt)
            status["python_database"]["outfits"] = result.scalar()
            
            # Count wardrobe items
            stmt = select(func.count(WardrobeItem.id))
            result = await db.execute(stmt)
            status["python_database"]["wardrobe_items"] = result.scalar()
            
            # Count style preferences
            stmt = select(func.count(StylePreference.id))
            result = await db.execute(stmt)
            status["python_database"]["style_preferences"] = result.scalar()
        
        return status
    
    @staticmethod
    async def fix_sequence_numbers():
        """Fix PostgreSQL sequence numbers after migration"""
        logger.info("Fixing PostgreSQL sequence numbers...")
        
        async with async_session_factory() as db:
            # Fix user sequence
            await db.execute(text("SELECT setval('users_id_seq', (SELECT MAX(id) FROM users))"))
            
            # Fix outfit sequence
            await db.execute(text("SELECT setval('outfits_id_seq', (SELECT MAX(id) FROM outfits))"))
            
            # Fix wardrobe_items sequence
            await db.execute(text("SELECT setval('wardrobe_items_id_seq', (SELECT MAX(id) FROM wardrobe_items))"))
            
            # Fix style_preferences sequence
            await db.execute(text("SELECT setval('style_preferences_id_seq', (SELECT MAX(id) FROM style_preferences))"))
            
            await db.commit()
        
        logger.info("Sequence numbers fixed")
    
    @staticmethod
    def generate_sample_mysql_config():
        """Generate sample MySQL configuration"""
        return {
            "host": "localhost",
            "user": "your_mysql_user",
            "password": "your_mysql_password", 
            "database": "fashion_insight_laravel",
            "port": 3306
        }


class ImageMigrationUtils:
    """Utilities for migrating image files"""
    
    @staticmethod
    async def copy_images_from_laravel(laravel_uploads_path: str, python_uploads_path: str):
        """Copy image files from Laravel uploads to Python uploads"""
        import shutil
        from pathlib import Path
        
        laravel_path = Path(laravel_uploads_path)
        python_path = Path(python_uploads_path)
        
        if not laravel_path.exists():
            logger.error(f"Laravel uploads path not found: {laravel_path}")
            return
        
        # Create Python uploads directory
        python_path.mkdir(parents=True, exist_ok=True)
        
        copied_count = 0
        error_count = 0
        
        # Copy all image files
        for image_file in laravel_path.glob("*.{jpg,jpeg,png,webp,gif}"):
            try:
                destination = python_path / image_file.name
                if not destination.exists():
                    shutil.copy2(image_file, destination)
                    copied_count += 1
                else:
                    logger.debug(f"File already exists: {image_file.name}")
            except Exception as e:
                logger.error(f"Failed to copy {image_file.name}: {str(e)}")
                error_count += 1
        
        logger.info(f"Image migration completed: {copied_count} copied, {error_count} errors")
    
    @staticmethod
    async def update_image_paths():
        """Update image paths in database after migration"""
        logger.info("Updating image paths in database...")
        
        async with async_session_factory() as db:
            # Get all outfits with image paths
            stmt = select(Outfit).where(Outfit.image_path.isnot(None))
            result = await db.execute(stmt)
            outfits = result.scalars().all()
            
            updated_count = 0
            
            for outfit in outfits:
                if outfit.image_path:
                    # Update Laravel path format to Python path format
                    old_path = outfit.image_path
                    
                    # Remove Laravel storage prefix if present
                    if old_path.startswith("storage/"):
                        new_path = old_path.replace("storage/", "uploads/")
                    elif old_path.startswith("public/"):
                        new_path = old_path.replace("public/", "uploads/")
                    else:
                        new_path = f"uploads/{Path(old_path).name}"
                    
                    outfit.image_path = new_path
                    updated_count += 1
            
            await db.commit()
            
            logger.info(f"Updated {updated_count} image paths")


async def main():
    """Main utility script"""
    import argparse
    from datetime import datetime
    
    parser = argparse.ArgumentParser(description="Migration Utilities")
    parser.add_argument("--action", required=True, choices=[
        "status", "clean", "backup", "fix-sequences", "copy-images", "update-paths"
    ], help="Action to perform")
    parser.add_argument("--laravel-uploads", help="Laravel uploads directory path")
    parser.add_argument("--python-uploads", help="Python uploads directory path")
    
    args = parser.parse_args()
    
    if args.action == "status":
        status = await MigrationUtils.get_migration_status()
        print(json.dumps(status, indent=2))
    
    elif args.action == "clean":
        await MigrationUtils.clean_python_database()
    
    elif args.action == "backup":
        await MigrationUtils.backup_python_database()
    
    elif args.action == "fix-sequences":
        await MigrationUtils.fix_sequence_numbers()
    
    elif args.action == "copy-images":
        if not args.laravel_uploads or not args.python_uploads:
            logger.error("--laravel-uploads and --python-uploads required for copy-images")
            sys.exit(1)
        await ImageMigrationUtils.copy_images_from_laravel(
            args.laravel_uploads, args.python_uploads
        )
    
    elif args.action == "update-paths":
        await ImageMigrationUtils.update_image_paths()


if __name__ == "__main__":
    asyncio.run(main())