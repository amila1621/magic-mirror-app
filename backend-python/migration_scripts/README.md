# Laravel to Python Migration Scripts

This directory contains scripts to migrate data from the Laravel MySQL database to the Python PostgreSQL database.

## Scripts Overview

### 1. `laravel_to_python_migrator.py`
Main migration script that transfers data from Laravel MySQL to Python PostgreSQL.

**Features:**
- Migrates users, outfits, wardrobe items, and style preferences
- Preserves relationships and foreign keys
- Handles JSON field conversion
- Provides detailed progress logging
- Supports dry-run mode for testing
- Generates migration report

**Usage:**
```bash
python laravel_to_python_migrator.py \
    --mysql-host localhost \
    --mysql-user your_username \
    --mysql-password your_password \
    --mysql-database fashion_insight_laravel \
    --mysql-port 3306 \
    --dry-run  # Optional: test without migrating
```

### 2. `data_validator.py`
Validates that data was migrated correctly between databases.

**Features:**
- Compares record counts between MySQL and PostgreSQL
- Validates data integrity and relationships
- Checks for orphaned records
- Validates sample data accuracy
- Generates validation report

**Usage:**
```bash
python data_validator.py \
    --mysql-host localhost \
    --mysql-user your_username \
    --mysql-password your_password \
    --mysql-database fashion_insight_laravel \
    --mysql-port 3306
```

### 3. `migration_utils.py`
Utility functions for migration tasks.

**Features:**
- Check migration status
- Clean Python database
- Backup Python database
- Fix PostgreSQL sequence numbers
- Copy image files from Laravel uploads
- Update image paths in database

**Usage:**
```bash
# Check current status
python migration_utils.py --action status

# Backup Python database
python migration_utils.py --action backup

# Clean Python database (CAUTION!)
python migration_utils.py --action clean

# Fix sequence numbers after migration
python migration_utils.py --action fix-sequences

# Copy image files
python migration_utils.py --action copy-images \
    --laravel-uploads /path/to/laravel/storage/app/public \
    --python-uploads /path/to/python/uploads

# Update image paths in database
python migration_utils.py --action update-paths
```

## Migration Process

### Prerequisites

1. **Install Dependencies:**
   ```bash
   pip install mysql-connector-python
   ```

2. **Database Setup:**
   - Ensure PostgreSQL is running with the Python app database
   - Ensure MySQL is accessible with the Laravel database
   - Run Python app migrations: `alembic upgrade head`

3. **Backup Original Data:**
   ```bash
   # Backup Laravel MySQL database
   mysqldump -u username -p fashion_insight_laravel > laravel_backup.sql
   
   # Backup Python PostgreSQL database (if has data)
   python migration_utils.py --action backup
   ```

### Step-by-Step Migration

1. **Test Migration (Dry Run):**
   ```bash
   python laravel_to_python_migrator.py \
       --mysql-host localhost \
       --mysql-user your_username \
       --mysql-password your_password \
       --mysql-database fashion_insight_laravel \
       --dry-run
   ```

2. **Run Actual Migration:**
   ```bash
   python laravel_to_python_migrator.py \
       --mysql-host localhost \
       --mysql-user your_username \
       --mysql-password your_password \
       --mysql-database fashion_insight_laravel
   ```

3. **Validate Migration:**
   ```bash
   python data_validator.py \
       --mysql-host localhost \
       --mysql-user your_username \
       --mysql-password your_password \
       --mysql-database fashion_insight_laravel
   ```

4. **Fix Sequence Numbers:**
   ```bash
   python migration_utils.py --action fix-sequences
   ```

5. **Migrate Image Files:**
   ```bash
   python migration_utils.py --action copy-images \
       --laravel-uploads /path/to/laravel/storage/app/public \
       --python-uploads ./uploads
   
   python migration_utils.py --action update-paths
   ```

