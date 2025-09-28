#!/bin/bash

# SSL Certificate Setup Script
# Run this after the application is deployed and DNS is pointing to new server

set -e

echo "🔒 Setting up SSL certificate..."

# Install certbot if not already installed
if ! command -v certbot &> /dev/null; then
    echo "📦 Installing certbot..."
    sudo apt update
    sudo apt install -y certbot python3-certbot-nginx
fi

# Get SSL certificate
echo "🏆 Obtaining SSL certificate for magicmirror.live..."
sudo certbot --nginx -d magicmirror.live --non-interactive --agree-tos --email your-email@example.com

# Test certificate renewal
echo "🔄 Testing certificate renewal..."
sudo certbot renew --dry-run

echo "✅ SSL setup complete!"
echo ""
echo "🧪 Test your HTTPS API:"
echo "   curl https://magicmirror.live/api/ping"
echo ""
echo "🎉 Your server is now ready with proper SSL configuration!"