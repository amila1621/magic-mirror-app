#!/bin/bash

# Script to run wardrobe migration on live server
# This will connect to your AWS Lightsail server and run the pending migrations

set -e

echo "🔄 Connecting to AWS Lightsail server to run wardrobe migration..."

# SSH connection details
SSH_KEY="/Users/amilasmac/Desktop/AWS_key/LightsailDefaultKey-eu-central-1-new.pem"
SERVER_IP="18.192.213.28"
USERNAME="ubuntu"

# Check if SSH key exists
if [ ! -f "$SSH_KEY" ]; then
    echo "❌ SSH key not found: $SSH_KEY"
    echo "Please ensure the SSH key is in the current directory"
    exit 1
fi

# Set proper permissions for SSH key
chmod 600 "$SSH_KEY"

echo "🚀 Running migration on server..."

# Connect and run migration
ssh -i "$SSH_KEY" "$USERNAME@$SERVER_IP" << 'EOF'
    # Navigate to Laravel directory
    cd /var/www/html
    
    echo "📍 Current directory: $(pwd)"
    echo "🔍 Checking Laravel installation..."
    
    # Check if we're in the right directory
    if [ ! -f "artisan" ]; then
        echo "❌ artisan file not found. Are we in the Laravel directory?"
        ls -la
        exit 1
    fi
    
    echo "✅ Found Laravel installation"
    echo "🗄️ Running pending migrations..."
    
    # Run migrations
    php artisan migrate --force
    
    echo "📊 Checking migration status..."
    php artisan migrate:status | grep wardrobe
    
    echo "✅ Migration completed successfully!"
    
    # Optional: Check if table was created
    echo "🔍 Verifying wardrobe_items table exists..."
    php artisan tinker --execute="echo 'Wardrobe items table exists: ' . (Schema::hasTable('wardrobe_items') ? 'YES' : 'NO');"
    
EOF

echo "🎉 Wardrobe migration completed on live server!"
echo "🧪 You can now test the wardrobe functionality:"
echo "   1. Analyze an outfit through your app"
echo "   2. Check the wardrobe tab - items should appear"
echo "   3. API endpoint: https://magicmirror.live/api/wardrobe"