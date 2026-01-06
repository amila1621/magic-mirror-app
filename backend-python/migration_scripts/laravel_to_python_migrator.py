#!/usr/bin/env python3
"""
Laravel to Python Database Migration Script
Migrates data from Laravel MySQL database to Python PostgreSQL database
"""

import asyncio
import logging
import sys
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List, Optional
import json

# Add the app directory to Python path
sys.path.insert(0, str(Path(__file__).parent.parent))

import mysql.connector
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text

from app.core.database import async_session_factory
from app.core.config import get_settings
from app.models.user import User
from app.models.outfit import Outfit
from app.models.wardrobe_item import WardrobeItem
from app.models.style_preference import StylePreference

# Setup logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

settings = get_settings()


class LaravelMigrator:
    """Handles migration from Laravel MySQL to Python PostgreSQL"""
    
    def __init__(self, mysql_config: Dict[str, str]):
        self.mysql_config = mysql_config
        self.mysql_conn = None
        self.migration_stats = {
            "users": {"total": 0, "migrated": 0, "skipped": 0, "errors": 0},
            "outfits": {"total": 0, "migrated": 0, "skipped": 0, "errors": 0},
            "wardrobe_items": {"total": 0, "migrated": 0, "skipped": 0, "errors": 0},
            "style_preferences": {"total": 0, "migrated": 0, "skipped": 0, "errors": 0}
        }
        
    async def connect_mysql(self):
        """Connect to Laravel MySQL database"""
        try:
            self.mysql_conn = mysql.connector.connect(**self.mysql_config)
            logger.info("Connected to Laravel MySQL database")
        except Exception as e:
            logger.error(f"Failed to connect to MySQL: {str(e)}")
            raise
    
    def close_mysql(self):
        """Close MySQL connection"""
        if self.mysql_conn:
            self.mysql_conn.close()
            logger.info("MySQL connection closed")
    
    async def migrate_all(self, dry_run: bool = False):
        """
        Migrate all data from Laravel to Python
        
        Args:
            dry_run: If True, only analyze data without migrating
        """
        try:
            await self.connect_mysql()
            
            logger.info("Starting Laravel to Python migration...")
            logger.info(f"Dry run mode: {dry_run}")
            
            # Migrate in order: users -> style_preferences -> outfits -> wardrobe_items
            await self.migrate_users(dry_run)
            await self.migrate_style_preferences(dry_run)
            await self.migrate_outfits(dry_run)
            await self.migrate_wardrobe_items(dry_run)
            
            # Generate migration report
            await self.generate_migration_report()
            
            logger.info("Migration completed successfully!")
            
        except Exception as e:
            logger.error(f"Migration failed: {str(e)}")
            raise
        finally:
            self.close_mysql()
    
    async def migrate_users(self, dry_run: bool = False):
        """Migrate users table"""
        logger.info("Migrating users...")
        
        cursor = self.mysql_conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) as count FROM users")
        total_count = cursor.fetchone()['count']
        self.migration_stats["users"]["total"] = total_count
        
        logger.info(f"Found {total_count} users to migrate")
        
        if dry_run:
            cursor.close()
            return
        
        # Get all users
        cursor.execute("""
            SELECT id, name, email, email_verified_at, password, remember_token, 
                   created_at, updated_at, is_premium, google_id, apple_id
            FROM users
        """)
        
        async with async_session_factory() as db:
            for user_data in cursor:
                try:
                    # Check if user already exists
                    stmt = select(User).where(User.email == user_data['email'])
                    result = await db.execute(stmt)
                    existing_user = result.scalar_one_or_none()
                    
                    if existing_user:
                        logger.warning(f"User {user_data['email']} already exists, skipping")
                        self.migration_stats["users"]["skipped"] += 1
                        continue
                    
                    # Create new user
                    new_user = User(
                        email=user_data['email'],
                        hashed_password=user_data['password'] or "",  # Laravel password hash
                        full_name=user_data['name'] or "",
                        is_active=True,
                        is_verified=user_data['email_verified_at'] is not None,
                        is_premium=user_data.get('is_premium', False),
                        google_id=user_data.get('google_id'),
                        apple_id=user_data.get('apple_id'),
                        created_at=user_data['created_at'] or datetime.utcnow(),
                        updated_at=user_data['updated_at'] or datetime.utcnow()
                    )
                    
                    db.add(new_user)
                    self.migration_stats["users"]["migrated"] += 1
                    
                    if self.migration_stats["users"]["migrated"] % 100 == 0:
                        logger.info(f"Migrated {self.migration_stats['users']['migrated']} users")
                
                except Exception as e:
                    logger.error(f"Error migrating user {user_data.get('email', 'unknown')}: {str(e)}")
                    self.migration_stats["users"]["errors"] += 1
                    continue
            
            await db.commit()
        
        cursor.close()
        logger.info(f"Users migration completed: {self.migration_stats['users']}")
    
    async def migrate_style_preferences(self, dry_run: bool = False):
        """Migrate style preferences (if they exist)"""
        logger.info("Migrating style preferences...")
        
        cursor = self.mysql_conn.cursor(dictionary=True)
        
        # Check if style_preferences table exists
        try:
            cursor.execute("SHOW TABLES LIKE 'style_preferences'")
            if not cursor.fetchone():
                logger.info("No style_preferences table found, skipping")
                cursor.close()
                return
        except Exception:
            logger.info("Style preferences table not accessible, skipping")
            cursor.close()
            return
        
        cursor.execute("SELECT COUNT(*) as count FROM style_preferences")
        total_count = cursor.fetchone()['count']
        self.migration_stats["style_preferences"]["total"] = total_count
        
        if dry_run:
            cursor.close()
            return
        
        # Get all style preferences
        cursor.execute("""
            SELECT id, user_id, preferred_styles, favorite_colors, 
                   common_occasions, lifestyle, created_at, updated_at
            FROM style_preferences
        """)
        
        async with async_session_factory() as db:
            for pref_data in cursor:
                try:
                    # Get corresponding user in new database
                    user_stmt = select(User).where(User.id == pref_data['user_id'])
                    user_result = await db.execute(user_stmt)
                    user = user_result.scalar_one_or_none()
                    
                    if not user:
                        logger.warning(f"User {pref_data['user_id']} not found for preferences, skipping")
                        self.migration_stats["style_preferences"]["skipped"] += 1
                        continue
                    
                    # Parse JSON fields
                    preferred_styles = []
                    if pref_data['preferred_styles']:
                        try:
                            preferred_styles = json.loads(pref_data['preferred_styles'])
                        except:
                            preferred_styles = []
                    
                    favorite_colors = []
                    if pref_data['favorite_colors']:
                        try:
                            favorite_colors = json.loads(pref_data['favorite_colors'])
                        except:
                            favorite_colors = []
                    
                    common_occasions = []
                    if pref_data['common_occasions']:
                        try:
                            common_occasions = json.loads(pref_data['common_occasions'])
                        except:
                            common_occasions = []
                    
                    # Create style preference
                    new_preference = StylePreference(
                        user_id=user.id,
                        preferred_styles=preferred_styles,
                        favorite_colors=favorite_colors,
                        common_occasions=common_occasions,
                        lifestyle=pref_data.get('lifestyle', ''),
                        created_at=pref_data['created_at'] or datetime.utcnow(),
                        updated_at=pref_data['updated_at'] or datetime.utcnow()
                    )
                    
                    db.add(new_preference)
                    self.migration_stats["style_preferences"]["migrated"] += 1
                
                except Exception as e:
                    logger.error(f"Error migrating style preference for user {pref_data.get('user_id')}: {str(e)}")
                    self.migration_stats["style_preferences"]["errors"] += 1
                    continue
            
            await db.commit()
        
        cursor.close()
        logger.info(f"Style preferences migration completed: {self.migration_stats['style_preferences']}")
    
    async def migrate_outfits(self, dry_run: bool = False):
        """Migrate outfits table"""
        logger.info("Migrating outfits...")
        
        cursor = self.mysql_conn.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) as count FROM outfits")
        total_count = cursor.fetchone()['count']
        self.migration_stats["outfits"]["total"] = total_count
        
        logger.info(f"Found {total_count} outfits to migrate")
        
        if dry_run:
            cursor.close()
            return
        
        # Get all outfits
        cursor.execute("""
            SELECT id, user_id, image_path, occasion, is_favorite, 
                   insights, suggestions, analysis_confidence, 
                   ai_processing_status, uses_local_storage,
                   created_at, updated_at
            FROM outfits
        """)
        
        async with async_session_factory() as db:
            for outfit_data in cursor:
                try:
                    # Get corresponding user in new database
                    user_stmt = select(User).where(User.id == outfit_data['user_id'])
                    user_result = await db.execute(user_stmt)
                    user = user_result.scalar_one_or_none()
                    
                    if not user:
                        logger.warning(f"User {outfit_data['user_id']} not found for outfit, skipping")
                        self.migration_stats["outfits"]["skipped"] += 1
                        continue
                    
                    # Parse JSON fields
                    insights = {}
                    if outfit_data['insights']:
                        try:
                            insights = json.loads(outfit_data['insights'])
                        except:
                            insights = {}
                    
                    suggestions = []
                    if outfit_data['suggestions']:
                        try:
                            suggestions = json.loads(outfit_data['suggestions'])
                        except:
                            suggestions = []
                    
                    # Create outfit
                    new_outfit = Outfit(
                        user_id=user.id,
                        image_path=outfit_data['image_path'] or "",
                        occasion=outfit_data['occasion'],
                        is_favorite=outfit_data.get('is_favorite', False),
                        insights=insights,
                        suggestions=suggestions,
                        analysis_confidence=outfit_data.get('analysis_confidence'),
                        ai_processing_status=outfit_data.get('ai_processing_status', 'pending'),
                        uses_local_storage=outfit_data.get('uses_local_storage', True),
                        created_at=outfit_data['created_at'] or datetime.utcnow(),
                        updated_at=outfit_data['updated_at'] or datetime.utcnow()
                    )
                    
                    db.add(new_outfit)
                    self.migration_stats["outfits"]["migrated"] += 1
                    
                    if self.migration_stats["outfits"]["migrated"] % 50 == 0:
                        logger.info(f"Migrated {self.migration_stats['outfits']['migrated']} outfits")
                
                except Exception as e:
                    logger.error(f"Error migrating outfit {outfit_data.get('id')}: {str(e)}")
                    self.migration_stats["outfits"]["errors"] += 1
                    continue
            
            await db.commit()
        
        cursor.close()
        logger.info(f"Outfits migration completed: {self.migration_stats['outfits']}")
    
    async def migrate_wardrobe_items(self, dry_run: bool = False):
        """Migrate wardrobe items table"""
        logger.info("Migrating wardrobe items...")
        
        cursor = self.mysql_conn.cursor(dictionary=True)
        
        # Check if wardrobe_items table exists
        try:
            cursor.execute("SHOW TABLES LIKE 'wardrobe_items'")
            if not cursor.fetchone():
                logger.info("No wardrobe_items table found, skipping")
                cursor.close()
                return
        except Exception:
            logger.info("Wardrobe items table not accessible, skipping")
            cursor.close()
            return
        
        cursor.execute("SELECT COUNT(*) as count FROM wardrobe_items")
        total_count = cursor.fetchone()['count']
        self.migration_stats["wardrobe_items"]["total"] = total_count
        
        if dry_run:
            cursor.close()
            return
        
        # Get all wardrobe items
        cursor.execute("""
            SELECT id, user_id, outfit_id, item_type, item_category,
                   primary_color, primary_color_hex, pattern, material,
                   formality_level, fit_style, season, user_notes,
                   ai_attributes, created_at, updated_at
            FROM wardrobe_items
        """)
        
        async with async_session_factory() as db:
            for item_data in cursor:
                try:
                    # Get corresponding user and outfit in new database
                    user_stmt = select(User).where(User.id == item_data['user_id'])
                    user_result = await db.execute(user_stmt)
                    user = user_result.scalar_one_or_none()
                    
                    if not user:
                        logger.warning(f"User {item_data['user_id']} not found for wardrobe item, skipping")
                        self.migration_stats["wardrobe_items"]["skipped"] += 1
                        continue
                    
                    outfit = None
                    if item_data['outfit_id']:
                        outfit_stmt = select(Outfit).where(
                            Outfit.id == item_data['outfit_id'],
                            Outfit.user_id == user.id
                        )
                        outfit_result = await db.execute(outfit_stmt)
                        outfit = outfit_result.scalar_one_or_none()
                    
                    # Parse JSON fields
                    ai_attributes = {}
                    if item_data['ai_attributes']:
                        try:
                            ai_attributes = json.loads(item_data['ai_attributes'])
                        except:
                            ai_attributes = {}
                    
                    # Create wardrobe item
                    new_item = WardrobeItem(
                        user_id=user.id,
                        outfit_id=outfit.id if outfit else None,
                        item_type=item_data['item_type'] or 'unknown',
                        item_category=item_data['item_category'] or 'unknown',
                        primary_color=item_data['primary_color'] or 'unknown',
                        primary_color_hex=item_data['primary_color_hex'],
                        pattern=item_data['pattern'] or 'solid',
                        material=item_data['material'],
                        formality_level=item_data['formality_level'] or 'casual',
                        fit_style=item_data['fit_style'] or 'regular',
                        season=item_data['season'],
                        user_notes=item_data['user_notes'],
                        ai_attributes=ai_attributes,
                        created_at=item_data['created_at'] or datetime.utcnow(),
                        updated_at=item_data['updated_at'] or datetime.utcnow()
                    )
                    
                    db.add(new_item)
                    self.migration_stats["wardrobe_items"]["migrated"] += 1
                    
                    if self.migration_stats["wardrobe_items"]["migrated"] % 100 == 0:
                        logger.info(f"Migrated {self.migration_stats['wardrobe_items']['migrated']} wardrobe items")
                
                except Exception as e:
                    logger.error(f"Error migrating wardrobe item {item_data.get('id')}: {str(e)}")
                    self.migration_stats["wardrobe_items"]["errors"] += 1
                    continue
            
            await db.commit()
        
        cursor.close()
        logger.info(f"Wardrobe items migration completed: {self.migration_stats['wardrobe_items']}")
    
    async def generate_migration_report(self):
        """Generate migration report"""
        logger.info("=" * 60)
        logger.info("MIGRATION REPORT")
        logger.info("=" * 60)
        
        total_migrated = 0
        total_errors = 0
        total_skipped = 0
        
        for table, stats in self.migration_stats.items():
            logger.info(f"{table.upper()}:")
            logger.info(f"  Total: {stats['total']}")
            logger.info(f"  Migrated: {stats['migrated']}")
            logger.info(f"  Skipped: {stats['skipped']}")
            logger.info(f"  Errors: {stats['errors']}")
            logger.info("")
            
            total_migrated += stats['migrated']
            total_errors += stats['errors']
            total_skipped += stats['skipped']
        
        logger.info(f"SUMMARY:")
        logger.info(f"  Total migrated: {total_migrated}")
        logger.info(f"  Total skipped: {total_skipped}")
        logger.info(f"  Total errors: {total_errors}")
        logger.info("=" * 60)
        
        # Save report to file
        report_file = Path(__file__).parent / f"migration_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(report_file, 'w') as f:
            json.dump({
                "timestamp": datetime.now().isoformat(),
                "stats": self.migration_stats,
                "summary": {
                    "total_migrated": total_migrated,
                    "total_skipped": total_skipped,
                    "total_errors": total_errors
                }
            }, f, indent=2)
        
        logger.info(f"Report saved to: {report_file}")


async def main():
    """Main migration script"""
    import argparse
    
    parser = argparse.ArgumentParser(description="Laravel to Python Database Migration")
    parser.add_argument("--mysql-host", required=True, help="MySQL host")
    parser.add_argument("--mysql-user", required=True, help="MySQL username")
    parser.add_argument("--mysql-password", required=True, help="MySQL password")
    parser.add_argument("--mysql-database", required=True, help="MySQL database name")
    parser.add_argument("--mysql-port", type=int, default=3306, help="MySQL port")
    parser.add_argument("--dry-run", action="store_true", help="Analyze data without migrating")
    
    args = parser.parse_args()
    
    mysql_config = {
        "host": args.mysql_host,
        "user": args.mysql_user,
        "password": args.mysql_password,
        "database": args.mysql_database,
        "port": args.mysql_port,
        "autocommit": True
    }
    
    migrator = LaravelMigrator(mysql_config)
    await migrator.migrate_all(dry_run=args.dry_run)


if __name__ == "__main__":
    asyncio.run(main())