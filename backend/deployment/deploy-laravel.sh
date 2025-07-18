#!/bin/bash

# Laravel Deployment Script for Fashion Insight App
# This script deploys your Laravel app to AWS Lightsail

set -e

# Configuration
PROJECT_NAME="fashion-insight"
WEB_DIR="/var/www/$PROJECT_NAME"
REPO_URL="https://github.com/YOUR_USERNAME/fashion-insight-app.git"  # Update this
DOMAIN="yourdomain.com"  # Update this
DB_NAME="fashion_insight"
DB_USER="fashionapp"
DB_PASS="***REDACTED_DB_PASSWORD***"

echo "🚀 Starting Laravel deployment for Fashion Insight App..."

# Check if we're running as root
if [[ $EUID -eq 0 ]]; then
   echo "⚠️  Don't run this script as root. Run as ubuntu user."
   exit 1
fi

# Function to run commands as www-data
run_as_www_data() {
    sudo -u www-data "$@"
}

# Backup current deployment (if exists)
if [ -d "$WEB_DIR" ]; then
    echo "💾 Backing up current deployment..."
    sudo cp -r "$WEB_DIR" "$WEB_DIR.backup.$(date +%Y%m%d_%H%M%S)"
fi

# Create web directory if it doesn't exist
sudo mkdir -p "$WEB_DIR"

# Clone or update repository
echo "📦 Deploying Laravel application..."
if [ -d "$WEB_DIR/.git" ]; then
    echo "📥 Updating existing repository..."
    cd "$WEB_DIR"
    sudo git pull origin main
else
    echo "📥 Cloning repository..."
    sudo rm -rf "$WEB_DIR"
    sudo git clone "$REPO_URL" "$WEB_DIR"
    cd "$WEB_DIR"
fi

# Set proper ownership
sudo chown -R www-data:www-data "$WEB_DIR"
sudo chmod -R 755 "$WEB_DIR"

# Install PHP dependencies
echo "🎼 Installing Composer dependencies..."
run_as_www_data composer install --no-dev --optimize-autoloader

# Copy environment file
echo "⚙️ Setting up environment configuration..."
if [ ! -f "$WEB_DIR/.env" ]; then
    sudo cp "$WEB_DIR/.env.example" "$WEB_DIR/.env"
fi

# Configure environment variables
echo "🔧 Configuring environment variables..."
sudo tee "$WEB_DIR/.env" > /dev/null <<EOF
APP_NAME="Fashion Insight"
APP_ENV=production
APP_KEY=base64:$(openssl rand -base64 32)
APP_DEBUG=false
APP_URL=https://$DOMAIN

APP_LOCALE=en
APP_FALLBACK_LOCALE=en
APP_FAKER_LOCALE=en_US

LOG_CHANNEL=stack
LOG_LEVEL=error

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=$DB_NAME
DB_USERNAME=$DB_USER
DB_PASSWORD=$DB_PASS

BROADCAST_DRIVER=log
CACHE_DRIVER=database
FILESYSTEM_DISK=s3
QUEUE_CONNECTION=database
SESSION_DRIVER=database
SESSION_LIFETIME=120

# S3 Configuration (you'll need to set these)
AWS_ACCESS_KEY_ID=YOUR_ACCESS_KEY
AWS_SECRET_ACCESS_KEY=YOUR_SECRET_KEY
AWS_DEFAULT_REGION=us-east-1
AWS_BUCKET=fashion-insight-images
AWS_URL=https://fashion-insight-images.s3.amazonaws.com

# Claude AI Configuration
CLAUDE_API_KEY=YOUR_CLAUDE_API_KEY
CLAUDE_MODEL=claude-3-5-sonnet-20241022

# Mail Configuration (you can use AWS SES or any SMTP)
MAIL_MAILER=smtp
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=your-email@gmail.com
MAIL_PASSWORD=your-app-password
MAIL_ENCRYPTION=tls
MAIL_FROM_ADDRESS=noreply@$DOMAIN
MAIL_FROM_NAME="Fashion Insight"

# Production Security
SANCTUM_STATEFUL_DOMAINS=$DOMAIN
CORS_ALLOWED_ORIGINS=https://$DOMAIN

# Session Configuration
SESSION_DOMAIN=$DOMAIN
SESSION_SECURE_COOKIES=true
SESSION_HTTP_ONLY=true
SESSION_SAME_SITE=lax
EOF

# Set proper permissions for .env
sudo chown www-data:www-data "$WEB_DIR/.env"
sudo chmod 600 "$WEB_DIR/.env"

# Generate application key
echo "🔑 Generating application key..."
run_as_www_data php artisan key:generate --force

# Create storage directories
echo "📁 Setting up storage directories..."
sudo mkdir -p "$WEB_DIR/storage/app/public"
sudo mkdir -p "$WEB_DIR/storage/framework/cache"
sudo mkdir -p "$WEB_DIR/storage/framework/sessions"
sudo mkdir -p "$WEB_DIR/storage/framework/views"
sudo mkdir -p "$WEB_DIR/storage/logs"

