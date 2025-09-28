#!/bin/bash

# Fix AWS Lightsail firewall for HTTPS
KEY_FILE="$HOME/Downloads/LightsailDefaultKey-eu-central-1 (6).pem"

echo "🔥 Fixing AWS Lightsail Firewall for HTTPS"
echo "==========================================="

echo "📋 Current firewall status on server:"
ssh -i "$KEY_FILE" ubuntu@3.79.233.95 "sudo ufw status verbose"

echo ""
echo "🔧 Opening HTTPS port 443..."
ssh -i "$KEY_FILE" ubuntu@3.79.233.95 "sudo ufw allow 443/tcp; sudo ufw status"

echo ""
echo "🧪 Testing HTTPS locally on server..."
ssh -i "$KEY_FILE" ubuntu@3.79.233.95 "curl -k -I https://magicmirror.live"

echo ""
echo "ℹ️  AWS Lightsail Console Instructions:"
echo "======================================"
echo "1. Go to: https://lightsail.aws.amazon.com/"
echo "2. Click on your instance: ip-172-26-3-232"
echo "3. Go to 'Networking' tab"
echo "4. Under 'Firewall', click 'Add rule'"
echo "5. Add: HTTPS, TCP, 443"
echo "6. Save the rule"
echo ""
echo "Current Lightsail IP: 3.79.233.95"
echo "Domain: magicmirror.live"