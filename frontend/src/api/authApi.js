// Authentication API service for the Fashion Insight App
import apiService from './apiClient';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Authentication endpoints
const AUTH_ENDPOINTS = {
  REGISTER: '/auth/register',
  LOGIN: '/auth/login',
  LOGOUT: '/auth/logout',
  REFRESH: '/auth/refresh',
};

// Authentication service functions
const authApi = {
  /**
   * Register a new user account
   * 
   * This creates a new user in the system with the provided information and
   * returns the user data along with authentication tokens if successful.
   * 
   * @param {Object} userData - The user registration data
   * @param {string} userData.email - User's email address
   * @param {string} userData.password - User's chosen password
   * @param {string} userData.name - User's full name
   * @returns {Promise<Object>} - Response with user data and tokens
   */
  register: async (userData) => {
    try {
      const response = await apiService.post(AUTH_ENDPOINTS.REGISTER, userData);
      
      // If registration includes tokens, store them
      if (response.success && response.token) {
        await AsyncStorage.setItem('authToken', response.token);
        
        if (response.refreshToken) {
          await AsyncStorage.setItem('refreshToken', response.refreshToken);
        }
        
        // Store user data
        if (response.user) {
          await AsyncStorage.setItem('user', JSON.stringify(response.user));
        }
      }
      
      return response;
    } catch (error) {
      // Let the error propagate to be handled by the component
      throw error;
    }
  },
  
  /**
   * Log in an existing user
   * 
   * Authenticates user credentials and returns user data along with
   * authentication tokens if successful.
   * 
   * @param {Object} credentials - Login credentials
   * @param {string} credentials.email - User's email address
   * @param {string} credentials.password - User's password
   * @returns {Promise<Object>} - Response with user data and tokens
   */
  login: async (credentials) => {
    try {
      console.log('Attempting login...');
      // In dev mode with mock data, create a mock response
      if (apiService.shouldUseMockData && apiService.shouldUseMockData()) {
        console.log('Using mock login data');
        return {
          success: true,
          message: 'Mock login successful',
          token: 'mock-auth-token',
          refreshToken: 'mock-refresh-token',
          user: {
            id: 'mock-user-id',
            name: 'Mock User',
            email: credentials.email || 'mock@example.com',
            createdAt: new Date().toISOString(),
            settings: { 
              notifications: true,
              darkMode: false 
            },
            subscription: { 
              tier: 'FREE',
              expiresAt: null 
            },
            usageStats: {
              analysesUsed: 0,
              analysesLimit: 1,
              hasReachedDailyLimit: false
            }
          }
        };
      }

      const response = await apiService.post(AUTH_ENDPOINTS.LOGIN, credentials);
      
      // Store tokens in AsyncStorage if login successful
      if (response.success && response.token) {
        await AsyncStorage.setItem('authToken', response.token);
        
        if (response.refreshToken) {
          await AsyncStorage.setItem('refreshToken', response.refreshToken);
        }
        
        // Store user data
        if (response.user) {
          await AsyncStorage.setItem('user', JSON.stringify(response.user));
        }
      }
      
      return response;
    } catch (error) {
      console.error('Login error:', error);
      // Let the error propagate to be handled by the component
      throw error;
    }
  },
  
  /**
   * Log out the current user
   * 
   * Invalidates the user's session on the server and clears local storage.
   * 
   * @returns {Promise<Object>} - Response indicating logout status
   */
  logout: async () => {
    try {
      await apiService.post(AUTH_ENDPOINTS.LOGOUT);
      
      // Clean up local storage
      await AsyncStorage.multiRemove(['authToken', 'refreshToken', 'user']);
      
      // For web compatibility, also clear localStorage
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('authToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
      }
      
      return { success: true };
    } catch (error) {
      // Even if server logout fails, still clear local state
      await AsyncStorage.multiRemove(['authToken', 'refreshToken', 'user']);
      
      // For web compatibility, also clear localStorage
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('authToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
      }
      
      // Only throw error if it wasn't a network/server error
      if (error.code !== 'network-error' && error.code !== 'server-error') {
        throw error;
      }
      
      // Return success anyway since local logout was successful
      return { success: true };
    }
  },
  
  /**
   * Refresh the authentication token
   * 
   * Gets a new token using the refresh token when the main token expires.
   * This is usually called automatically by the API client interceptor.
   * 
   * @returns {Promise<Object>} - Response with new token
   */
  refreshToken: async () => {
    try {
      const refreshToken = await AsyncStorage.getItem('refreshToken');
      
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }
      
      const response = await apiService.post(AUTH_ENDPOINTS.REFRESH, { refreshToken });
      
      if (response.success && response.token) {
        await AsyncStorage.setItem('authToken', response.token);
      }
      
      return response;
    } catch (error) {
      // Clear auth data on refresh failure
      await AsyncStorage.multiRemove(['authToken', 'refreshToken', 'user']);
      throw error;
    }
  },
  
  /**
   * Check if user is logged in
   * 
   * Verifies if there's a stored authentication token and returns the user data.
   * 
   * @returns {Promise<Object>} - Object with login status and user data
   */
  checkAuth: async () => {
    try {
      console.log('Checking authentication state...');
      const [token, userJson] = await AsyncStorage.multiGet(['authToken', 'user']);
      
      const hasToken = !!token[1];
      const userData = userJson[1] ? JSON.parse(userJson[1]) : null;
      
      console.log('Token exists:', hasToken, 'User data exists:', !!userData);
      
      return {
        isLoggedIn: hasToken,
        user: userData,
      };
    } catch (error) {
      console.error('Error checking authentication state:', error);
      return {
        isLoggedIn: false,
        user: null,
      };
    }
  },
};

export default authApi;