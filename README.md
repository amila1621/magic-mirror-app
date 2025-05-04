# Fashion Insight App

A mobile application that provides AI-powered fashion analysis and recommendations. This project consists of a React Native frontend and Laravel backend.

## Project Structure

- `frontend/` - React Native application built with Expo
- `backend/` - Laravel API backend

## Important Notes

### Authentication Temporarily Disabled

**Note:** Authentication has been temporarily disabled in the app for testing purposes. This allows you to access all app features without needing to log in. 

To re-enable authentication:
1. Open `frontend/App.js`
2. Find the line `const isLoggedIn = true; // Temporarily set to true to bypass login`
3. Replace it with `const isLoggedIn = useAuthStore(state => state.isLoggedIn);`

This note is added for developers who may be wondering why they don't see a login screen when first launching the app.

## Prerequisites

- Node.js 16+ and npm/yarn
- PHP 8.1+ and Composer
- MySQL 8.0+

## Setup Instructions

### Backend Setup (Laravel)

1. Navigate to the backend directory:
   ```
   cd backend
   ```

2. Install PHP dependencies:
   ```
   composer install
   ```

3. Copy and configure environment file:
   ```
   cp .env.example .env
   ```

4. Generate application key (if not done already):
   ```
   php artisan key:generate
   ```

5. Configure your database in the `.env` file:
   ```
   DB_CONNECTION=mysql
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_DATABASE=fashion_insight
   DB_USERNAME=your_db_username
   DB_PASSWORD=your_db_password
   ```

6. Run database migrations:
   ```
   php artisan migrate
   ```

7. Seed the database with initial data (optional):
   ```
   php artisan db:seed
   ```

8. Start the Laravel development server:
   ```
   php artisan serve
   ```

   This will start the backend at http://localhost:8000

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
   - Check `.env` file or `src/api/apiClient.js` to verify the API_BASE_URL points to your local backend
   - Default is `http://localhost:8000/api`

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

- `POST /api/auth/register` - Register a new user
- `POST /api/auth/login` - Login with credentials
- `POST /api/auth/logout` - Logout (requires auth)

### Outfit Analysis Endpoints

- `POST /api/outfits/analyze` - Analyze an outfit from image
- `GET /api/outfits` - List all outfit analyses
- `GET /api/outfits/{id}` - Get specific outfit analysis
- `PUT /api/outfits/{id}` - Update outfit details
- `DELETE /api/outfits/{id}` - Delete an outfit

### User Endpoints

- `GET /api/user/profile` - Get user profile
- `PUT /api/user/profile` - Update profile
- `GET /api/user/style-preferences` - Get style preferences
- `PUT /api/user/style-preferences` - Update style preferences

### Subscription Endpoints

- `GET /api/user/subscription` - Get subscription status
- `POST /api/user/subscription` - Subscribe to premium plan
- `DELETE /api/user/subscription` - Cancel subscription

## Troubleshooting

### Cross-Origin (CORS) Issues

If you encounter CORS issues, ensure:

1. Backend CORS configuration in `config/cors.php` includes your frontend domain
2. Sanctum stateful domains in `config/sanctum.php` include your frontend domain
3. Session domain in `.env` is set correctly

### API Connection Issues

If frontend can't connect to backend:

1. Check that backend server is running at the expected URL
2. Verify API URL in frontend configuration
3. Check for any network restrictions or firewall settings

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

## Additional Resources

- [Laravel Documentation](https://laravel.com/docs)
- [React Native Documentation](https://reactnative.dev/docs/getting-started)
- [Expo Documentation](https://docs.expo.dev/)