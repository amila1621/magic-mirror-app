#!/bin/bash

# GitHub Repository Cleanup Script
# This script removes unnecessary files to prepare for production deployment

set -e

echo "🧹 Starting repository cleanup..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to safely remove files
remove_file() {
    if [ -f "$1" ]; then
        echo -e "${YELLOW}Removing: $1${NC}"
        rm "$1"
    else
        echo -e "${BLUE}Not found: $1${NC}"
    fi
}

# Function to safely remove directories
remove_dir() {
    if [ -d "$1" ]; then
        echo -e "${YELLOW}Removing directory: $1${NC}"
        rm -rf "$1"
    else
        echo -e "${BLUE}Directory not found: $1${NC}"
    fi
}

echo -e "${BLUE}📋 Step 1: Removing unnecessary .md files from root${NC}"
remove_file "AI_CHAT_TESTING.md"
remove_file "AWS_SERVER_SETUP.md"
remove_file "DEPLOYMENT.md"
remove_file "DEPLOYMENT_README.md"
remove_file "FINAL_VALIDATION.md"
remove_file "GOOGLE_AUTH_STATUS.md"
remove_file "NETWORK_TROUBLESHOOTING.md"
remove_file "SECURITY_FIXES_REPORT.md"

echo -e "${BLUE}📋 Step 2: Removing test and temporary files from root${NC}"
remove_file "api-test.js"
remove_file "test-fit-data.js"
remove_file "test-runner.js"
remove_file "composer.json"
remove_file "composer.lock"

echo -e "${BLUE}📋 Step 3: Cleaning frontend documentation and test files${NC}"
remove_file "frontend/CHAT_FIXES_SUMMARY.md"
remove_file "frontend/GOOGLE_AUTH_SETUP.md"
remove_file "frontend/MinimalApp.js"
remove_file "frontend/package.json.backup"
remove_file "frontend/jest-setup-simple.js"
remove_dir "frontend/docs"

echo -e "${BLUE}📋 Step 4: Cleaning backend test and temporary files${NC}"
remove_file "backend/app/Http/Controllers/API/AuthController.php.backup"
remove_file "backend/public/chat-test.html"
remove_file "backend/public/test.html"

echo -e "${BLUE}📋 Step 5: Cleaning storage directories${NC}"
# Remove test images
remove_dir "backend/storage/app/public/outfits"
# Recreate empty outfits directory
mkdir -p "backend/storage/app/public/outfits"
echo "# This directory stores uploaded outfit images" > "backend/storage/app/public/outfits/.gitkeep"

# Clean cache and sessions
remove_dir "backend/storage/framework/cache/data"
remove_dir "backend/storage/framework/sessions"
remove_dir "backend/storage/framework/views"

# Recreate empty directories
mkdir -p "backend/storage/framework/cache/data"
mkdir -p "backend/storage/framework/sessions"
mkdir -p "backend/storage/framework/views"

# Add gitkeep files
echo "# Keep this directory" > "backend/storage/framework/cache/data/.gitkeep"
echo "# Keep this directory" > "backend/storage/framework/sessions/.gitkeep"
echo "# Keep this directory" > "backend/storage/framework/views/.gitkeep"

# Remove logs but keep directory
remove_file "backend/storage/logs/laravel.log"
echo "# Keep this directory" > "backend/storage/logs/.gitkeep"

echo -e "${BLUE}📋 Step 6: Cleaning build directories${NC}"
remove_dir "frontend/android/app/build"
remove_dir "frontend/android/build"
remove_dir "frontend/node_modules"
remove_dir "backend/vendor"
remove_dir "node_modules"
remove_dir "vendor"

echo -e "${BLUE}📋 Step 7: Removing IDE and system files${NC}"
remove_file ".DS_Store"
remove_file "frontend/.DS_Store"
remove_file "backend/.DS_Store"
find . -name ".DS_Store" -type f -delete 2>/dev/null || true

echo -e "${BLUE}📋 Step 8: Cleaning example and test screens${NC}"
remove_dir "frontend/src/screens/examples"
remove_dir "frontend/src/screens/test"
remove_file "frontend/src/screens/ConnectionTestScreen.js"
remove_file "frontend/src/screens/ZustandTestScreen.js"

echo -e "${BLUE}📋 Step 9: Removing duplicate insight files${NC}"
remove_file "frontend/src/screens/insights/InsightsScreen.js.new"

echo -e "${BLUE}📋 Step 10: Cleaning test files${NC}"
remove_dir "frontend/src/utils/tests"
remove_file "frontend/test-data-transformer.js"

echo -e "${GREEN}✅ Repository cleanup completed!${NC}"
echo -e "${GREEN}Files removed successfully. Repository is now production-ready.${NC}"
echo ""
echo -e "${YELLOW}📋 Next steps:${NC}"
echo -e "1. Review the changes: git status"
echo -e "2. Add changes to git: git add ."
echo -e "3. Commit changes: git commit -m 'Clean repository for production deployment'"
echo -e "4. Push to GitHub: git push origin main"
echo ""
echo -e "${BLUE}🚀 After cleanup, your repository will be ready for deployment!${NC}"