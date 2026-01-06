#!/bin/bash
# Backup script for Fashion Insight API

set -e

BACKUP_DIR="backups/$(date +%Y%m%d_%H%M%S)"
mkdir -p $BACKUP_DIR

echo "🗄️  Creating backup in $BACKUP_DIR"

# Backup PostgreSQL database
echo "📊 Backing up PostgreSQL database..."
docker-compose exec -T postgres pg_dump -U postgres fashion_insight | gzip > "$BACKUP_DIR/postgres_backup.sql.gz"

# Backup Redis data
echo "💾 Backing up Redis data..."
docker-compose exec -T redis redis-cli --rdb - > "$BACKUP_DIR/redis_backup.rdb"

# Backup uploads directory
echo "🖼️  Backing up uploads..."
tar -czf "$BACKUP_DIR/uploads_backup.tar.gz" uploads/

# Backup configuration
echo "⚙️  Backing up configuration..."
cp .env "$BACKUP_DIR/env_backup" 2>/dev/null || echo "No .env file found"
cp docker-compose.yml "$BACKUP_DIR/"
cp nginx.conf "$BACKUP_DIR/"

# Create backup manifest
echo "📋 Creating backup manifest..."
cat > "$BACKUP_DIR/manifest.txt" << EOF
Fashion Insight API Backup
Created: $(date)
Host: $(hostname)
Services:
$(docker-compose ps)

Database size: $(du -sh "$BACKUP_DIR/postgres_backup.sql.gz" | cut -f1)
Redis size: $(du -sh "$BACKUP_DIR/redis_backup.rdb" | cut -f1)
Uploads size: $(du -sh "$BACKUP_DIR/uploads_backup.tar.gz" | cut -f1)
EOF

echo "✅ Backup completed: $BACKUP_DIR"
echo "Total backup size: $(du -sh $BACKUP_DIR | cut -f1)"

# Clean up old backups (keep last 7 days)
find backups -name "20*" -type d -mtime +7 -exec rm -rf {} \; 2>/dev/null || true

echo "🧹 Cleaned up old backups"