#!/bin/bash

# Fashion Insight App - iOS Build Script for TestFlight
# This script builds an IPA file using local Xcode for TestFlight submission
# Requires: Xcode, Apple Developer Account, Valid Signing Certificate, Provisioning Profile

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="Magic Mirror"
BUNDLE_ID="com.fashioninsight.app"
SCHEME="MagicMirror"
WORKSPACE="frontend/ios/MagicMirror.xcworkspace"
PROJECT="frontend/ios/MagicMirror.xcodeproj"
BUILD_DIR="build"
ARCHIVE_PATH="$BUILD_DIR/MagicMirror.xcarchive"
IPA_DIR="$BUILD_DIR/ipa"
EXPORT_PLIST="frontend/ios/ExportOptions.plist"

# Get script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
cd "$SCRIPT_DIR"

echo -e "${BLUE}🍎 iOS Build Script for TestFlight${NC}"
echo -e "${BLUE}App: $APP_NAME${NC}"
echo -e "${BLUE}Bundle ID: $BUNDLE_ID${NC}"
echo -e "${BLUE}Scheme: $SCHEME${NC}"
echo ""

# Function to print step headers
print_step() {
    echo -e "\n${BLUE}📋 $1${NC}"
}

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Step 1: Prerequisites Check
print_step "Step 1: Checking Prerequisites"

if ! command_exists xcodebuild; then
    echo -e "${RED}❌ Xcode command line tools not found. Please install Xcode.${NC}"
    exit 1
fi

if ! command_exists node; then
    echo -e "${RED}❌ Node.js not found. Please install Node.js.${NC}"
    exit 1
fi

if ! command_exists npx; then
    echo -e "${RED}❌ NPX not found. Please install Node.js.${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Prerequisites check passed${NC}"

# Step 2: Check Xcode Version
print_step "Step 2: Checking Xcode Version"
XCODE_VERSION=$(xcodebuild -version | head -n1)
echo -e "${GREEN}✅ $XCODE_VERSION${NC}"

# Step 3: Clean Previous Builds
print_step "Step 3: Cleaning Previous Builds"
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR"
mkdir -p "$IPA_DIR"
echo -e "${GREEN}✅ Build directory cleaned${NC}"

# Step 4: Install Dependencies
print_step "Step 4: Installing Dependencies"
cd frontend
echo "Installing npm dependencies..."
npm install

echo "Checking CocoaPods installation..."
if ! command_exists pod; then
    echo -e "${YELLOW}⚠️  CocoaPods not found. Installing via gem...${NC}"
    sudo gem install cocoapods -v 1.11.3 --user-install
fi

# Step 5: Update Pods
print_step "Step 5: Installing CocoaPods Dependencies"
cd ios
echo "Installing CocoaPods dependencies..."

# Try different Ruby versions for CocoaPods
if pod --version >/dev/null 2>&1; then
    pod install --repo-update
elif /usr/bin/pod --version >/dev/null 2>&1; then
    /usr/bin/pod install --repo-update
else
    echo -e "${YELLOW}⚠️  Using system Ruby for CocoaPods...${NC}"
    sudo gem install cocoapods -v 1.11.3
    pod install --repo-update
fi

cd ../..

# Step 6: Create Export Options Plist
print_step "Step 6: Creating Export Options"
if [ ! -f "$EXPORT_PLIST" ]; then
    cat > "$EXPORT_PLIST" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>method</key>
    <string>app-store</string>
    <key>signingStyle</key>
    <string>automatic</string>
    <key>destination</key>
    <string>export</string>
    <key>uploadBitcode</key>
    <false/>
    <key>uploadSymbols</key>
    <true/>
    <key>compileBitcode</key>
    <false/>
    <key>thinning</key>
    <string>&lt;none&gt;</string>
</dict>
</plist>
EOF
fi

echo -e "${YELLOW}⚠️  Please update $EXPORT_PLIST with your Team ID and Provisioning Profile${NC}"

# Step 7: Check for Workspace vs Project
print_step "Step 7: Determining Build Configuration"
if [ -d "$WORKSPACE" ]; then
    BUILD_TYPE="workspace"
    BUILD_TARGET="-workspace $WORKSPACE"
    echo -e "${GREEN}✅ Using workspace: $WORKSPACE${NC}"
elif [ -f "$PROJECT" ]; then
    BUILD_TYPE="project"
    BUILD_TARGET="-project $PROJECT"
    echo -e "${GREEN}✅ Using project: $PROJECT${NC}"
