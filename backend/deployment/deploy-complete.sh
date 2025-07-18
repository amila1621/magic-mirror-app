#!/bin/bash

# Complete AWS Lightsail Deployment Script for Fashion Insight App
# This script combines all deployment steps into one automated process

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration - CUSTOMIZED FOR YOUR SETUP
DOMAIN="63.179.11.50"  # Using IP address since no domain yet
EMAIL="amilaruwan.plus@gmail.com"
GITHUB_REPO="https://github.com/amila1621/fashion-insight-app.git"  # Update with your actual repo
BRANCH="main"

# Database Configuration
DB_NAME="fashion_insight"
DB_USER="fashionapp"
DB_ROOT_PASS="***REDACTED_ROOT_PASSWORD***"
DB_USER_PASS="***REDACTED_DB_PASSWORD***"

# Directories
PROJECT_NAME="fashion-insight"
WEB_DIR="/var/www/$PROJECT_NAME"
BACKEND_DIR="$WEB_DIR/backend"

echo -e "${BLUE}🚀 Starting Complete AWS Lightsail Deployment for Fashion Insight App${NC}"
echo -e "${BLUE}================================================================${NC}"

# Check if running as correct user
if [[ $EUID -eq 0 ]]; then
   echo -e "${RED}⚠️  Don't run this script as root. Run as ubuntu user.${NC}"
   exit 1
fi

# Verify configuration
if [ "$DOMAIN" = "yourdomain.com" ]; then
    echo -e "${RED}⚠️  Please update the configuration variables in this script:${NC}"
    echo "- DOMAIN: Your actual domain name"
    echo "- EMAIL: Your email address"
    echo "- GITHUB_REPO: Your GitHub repository URL"
    exit 1
fi

echo -e "${GREEN}✅ Configuration verified${NC}"

# Function to print step headers
print_step() {
    echo -e "\n${BLUE}📋 $1${NC}"
    echo "----------------------------------------"
}

# Function to run commands as www-data
run_as_www_data() {
    sudo -u www-data "$@"
}

# Step 1: System Update and Package Installation
print_step "Step 1: System Update and Package Installation"

sudo apt update && sudo apt upgrade -y

# Install essential packages
sudo apt install -y curl wget git unzip software-properties-common

# Step 2: Install PHP 8.2
print_step "Step 2: Installing PHP 8.2"

sudo add-apt-repository ppa:ondrej/php -y
sudo apt update
sudo apt install -y php8.2 php8.2-fpm php8.2-mysql php8.2-xml php8.2-mbstring \
    php8.2-curl php8.2-gd php8.2-zip php8.2-intl php8.2-bcmath php8.2-soap \
    php8.2-readline php8.2-common php8.2-cli php8.2-json php8.2-opcache

# Install Composer
curl -sS https://getcomposer.org/installer | sudo php -- --install-dir=/usr/local/bin --filename=composer

# Step 3: Install and Configure Nginx
print_step "Step 3: Installing and Configuring Nginx"

sudo apt install -y nginx

# Step 4: Install and Configure MySQL
print_step "Step 4: Installing and Configuring MySQL"

sudo apt install -y mysql-server

# Secure MySQL installation
sudo mysql -e "ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY '$DB_ROOT_PASS';"
sudo mysql -e "DELETE FROM mysql.user WHERE User='';"
sudo mysql -e "DELETE FROM mysql.user WHERE User='root' AND Host NOT IN ('localhost', '127.0.0.1', '::1');"
sudo mysql -e "DROP DATABASE IF EXISTS test;"
sudo mysql -e "DELETE FROM mysql.db WHERE Db='test' OR Db='test\\_%';"
sudo mysql -e "FLUSH PRIVILEGES;"

# Create database and user
sudo mysql -u root -p"$DB_ROOT_PASS" -e "CREATE DATABASE $DB_NAME;"
sudo mysql -u root -p"$DB_ROOT_PASS" -e "CREATE USER '$DB_USER'@'localhost' IDENTIFIED BY '$DB_USER_PASS';"
sudo mysql -u root -p"$DB_ROOT_PASS" -e "GRANT ALL PRIVILEGES ON $DB_NAME.* TO '$DB_USER'@'localhost';"
sudo mysql -u root -p"$DB_ROOT_PASS" -e "FLUSH PRIVILEGES;"

# Step 5: Configure PHP-FPM
print_step "Step 5: Configuring PHP-FPM"

