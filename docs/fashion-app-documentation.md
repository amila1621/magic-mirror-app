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
- **Backend**: Next.js API service for AI processing and data management

Communication flow:
1. User captures photo via React Native app
2. Image is optimized on-device
3. Photo is sent to Next.js backend API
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
- **State Management**: Redux Toolkit
- **API Integration**: Axios
- **Camera**: Expo Camera
- **Storage**: AsyncStorage

### Backend (Next.js)
- **Framework**: Next.js API Routes
- **Database**: MongoDB with Mongoose
- **Authentication**: JWT
- **Image Processing**: Custom pipeline
- **AI Services**: Vision AI integration
- **Subscription**: Custom payment integration

## Development Setup

### Prerequisites
- Node.js 16+
- npm or Yarn
- Git
- MongoDB instance

### Initial Setup

```bash
# Create the main project directory
mkdir fashion-insight-app
cd fashion-insight-app

# Create frontend React Native project using Expo
npx create-expo-app frontend
cd frontend

# Set up basic folder structure for frontend
mkdir -p src/{api,components/{common,camera,insights,outfit},constants,hooks,navigation,screens/{auth,camera,insights,profile,subscription},services,store/slices,utils}
touch src/App.js

# Return to main directory
cd ..

# Create backend Next.js project
npx create-next-app@latest backend
cd backend

# Set up basic folder structure for backend
mkdir -p src/{config,lib,models,utils}

# Return to main directory
cd ..

# Initialize git repository
git init
echo "node_modules\n.env\n.DS_Store" > .gitignore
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
    ├── public/
    ├── src/
    │   ├── components/
    │   ├── config/
    │   ├── lib/
    │   ├── models/
    │   ├── pages/
    │   │   ├── api/
    │   │   │   ├── auth/
    │   │   │   ├── outfits/
    │   │   │   ├── trends/
    │   │   │   └── user/
    │   │   └── ...
    │   ├── utils/
    │   └── middleware.js
    ├── package.json
    └── ...
```

## API Contract

### Authentication Endpoints

**POST /api/auth/register**
- Request: `{ email, password, name }`
- Response: `{ success, message, userId, token }`

**POST /api/auth/login**
- Request: `{ email, password }`
- Response: `{ success, token, refreshToken, user }`

**POST /api/auth/refresh**
- Request: `{ refreshToken }`
- Response: `{ success, token }`

### Outfit Analysis Endpoints

**POST /api/outfits/analyze**
- Request: FormData with `image` file and `occasion` field
- Response: 
```json
{
  "success": true,
  "data": {
    "analysisId": "id123",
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

**GET /api/outfits/history**
- Request: Query params for pagination
- Response: List of previous analyses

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
   - For premium users, tracks subscription details

2. **Subscription Endpoints**:
   - `GET /api/user/subscription` - Get subscription status
   - `POST /api/user/subscription` - Subscribe user

3. **Usage Limiting**:
   - Backend checks daily limits for free users
   - Frontend shows remaining analyses
   - Proper error handling when limit reached

4. **Payment Integration**:
   - Processed through secure payment gateway
   - Subscription status stored in database
   - Auto-renewal handled by payment provider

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

### Backend Deployment (Vercel)

1. Connect GitHub repository to Vercel
2. Configure environment variables:
   - `MONGODB_URI`
   - `JWT_SECRET`
   - `AI_SERVICE_API_KEY`
   - `PAYMENT_GATEWAY_SECRET`

3. Deploy:
   - Vercel will automatically deploy on push to main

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
- Automated testing
- Linting
- Building
- Deployment to Vercel (backend)
- Build preparation for mobile (frontend)
