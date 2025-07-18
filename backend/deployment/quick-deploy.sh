#!/bin/bash

# Quick Deployment Script for Fashion Insight App
# This script updates an existing deployment without full reinstall

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
PROJECT_NAME="fashion-insight"
WEB_DIR="/var/www/$PROJECT_NAME"
BACKEND_DIR="$WEB_DIR/backend"

echo -e "${BLUE}🚀 Quick Deployment Update for Fashion Insight App${NC}"
echo -e "${BLUE}================================================${NC}"

# Function to print step headers
print_step() {
    echo -e "\n${BLUE}📋 $1${NC}"
    echo "----------------------------------------"
}

# Function to run commands as www-data
run_as_www_data() {
    sudo -u www-data "$@"
}

# Check if project exists
if [ ! -d "$WEB_DIR" ]; then
    echo -e "${RED}❌ Project directory not found. Please run deploy-complete.sh first.${NC}"
    exit 1
fi

# Step 1: Pull latest code
print_step "Step 1: Pulling latest code from repository"
cd $WEB_DIR
sudo -u www-data git pull origin main

# Navigate to backend directory
if [ -d "$BACKEND_DIR" ]; then
    cd $BACKEND_DIR
fi

# Step 2: Update PHP dependencies
print_step "Step 2: Updating PHP dependencies"
run_as_www_data composer install --no-dev --optimize-autoloader

# Step 3: Update Node.js dependencies and build assets
print_step "Step 3: Building frontend assets"
if [ -f "package.json" ]; then
    sudo npm install --production
    sudo npm run build
fi

# Step 4: Run database migrations
print_step "Step 4: Running database migrations"
run_as_www_data php artisan migrate --force

# Step 5: Clear and cache configuration
print_step "Step 5: Optimizing Laravel"
run_as_www_data php artisan config:clear
run_as_www_data php artisan route:clear
run_as_www_data php artisan view:clear
run_as_www_data php artisan cache:clear

run_as_www_data php artisan config:cache
run_as_www_data php artisan route:cache
run_as_www_data php artisan view:cache

# Step 6: Restart services
print_step "Step 6: Restarting services"
sudo systemctl restart nginx
sudo systemctl restart php8.2-fpm
sudo systemctl restart fashion-insight-worker

# Step 7: Test configuration
print_step "Step 7: Testing configuration"
sudo nginx -t

echo -e "\n${GREEN}🎉 Quick deployment completed successfully!${NC}"
echo -e "${GREEN}===========================================${NC}"
echo -e "${BLUE}📋 Services Status:${NC}"
echo -e "Nginx: $(systemctl is-active nginx)"
echo -e "PHP-FPM: $(systemctl is-active php8.2-fpm)"
echo -e "MySQL: $(systemctl is-active mysql)"
echo -e "Queue Worker: $(systemctl is-active fashion-insight-worker)"
echo -e ""
echo -e "${GREEN}✅ Your Fashion Insight App has been updated!${NC}"