sudo sed -i 's/upload_max_filesize = 2M/upload_max_filesize = 50M/' /etc/php/8.2/fpm/php.ini
sudo sed -i 's/post_max_size = 8M/post_max_size = 50M/' /etc/php/8.2/fpm/php.ini
sudo sed -i 's/max_execution_time = 30/max_execution_time = 300/' /etc/php/8.2/fpm/php.ini
sudo sed -i 's/memory_limit = 128M/memory_limit = 512M/' /etc/php/8.2/fpm/php.ini

# Step 6: Create Project Directory and Clone Repository
print_step "Step 6: Setting up Project Directory"

sudo mkdir -p $WEB_DIR
sudo chown -R www-data:www-data $WEB_DIR

# Clone repository
sudo -u www-data git clone $GITHUB_REPO $WEB_DIR
cd $WEB_DIR

# If backend is in a subdirectory, adjust paths
if [ -d "$WEB_DIR/backend" ]; then
    BACKEND_DIR="$WEB_DIR/backend"
    cd $BACKEND_DIR
else
    BACKEND_DIR=$WEB_DIR
fi

# Step 7: Install PHP Dependencies
print_step "Step 7: Installing PHP Dependencies"

run_as_www_data composer install --no-dev --optimize-autoloader

# Step 8: Configure Environment
print_step "Step 8: Configuring Environment"

# Copy environment file
sudo cp .env.example .env

# Configure environment variables
sudo tee .env > /dev/null <<EOF
APP_NAME="Fashion Insight"
APP_ENV=production
APP_KEY=base64:$(openssl rand -base64 32)
APP_DEBUG=false
APP_URL=http://$DOMAIN

APP_LOCALE=en
APP_FALLBACK_LOCALE=en

LOG_CHANNEL=stack
LOG_LEVEL=error

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=$DB_NAME
DB_USERNAME=$DB_USER
DB_PASSWORD=$DB_USER_PASS

BROADCAST_DRIVER=log
CACHE_DRIVER=database
FILESYSTEM_DISK=local
QUEUE_CONNECTION=database
SESSION_DRIVER=database
SESSION_LIFETIME=120

# S3 Configuration (to be updated later)
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_DEFAULT_REGION=us-east-1
AWS_BUCKET=

# Claude AI Configuration (to be updated later)
CLAUDE_API_KEY=
CLAUDE_MODEL=claude-3-5-sonnet-20241022

# Mail Configuration (to be updated later)
MAIL_MAILER=log
MAIL_HOST=127.0.0.1
MAIL_PORT=2525
MAIL_USERNAME=null
MAIL_PASSWORD=null
MAIL_FROM_ADDRESS=noreply@$DOMAIN
MAIL_FROM_NAME="Fashion Insight"

# Security
SANCTUM_STATEFUL_DOMAINS=$DOMAIN
CORS_ALLOWED_ORIGINS=http://$DOMAIN
SESSION_DOMAIN=$DOMAIN

VITE_APP_NAME="Fashion Insight"
EOF

# Set proper permissions
sudo chown www-data:www-data .env
sudo chmod 600 .env

# Step 9: Set up Storage and Permissions
print_step "Step 9: Setting up Storage and Permissions"

sudo mkdir -p storage/app/public
sudo mkdir -p storage/framework/cache
sudo mkdir -p storage/framework/sessions
sudo mkdir -p storage/framework/views
sudo mkdir -p storage/logs

sudo chown -R www-data:www-data storage
sudo chown -R www-data:www-data bootstrap/cache
sudo chmod -R 775 storage
sudo chmod -R 775 bootstrap/cache

# Generate application key
run_as_www_data php artisan key:generate --force

# Create symbolic link for storage
run_as_www_data php artisan storage:link

# Step 10: Run Database Migrations
print_step "Step 10: Running Database Migrations"

run_as_www_data php artisan migrate --force

# Step 11: Install Node.js and Build Assets
print_step "Step 11: Installing Node.js and Building Assets"

curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

if [ -f "package.json" ]; then
    sudo npm install --production
    sudo npm run build
fi

# Step 12: Configure Nginx
print_step "Step 12: Configuring Nginx"

sudo tee /etc/nginx/sites-available/$PROJECT_NAME > /dev/null <<EOF
server {
    listen 80;
    server_name $DOMAIN www.$DOMAIN;
    root $BACKEND_DIR/public;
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

    # Handle static files
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|pdf|zip)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Increase client body size
    client_max_body_size 50M;
}
EOF

sudo ln -sf /etc/nginx/sites-available/$PROJECT_NAME /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# Step 13: Set up Queue Worker
print_step "Step 13: Setting up Queue Worker"

