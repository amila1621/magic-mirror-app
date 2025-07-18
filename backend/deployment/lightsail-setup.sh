#!/bin/bash

# AWS Lightsail Server Setup Script for Fashion Insight App
# Ubuntu 22.04 LTS - PHP 8.2 + Nginx + MySQL
# Created for $20/month Lightsail instance

set -e

echo "🚀 Starting AWS Lightsail Setup for Fashion Insight App..."

# Update system
echo "📦 Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Install essential packages
echo "🔧 Installing essential packages..."
sudo apt install -y curl wget git unzip software-properties-common

# Install PHP 8.2
echo "🐘 Installing PHP 8.2..."
sudo add-apt-repository ppa:ondrej/php -y
sudo apt update
sudo apt install -y php8.2 php8.2-fpm php8.2-mysql php8.2-xml php8.2-mbstring \
    php8.2-curl php8.2-gd php8.2-zip php8.2-intl php8.2-bcmath php8.2-soap \
    php8.2-readline php8.2-common php8.2-cli php8.2-json php8.2-opcache

# Install Composer
echo "🎼 Installing Composer..."
curl -sS https://getcomposer.org/installer | sudo php -- --install-dir=/usr/local/bin --filename=composer

# Install Nginx
echo "🌐 Installing Nginx..."
sudo apt install -y nginx

# Install MySQL
echo "🗄️ Installing MySQL..."
sudo apt install -y mysql-server

# Secure MySQL installation
echo "🔒 Securing MySQL installation..."
sudo mysql -e "ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY '***REDACTED_ROOT_PASSWORD***';"
sudo mysql -e "DELETE FROM mysql.user WHERE User='';"
sudo mysql -e "DELETE FROM mysql.user WHERE User='root' AND Host NOT IN ('localhost', '127.0.0.1', '::1');"
sudo mysql -e "DROP DATABASE IF EXISTS test;"
sudo mysql -e "DELETE FROM mysql.db WHERE Db='test' OR Db='test\\_%';"
sudo mysql -e "FLUSH PRIVILEGES;"

# Create database and user
echo "🏗️ Creating database and user..."
sudo mysql -u root -p'***REDACTED_ROOT_PASSWORD***' -e "CREATE DATABASE fashion_insight;"
sudo mysql -u root -p'***REDACTED_ROOT_PASSWORD***' -e "CREATE USER 'fashionapp'@'localhost' IDENTIFIED BY '***REDACTED_DB_PASSWORD***';"
sudo mysql -u root -p'***REDACTED_ROOT_PASSWORD***' -e "GRANT ALL PRIVILEGES ON fashion_insight.* TO 'fashionapp'@'localhost';"
sudo mysql -u root -p'***REDACTED_ROOT_PASSWORD***' -e "FLUSH PRIVILEGES;"

# Configure PHP-FPM
echo "⚙️ Configuring PHP-FPM..."
sudo sed -i 's/upload_max_filesize = 2M/upload_max_filesize = 50M/' /etc/php/8.2/fpm/php.ini
sudo sed -i 's/post_max_size = 8M/post_max_size = 50M/' /etc/php/8.2/fpm/php.ini
sudo sed -i 's/max_execution_time = 30/max_execution_time = 300/' /etc/php/8.2/fpm/php.ini
sudo sed -i 's/memory_limit = 128M/memory_limit = 512M/' /etc/php/8.2/fpm/php.ini

# Create web directory
echo "📁 Creating web directory..."
sudo mkdir -p /var/www/fashion-insight
sudo chown -R www-data:www-data /var/www/fashion-insight
sudo chmod -R 755 /var/www/fashion-insight

# Configure Nginx
echo "🌐 Configuring Nginx..."
sudo tee /etc/nginx/sites-available/fashion-insight > /dev/null <<EOF
server {
    listen 80;
    server_name _;
    root /var/www/fashion-insight/public;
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

    # Handle static files
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|pdf|zip)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Increase client body size for image uploads
    client_max_body_size 50M;
}
EOF

# Enable site
sudo ln -sf /etc/nginx/sites-available/fashion-insight /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# Test and restart services
echo "🔄 Restarting services..."
sudo nginx -t
sudo systemctl restart nginx
sudo systemctl restart php8.2-fpm
sudo systemctl restart mysql

# Enable services to start on boot
sudo systemctl enable nginx
sudo systemctl enable php8.2-fpm
sudo systemctl enable mysql

# Install Node.js (for asset building)
echo "📦 Installing Node.js..."
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PM2 for process management
echo "🔧 Installing PM2..."
sudo npm install -g pm2

# Create swap file (important for 2GB RAM)
echo "💾 Creating swap file..."
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Configure firewall
echo "🔥 Configuring firewall..."
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

# Install Certbot for SSL
echo "🔒 Installing Certbot for SSL..."
sudo apt install -y snapd
sudo snap install core; sudo snap refresh core
sudo snap install --classic certbot
sudo ln -sf /snap/bin/certbot /usr/bin/certbot

# Create deployment directory
echo "📁 Creating deployment directory..."
sudo mkdir -p /var/www/fashion-insight/storage/logs
sudo mkdir -p /var/www/fashion-insight/storage/framework/{cache,sessions,views}
sudo mkdir -p /var/www/fashion-insight/storage/app/public
sudo chown -R www-data:www-data /var/www/fashion-insight/storage
sudo chmod -R 775 /var/www/fashion-insight/storage

# Create basic Laravel structure
echo "🏗️ Creating basic Laravel structure..."
sudo mkdir -p /var/www/fashion-insight/public
sudo tee /var/www/fashion-insight/public/index.php > /dev/null <<EOF
<?php
echo "<h1>Fashion Insight App</h1>";
echo "<p>Server setup completed successfully!</p>";
echo "<p>PHP Version: " . phpversion() . "</p>";
echo "<p>Server Time: " . date('Y-m-d H:i:s') . "</p>";
?>
EOF

sudo chown -R www-data:www-data /var/www/fashion-insight

# Create useful aliases
echo "🔧 Creating useful aliases..."
echo "alias ll='ls -la'" >> ~/.bashrc
echo "alias la='ls -la'" >> ~/.bashrc
echo "alias logs='sudo tail -f /var/log/nginx/error.log'" >> ~/.bashrc
echo "alias reload-nginx='sudo systemctl reload nginx'" >> ~/.bashrc
echo "alias restart-php='sudo systemctl restart php8.2-fpm'" >> ~/.bashrc

# Display system information
echo "📊 System Information:"
echo "✅ PHP Version: $(php --version | head -n1)"
echo "✅ Nginx Version: $(nginx -v 2>&1)"
echo "✅ MySQL Version: $(mysql --version)"
echo "✅ Composer Version: $(composer --version)"
echo "✅ Node.js Version: $(node --version)"
echo "✅ NPM Version: $(npm --version)"

echo ""
echo "🎉 AWS Lightsail setup completed successfully!"
echo ""
echo "📋 Next Steps:"
echo "1. Your server is ready at: http://YOUR_SERVER_IP"
echo "2. Database created: fashion_insight"
echo "3. Database user: fashionapp"
echo "4. Database password: ***REDACTED_DB_PASSWORD***"
echo "5. MySQL root password: ***REDACTED_ROOT_PASSWORD***"
echo ""
echo "📁 Web directory: /var/www/fashion-insight"
echo "🔧 Nginx config: /etc/nginx/sites-available/fashion-insight"
echo "📊 Logs location: /var/log/nginx/"
echo ""
echo "🔥 Ready to deploy your Laravel app!"