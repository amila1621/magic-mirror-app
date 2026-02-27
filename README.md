# Fashion Insight App

A React Native mobile application with Python FastAPI backend that provides AI-powered fashion analysis and outfit recommendations.

## 🚀 Features

- **AI Fashion Analysis**: Powered by Claude AI for intelligent outfit recommendations
- **Image Upload & Analysis**: Upload photos and get instant fashion insights
- **User Authentication**: Secure registration and login system
- **Outfit Management**: Save and manage your favorite outfits
- **Style Preferences**: Personalized recommendations based on your style
- **Real-time Chat**: AI-powered fashion advice and conversations

## 🛠️ Tech Stack

### Frontend (React Native)
- **React Native** with Expo
- **React Navigation** for routing
- **Zustand** for state management
- **Axios** for API calls
- **React Native Elements** for UI components

### Backend (Python FastAPI)
- **Python 3.9+** with FastAPI
- **MongoDB** database
- **JWT** for API authentication
- **Claude AI** integration for fashion analysis
- **AWS** for deployment

## 📱 Project Structure

- `frontend/` - React Native application built with Expo
- `backend-python/` - Python FastAPI backend

## Prerequisites

- Node.js 16+ and npm/yarn
- Python 3.9+ (for backend development)

## Setup Instructions

### Frontend Setup (React Native)

1. Navigate to the frontend directory:
   ```
   cd frontend
   ```

2. Install JavaScript dependencies:
   ```
   npm install
   ```

3. Configure the API URL:
   - Check `.env` file or `src/api/apiClient.js` to verify the API_BASE_URL points to your backend
   - Production: `https://api.magicmirror.live/api/v1`
   - Local: `http://localhost:8000/api/v1`

4. Start the Expo development server:
   ```
   npx expo start
   ```

5. Run on your preferred platform:
   - Press `i` for iOS
   - Press `a` for Android
   - Press `w` for web

## API Documentation

The backend API provides the following endpoints:

### Authentication Endpoints

- `POST /api/v1/auth/register` - Register a new user
- `POST /api/v1/auth/login` - Login with credentials
- `POST /api/v1/auth/logout` - Logout (requires auth)

### Outfit Analysis Endpoints

- `POST /api/v1/outfits/analyze` - Analyze an outfit from image
- `GET /api/v1/outfits` - List all outfit analyses
- `GET /api/v1/outfits/{id}` - Get specific outfit analysis
- `PUT /api/v1/outfits/{id}` - Update outfit details
- `DELETE /api/v1/outfits/{id}` - Delete an outfit

### User Endpoints

- `GET /api/v1/user/profile` - Get user profile
- `PUT /api/v1/user/profile` - Update profile
- `GET /api/v1/user/style-preferences` - Get style preferences
- `PUT /api/v1/user/style-preferences` - Update style preferences

### Subscription Endpoints

- `GET /api/v1/user/subscription` - Get subscription status
- `POST /api/v1/user/subscription` - Subscribe to premium plan
- `DELETE /api/v1/user/subscription` - Cancel subscription

## Troubleshooting

### API Connection Issues

If frontend can't connect to backend:

1. Check that backend server is running at the expected URL
2. Verify API URL in frontend configuration (`src/api/apiClient.js`)
3. Check for any network restrictions or firewall settings

### Network Issues on Emulator

For Android emulators, use `http://10.0.2.2:8000/api/v1` instead of `localhost`

## UI Components

### Icon System

The app uses the MaterialIcons set from `react-native-vector-icons` package for a consistent UI experience.

#### Icon Usage

Icons are implemented through a centralized utility file:
```javascript
// Import in components
import { HomeIcon, CameraIcon, AddIcon } from '../utils/MaterialIcons';

// Use in JSX
<HomeIcon size={24} color={COLORS.primary} />
```

#### Available Icons

Common icons available in the app include:

- Navigation: `HomeIcon`, `CameraIcon`, `InsightsIcon`, `ProfileIcon`
- Actions: `AddIcon`, `BackIcon`, `CheckIcon`, `ArrowRightIcon`
- Media: `LookbookIcon`, `ShareIcon`, `HeartIcon`
- Form: `EyeIcon`, `EyeSlashIcon`
- Others: `LogoutIcon`, `SettingsIcon`, `ColorLensIcon`

To add new icons, extend the `src/utils/MaterialIcons.js` file.

## Navigation Structure

The app uses React Navigation for managing screens and navigation flows. Below is the architecture of the navigation system:

### Navigation Constants

All screen names are centralized in `src/constants/routes.js` as the `SCREENS` object:

```javascript
export const SCREENS = {
    // Auth screens
    LOGIN: 'Login',
    REGISTER: 'Register',
    FORGOT_PASSWORD: 'ForgotPassword',

    // Main navigation flow screens
    MAIN_STACK: 'MainStack',
    HOME: 'Home',
    CAMERA: 'Camera',
    INSIGHTS: 'Insights',
    PROFILE: 'Profile',

    // Camera flow screens
    PHOTO_PREVIEW: 'PhotoPreview',

    // Profile screens
    SETTINGS: 'Settings',
    EDIT_PROFILE: 'EditProfile',
    SUBSCRIPTION: 'Subscription',

    // Insight screens
    INSIGHT_DETAILS: 'InsightDetails',
    TREND_REPORTS: 'TrendReports',

    // Saved outfits and history
    LOOKBOOK: 'Lookbook',
    HISTORY: 'History',

    // Outfit and style screens
    OUTFIT_DETAILS: 'OutfitDetails',
    STYLE_INSPIRATION: 'StyleInspiration',
    COLOR_TRENDS: 'ColorTrends',

    // Test screens
    CONNECTION_TEST: 'ConnectionTest',
    API_TEST: 'ApiTest',
    AUTH_TEST: 'AuthTest',
};
```

### Navigator Structure

The app uses a combination of Stack and Tab navigators:

1. **Root Stack Navigator**: The top-level navigator in `App.js` handling authentication state and main app flow
   - Conditionally renders auth screens or main app based on `isLoggedIn` state
   - Provides direct access to various standalone screens

2. **Bottom Tab Navigator**: (`MainTabNavigator`)
   - Accessible as a screen named "Main" in the Root Stack
   - Contains the primary app sections:
     - Home
     - Camera
     - Insights
     - Profile

3. **Camera Stack Navigator**: A nested navigator inside the Tab navigator
   - CameraCapture Screen
   - PhotoPreview Screen

### Navigation Patterns

#### How to Navigate Between Screens

1. **Within the same navigator:**
```javascript
navigation.navigate(SCREENS.SCREEN_NAME);
```

2. **To a screen in the Root Stack:**
```javascript
navigation.navigate(SCREENS.SCREEN_NAME);
```

3. **Navigation with parameters:**
```javascript
navigation.navigate(SCREENS.SCREEN_NAME, { paramName: value });
```

4. **Reset navigation stack (e.g., for logout):**
```javascript
navigation.reset({
  index: 0,
  routes: [{ name: SCREENS.LOGIN }],
});
```

#### Important Navigation Notes

- Always use the constants from `SCREENS` object rather than hardcoded strings
- For screens directly in the Root Stack, navigate directly using the screen name
- DO NOT use nested navigation pattern like `navigation.navigate('MainStack', { screen: 'History' })` as this structure doesn't exist in the app's navigation setup

### Navigation File Structure

- `App.js`: Contains the Root Stack Navigator and Tab Navigator setup
- `src/constants/routes.js`: Contains screen name constants
- Screen components are organized in folders under `src/screens/`

## Additional Resources

- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [React Native Documentation](https://reactnative.dev/docs/getting-started)
- [Expo Documentation](https://docs.expo.dev/)
