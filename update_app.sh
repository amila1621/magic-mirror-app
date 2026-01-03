#!/bin/bash

# Script to update and rebuild the React Native app with wardrobe image support

echo "🚀 Updating Fashion Insight App with wardrobe images..."

# Navigate to frontend directory
cd frontend

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    echo "❌ Error: Not in the frontend directory"
    echo "Please run this script from the project root directory"
    exit 1
fi

echo "📦 Installing dependencies..."
npm install

echo "🔄 Starting development server..."
echo "📱 Scan the QR code with Expo Go to see the updated wardrobe with images!"
echo ""
echo "🎉 New Features Added:"
echo "   ✅ Wardrobe items now show outfit images"
echo "   ✅ Images are properly sized for grid and list views"
echo "   ✅ 'From outfit' label shows image source"
echo ""

# Start the development server
npx expo start