sudo tee /etc/systemd/system/fashion-insight-worker.service > /dev/null <<EOF
[Unit]
Description=Fashion Insight Queue Worker
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=$BACKEND_DIR
ExecStart=/usr/bin/php $BACKEND_DIR/artisan queue:work database --sleep=3 --tries=3 --timeout=60
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable fashion-insight-worker
sudo systemctl start fashion-insight-worker

# Step 14: Create Swap File
print_step "Step 14: Creating Swap File"

sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Step 15: Configure Firewall
print_step "Step 15: Configuring Firewall"

sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

# Step 16: Install SSL Certificate
print_step "Step 16: Installing SSL Certificate"

sudo apt install -y snapd
sudo snap install core; sudo snap refresh core
sudo snap install --classic certbot
sudo ln -sf /snap/bin/certbot /usr/bin/certbot

# Step 17: Start Services
print_step "Step 17: Starting Services"

sudo systemctl restart nginx
sudo systemctl restart php8.2-fpm
sudo systemctl restart mysql
sudo systemctl enable nginx
sudo systemctl enable php8.2-fpm
sudo systemctl enable mysql

# Step 18: Clear and Cache Configuration
print_step "Step 18: Optimizing Laravel"

run_as_www_data php artisan config:clear
run_as_www_data php artisan route:clear
run_as_www_data php artisan view:clear
run_as_www_data php artisan cache:clear

run_as_www_data php artisan config:cache
run_as_www_data php artisan route:cache
run_as_www_data php artisan view:cache

# Step 19: Test Nginx Configuration
print_step "Step 19: Testing Configuration"

sudo nginx -t

# Step 20: Create Deployment Summary
print_step "Step 20: Creating Deployment Summary"

sudo tee $WEB_DIR/deployment-summary.txt > /dev/null <<EOF
Fashion Insight App - Deployment Summary
========================================

Deployment Date: $(date)
Server: AWS Lightsail $20/month
Domain: $DOMAIN (configured but SSL not yet installed)
Project Directory: $WEB_DIR
Backend Directory: $BACKEND_DIR

Database Configuration:
- Database: $DB_NAME
- User: $DB_USER
- Host: localhost:3306

Services Status:
- Nginx: $(systemctl is-active nginx)
- PHP-FPM: $(systemctl is-active php8.2-fpm)
- MySQL: $(systemctl is-active mysql)
- Queue Worker: $(systemctl is-active fashion-insight-worker)

Next Steps:
1. Point your domain to this server IP: $(curl -s http://checkip.amazonaws.com/)
2. Wait for DNS propagation (usually 1-24 hours)
3. Install SSL certificate: sudo certbot --nginx -d $DOMAIN -d www.$DOMAIN
4. Update .env with your API keys:
   - AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY for S3
   - CLAUDE_API_KEY for AI functionality
5. Configure email settings in .env
6. Test your application

Important Files:
- Environment: $BACKEND_DIR/.env
- Nginx Config: /etc/nginx/sites-available/$PROJECT_NAME
- Queue Worker: /etc/systemd/system/fashion-insight-worker.service

Useful Commands:
- Restart services: sudo systemctl restart nginx php8.2-fpm
- View logs: sudo tail -f /var/log/nginx/error.log
- Laravel commands: cd $BACKEND_DIR && sudo -u www-data php artisan [command]
- Queue worker status: sudo systemctl status fashion-insight-worker

Application URL: http://$DOMAIN (will be https:// after SSL setup)
EOF

echo -e "\n${GREEN}🎉 Deployment completed successfully!${NC}"
echo -e "${GREEN}================================================================${NC}"
echo -e "${BLUE}📋 Deployment Summary:${NC}"
echo -e "Server IP: $(curl -s http://checkip.amazonaws.com/)"
echo -e "Domain: $DOMAIN"
echo -e "Project Directory: $WEB_DIR"
echo -e "Database: $DB_NAME"
echo -e ""
echo -e "${YELLOW}⚠️  Important Next Steps:${NC}"
echo -e "1. Point your domain $DOMAIN to this server IP"
echo -e "2. Wait for DNS propagation"
echo -e "3. Run SSL setup: sudo certbot --nginx -d $DOMAIN -d www.$DOMAIN"
echo -e "4. Update .env with your API keys"
echo -e "5. Test your application"
echo -e ""
echo -e "${GREEN}📄 Full deployment summary saved to: $WEB_DIR/deployment-summary.txt${NC}"
echo -e "${GREEN}🚀 Your Fashion Insight App is ready for production!${NC}"