6. **Final Validation:**
   ```bash
   python data_validator.py \
       --mysql-host localhost \
       --mysql-user your_username \
       --mysql-password your_password \
       --mysql-database fashion_insight_laravel
   ```

## Data Mapping

### Users Table
| Laravel (MySQL) | Python (PostgreSQL) | Notes |
|-----------------|---------------------|-------|
| id | id | Primary key |
| name | full_name | Field renamed |
| email | email | Unique constraint |
| email_verified_at | is_verified | Boolean conversion |
| password | hashed_password | Field renamed |
| is_premium | is_premium | Direct mapping |
| google_id | google_id | OAuth integration |
| apple_id | apple_id | OAuth integration |
| created_at | created_at | Timestamp |
| updated_at | updated_at | Timestamp |

### Outfits Table
| Laravel (MySQL) | Python (PostgreSQL) | Notes |
|-----------------|---------------------|-------|
| id | id | Primary key |
| user_id | user_id | Foreign key |
| image_path | image_path | File path |
| occasion | occasion | Text field |
| is_favorite | is_favorite | Boolean |
| insights | insights | JSON field |
| suggestions | suggestions | JSON field |
| analysis_confidence | analysis_confidence | Float |
| ai_processing_status | ai_processing_status | Enum |

### Wardrobe Items Table
| Laravel (MySQL) | Python (PostgreSQL) | Notes |
|-----------------|---------------------|-------|
| id | id | Primary key |
| user_id | user_id | Foreign key |
| outfit_id | outfit_id | Foreign key (nullable) |
| item_type | item_type | Text |
| item_category | item_category | Text |
| primary_color | primary_color | Text |
| primary_color_hex | primary_color_hex | Color code |
| pattern | pattern | Text |
| material | material | Text |
| formality_level | formality_level | Text |
| fit_style | fit_style | Text |
| ai_attributes | ai_attributes | JSON field |

## Troubleshooting

### Common Issues

1. **Connection Errors:**
   - Verify database credentials
   - Check network connectivity
   - Ensure databases are running

2. **Foreign Key Constraints:**
   - Migration runs in order: users → style_preferences → outfits → wardrobe_items
   - Orphaned records are skipped

3. **JSON Field Errors:**
   - Invalid JSON data is skipped
   - Empty JSON fields default to {} or []

4. **Duplicate Emails:**
   - Duplicate users are skipped during migration
   - Validation report will flag duplicates

5. **Image File Issues:**
   - Ensure source and destination paths exist
   - Check file permissions
   - Large files may take time to copy

### Recovery

If migration fails partially:

1. **Check Migration Report:**
   - Review generated report files
   - Identify failed records

2. **Clean and Retry:**
   ```bash
   python migration_utils.py --action clean
   python laravel_to_python_migrator.py [options]
   ```

3. **Restore from Backup:**
   ```bash
   # Restore MySQL backup if needed
   mysql -u username -p fashion_insight_laravel < laravel_backup.sql
   ```

## Performance Notes

- **Large Datasets:** Migration processes records in batches
- **Progress Logging:** Every 50-100 records, progress is logged
- **Memory Usage:** Scripts are optimized for memory efficiency
- **Concurrent Access:** Avoid modifying source data during migration

## Security Considerations

- **Credentials:** Never commit database credentials to version control
- **Backups:** Store backups securely
- **Access Control:** Limit database access during migration
- **Validation:** Always validate data after migration

## Post-Migration Steps

1. **Update Application Config:**
   - Switch application to use PostgreSQL database
   - Update image storage paths
   - Verify API endpoints work correctly

2. **Monitor Performance:**
   - Check query performance
   - Monitor Redis cache hit rates
   - Verify Celery background tasks

3. **User Testing:**
   - Test login functionality
   - Verify outfit analysis works
   - Check wardrobe management features

4. **Cleanup:**
   - Archive migration scripts
   - Remove temporary files
   - Document any custom modifications