# Set storage permissions
sudo chown -R www-data:www-data "$WEB_DIR/storage"
sudo chown -R www-data:www-data "$WEB_DIR/bootstrap/cache"
sudo chmod -R 775 "$WEB_DIR/storage"
sudo chmod -R 775 "$WEB_DIR/bootstrap/cache"

# Create symbolic link for storage
echo "🔗 Creating storage symbolic link..."
run_as_www_data php artisan storage:link

# Install Node.js dependencies and build assets
echo "📦 Installing Node.js dependencies..."
if [ -f "$WEB_DIR/package.json" ]; then
    cd "$WEB_DIR"
    sudo npm install --production
    sudo npm run build
fi

# Run database migrations
echo "🗄️ Running database migrations..."
run_as_www_data php artisan migrate --force

# Clear and cache configuration
echo "🧹 Clearing and caching configuration..."
run_as_www_data php artisan config:clear
run_as_www_data php artisan route:clear
run_as_www_data php artisan view:clear
run_as_www_data php artisan cache:clear

run_as_www_data php artisan config:cache
run_as_www_data php artisan route:cache
run_as_www_data php artisan view:cache

# Set up queue worker (if needed)
echo "⚙️ Setting up queue worker..."
sudo tee /etc/systemd/system/fashion-insight-worker.service > /dev/null <<EOF
[Unit]
Description=Fashion Insight Queue Worker
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=$WEB_DIR
ExecStart=/usr/bin/php $WEB_DIR/artisan queue:work database --sleep=3 --tries=3 --timeout=60
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable fashion-insight-worker
sudo systemctl start fashion-insight-worker

# Update Nginx configuration with domain
echo "🌐 Updating Nginx configuration..."
sudo tee /etc/nginx/sites-available/$PROJECT_NAME > /dev/null <<EOF
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;
    root $WEB_DIR/public;
    index index.php index.html index.htm;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json;

    # Handle Laravel routes
    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    # Handle PHP files
    location ~ \.php$ {
        fastcgi_pass unix:/var/run/php/php8.2-fpm.sock;
        fastcgi_index index.php;
        fastcgi_param SCRIPT_FILENAME \$realpath_root\$fastcgi_script_name;
        include fastcgi_params;
        fastcgi_read_timeout 300;
    }

    # Security: Block access to sensitive files
    location ~ /\.ht {
        deny all;
    }

    location ~ /\.env {
        deny all;
    }

    location ~ /\.git {
        deny all;
    }

    # Handle static files with caching
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|pdf|zip)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Increase client body size for image uploads
    client_max_body_size 50M;
}
EOF

# Test and reload Nginx
sudo nginx -t
sudo systemctl reload nginx

# Set up log rotation
echo "📝 Setting up log rotation..."
sudo tee /etc/logrotate.d/fashion-insight > /dev/null <<EOF
$WEB_DIR/storage/logs/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
    create 644 www-data www-data
}
EOF

# Create deployment info file
echo "📊 Creating deployment info..."
sudo tee "$WEB_DIR/deployment-info.txt" > /dev/null <<EOF
Fashion Insight App Deployment Information
==========================================

Deployment Date: $(date)
Server: AWS Lightsail (\$20/month)
Domain: $DOMAIN
Database: $DB_NAME
Web Directory: $WEB_DIR

Services Status:
- Nginx: $(systemctl is-active nginx)
- PHP-FPM: $(systemctl is-active php8.2-fpm)
- MySQL: $(systemctl is-active mysql)
- Queue Worker: $(systemctl is-active fashion-insight-worker)

Configuration Files:
- Nginx: /etc/nginx/sites-available/$PROJECT_NAME
- Environment: $WEB_DIR/.env
- Queue Worker: /etc/systemd/system/fashion-insight-worker.service

Logs:
- Nginx Access: /var/log/nginx/access.log
- Nginx Error: /var/log/nginx/error.log
- Laravel: $WEB_DIR/storage/logs/laravel.log

Commands:
- Restart services: sudo systemctl restart nginx php8.2-fpm
- View logs: sudo tail -f /var/log/nginx/error.log
- Laravel commands: cd $WEB_DIR && sudo -u www-data php artisan [command]
EOF

echo ""
echo "🎉 Laravel deployment completed successfully!"
echo ""
echo "📋 Next Steps:"
echo "1. Point your domain ($DOMAIN) to your server IP"
echo "2. Set up SSL certificate: sudo certbot --nginx -d $DOMAIN -d www.$DOMAIN"
echo "3. Update .env with your actual AWS S3 and Claude API credentials"
echo "4. Test your application: http://$DOMAIN"
echo ""
echo "📁 Project location: $WEB_DIR"
echo "🔧 Nginx config: /etc/nginx/sites-available/$PROJECT_NAME"
echo "📊 Deployment info: $WEB_DIR/deployment-info.txt"
echo ""
echo "🚀 Your Fashion Insight App is now live!"