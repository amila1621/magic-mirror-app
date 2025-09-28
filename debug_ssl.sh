#!/bin/bash

# Debug SSL setup on the server
KEY_FILE="$HOME/Downloads/LightsailDefaultKey-eu-central-1 (6).pem"

echo "🔍 Debugging SSL setup on magicmirror.live"
echo "=========================================="

# Check if we can connect via SSH
echo "Testing SSH connection..."
ssh -i "$KEY_FILE" -o ConnectTimeout=10 ubuntu@3.79.233.95 "echo 'SSH connection successful'" || {
    echo "❌ Cannot connect via SSH"
    exit 1
}

# Run diagnostics on the server
ssh -i "$KEY_FILE" ubuntu@3.79.233.95 << 'EOF'
echo "🔍 Server Diagnostics:"
echo "====================="

echo "📋 System info:"
uname -a
echo ""

echo "📋 Nginx status:"
sudo systemctl status nginx --no-pager -l
echo ""

echo "📋 Active ports:"
sudo netstat -tlnp | grep ':80\|:443'
echo ""

echo "📋 Certificate status:"
sudo certbot certificates 2>/dev/null || echo "Certbot not found or no certificates"
echo ""

echo "📋 Nginx configuration files:"
ls -la /etc/nginx/sites-enabled/
echo ""

echo "📋 Nginx error log (last 10 lines):"
sudo tail -10 /var/log/nginx/error.log 2>/dev/null || echo "No nginx error log found"
echo ""

echo "📋 Available sites:"
ls -la /etc/nginx/sites-available/
echo ""

echo "📋 Testing nginx config:"
sudo nginx -t
echo ""

echo "📋 Firewall status:"
sudo ufw status
echo ""

echo "📋 Checking if nginx is listening on 443:"
sudo lsof -i :443 2>/dev/null || echo "Nothing listening on port 443"
echo ""

echo "📋 SSL certificate files:"
ls -la /etc/letsencrypt/live/magicmirror.live/ 2>/dev/null || echo "No SSL certificates found"
EOF