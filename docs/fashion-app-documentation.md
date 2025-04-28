# Fashion Insight App - Project Documentation

## Table of Contents
1. [Project Overview](#project-overview)
2. [Architecture](#architecture)
3. [User Flow](#user-flow)
4. [Technology Stack](#technology-stack)
5. [Development Setup](#development-setup)
6. [File Structure](#file-structure)
7. [API Contract](#api-contract)
8. [Subscription Model](#subscription-model)
9. [Deployment Guide](#deployment-guide)

## Project Overview

The Fashion Insight App is a mobile application that provides AI-powered fashion analysis and recommendations. Users can take photos of their outfits or clothing items, and the app will analyze various aspects including:

- Color coordination and harmony
- Style categorization
- Trend matching
- Personalized improvement suggestions

The app follows a freemium model:
- **Free Tier**: 1 outfit analysis per day, includes advertisements
- **Premium Tier**: Unlimited analyses, ad-free experience

## Architecture

The application uses a hybrid architecture:

- **Frontend**: React Native mobile app for iOS and Android
- **Backend**: Laravel API service for AI processing and data management
- **Database**: MySQL for data storage and retrieval

Communication flow:
1. User captures photo via React Native app
2. Image is optimized on-device
3. Photo is sent to Laravel backend API
4. Backend processes image through AI services
5. Results are returned to mobile app
6. React Native app displays insights

## User Flow

1. **Onboarding & Profile Setup**
   - User downloads app
   - Creates account
   - Completes basic style profile

2. **Clothing Analysis Flow**
   - User opens camera interface
   - Takes photo of outfit
   - Optional: Tags occasion
   - Photo processed by AI
   - Results displayed with insights

3. **Insights & Recommendations**
   - Color analysis
   - Style categorization
   - Feedback on outfit components
   - Improvement suggestions
   - Option to save to "lookbook"

4. **Additional Features**
   - History of previous analyses
   - Saved outfits
   - Trend updates
   - Optional shopping recommendations

## Technology Stack

### Frontend (React Native)
- **Core**: React Native with Expo
- **Navigation**: React Navigation
- **State Management**: Zustand with persistence
- **API Integration**: Axios
- **Camera**: Expo Camera
- **Storage**: AsyncStorage

### Backend (Laravel)
- **Framework**: Laravel 10+
- **Database**: MySQL
- **Authentication**: Laravel Sanctum
- **Image Processing**: Laravel Intervention Image
- **Queue System**: Laravel Queue with Redis
- **File Storage**: Laravel Storage with S3 integration
- **AI Services**: Vision AI integration via HTTP client
- **Subscription**: Laravel Cashier with Stripe

## Development Setup

### Prerequisites
- Node.js 16+
- npm or Yarn
- Git
- PHP 8.1+
- Composer
- MySQL 8.0+

### Initial Setup

```bash
# Create the main project directory
mkdir fashion-insight-app
cd fashion-insight-app

# Create frontend React Native project using Expo
npx create-expo-app frontend
cd frontend

# Set up basic folder structure for frontend
mkdir -p src/{api,components/{common,camera,insights,outfit},constants,hooks,navigation,screens/{auth,camera,insights,profile,subscription},services,store/zustand,utils}
touch src/App.js

# Return to main directory
cd ..

# Create Laravel backend project
composer create-project laravel/laravel backend
cd backend

# Install required Laravel packages
composer require laravel/sanctum
composer require intervention/image
composer require laravel/cashier
composer require league/flysystem-aws-s3-v3

# Return to main directory
cd ..

# Initialize git repository
git init
echo "node_modules\n.env\n.DS_Store\nvendor/\n.phpunit.result.cache" > .gitignore
```

## File Structure

### Frontend Structure (React Native)

```
fashion-insight-app/
├── frontend/
│   ├── .expo/
│   ├── assets/
│   │   ├── fonts/
│   │   ├── images/
│   │   └── icons/
│   ├── src/
│   │   ├── api/
│   │   │   ├── apiClient.js
│   │   │   ├── authApi.js
│   │   │   ├── outfitApi.js
│   │   │   └── userApi.js
│   │   ├── components/
│   │   │   ├── common/
│   │   │   ├── camera/
│   │   │   ├── insights/
│   │   │   └── outfit/
│   │   ├── constants/
│   │   ├── hooks/
│   │   ├── navigation/
│   │   ├── screens/
│   │   │   ├── auth/
│   │   │   ├── camera/
│   │   │   ├── insights/
│   │   │   ├── profile/
│   │   │   └── subscription/
│   │   ├── services/
│   │   ├── store/
│   │   │   ├── slices/
│   │   │   ├── hooks.js
│   │   │   └── store.js
│   │   ├── utils/
│   │   └── App.js
│   ├── package.json
│   └── ...
└── backend/
    ├── app/
    │   ├── Console/
    │   ├── Exceptions/
    │   ├── Http/
    │   │   ├── Controllers/
    │   │   │   ├── API/
    │   │   │   │   ├── AuthController.php
    │   │   │   │   ├── OutfitController.php
    │   │   │   │   ├── SubscriptionController.php
    │   │   │   │   └── UserController.php
    │   │   ├── Middleware/
    │   │   └── Requests/
    │   ├── Models/
    │   │   ├── Outfit.php
    │   │   ├── StylePreference.php
    │   │   ├── Tag.php
    │   │   ├── User.php
    │   │   └── Feedback.php
    │   ├── Providers/
    │   └── Services/
    │       ├── ImageProcessingService.php
    │       ├── AIAnalysisService.php
    │       └── RecommendationService.php
    ├── config/
    ├── database/
    │   ├── migrations/
    │   │   ├── create_users_table.php
    │   │   ├── create_outfits_table.php
    │   │   ├── create_style_preferences_table.php
    │   │   ├── create_tags_table.php
    │   │   ├── create_outfit_tag_table.php
    │   │   └── create_feedback_table.php
    │   └── seeders/
    ├── public/
    ├── resources/
    ├── routes/
    │   ├── api.php
    │   └── web.php
    ├── storage/
    └── tests/
```

## API Contract

### Authentication Endpoints

**POST /api/auth/register**
- Request: `{ email, password, name }`
- Response: `{ success, message, user, token }`

**POST /api/auth/login**
- Request: `{ email, password }`
- Response: `{ success, token, user }`

**POST /api/auth/logout**
- Request: Bearer Token in Authorization header
- Response: `{ success, message }`

### Outfit Analysis Endpoints

**POST /api/outfits/analyze**
- Request: FormData with `image` file and `occasion` field
- Response: 
```json
{
  "success": true,
  "data": {
    "id": 123,
    "insights": {
      "colors": {
        "primary": "navy",
        "secondary": ["white", "red"],
        "palette": "winter",
        "harmony": 0.85
      },
      "style": {
        "category": "business casual",
        "match": 0.92,
        "elements": ["blazer", "jeans", "boots"]
      },
      "suggestions": [
        {
          "type": "improvement",
          "text": "Consider a lighter belt to complement your shoes"
        }
      ],
      "trends": [
        {
          "name": "Oversized blazers",
          "match": 0.8,
          "seasonality": "current"
        }
      ]
    }
  }
}
```

**GET /api/outfits**
- Request: Query params for pagination
- Response: List of previous analyses

**GET /api/outfits/{id}**
- Request: Outfit ID in URL
- Response: Single outfit details with analysis

**PUT /api/outfits/{id}**
- Request: `{ is_favorite, tags }` 
- Response: Updated outfit details

**DELETE /api/outfits/{id}**
- Request: Outfit ID
- Response: `{ success, message }`

## Subscription Model

The app implements a two-tier subscription model:

### Free Tier
- 1 outfit analysis per day
- Basic color analysis
- Basic style recommendations
- Ad-supported

### Premium Tier ($4.99/month)
- Unlimited outfit analyses
- Advanced color harmony insights
- Personalized style recommendations
- Seasonal trend reports
- Ad-free experience

### Implementation Details

1. **User Model**:
   - Tracks user type (free/premium)
   - For free users, tracks daily usage
   - For premium users, tracks subscription details through Laravel Cashier

2. **Subscription Endpoints**:
   - `GET /api/user/subscription` - Get subscription status
   - `POST /api/user/subscription` - Subscribe user via Stripe
   - `DELETE /api/user/subscription` - Cancel subscription

3. **Usage Limiting**:
   - Backend middleware checks daily limits for free users
   - Frontend shows remaining analyses
   - Proper error handling when limit reached

4. **Payment Integration**:
   - Processed through Laravel Cashier with Stripe
   - Subscription status stored in MySQL database
   - Auto-renewal handled by Stripe

## Deployment Guide

### GitHub Setup

1. Create repository:
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/fashion-insight-app.git
git push -u origin main
```

2. Create development branch:
```bash
git checkout -b development
git push -u origin development
```

### Backend Deployment (Laravel on VPS/AWS)

1. Connect GitHub repository to deployment pipeline
2. Configure environment variables:
   - `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`
   - `APP_KEY`
   - `JWT_SECRET`
   - `STRIPE_KEY`, `STRIPE_SECRET`
   - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (for S3)
   - `AI_SERVICE_API_KEY`

3. Deploy:
   - Set up a robust Laravel deployment strategy using Forge, Envoyer, or GitHub Actions
   - Configure web server (Nginx/Apache)
   - Set up HTTPS with Let's Encrypt
   - Configure database with proper indexes and optimization

### Frontend Deployment (Expo/App Stores)

1. Configure app.json for Expo:
   - App name, version, icons
   - Set API endpoint to production backend

2. Build for app stores:
```bash
cd frontend
npx eas build --platform ios
npx eas build --platform android
```

3. Submit to app stores:
```bash
npx eas submit -p ios
npx eas submit -p android
```

### CI/CD with GitHub Actions

GitHub Actions workflows for:
- Automated testing (PHPUnit for backend, Jest for frontend)
- Linting (PHP_CodeSniffer, ESLint)
- Building
- Deployment to server (backend)
- Build preparation for mobile (frontend)
