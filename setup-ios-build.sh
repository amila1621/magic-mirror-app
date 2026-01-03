#!/bin/bash

# Fashion Insight App - Pre-Build Setup Script
# This script prepares the environment for iOS builds

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}🔧 Pre-Build Setup for iOS${NC}"
echo ""

# Function to print step headers
print_step() {
    echo -e "\n${BLUE}📋 $1${NC}"
}

# Get script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
cd "$SCRIPT_DIR"

# Step 1: Accept Xcode License
print_step "Step 1: Accepting Xcode License"
if sudo xcodebuild -license accept >/dev/null 2>&1; then
    echo -e "${GREEN}✅ Xcode license accepted${NC}"
else
    echo -e "${YELLOW}⚠️  Please accept Xcode license manually: sudo xcodebuild -license${NC}"
fi

# Step 2: Check Ruby Installation
print_step "Step 2: Checking Ruby Installation"
echo "System Ruby version:"
/usr/bin/ruby --version || echo "System Ruby not found"
echo ""
echo "Current Ruby version:"
ruby --version
echo "Current Ruby path:"
which ruby

# Step 3: Install CocoaPods with correct Ruby version
print_step "Step 3: Installing CocoaPods"

# Try to use system Ruby first
if /usr/bin/ruby -v >/dev/null 2>&1; then
    echo "Using system Ruby for CocoaPods installation..."
    sudo /usr/bin/gem install cocoapods -v 1.11.3
elif which rbenv >/dev/null 2>&1; then
    echo "Using rbenv to install Ruby and CocoaPods..."
    rbenv install 3.0.0 --skip-existing
    rbenv global 3.0.0
    gem install cocoapods
elif brew --version >/dev/null 2>&1; then
    echo "Installing Ruby via Homebrew..."
    brew install ruby
    echo 'export PATH="/opt/homebrew/opt/ruby/bin:$PATH"' >> ~/.zshrc
    source ~/.zshrc
    gem install cocoapods
else
    echo -e "${YELLOW}⚠️  Installing CocoaPods with current Ruby version...${NC}"
    sudo gem install cocoapods -v 1.11.3 --user-install
fi

# Step 4: Setup iOS project
print_step "Step 4: Setting up iOS Project"
cd frontend

# Clean and reinstall node modules
echo "Cleaning node modules..."
rm -rf node_modules
npm install

# Generate iOS project with Expo
echo "Generating iOS project..."
npx expo prebuild --platform ios --clean

# Step 5: Install CocoaPods dependencies
print_step "Step 5: Installing CocoaPods Dependencies"
cd ios

# Check which pod command works
if command -v pod >/dev/null 2>&1; then
    pod --version
    pod install --repo-update
elif /usr/bin/pod --version >/dev/null 2>&1; then
    /usr/bin/pod --version
    /usr/bin/pod install --repo-update
elif ~/.gem/ruby/*/bin/pod --version >/dev/null 2>&1; then
    ~/.gem/ruby/*/bin/pod --version
    ~/.gem/ruby/*/bin/pod install --repo-update
else
    echo -e "${RED}❌ CocoaPods installation failed. Please install manually:${NC}"
    echo "sudo gem install cocoapods"
    echo "Then run: cd frontend/ios && pod install"
    exit 1
fi

cd ../..

# Step 6: Check Apple Developer Setup
print_step "Step 6: Apple Developer Account Setup"
echo -e "${YELLOW}📋 Please ensure you have:${NC}"
echo "1. ✅ Apple Developer Account (paid membership)"
echo "2. ✅ Valid iOS Development/Distribution Certificate"
echo "3. ✅ App Store Distribution Provisioning Profile"
echo "4. ✅ Bundle ID registered: com.fashioninsight.app"
echo ""
echo -e "${BLUE}To check your certificates:${NC}"
echo "1. Open Keychain Access"
echo "2. Go to 'My Certificates'"
echo "3. Look for 'Apple Distribution' or 'iOS Distribution' certificates"
echo ""
echo -e "${BLUE}To check provisioning profiles:${NC}"
echo "1. Open Xcode"
echo "2. Go to Preferences > Accounts"
echo "3. Select your Apple ID"
echo "4. Click 'Download Manual Profiles'"

# Step 7: Update ExportOptions.plist
print_step "Step 7: Configuring Export Options"
echo -e "${YELLOW}⚠️  Please update frontend/ios/ExportOptions.plist with:${NC}"
echo "1. Your Team ID (find in Apple Developer account)"
echo "2. Your Provisioning Profile name"
echo ""
echo "Your Team ID can be found at:"
echo "https://developer.apple.com/account/#!/membership/"

# Step 8: Final checks
print_step "Step 8: Final Verification"
if [ -d "frontend/ios/MagicMirror.xcworkspace" ]; then
    echo -e "${GREEN}✅ Xcode workspace found${NC}"
elif [ -d "frontend/ios/MagicMirror.xcodeproj" ]; then
    echo -e "${GREEN}✅ Xcode project found${NC}"
else
    echo -e "${RED}❌ No Xcode project/workspace found!${NC}"
    exit 1
fi

if [ -f "frontend/ios/Podfile.lock" ]; then
    echo -e "${GREEN}✅ CocoaPods dependencies installed${NC}"
else
    echo -e "${YELLOW}⚠️  CocoaPods dependencies not installed${NC}"
fi

echo ""
echo -e "${GREEN}🎉 Pre-build setup completed!${NC}"
echo ""
echo -e "${BLUE}Next steps:${NC}"
echo "1. Update ExportOptions.plist with your Team ID and Provisioning Profile"
echo "2. Run: ./build-ios.sh"
echo "3. The script will create an IPA file for TestFlight submission"
echo ""
echo -e "${YELLOW}If you encounter signing issues:${NC}"
echo "1. Open frontend/ios/MagicMirror.xcworkspace in Xcode"
echo "2. Select the MagicMirror target"
echo "3. Go to 'Signing & Capabilities'"
echo "4. Ensure 'Automatically manage signing' is checked"
echo "5. Select your Team"