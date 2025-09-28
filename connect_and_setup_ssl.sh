#!/bin/bash

# Script to connect to AWS Lightsail and setup SSL
# This script helps you connect to your server and run the SSL setup

echo "🚀 AWS Lightsail SSL Setup Helper"
echo "================================="

# Check if the key file exists
KEY_FILE="$HOME/Downloads/LightsailDefaultKey-eu-central-1 (6).pem"
if [ ! -f "$KEY_FILE" ]; then
    echo "❌ Key file not found at: $KEY_FILE"
    echo "Please make sure the key file is in your Downloads folder"
    exit 1
fi

# Set correct permissions on the key file
chmod 400 "$KEY_FILE"

echo "📋 Server Details:"
echo "   IP: 3.79.233.95"
echo "   Domain: magicmirror.live"
echo "   User: ubuntu"
echo ""

# Create the SSL setup script on the server
echo "📤 Uploading SSL setup script to server..."

# Create a temporary script to upload
cat > /tmp/server_ssl_setup.sh << 'EOF'
#!/bin/bash

# SSL Setup Script for magicmirror.live
set -e

echo "🔒 Setting up SSL for magicmirror.live"
echo "====================================="

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

print_status() { echo -e "${GREEN}✅ $1${NC}"; }
print_warning() { echo -e "${YELLOW}⚠️  $1${NC}"; }
print_error() { echo -e "${RED}❌ $1${NC}"; }

# Get email for Let's Encrypt
read -p "Enter your email address for Let's Encrypt: " EMAIL

print_status "Updating system..."
sudo apt update -y

print_status "Installing snapd and certbot..."
sudo apt install -y snapd
sudo snap install core
sudo snap refresh core
sudo snap install --classic certbot
sudo ln -sf /snap/bin/certbot /usr/bin/certbot

print_status "Stopping nginx..."
sudo systemctl stop nginx

print_status "Obtaining SSL certificate..."
sudo certbot certonly --standalone -d magicmirror.live --agree-tos --non-interactive --email "$EMAIL"

print_status "Creating nginx configuration..."
sudo tee /etc/nginx/sites-available/magicmirror.live > /dev/null << 'NGINX_EOF'
server {
    listen 80;
    server_name magicmirror.live www.magicmirror.live;
    return 301 https://magicmirror.live$request_uri;
}

server {
    listen 443 ssl http2;
    server_name magicmirror.live www.magicmirror.live;
    
    ssl_certificate /etc/letsencrypt/live/magicmirror.live/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/magicmirror.live/privkey.pem;
    
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    
    root /var/www/html/public;
    index index.php index.html;
    
    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }
    
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php8.1-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        include fastcgi_params;
    }
    
    location ~ /\. {
        deny all;
    }
}
NGINX_EOF

print_status "Configuring nginx..."
sudo rm -f /etc/nginx/sites-enabled/default
sudo ln -sf /etc/nginx/sites-available/magicmirror.live /etc/nginx/sites-enabled/

print_status "Testing nginx configuration..."
sudo nginx -t

if [ $? -eq 0 ]; then
    print_status "Starting nginx..."
    sudo systemctl start nginx
    sudo systemctl reload nginx
    sudo systemctl enable nginx
    
    print_status "Setting up auto-renewal..."
    sudo systemctl enable snap.certbot.renew.timer
    
    print_status "Configuring firewall..."
    sudo ufw allow 'Nginx Full'
    sudo ufw allow ssh
    
    print_status "Testing HTTPS..."
    sleep 3
    if curl -k -I https://magicmirror.live &>/dev/null; then
        print_status "🎉 SSL setup complete! HTTPS is working!"
        echo "Your site is now accessible at: https://magicmirror.live"
    else
        print_warning "SSL configured but HTTPS test failed. Check manually."
    fi
else
    print_error "Nginx configuration error. Please check manually."
fi

echo ""
echo "Setup complete! Check your Laravel configuration and API endpoints."
EOF

# Upload and run the script
echo "🔑 Connecting to server and running SSL setup..."
echo "   (You'll be prompted for your email address during setup)"
echo ""

scp -i "$KEY_FILE" /tmp/server_ssl_setup.sh ubuntu@3.79.233.95:/tmp/ssl_setup.sh

ssh -i "$KEY_FILE" ubuntu@3.79.233.95 "chmod +x /tmp/ssl_setup.sh && /tmp/ssl_setup.sh"

echo ""
echo "🎉 SSL setup completed!"
echo "Your API should now be accessible at: https://magicmirror.live/api"
echo ""
echo "Next steps:"
echo "1. Test the API: curl https://magicmirror.live/api"
echo "2. Update your mobile app configuration"
echo "3. Check Laravel logs if needed: tail -f /var/log/nginx/error.log"

# Clean up
rm -f /tmp/server_ssl_setup.sh