else
    echo -e "${RED}❌ Neither workspace nor project found!${NC}"
    echo -e "${YELLOW}💡 Run 'cd frontend && npx expo prebuild --platform ios' first${NC}"
    exit 1
fi

# Step 8: List Available Schemes
print_step "Step 8: Available Schemes"
echo "Available schemes:"
if [ "$BUILD_TYPE" = "workspace" ]; then
    xcodebuild -workspace "$WORKSPACE" -list
else
    xcodebuild -project "$PROJECT" -list
fi

# Step 9: Clean Build
print_step "Step 9: Cleaning Xcode Build"
xcodebuild clean $BUILD_TARGET -scheme "$SCHEME" -configuration Release

# Step 10: Archive
print_step "Step 10: Creating Archive"
echo "This may take several minutes..."
xcodebuild archive \
    $BUILD_TARGET \
    -scheme "$SCHEME" \
    -configuration Release \
    -archivePath "$ARCHIVE_PATH" \
    -allowProvisioningUpdates \
    CODE_SIGNING_ALLOWED=YES \
    | xcpretty || xcodebuild archive \
    $BUILD_TARGET \
    -scheme "$SCHEME" \
    -configuration Release \
    -archivePath "$ARCHIVE_PATH" \
    -allowProvisioningUpdates \
    CODE_SIGNING_ALLOWED=YES

if [ ! -d "$ARCHIVE_PATH" ]; then
    echo -e "${RED}❌ Archive creation failed!${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Archive created successfully${NC}"

# Step 11: Export IPA
print_step "Step 11: Exporting IPA"
echo "Exporting IPA for App Store distribution..."
xcodebuild -exportArchive \
    -archivePath "$ARCHIVE_PATH" \
    -exportOptionsPlist "$EXPORT_PLIST" \
    -exportPath "$IPA_DIR" \
    -allowProvisioningUpdates

if [ ! -f "$IPA_DIR/$APP_NAME.ipa" ] && [ ! -f "$IPA_DIR/MagicMirror.ipa" ]; then
    echo -e "${YELLOW}⚠️  IPA not found with expected name. Looking for any .ipa files...${NC}"
    IPA_FILE=$(find "$IPA_DIR" -name "*.ipa" | head -1)
    if [ -n "$IPA_FILE" ]; then
        echo -e "${GREEN}✅ Found IPA: $IPA_FILE${NC}"
    else
        echo -e "${RED}❌ No IPA file found in export directory!${NC}"
        echo "Contents of export directory:"
        ls -la "$IPA_DIR"
        exit 1
    fi
else
    IPA_FILE="$IPA_DIR/MagicMirror.ipa"
    if [ ! -f "$IPA_FILE" ]; then
        IPA_FILE="$IPA_DIR/$APP_NAME.ipa"
    fi
    echo -e "${GREEN}✅ IPA exported successfully: $IPA_FILE${NC}"
fi

# Step 12: Validate IPA (Optional)
print_step "Step 12: IPA Information"
IPA_SIZE=$(du -h "$IPA_FILE" | cut -f1)
echo "📱 IPA File: $IPA_FILE"
echo "📏 Size: $IPA_SIZE"
echo "📂 Location: $(pwd)/$IPA_FILE"

# Step 13: TestFlight Upload Instructions
print_step "Step 13: TestFlight Upload Instructions"
echo -e "${GREEN}🎉 Build completed successfully!${NC}"
echo ""
echo -e "${YELLOW}📤 To upload to TestFlight:${NC}"
echo ""
echo "Option 1 - Using Xcode:"
echo "1. Open Xcode"
echo "2. Go to Window > Organizer"
echo "3. Find your archive and click 'Distribute App'"
echo "4. Choose 'App Store Connect'"
echo "5. Follow the prompts to upload"
echo ""
echo "Option 2 - Using Application Loader:"
echo "1. Open Application Loader (part of Xcode)"
echo "2. Choose 'Deliver Your App'"
echo "3. Select your IPA file: $IPA_FILE"
echo ""
echo "Option 3 - Using Transporter App:"
echo "1. Download Transporter from the Mac App Store"
echo "2. Sign in with your Apple ID"
echo "3. Drag and drop your IPA file: $IPA_FILE"
echo ""
echo -e "${BLUE}📋 Important Notes:${NC}"
echo "• Ensure your Apple Developer account has valid certificates"
echo "• Update the ExportOptions.plist with your Team ID"
echo "• Make sure your provisioning profile is active"
echo "• The app version in Info.plist should be incremented for each upload"
echo ""
echo -e "${GREEN}✅ Build script completed!${NC}"