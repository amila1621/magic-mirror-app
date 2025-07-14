# Network Error Troubleshooting Guide

## Problem: "Error analyzing outfit: [AxiosError: Network Error]"

This error typically occurs when the React Native app cannot connect to the Laravel backend API. Here are the most common causes and solutions:

## Quick Fixes (Try in order)

### 1. Verify Backend is Running ✅
```bash
cd backend
php artisan serve --host=0.0.0.0 --port=8000
```
**Expected output:** `Server running on [http://0.0.0.0:8000]`

### 2. Test Backend Connectivity
```bash
# Test from your computer
curl http://localhost:8000/api/status

# Test with your IP (replace with your actual IP)
curl http://192.168.121.94:8000/api/status
```
**Expected output:** JSON response with status "online"

### 3. Check Frontend Environment Variables
File: `frontend/.env`
```env
API_BASE_URL=http://192.168.121.94:8000/api
```

**Important:** Replace `192.168.121.94` with your actual machine's IP address.

### 4. Find Your IP Address
```bash
# On macOS/Linux
ifconfig | grep "inet " | grep -v 127.0.0.1

# On Windows
ipconfig | findstr "IPv4"
```

### 5. Update API Client with Better Fallbacks
The API client has been updated with better error handling and multiple fallback URLs. If the primary URL fails, it will automatically try alternatives.

## Device-Specific Solutions

### For Android Emulator:
- Use `http://10.0.2.2:8000/api` (points to host machine)
- Ensure backend runs with `--host=0.0.0.0`

### For iOS Simulator:
- Use your machine's IP: `http://YOUR_IP:8000/api`
- Ensure WiFi and backend are on same network

### For Physical Device:
- Use your machine's IP: `http://YOUR_IP:8000/api`
- Ensure device and computer are on same WiFi network
- Check firewall settings

## Authentication Issues

If you get "Unauthenticated" errors:
1. Make sure you're logged in
2. Check if auth token is being sent
3. Verify token hasn't expired

## Testing with Network Diagnostic

Add this to your app for debugging:
```javascript
import NetworkDiagnostic from '../components/NetworkDiagnostic';

// Add this component to a screen to run network tests
<NetworkDiagnostic />
```

## Common Error Messages and Solutions

### "Network Error" or "Connection failed"
- Backend not running
- Wrong IP address in API_BASE_URL
- Firewall blocking connection

### "Unable to resolve host"
- DNS issue with domain name
- Use IP address instead
- Check internet connection

### "Timeout"
- Backend too slow to respond
- Network congestion
- Increase timeout in apiClient.js

### "CORS Error"
- Backend CORS configuration issue
- Frontend origin not allowed
- Check `backend/config/cors.php`

## Step-by-Step Debug Process

1. **Start Backend:**
   ```bash
   cd backend
   php artisan serve --host=0.0.0.0 --port=8000
   ```

2. **Get Your IP:**
   ```bash
   ifconfig | grep "inet " | grep -v 127.0.0.1
   ```

3. **Update Frontend .env:**
   ```env
   API_BASE_URL=http://YOUR_IP:8000/api
   ```

4. **Restart Frontend:**
   ```bash
   cd frontend
   npm start
   ```

5. **Test Connection:**
   - Use NetworkDiagnostic component
   - Or test manually with curl

## Final Notes

- Always restart the frontend app after changing .env files
- Ensure both backend and frontend are running
- Check that your device/emulator can reach your computer's IP
- Use the NetworkDiagnostic component for real-time testing

## Updated Files

The following files have been updated with better error handling:
- `frontend/src/api/apiClient.js` - Enhanced debugging and fallback URLs
- `frontend/src/components/NetworkDiagnostic.js` - New diagnostic tool

## Success Indicators

✅ Backend responds to `curl http://YOUR_IP:8000/api/status`
✅ Frontend shows successful connection in NetworkDiagnostic
✅ Authentication works (user profile loads)
✅ Outfit analysis completes without errors
