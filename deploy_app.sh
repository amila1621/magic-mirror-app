#!/bin/bash

# Laravel Application Deployment Script
# Run this after the initial server setup

set -e

echo "🚀 Deploying Fashion Insight App..."

# Navigate to web directory
cd /var/www/html

# Remove default files if they exist
sudo rm -rf *

# Clone/upload your Laravel application here
echo "📁 Please upload your Laravel application files to /var/www/html"
echo "   You can use: scp -r backend/* ubuntu@YOUR_NEW_IP:/var/www/html/"

# Set proper permissions
echo "🔧 Setting proper permissions..."
sudo chown -R www-data:www-data /var/www/html
sudo chmod -R 755 /var/www/html
sudo chmod -R 775 /var/www/html/storage
sudo chmod -R 775 /var/www/html/bootstrap/cache

# Install Composer dependencies
echo "📦 Installing Composer dependencies..."
composer install --no-dev --optimize-autoloader

# Copy environment file
if [ ! -f .env ]; then
    echo "📝 Creating .env file..."
    cp .env.example .env
    
    # Generate application key
    php artisan key:generate
    
    echo "⚠️  Please edit .env file with these database settings:"
    echo "   DB_CONNECTION=mysql"
    echo "   DB_HOST=127.0.0.1"
    echo "   DB_PORT=3306"
    echo "   DB_DATABASE=fashion_insight"
    echo "   DB_USERNAME=fashion_user"
    echo "   DB_PASSWORD=SecurePass2024!"
    echo ""
    echo "   APP_URL=https://magicmirror.live"
    echo "   APP_ENV=production"
    echo "   APP_DEBUG=false"
fi

# Run migrations
echo "🗄️ Running database migrations..."
php artisan migrate --force

# Optimize Laravel
echo "⚡ Optimizing Laravel..."
php artisan config:cache
php artisan route:cache
php artisan view:cache

# Set final permissions
sudo chown -R www-data:www-data /var/www/html
sudo chmod -R 755 /var/www/html

echo "✅ Application deployment complete!"
echo ""
echo "🔒 To enable SSL:"
echo "   sudo certbot --nginx -d magicmirror.live"
echo ""
echo "🧪 Test your API:"
echo "   curl http://YOUR_NEW_IP/api/ping"