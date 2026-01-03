#!/bin/bash

# Script to test the new wardrobe suggestions feature

echo "🎯 Testing Wardrobe Suggestions Feature"
echo "======================================="

# Navigate to frontend directory
cd frontend

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    echo "❌ Error: Not in the frontend directory"
    echo "Please run this script from the project root directory"
    exit 1
fi

echo "📦 Installing any new dependencies..."
npm install

echo ""
echo "🚀 Starting development server..."
echo ""
echo "✨ NEW WARDROBE SUGGESTIONS FEATURE:"
echo "   ✅ Shows matching items from your wardrobe after outfit analysis"
echo "   ✅ Displays AI-generated outfit suggestions"
echo "   ✅ Provides confidence scores for suggestions"
echo "   ✅ Links to view full wardrobe and item details"
echo ""
echo "🧪 TO TEST:"
echo "   1. Analyze an outfit using the camera"
echo "   2. View the outfit insights screen"  
echo "   3. Scroll down to see the new 'Wardrobe Suggestions' section"
echo "   4. Tap items to navigate to wardrobe details"
echo "   5. Tap 'View All' to go to your full wardrobe"
echo ""
echo "📱 Scan the QR code with Expo Go to test!"
echo ""

# Start the development server
npx expo start