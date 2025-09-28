#!/bin/bash

# AWS Lightsail Ubuntu 22.04 Server Setup Script
# Run this script on a fresh Ubuntu 22.04 LTS instance

set -e

echo "🚀 Starting Fashion Insight App server setup..."

# Update system
echo "📦 Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Install required packages
echo "📦 Installing required packages..."
sudo apt install -y nginx mysql-server php8.1 php8.1-fpm php8.1-mysql php8.1-xml php8.1-gd \
    php8.1-curl php8.1-mbstring php8.1-zip php8.1-intl php8.1-bcmath \
    composer certbot python3-certbot-nginx git unzip curl

# Start services
echo "🔧 Starting services..."
sudo systemctl start nginx
sudo systemctl start mysql
sudo systemctl start php8.1-fpm
sudo systemctl enable nginx
sudo systemctl enable mysql
sudo systemctl enable php8.1-fpm

# Create web directory
echo "📁 Setting up web directory..."
sudo mkdir -p /var/www/html
sudo chown -R www-data:www-data /var/www/html
sudo chmod -R 755 /var/www/html

# Configure MySQL
echo "🗄️ Configuring MySQL..."
sudo mysql -e "CREATE DATABASE IF NOT EXISTS fashion_insight;"
sudo mysql -e "CREATE USER IF NOT EXISTS 'fashion_user'@'localhost' IDENTIFIED BY 'SecurePass2024!';"
sudo mysql -e "GRANT ALL PRIVILEGES ON fashion_insight.* TO 'fashion_user'@'localhost';"
sudo mysql -e "FLUSH PRIVILEGES;"

# Configure Nginx (temporary HTTP config)
echo "🌐 Configuring Nginx..."
sudo tee /etc/nginx/sites-available/magicmirror.live > /dev/null <<'EOF'
server {
    listen 80;
    server_name magicmirror.live www.magicmirror.live;
    
    root /var/www/html/public;
    index index.php index.html index.htm;
    
    # Laravel routing
    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }
    
    # PHP processing
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php8.1-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        include fastcgi_params;
    }
    
    # Deny access to hidden files
    location ~ /\. {
        deny all;
    }
    
    # Large file uploads for image analysis
    client_max_body_size 50M;
}
EOF

# Enable site
sudo ln -sf /etc/nginx/sites-available/magicmirror.live /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx

# Configure firewall
echo "🔥 Configuring firewall..."
sudo ufw allow 'Nginx Full'
sudo ufw allow OpenSSH
sudo ufw --force enable

echo "✅ Basic server setup complete!"
echo ""
echo "📋 Next steps:"
echo "1. Upload your Laravel application to /var/www/html"
echo "2. Run: composer install --no-dev --optimize-autoloader"
echo "3. Set up .env file with database credentials"
echo "4. Run: php artisan migrate"
echo "5. Run SSL setup: sudo certbot --nginx -d magicmirror.live"
echo ""
echo "💡 Database credentials:"
echo "   DB_HOST=localhost"
echo "   DB_DATABASE=fashion_insight"
echo "   DB_USERNAME=fashion_user"
echo "   DB_PASSWORD=SecurePass2024!"