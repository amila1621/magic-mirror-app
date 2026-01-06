#!/usr/bin/env python3
"""
Data Validation Script for Migration
Validates that data was migrated correctly from Laravel to Python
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

import mysql.connector
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.core.database import async_session_factory
from app.models.user import User
from app.models.outfit import Outfit
from app.models.wardrobe_item import WardrobeItem
from app.models.style_preference import StylePreference

# Setup logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


class DataValidator:
    """Validates migrated data between Laravel MySQL and Python PostgreSQL"""
    
    def __init__(self, mysql_config: Dict[str, str]):
        self.mysql_config = mysql_config
        self.mysql_conn = None
        self.validation_results = {
            "users": {"mysql_count": 0, "postgres_count": 0, "match": False, "issues": []},
            "outfits": {"mysql_count": 0, "postgres_count": 0, "match": False, "issues": []},
            "wardrobe_items": {"mysql_count": 0, "postgres_count": 0, "match": False, "issues": []},
            "style_preferences": {"mysql_count": 0, "postgres_count": 0, "match": False, "issues": []}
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
    
    async def validate_all(self):
        """Validate all migrated data"""
        try:
            await self.connect_mysql()
            
            logger.info("Starting data validation...")
            
            # Validate each table
            await self.validate_users()
            await self.validate_outfits()
            await self.validate_wardrobe_items()
            await self.validate_style_preferences()
            
            # Generate validation report
            await self.generate_validation_report()
            
            logger.info("Validation completed!")
            
        except Exception as e:
            logger.error(f"Validation failed: {str(e)}")
            raise
        finally:
            self.close_mysql()
    
    async def validate_users(self):
        """Validate users migration"""
        logger.info("Validating users...")
        
        # Get MySQL count
        cursor = self.mysql_conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM users")
        mysql_count = cursor.fetchone()[0]
        cursor.close()
        
        # Get PostgreSQL count
        async with async_session_factory() as db:
            stmt = select(func.count(User.id))
            result = await db.execute(stmt)
            postgres_count = result.scalar()
        
        self.validation_results["users"]["mysql_count"] = mysql_count
        self.validation_results["users"]["postgres_count"] = postgres_count
        self.validation_results["users"]["match"] = mysql_count == postgres_count
        
        if mysql_count != postgres_count:
            self.validation_results["users"]["issues"].append(
                f"Count mismatch: MySQL={mysql_count}, PostgreSQL={postgres_count}"
            )
        
        # Sample data validation
        await self.validate_user_samples()
        
        logger.info(f"Users validation: MySQL={mysql_count}, PostgreSQL={postgres_count}")
    
    async def validate_user_samples(self):
        """Validate sample user data"""
        cursor = self.mysql_conn.cursor(dictionary=True)
        cursor.execute("SELECT id, email, name FROM users LIMIT 10")
        sample_users = cursor.fetchall()
        cursor.close()
        
        async with async_session_factory() as db:
            for sample_user in sample_users:
                stmt = select(User).where(User.email == sample_user['email'])
                result = await db.execute(stmt)
                postgres_user = result.scalar_one_or_none()
                
                if not postgres_user:
                    self.validation_results["users"]["issues"].append(
                        f"User not found: {sample_user['email']}"
                    )
                elif postgres_user.full_name != sample_user['name']:
                    self.validation_results["users"]["issues"].append(
                        f"Name mismatch for {sample_user['email']}: MySQL='{sample_user['name']}', PostgreSQL='{postgres_user.full_name}'"
                    )
    
    async def validate_outfits(self):
        """Validate outfits migration"""
        logger.info("Validating outfits...")
        
        # Get MySQL count
        cursor = self.mysql_conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM outfits")
        mysql_count = cursor.fetchone()[0]
        cursor.close()
        
        # Get PostgreSQL count
        async with async_session_factory() as db:
            stmt = select(func.count(Outfit.id))
            result = await db.execute(stmt)
            postgres_count = result.scalar()
        
        self.validation_results["outfits"]["mysql_count"] = mysql_count
        self.validation_results["outfits"]["postgres_count"] = postgres_count
        self.validation_results["outfits"]["match"] = mysql_count == postgres_count
        
        if mysql_count != postgres_count:
            self.validation_results["outfits"]["issues"].append(
                f"Count mismatch: MySQL={mysql_count}, PostgreSQL={postgres_count}"
            )
        
        # Validate user references
        await self.validate_outfit_user_references()
        
        logger.info(f"Outfits validation: MySQL={mysql_count}, PostgreSQL={postgres_count}")
    
    async def validate_outfit_user_references(self):
        """Validate outfit user references"""
        cursor = self.mysql_conn.cursor(dictionary=True)
        cursor.execute("SELECT DISTINCT user_id FROM outfits")
        mysql_user_ids = {row['user_id'] for row in cursor.fetchall()}
        cursor.close()
        
        async with async_session_factory() as db:
            stmt = select(Outfit.user_id.distinct())
            result = await db.execute(stmt)
            postgres_user_ids = {row[0] for row in result.fetchall()}
        
        missing_users = mysql_user_ids - postgres_user_ids
        if missing_users:
            self.validation_results["outfits"]["issues"].append(
                f"Outfits reference missing users: {list(missing_users)}"
            )
    
    async def validate_wardrobe_items(self):
        """Validate wardrobe items migration"""
        logger.info("Validating wardrobe items...")
        
        # Check if table exists in MySQL
        cursor = self.mysql_conn.cursor()
        try:
            cursor.execute("SELECT COUNT(*) FROM wardrobe_items")
            mysql_count = cursor.fetchone()[0]
        except Exception:
            logger.info("No wardrobe_items table in MySQL")
            mysql_count = 0
        cursor.close()
        
        # Get PostgreSQL count
        async with async_session_factory() as db:
            stmt = select(func.count(WardrobeItem.id))
            result = await db.execute(stmt)
            postgres_count = result.scalar()
        
        self.validation_results["wardrobe_items"]["mysql_count"] = mysql_count
        self.validation_results["wardrobe_items"]["postgres_count"] = postgres_count
        self.validation_results["wardrobe_items"]["match"] = mysql_count == postgres_count
        
        if mysql_count != postgres_count:
            self.validation_results["wardrobe_items"]["issues"].append(
                f"Count mismatch: MySQL={mysql_count}, PostgreSQL={postgres_count}"
            )
        
        logger.info(f"Wardrobe items validation: MySQL={mysql_count}, PostgreSQL={postgres_count}")
    
    async def validate_style_preferences(self):
        """Validate style preferences migration"""
        logger.info("Validating style preferences...")
        
        # Check if table exists in MySQL
        cursor = self.mysql_conn.cursor()
        try:
            cursor.execute("SELECT COUNT(*) FROM style_preferences")
            mysql_count = cursor.fetchone()[0]
        except Exception:
            logger.info("No style_preferences table in MySQL")
            mysql_count = 0
        cursor.close()
        
        # Get PostgreSQL count
        async with async_session_factory() as db:
            stmt = select(func.count(StylePreference.id))
            result = await db.execute(stmt)
            postgres_count = result.scalar()
        
        self.validation_results["style_preferences"]["mysql_count"] = mysql_count
        self.validation_results["style_preferences"]["postgres_count"] = postgres_count
        self.validation_results["style_preferences"]["match"] = mysql_count == postgres_count
        
        if mysql_count != postgres_count:
            self.validation_results["style_preferences"]["issues"].append(
                f"Count mismatch: MySQL={mysql_count}, PostgreSQL={postgres_count}"
            )
        
        logger.info(f"Style preferences validation: MySQL={mysql_count}, PostgreSQL={postgres_count}")
    
    async def validate_data_integrity(self):
        """Validate data integrity and relationships"""
        logger.info("Validating data integrity...")
        
        async with async_session_factory() as db:
            # Check for orphaned outfits (outfits without valid users)
            stmt = select(Outfit).outerjoin(User).where(User.id.is_(None))
            result = await db.execute(stmt)
            orphaned_outfits = result.scalars().all()
            
            if orphaned_outfits:
                self.validation_results["outfits"]["issues"].append(
                    f"Found {len(orphaned_outfits)} orphaned outfits without valid users"
                )
            
            # Check for orphaned wardrobe items
            stmt = select(WardrobeItem).outerjoin(User).where(User.id.is_(None))
            result = await db.execute(stmt)
            orphaned_items = result.scalars().all()
            
            if orphaned_items:
                self.validation_results["wardrobe_items"]["issues"].append(
                    f"Found {len(orphaned_items)} orphaned wardrobe items without valid users"
                )
    
    async def check_email_uniqueness(self):
        """Check email uniqueness in PostgreSQL"""
        async with async_session_factory() as db:
            # Check for duplicate emails
            stmt = select(User.email, func.count(User.email)).group_by(User.email).having(func.count(User.email) > 1)
            result = await db.execute(stmt)
            duplicates = result.fetchall()
            
            if duplicates:
                self.validation_results["users"]["issues"].append(
                    f"Found duplicate emails: {[email for email, count in duplicates]}"
                )
    
    async def generate_validation_report(self):
        """Generate validation report"""
        await self.validate_data_integrity()
        await self.check_email_uniqueness()
        
        logger.info("=" * 60)
        logger.info("DATA VALIDATION REPORT")
        logger.info("=" * 60)
        
        all_valid = True
        
        for table, results in self.validation_results.items():
            logger.info(f"{table.upper()}:")
            logger.info(f"  MySQL Count: {results['mysql_count']}")
            logger.info(f"  PostgreSQL Count: {results['postgres_count']}")
            logger.info(f"  Match: {'✓' if results['match'] else '✗'}")
            
            if results['issues']:
                logger.info(f"  Issues:")
                for issue in results['issues']:
                    logger.info(f"    - {issue}")
                all_valid = False
            else:
                logger.info(f"  No issues found")
            
            logger.info("")
        
        logger.info(f"OVERALL STATUS: {'✓ VALID' if all_valid else '✗ ISSUES FOUND'}")
        logger.info("=" * 60)
        
        # Save validation report
        report_file = Path(__file__).parent / f"validation_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(report_file, 'w') as f:
            json.dump({
                "timestamp": datetime.now().isoformat(),
                "validation_results": self.validation_results,
                "overall_valid": all_valid
            }, f, indent=2)
        
        logger.info(f"Report saved to: {report_file}")
        
        return all_valid


async def main():
    """Main validation script"""
    import argparse
    
    parser = argparse.ArgumentParser(description="Data Validation for Laravel to Python Migration")
    parser.add_argument("--mysql-host", required=True, help="MySQL host")
    parser.add_argument("--mysql-user", required=True, help="MySQL username")
    parser.add_argument("--mysql-password", required=True, help="MySQL password")
    parser.add_argument("--mysql-database", required=True, help="MySQL database name")
    parser.add_argument("--mysql-port", type=int, default=3306, help="MySQL port")
    
    args = parser.parse_args()
    
    mysql_config = {
        "host": args.mysql_host,
        "user": args.mysql_user,
        "password": args.mysql_password,
        "database": args.mysql_database,
        "port": args.mysql_port,
        "autocommit": True
    }
    
    validator = DataValidator(mysql_config)
    is_valid = await validator.validate_all()
    
    # Exit with non-zero code if validation failed
    sys.exit(0 if is_valid else 1)


if __name__ == "__main__":
    asyncio.run(main())