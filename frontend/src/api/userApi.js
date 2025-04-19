// User API service for the Fashion Insight App
import apiService from './apiClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_CONFIG } from '../constants/config';

// User endpoints
const USER_ENDPOINTS = {
  PROFILE: '/user/profile',
  PREFERENCES: '/user/preferences',
  SUBSCRIPTION: '/user/subscription',
};

// Mock data for development/offline mode
const MOCK_USER_DATA = {
  success: true,
  message: 'Mock user data retrieved successfully',
  user: {
    id: 'mock-user-123',
    name: 'Test User',
    email: 'test@example.com',
    createdAt: new Date().toISOString(),
    profileImage: null,
    settings: {
      notifications: true,
      darkMode: false,
      language: 'en'
    },
    subscription: {
      tier: 'FREE',
      expiresAt: null
    },
    usageStats: {
      analysesUsed: 0,
      analysesLimit: 1,
      resetDate: new Date(new Date().setDate(new Date().getDate() + 1)).toISOString()
    }
  }
};

// User service functions
const userApi = {
  /**
   * Get user profile information
   * 
   * Retrieves the current user's profile data including account details.
   * 
   * @returns {Promise<Object>} - User profile data
   */
  getProfile: async () => {
    try {
      // Check if we should use mock data in development
      if (__DEV__ && API_CONFIG.USE_MOCK_DATA) {
        console.log('Using mock user profile data');
        return MOCK_USER_DATA;
      }
      
      const response = await apiService.get(USER_ENDPOINTS.PROFILE);
      
      // Update stored user data if successful
      if (response.success && response.user) {
        await AsyncStorage.setItem('user', JSON.stringify(response.user));
      }
      
      return response;
    } catch (error) {
      // In development, return mock data on error
      if (__DEV__ && API_CONFIG.USE_MOCK_DATA) {
        console.warn('Error fetching profile, using mock data:', error);
        return MOCK_USER_DATA;
      }
      throw error;
    }
  },
  
  /**
   * Update user profile information
   * 
   * Updates the current user's profile with new information.
   * 
   * @param {Object} profileData - User profile data to update
   * @param {string} profileData.name - User's name
   * @param {string} profileData.email - User's email
   * @param {Object} profileData.settings - User's general settings
   * @returns {Promise<Object>} - Updated user profile data
   */
  updateProfile: async (profileData) => {
    const response = await apiService.put(USER_ENDPOINTS.PROFILE, profileData);
    
    // Update stored user data if successful
    if (response.success && response.user) {
      await AsyncStorage.setItem('user', JSON.stringify(response.user));
    }
    
    return response;
  },
  
  /**
   * Get user style preferences
   * 
   * Retrieves the user's stored style preferences for personalized recommendations.
   * 
   * @returns {Promise<Object>} - User style preferences
   */
  getPreferences: async () => {
    return apiService.get(USER_ENDPOINTS.PREFERENCES);
  },
  
  /**
   * Update user style preferences
   * 
   * Updates the user's style preferences for more personalized recommendations.
   * 
   * @param {Object} preferences - User preference data
   * @param {Array} preferences.favoriteColors - User's favorite colors
   * @param {Array} preferences.preferredStyles - User's preferred style categories
   * @param {Object} preferences.occasions - User's typical occasions
   * @returns {Promise<Object>} - Updated user preferences
   */
  updatePreferences: async (preferences) => {
    return apiService.put(USER_ENDPOINTS.PREFERENCES, preferences);
  },
  
  /**
   * Get current subscription details
   * 
   * Retrieves information about the user's current subscription status.
   * 
   * @returns {Promise<Object>} - Subscription details including tier and limits
   */
  getSubscription: async () => {
    return apiService.get(USER_ENDPOINTS.SUBSCRIPTION);
  },
  
  /**
   * Subscribe to a premium plan
   * 
   * Initiates or updates a subscription to a premium plan.
   * 
   * @param {Object} subscriptionData - Subscription details
   * @param {string} subscriptionData.planId - ID of the subscription plan
   * @param {Object} subscriptionData.paymentMethod - Payment method details
   * @returns {Promise<Object>} - Updated subscription details
   */
  subscribeToPremium: async (subscriptionData) => {
    return apiService.post(USER_ENDPOINTS.SUBSCRIPTION, subscriptionData);
  },
  
  /**
   * Cancel premium subscription
   * 
   * Cancels the user's current premium subscription.
   * 
   * @param {Object} cancellationData - Data related to cancellation
   * @param {string} cancellationData.reason - Reason for cancellation
   * @returns {Promise<Object>} - Result of cancellation request
   */
  cancelSubscription: async (cancellationData = {}) => {
    return apiService.delete(USER_ENDPOINTS.SUBSCRIPTION, {
      data: cancellationData
    });
  },
  
  /**
   * Get subscription usage statistics
   * 
   * Retrieves the user's usage statistics for the current billing period.
   * 
   * @returns {Promise<Object>} - Usage statistics and limits
   */
  getUsageStats: async () => {
    return apiService.get(`${USER_ENDPOINTS.SUBSCRIPTION}/usage`);
  },
};

export default userApi;