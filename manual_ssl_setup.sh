#!/bin/bash

# Manual SSL setup for magicmirror.live
KEY_FILE="$HOME/Downloads/LightsailDefaultKey-eu-central-1 (6).pem"

echo "🔧 Manual SSL Setup for magicmirror.live"
echo "========================================"

# Create the setup script
cat > /tmp/ssl_manual_setup.sh << 'EOF'
#!/bin/bash
set -e

EMAIL="amilaruwan.plus@gmail.com"

echo "🔧 Starting SSL setup..."

# Update system
echo "📦 Updating system packages..."
sudo apt update

# Install snapd and certbot
echo "📦 Installing snapd..."
sudo apt install -y snapd

echo "📦 Installing certbot..."
sudo snap install core
sudo snap refresh core
sudo snap install --classic certbot

# Create certbot symlink
sudo ln -sf /snap/bin/certbot /usr/bin/certbot

# Stop nginx
echo "⏹️  Stopping nginx..."
sudo systemctl stop nginx

# Get SSL certificate
echo "🔒 Obtaining SSL certificate..."
sudo certbot certonly --standalone -d magicmirror.live --agree-tos --non-interactive --email "$EMAIL"

# Create proper nginx configuration
echo "⚙️  Creating nginx configuration..."
sudo tee /etc/nginx/sites-available/magicmirror.live > /dev/null << 'NGINX_CONFIG'
# Redirect HTTP to HTTPS
server {
    listen 80;
    server_name magicmirror.live www.magicmirror.live;
    return 301 https://magicmirror.live$request_uri;
}

# HTTPS server
server {
    listen 443 ssl http2;
    server_name magicmirror.live www.magicmirror.live;
    
    # SSL Configuration
    ssl_certificate /etc/letsencrypt/live/magicmirror.live/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/magicmirror.live/privkey.pem;
    
    # SSL Settings
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384;
    
    # Security Headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options DENY always;
    add_header X-Content-Type-Options nosniff always;
    
    # Document root
    root /var/www/html/public;
    index index.php index.html index.htm;
    
    # Laravel routing
    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }
    
    # PHP processing
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php8.2-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        include fastcgi_params;
    }
    
    # Deny access to hidden files
    location ~ /\. {
        deny all;
    }
}
NGINX_CONFIG

# Remove old configuration and enable new one
echo "🔗 Enabling new nginx configuration..."
sudo rm -f /etc/nginx/sites-enabled/fashion-insight
sudo rm -f /etc/nginx/sites-enabled/default
sudo ln -sf /etc/nginx/sites-available/magicmirror.live /etc/nginx/sites-enabled/

# Test nginx configuration
echo "🧪 Testing nginx configuration..."
sudo nginx -t

if [ $? -eq 0 ]; then
    echo "✅ Nginx configuration is valid"
    
    # Start nginx
    echo "🚀 Starting nginx..."
    sudo systemctl start nginx
    sudo systemctl enable nginx
    
    # Set up auto-renewal
    echo "🔄 Setting up certificate auto-renewal..."
    sudo systemctl enable snap.certbot.renew.timer
    
    # Enable firewall
    echo "🔥 Configuring firewall..."
    sudo ufw allow 'Nginx Full'
    sudo ufw allow ssh
    sudo ufw --force enable
    
    echo "✅ SSL setup complete!"
    echo "🌐 Testing HTTPS connection..."
    
    # Wait a moment for nginx to fully start
    sleep 3
    
    # Test connection
    if curl -k -I https://magicmirror.live &>/dev/null; then
        echo "🎉 HTTPS is working!"
    else
        echo "⚠️  HTTPS test failed, but configuration is in place"
    fi
    
    echo ""
    echo "📋 Setup Summary:"
    echo "- SSL certificate obtained for magicmirror.live"
    echo "- Nginx configured for HTTPS"
    echo "- Auto-renewal enabled"
    echo "- Firewall configured"
    echo ""
    echo "🔗 Your site: https://magicmirror.live"
    echo "🔗 Your API: https://magicmirror.live/api"
    
else
    echo "❌ Nginx configuration failed"
    exit 1
fi
EOF

echo "📤 Uploading and running SSL setup script..."
scp -i "$KEY_FILE" /tmp/ssl_manual_setup.sh ubuntu@3.79.233.95:/tmp/ssl_setup.sh

echo "🚀 Executing SSL setup on server..."
ssh -i "$KEY_FILE" ubuntu@3.79.233.95 "chmod +x /tmp/ssl_setup.sh && /tmp/ssl_setup.sh"

echo ""
echo "🔍 Final verification..."
sleep 5

# Test the connection
if curl -k -I https://magicmirror.live &>/dev/null; then
    echo "🎉 SUCCESS! HTTPS is working on magicmirror.live"
    echo "🔗 API should be accessible at: https://magicmirror.live/api"
else
    echo "⚠️  HTTPS not responding yet. Give it a few more seconds to propagate."
fi

# Clean up
rm -f /tmp/ssl_manual_setup.sh