#!/bin/bash

echo "🔧 Fixing Network Issues - Fashion Insight App"
echo "=============================================="

# Check if we're in the right directory
if [ ! -f "frontend/.env" ]; then
    echo "❌ Please run this script from the fashion-insight-app root directory"
    exit 1
fi

echo "✅ Step 1: Checking ADB connection..."
adb devices | grep -q "device$"
if [ $? -eq 0 ]; then
    echo "✅ Phone connected via ADB"
else
    echo "❌ Phone not connected. Please connect via USB and enable debugging."
    exit 1
fi

echo "✅ Step 2: Setting up port forwarding..."
adb reverse tcp:8000 tcp:8000
echo "✅ Port forwarding active: localhost:8000 -> computer:8000"

echo "✅ Step 3: Checking backend status..."
curl -s http://localhost:8000/api/v1/health/ > /dev/null
if [ $? -eq 0 ]; then
    echo "✅ Python backend is running and accessible"
else
    echo "❌ Backend not accessible. Please check if backend is running."
    exit 1
fi

echo "✅ Step 4: Clearing React Native cache..."
cd frontend
if command -v npx &> /dev/null; then
    echo "Clearing Metro cache..."
    npx react-native start --reset-cache &
    METRO_PID=$!
    sleep 3
    kill $METRO_PID 2>/dev/null
fi

echo "✅ Step 5: Configuration summary..."
echo "   - Backend URL: http://localhost:8000/api/v1"
echo "   - ADB forwarding: Active"
echo "   - API Client: Updated to use localhost first"
echo "   - Cache: Cleared"

echo ""
echo "🎯 NEXT STEPS:"
echo "1. Restart your React Native app"
echo "2. The app should now connect to localhost:8000"
echo "3. Test taking an outfit photo"
echo ""
echo "✅ Network issue should be fixed!"

# Go back to root directory
cd ..