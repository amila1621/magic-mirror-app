#!/bin/bash

# SSL Certificate Setup Script for Fashion Insight App
# This script sets up SSL certificates using Let's Encrypt

set -e

# Configuration
DOMAIN="yourdomain.com"  # Update this with your actual domain
WWW_DOMAIN="www.yourdomain.com"  # Update this with your actual domain
EMAIL="admin@yourdomain.com"  # Update this with your email

echo "🔒 Setting up SSL Certificate for Fashion Insight App..."

# Check if domain is provided
if [ "$DOMAIN" = "yourdomain.com" ]; then
    echo "⚠️  Please update the DOMAIN variable in this script with your actual domain"
    echo "Edit the script and replace 'yourdomain.com' with your domain"
    exit 1
fi

# Check if Certbot is installed
if ! command -v certbot &> /dev/null; then
    echo "📦 Installing Certbot..."
    sudo apt update
    sudo apt install -y snapd
    sudo snap install core; sudo snap refresh core
    sudo snap install --classic certbot
    sudo ln -sf /snap/bin/certbot /usr/bin/certbot
fi

# Check if domain is pointing to this server
echo "🔍 Checking if domain is pointing to this server..."
PUBLIC_IP=$(curl -s http://checkip.amazonaws.com/)
DOMAIN_IP=$(nslookup $DOMAIN | grep -A 1 "Name:" | grep "Address:" | awk '{print $2}' | tail -1)

if [ "$PUBLIC_IP" != "$DOMAIN_IP" ]; then
    echo "⚠️  WARNING: Domain $DOMAIN is not pointing to this server"
    echo "Current server IP: $PUBLIC_IP"
    echo "Domain points to: $DOMAIN_IP"
    echo ""
    echo "Please update your domain's DNS records to point to $PUBLIC_IP"
    echo "Then run this script again."
    echo ""
    read -p "Do you want to continue anyway? (y/N): " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

# Test Nginx configuration
echo "🔍 Testing Nginx configuration..."
sudo nginx -t

# Obtain SSL certificate
echo "🔒 Obtaining SSL certificate from Let's Encrypt..."
sudo certbot --nginx \
    -d $DOMAIN \
    -d $WWW_DOMAIN \
    --email $EMAIL \
    --agree-tos \
    --non-interactive \
    --redirect

# Verify certificate installation
echo "✅ Verifying SSL certificate installation..."
if sudo certbot certificates | grep -q $DOMAIN; then
    echo "✅ SSL certificate installed successfully!"
else
    echo "❌ SSL certificate installation failed"
    exit 1
fi

# Set up automatic renewal
echo "🔄 Setting up automatic SSL certificate renewal..."
sudo crontab -l > /tmp/crontab_backup 2>/dev/null || true
(sudo crontab -l 2>/dev/null; echo "0 12 * * * /usr/bin/certbot renew --quiet") | sudo crontab -

# Create renewal test
echo "🧪 Testing SSL certificate renewal..."
sudo certbot renew --dry-run

# Update Nginx configuration with enhanced security
echo "🔧 Updating Nginx configuration with enhanced security..."
sudo tee /etc/nginx/sites-available/fashion-insight > /dev/null <<EOF
# HTTP redirect to HTTPS
server {
    listen 80;
    server_name $DOMAIN $WWW_DOMAIN;
    return 301 https://\$server_name\$request_uri;
}

# HTTPS server
server {
    listen 443 ssl http2;
    server_name $DOMAIN $WWW_DOMAIN;
    root /var/www/fashion-insight/public;
    index index.php index.html index.htm;

    # SSL Configuration
    ssl_certificate /etc/letsencrypt/live/$DOMAIN/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$DOMAIN/privkey.pem;
    ssl_trusted_certificate /etc/letsencrypt/live/$DOMAIN/chain.pem;

    # SSL Settings
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512:ECDHE-RSA-AES256-GCM-SHA384:DHE-RSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;
    ssl_stapling on;
    ssl_stapling_verify on;

    # Security Headers
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://api.anthropic.com;" always;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types
        application/atom+xml
        application/javascript
        application/json
        application/ld+json
        application/manifest+json
        application/rss+xml
        application/vnd.geo+json
        application/vnd.ms-fontobject
        application/x-font-ttf
        application/x-web-app-manifest+json
        application/xhtml+xml
        application/xml
        font/opentype
        image/bmp
        image/svg+xml
        image/x-icon
        text/cache-manifest
        text/css
        text/plain
        text/vcard
        text/vnd.rim.location.xloc
        text/vtt
        text/x-component
        text/x-cross-domain-policy;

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
        fastcgi_hide_header X-Powered-By;
    }

    # Security: Block access to sensitive files
    location ~ /\.(?!well-known).* {
        deny all;
    }

    location ~ /\.env {
        deny all;
    }

    location ~ /\.git {
        deny all;
    }

    location ~ /composer\.(json|lock) {
        deny all;
    }

    location ~ /package\.(json|lock) {
        deny all;
    }

    # Handle static files with caching
    location ~* \.(jpg|jpeg|png|gif|ico|css|js|pdf|zip|woff|woff2|ttf|eot|svg)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        add_header Vary "Accept-Encoding";
    }

    # Increase client body size for image uploads
    client_max_body_size 50M;

    # Rate limiting for login attempts
    location ~ ^/(login|register|password) {
        limit_req zone=login burst=5 nodelay;
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    # API rate limiting
    location ~ ^/api/ {
        limit_req zone=api burst=20 nodelay;
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    # Deny access to hidden files except .well-known
    location ~ /\.(?!well-known) {
        deny all;
    }

    # Robots.txt
    location = /robots.txt {
        access_log off;
        log_not_found off;
    }

    # Favicon
    location = /favicon.ico {
        access_log off;
        log_not_found off;
    }
}
EOF

# Add rate limiting to Nginx main configuration
echo "🛡️ Adding rate limiting configuration..."
sudo tee /etc/nginx/conf.d/rate-limiting.conf > /dev/null <<EOF
# Rate limiting zones
limit_req_zone \$binary_remote_addr zone=login:10m rate=5r/m;
limit_req_zone \$binary_remote_addr zone=api:10m rate=30r/m;
limit_req_zone \$binary_remote_addr zone=general:10m rate=100r/m;

# General rate limiting
limit_req zone=general burst=50 nodelay;
EOF

# Test and reload Nginx
echo "🔄 Testing and reloading Nginx..."
sudo nginx -t
sudo systemctl reload nginx

# Set up SSL monitoring
echo "📊 Setting up SSL monitoring..."
sudo tee /usr/local/bin/ssl-check.sh > /dev/null <<EOF
#!/bin/bash
# SSL Certificate monitoring script

DOMAIN="$DOMAIN"
DAYS_BEFORE_EXPIRY=30

# Check certificate expiry
EXPIRY_DATE=\$(echo | openssl s_client -servername \$DOMAIN -connect \$DOMAIN:443 2>/dev/null | openssl x509 -noout -dates | grep notAfter | cut -d= -f2)
EXPIRY_TIMESTAMP=\$(date -d "\$EXPIRY_DATE" +%s)
CURRENT_TIMESTAMP=\$(date +%s)
DAYS_UNTIL_EXPIRY=\$(( (\$EXPIRY_TIMESTAMP - \$CURRENT_TIMESTAMP) / 86400 ))

if [ \$DAYS_UNTIL_EXPIRY -le \$DAYS_BEFORE_EXPIRY ]; then
    echo "WARNING: SSL certificate for \$DOMAIN expires in \$DAYS_UNTIL_EXPIRY days"
    echo "Certificate expires on: \$EXPIRY_DATE"
    # You can add email notification here
fi
EOF

sudo chmod +x /usr/local/bin/ssl-check.sh

# Add SSL monitoring to cron
(sudo crontab -l 2>/dev/null; echo "0 9 * * * /usr/local/bin/ssl-check.sh") | sudo crontab -

# Create SSL status check
echo "📊 Creating SSL status check..."
sudo tee /var/www/fashion-insight/public/ssl-status.php > /dev/null <<EOF
<?php
// SSL Status Check
\$domain = '$DOMAIN';
\$context = stream_context_create([
    'ssl' => [
        'capture_peer_cert' => true,
        'verify_peer' => true,
    ],
]);

\$socket = @stream_socket_client("ssl://\$domain:443", \$errno, \$errstr, 30, STREAM_CLIENT_CONNECT, \$context);

if (\$socket) {
    \$cert = stream_context_get_params(\$socket)['options']['ssl']['peer_certificate'];
    \$info = openssl_x509_parse(\$cert);
    
    \$validFrom = date('Y-m-d H:i:s', \$info['validFrom_time_t']);
    \$validTo = date('Y-m-d H:i:s', \$info['validTo_time_t']);
    \$daysUntilExpiry = floor((\$info['validTo_time_t'] - time()) / 86400);
    
    echo json_encode([
        'status' => 'valid',
        'domain' => \$domain,
        'issuer' => \$info['issuer']['CN'],
        'valid_from' => \$validFrom,
        'valid_to' => \$validTo,
        'days_until_expiry' => \$daysUntilExpiry,
        'signature_algorithm' => \$info['signatureTypeSN']
    ], JSON_PRETTY_PRINT);
} else {
    echo json_encode([
        'status' => 'error',
        'message' => 'Unable to connect to SSL endpoint'
    ], JSON_PRETTY_PRINT);
}
?>
EOF

# Test SSL certificate
echo "🧪 Testing SSL certificate..."
SSL_CHECK=$(curl -s -o /dev/null -w "%{http_code}" https://$DOMAIN)
if [ "$SSL_CHECK" = "200" ]; then
    echo "✅ SSL certificate is working correctly!"
else
    echo "❌ SSL certificate test failed (HTTP code: $SSL_CHECK)"
fi

# Display SSL information
echo "📋 SSL Certificate Information:"
echo "Domain: $DOMAIN"
echo "Certificate Authority: Let's Encrypt"
echo "Auto-renewal: Enabled (daily check at 12:00 PM)"
echo "Monitoring: Enabled (daily check at 9:00 AM)"
echo ""
echo "SSL Grade Test: https://www.ssllabs.com/ssltest/analyze.html?d=$DOMAIN"
echo "SSL Status API: https://$DOMAIN/ssl-status.php"
echo ""
echo "🔒 SSL setup completed successfully!"
echo ""
echo "Next steps:"
echo "1. Visit https://$DOMAIN to verify SSL is working"
echo "2. Test auto-renewal: sudo certbot renew --dry-run"
echo "3. Monitor certificate expiry with: /usr/local/bin/ssl-check.sh"