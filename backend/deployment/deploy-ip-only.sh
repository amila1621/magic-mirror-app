#!/bin/bash

# IP-Only Deployment Script for Fashion Insight App
# Customized for deployment without domain name

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Your specific configuration
SERVER_IP="63.179.11.50"
EMAIL="amilaruwan.plus@gmail.com"
GITHUB_REPO="https://github.com/amila1621/fashion-insight-app.git"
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

echo -e "${BLUE}🚀 Starting IP-Only Deployment for Fashion Insight App${NC}"
echo -e "${BLUE}Server IP: $SERVER_IP${NC}"
echo -e "${BLUE}================================================================${NC}"

# Check if we're running as correct user
if [[ $EUID -eq 0 ]]; then
   echo -e "${RED}⚠️  Don't run this script as root. Run as ubuntu user.${NC}"
   exit 1
fi

# Function to print step headers
print_step() {
    echo -e "\n${BLUE}📋 $1${NC}"
    echo "----------------------------------------"
}

# Function to run commands as www-data
run_as_www_data() {
    sudo -u www-data "$@"
}

# Step 1: System Update
print_step "Step 1: System Update and Package Installation"
sudo apt update && sudo apt upgrade -y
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

# Step 3: Install Nginx
print_step "Step 3: Installing Nginx"
sudo apt install -y nginx

# Step 4: Install MySQL
print_step "Step 4: Installing MySQL"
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

# Step 6: Create Project Directory
print_step "Step 6: Setting up Project Directory"
sudo mkdir -p $WEB_DIR
sudo chown -R www-data:www-data $WEB_DIR

# Clone repository
echo "Cloning repository from $GITHUB_REPO"
sudo -u www-data git clone $GITHUB_REPO $WEB_DIR
cd $WEB_DIR

# Check if backend directory exists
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
sudo cp .env.example .env

# Configure environment variables for IP-based access
sudo tee .env > /dev/null <<EOF
APP_NAME="Fashion Insight"
APP_ENV=production
APP_KEY=base64:$(openssl rand -base64 32)
APP_DEBUG=false
APP_URL=http://$SERVER_IP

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

# Mail Configuration
MAIL_MAILER=log
MAIL_HOST=127.0.0.1
MAIL_PORT=2525
MAIL_USERNAME=null
MAIL_PASSWORD=null
MAIL_FROM_ADDRESS=noreply@$SERVER_IP
MAIL_FROM_NAME="Fashion Insight"

# Security for IP-based access
SANCTUM_STATEFUL_DOMAINS=$SERVER_IP
CORS_ALLOWED_ORIGINS=http://$SERVER_IP
SESSION_DOMAIN=$SERVER_IP

VITE_APP_NAME="Fashion Insight"
EOF

# Set proper permissions
sudo chown www-data:www-data .env
sudo chmod 600 .env

# Step 9: Set up Storage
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

# Step 11: Configure Nginx for IP access
print_step "Step 11: Configuring Nginx"
sudo tee /etc/nginx/sites-available/$PROJECT_NAME > /dev/null <<EOF
server {
    listen 80;
    server_name $SERVER_IP;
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

# Step 12: Set up Queue Worker
print_step "Step 12: Setting up Queue Worker"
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

# Step 13: Create Swap File
print_step "Step 13: Creating Swap File"
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Step 14: Configure Firewall
print_step "Step 14: Configuring Firewall"
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

# Step 15: Start Services
print_step "Step 15: Starting Services"
sudo systemctl restart nginx
sudo systemctl restart php8.2-fpm
sudo systemctl restart mysql
sudo systemctl enable nginx
sudo systemctl enable php8.2-fpm
sudo systemctl enable mysql

# Step 16: Clear and Cache Configuration
print_step "Step 16: Optimizing Laravel"
run_as_www_data php artisan config:clear
run_as_www_data php artisan route:clear
run_as_www_data php artisan view:clear
run_as_www_data php artisan cache:clear

run_as_www_data php artisan config:cache
run_as_www_data php artisan route:cache
run_as_www_data php artisan view:cache

# Step 17: Test Configuration
print_step "Step 17: Testing Configuration"
sudo nginx -t

# Step 18: Create Deployment Summary
print_step "Step 18: Creating Deployment Summary"
sudo tee $WEB_DIR/deployment-summary.txt > /dev/null <<EOF
Fashion Insight App - IP-Based Deployment Summary
=================================================

Deployment Date: $(date)
Server IP: $SERVER_IP
Email: $EMAIL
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

Access Information:
- Application URL: http://$SERVER_IP
- Admin Panel: http://$SERVER_IP/admin (if implemented)
- API Base URL: http://$SERVER_IP/api

Next Steps:
1. Test your application: http://$SERVER_IP
2. Update .env with your API keys:
   - CLAUDE_API_KEY for AI functionality
   - AWS S3 credentials (optional)
3. Configure email settings in .env
4. Consider getting a domain name for SSL in the future

Important Files:
- Environment: $BACKEND_DIR/.env
- Nginx Config: /etc/nginx/sites-available/$PROJECT_NAME
- Queue Worker: /etc/systemd/system/fashion-insight-worker.service

Useful Commands:
- Restart services: sudo systemctl restart nginx php8.2-fpm
- View logs: sudo tail -f /var/log/nginx/error.log
- Laravel commands: cd $BACKEND_DIR && sudo -u www-data php artisan [command]
EOF

echo -e "\n${GREEN}🎉 IP-Based Deployment completed successfully!${NC}"
echo -e "${GREEN}================================================================${NC}"
echo -e "${BLUE}📋 Your Fashion Insight App is now live at:${NC}"
echo -e "${GREEN}🌐 http://$SERVER_IP${NC}"
echo -e ""
echo -e "${BLUE}📄 Deployment summary saved to: $WEB_DIR/deployment-summary.txt${NC}"
echo -e "${YELLOW}⚠️  Don't forget to update your .env file with API keys!${NC}"
echo -e "${GREEN}🚀 Happy coding!${NC}"