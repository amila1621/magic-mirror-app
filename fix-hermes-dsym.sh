#!/bin/bash

# Fix Hermes dSYM and rebuild for App Store
set -e

echo "🔧 Fixing Hermes dSYM issue and rebuilding..."

cd "$(dirname "$0")"

# Navigate to iOS directory
cd frontend/ios

echo "✅ Cleaning previous builds..."
rm -rf build/
rm -rf ~/Library/Developer/Xcode/DerivedData/MagicMirror-*

echo "✅ Cleaning Xcode build cache..."
xcodebuild clean -workspace MagicMirror.xcworkspace -scheme MagicMirror

echo "✅ Rebuilding with proper dSYM generation..."

# Build with dSYM generation enabled
xcodebuild \
  -workspace MagicMirror.xcworkspace \
  -scheme MagicMirror \
  -configuration Release \
  -destination generic/platform=iOS \
  -archivePath ~/Library/Developer/Xcode/Archives/2025-10-12/MagicMirror_Fixed_$(date +%H-%M-%S).xcarchive \
  archive \
  DEBUG_INFORMATION_FORMAT=dwarf-with-dsym \
  DWARF_DSYM_FOLDER_PATH="$(pwd)/build/dSYMs" \
  GENERATE_DSYM_FILE=YES

if [ $? -eq 0 ]; then
    echo "🎉 Archive created successfully with proper dSYM files!"
    echo "📍 Archive location: ~/Library/Developer/Xcode/Archives/2025-10-12/"
    echo ""
    echo "📱 Next steps:"
    echo "1. Open Xcode → Window → Organizer"
    echo "2. Select the new MagicMirror_Fixed archive"
    echo "3. Click 'Distribute App' → 'App Store Connect' → 'Upload'"
    echo ""
    echo "✅ The Hermes dSYM issue should now be resolved!"
else
    echo "❌ Build failed. Check the error messages above."
    exit 1
fi