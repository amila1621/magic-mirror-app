// Configuration constants for the Fashion Insight App

// API configuration
export const API_CONFIG = {
    BASE_URL: __DEV__ ? 'http://localhost:3000/api' : 'https://fashion-insight-api.vercel.app/api',
    TIMEOUT: 15000, // Request timeout in milliseconds (15 seconds)
    VERSION: 'v1',
    RETRY_ATTEMPTS: 3, // Number of retry attempts for failed requests
    USE_MOCK_DATA: true, // Enable mock data when backend is unavailable (in development)
  };
  
  // Feature limits based on subscription tier
  export const USAGE_LIMITS = {
    FREE: {
      DAILY_ANALYSES: 1, // Free users get 1 analysis per day
      HISTORY_RETENTION_DAYS: 7, // Store history for 7 days
      ADVANCED_FEATURES: false, // No access to advanced features
    },
    PREMIUM: {
      DAILY_ANALYSES: Infinity, // Unlimited analyses for premium users
      HISTORY_RETENTION_DAYS: 365, // Store history for a year
      ADVANCED_FEATURES: true, // Access to all advanced features
    },
  };
  
  // Subscription plan details
  export const SUBSCRIPTION_PLANS = {
    FREE: {
      id: 'free_tier',
      name: 'Free',
      price: 0,
      currency: 'USD',
      billingPeriod: 'N/A',
      features: [
        '1 outfit analysis per day',
        'Basic color analysis',
        'Basic style recommendations',
        'Ad-supported experience',
      ],
    },
    PREMIUM: {
      id: 'premium_monthly',
      name: 'Premium',
      price: 4.99,
      currency: 'USD',
      billingPeriod: 'monthly',
      features: [
        'Unlimited outfit analyses',
        'Advanced color harmony insights',
        'Personalized style recommendations',
        'Seasonal trend reports',
        'Shopping suggestions',
        'Ad-free experience',
      ],
    },
  };
  
  // App settings
  export const APP_SETTINGS = {
    IMAGE_QUALITY: 0.8, // Image compression quality for uploads (0-1)
    MAX_IMAGE_SIZE: 1024 * 1024 * 5, // 5MB max image size
    CACHE_DURATION: 60 * 60 * 24, // 24 hours cache duration in seconds
    MAX_HISTORY_ITEMS: 100, // Maximum number of history items to store locally
    DEFAULT_LANGUAGE: 'en', // Default app language
    ANALYTICS_ENABLED: true, // Whether to collect anonymous usage analytics
  };
  
  // Camera settings
  export const CAMERA_SETTINGS = {
    ASPECT_RATIO: '4:3', // Default camera aspect ratio
    AUTO_FOCUS: true, // Enable auto focus
    FLASH_MODE: 'auto', // Default flash mode
    IMAGE_TYPE: 'jpg', // Image format
    IMAGE_WIDTH: 1080, // Target image width after processing
  };
  
  // Feature flags for development/testing
  export const FEATURES = {
    ENABLE_OFFLINE_MODE: true, // Support offline functionality
    ENABLE_DEBUG_TOOLS: __DEV__, // Only enable in development
    MOCK_SUBSCRIPTION: __DEV__, // Use mock subscription data in development
    ENABLE_CRASH_REPORTING: !__DEV__, // Only in production
    ENABLE_AI_PROCESSING: true, // Enable AI features (can be toggled for testing)
  };
  
  // Social sharing options
  export const SHARING = {
    DEFAULT_MESSAGE: 'Check out my outfit analysis with Fashion Insight App!',
    PLATFORMS: ['instagram', 'facebook', 'twitter', 'pinterest'],
  };
  
  // Export all configuration
  export default {
    API_CONFIG,
    USAGE_LIMITS,
    SUBSCRIPTION_PLANS,
    APP_SETTINGS,
    CAMERA_SETTINGS,
    FEATURES,
    SHARING,
  };