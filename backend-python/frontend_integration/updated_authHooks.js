/**
 * Enhanced Authentication Hooks for Python FastAPI Backend
 * Supports both Python and Laravel backends with automatic adaptation
 */

import { useState, useEffect } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ApiService, { getBackendType } from '../services/apiService';
import useAuthStore from '../store/zustand/authStore';
import errorLogger from '../utils/errorLogger';

// Storage keys
const STORAGE_KEYS = {
  AUTH_TOKEN: 'auth_token',
  USER_DATA: 'user_data',
  REFRESH_TOKEN: 'refresh_token',
};

/**
 * Enhanced authentication hook with Python backend support
 */
export const useAuth = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  
  // Zustand store
  const {
    user,
    token,
    isAuthenticated,
    setUser,
    setToken,
    logout: storeLogout,
  } = useAuthStore();

  /**
   * Login user with email and password
   */
  const login = async (credentials) => {
    setIsLoading(true);
    setError(null);
    
    try {
      const response = await ApiService.auth.login(credentials);
      
      // Handle different response formats based on backend type
      let accessToken, userData, refreshToken;
      
      if (getBackendType() === 'python') {
        // Python backend response format
        accessToken = response.access_token;
        userData = response.user;
        refreshToken = response.refresh_token;
      } else {
        // Laravel backend response format
        accessToken = response.token || response.access_token;
        userData = response.user;
        refreshToken = response.refresh_token;
      }
      
      // Store tokens and user data
      await AsyncStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, accessToken);
      if (refreshToken) {
        await AsyncStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);
      }
      if (userData) {
        await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(userData));
      }
      
      // Update Zustand store
      setToken(accessToken);
      setUser(userData);
      
      return { success: true, user: userData };
    } catch (error) {
      console.error('Login error:', error);
      
      // Enhanced error handling for different backends
      let errorMessage = 'Login failed. Please try again.';
      
      if (error.status === 401) {
        errorMessage = 'Invalid credentials. Please check your email and password.';
      } else if (error.status === 422) {
        // Python backend validation errors
        const validationErrors = error.responseData?.detail;
        if (Array.isArray(validationErrors)) {
          errorMessage = validationErrors.map(err => err.msg).join(', ');
        } else if (validationErrors) {
          errorMessage = validationErrors;
        }
      } else if (error.status === 429) {
        errorMessage = 'Too many login attempts. Please try again later.';
      }
      
      setError(errorMessage);
      errorLogger.logAuthError(error, 'login', credentials.email);
      
      return { success: false, error: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Register new user
   */
  const register = async (userData) => {
    setIsLoading(true);
    setError(null);
    
    try {
      const response = await ApiService.auth.register(userData);
      
      // Handle different response formats
      let accessToken, user, refreshToken;
      
      if (getBackendType() === 'python') {
        accessToken = response.access_token;
        user = response.user;
        refreshToken = response.refresh_token;
      } else {
        accessToken = response.token || response.access_token;
        user = response.user;
        refreshToken = response.refresh_token;
      }
      
      // Store tokens and user data if provided
      if (accessToken) {
        await AsyncStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, accessToken);
        setToken(accessToken);
      }
      if (refreshToken) {
        await AsyncStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);
      }
      if (user) {
        await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(user));
        setUser(user);
      }
      
      return { success: true, user };
    } catch (error) {
      console.error('Registration error:', error);
      
      let errorMessage = 'Registration failed. Please try again.';
      
      if (error.status === 422) {
        // Validation errors
        const validationErrors = error.responseData?.detail;
        if (Array.isArray(validationErrors)) {
          errorMessage = validationErrors.map(err => err.msg).join(', ');
        } else if (validationErrors) {
          errorMessage = validationErrors;
        }
      } else if (error.status === 409) {
        errorMessage = 'Email already exists. Please use a different email.';
      }
      
      setError(errorMessage);
      errorLogger.logAuthError(error, 'register', userData.email);
      
      return { success: false, error: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Logout user
   */
  const logout = async () => {
    setIsLoading(true);
    
    try {
      // Attempt to logout on server (if supported)
      try {
        await ApiService.auth.logout();
      } catch (error) {
        // Ignore server logout errors - still clear local data
        console.warn('Server logout failed, clearing local data anyway');
      }
      
      // Clear local storage
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.AUTH_TOKEN,
        STORAGE_KEYS.USER_DATA,
        STORAGE_KEYS.REFRESH_TOKEN,
      ]);
      
      // Clear Zustand store
      storeLogout();
      
      return { success: true };
    } catch (error) {
      console.error('Logout error:', error);
      errorLogger.logAuthError(error, 'logout');
      return { success: false, error: 'Logout failed' };
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Refresh authentication token (Python backend only)
   */
  const refreshToken = async () => {
    if (getBackendType() !== 'python') {
      throw new Error('Token refresh not supported by this backend');
    }
    
    try {
      const refreshTokenValue = await AsyncStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
      if (!refreshTokenValue) {
        throw new Error('No refresh token available');
      }
      
      const response = await ApiService.auth.refreshToken();
      const newAccessToken = response.access_token;
      const newRefreshToken = response.refresh_token;
      
      // Update stored tokens
      await AsyncStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, newAccessToken);
      if (newRefreshToken) {
        await AsyncStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, newRefreshToken);
      }
      
      // Update Zustand store
      setToken(newAccessToken);
      
      return { success: true, token: newAccessToken };
    } catch (error) {
      console.error('Token refresh error:', error);
      
      // If refresh fails, user needs to login again
      await logout();
      
      throw error;
    }
  };

  /**
   * Get current user profile
   */
  const getProfile = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const userProfile = await ApiService.auth.getProfile();
      
      // Update stored user data
      await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(userProfile));
      setUser(userProfile);
      
      return { success: true, user: userProfile };
    } catch (error) {
      console.error('Get profile error:', error);
      setError('Failed to load profile');
      
      // If unauthorized, logout user
      if (error.status === 401) {
        await logout();
      }
      
      return { success: false, error: 'Failed to load profile' };
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Update user profile
   */
  const updateProfile = async (profileData) => {
    setIsLoading(true);
    setError(null);
    
    try {
      const updatedUser = await ApiService.auth.updateProfile(profileData);
      
      // Update stored user data
      await AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(updatedUser));
      setUser(updatedUser);
      
      return { success: true, user: updatedUser };
    } catch (error) {
      console.error('Update profile error:', error);
      
      let errorMessage = 'Failed to update profile';
      if (error.status === 422) {
        const validationErrors = error.responseData?.detail;
        if (Array.isArray(validationErrors)) {
          errorMessage = validationErrors.map(err => err.msg).join(', ');
        }
      }
      
      setError(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Change user password (Python backend only)
   */
  const changePassword = async (passwordData) => {
    if (getBackendType() !== 'python') {
      throw new Error('Password change not supported by this backend');
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      await ApiService.auth.changePassword(passwordData);
      return { success: true };
    } catch (error) {
      console.error('Change password error:', error);
      
      let errorMessage = 'Failed to change password';
      if (error.status === 400) {
        errorMessage = 'Current password is incorrect';
      } else if (error.status === 422) {
        const validationErrors = error.responseData?.detail;
        if (Array.isArray(validationErrors)) {
          errorMessage = validationErrors.map(err => err.msg).join(', ');
        }
      }
      
      setError(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Check authentication status on app start
   */
  const checkAuthStatus = async () => {
    try {
      const storedToken = await AsyncStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
      const storedUserData = await AsyncStorage.getItem(STORAGE_KEYS.USER_DATA);
      
      if (storedToken && storedUserData) {
        const userData = JSON.parse(storedUserData);
        setToken(storedToken);
        setUser(userData);
        
        // Verify token is still valid by getting profile
        try {
          await getProfile();
        } catch (error) {
          // If profile fetch fails, clear auth data
          if (error.status === 401) {
            await logout();
          }
        }
      }
    } catch (error) {
      console.error('Auth status check error:', error);
      // Clear potentially corrupted auth data
      await logout();
    }
  };

  return {
    // State
    user,
    token,
    isAuthenticated,
    isLoading,
    error,
    
    // Methods
    login,
    register,
    logout,
    refreshToken,
    getProfile,
    updateProfile,
    changePassword,
    checkAuthStatus,
    
    // Utility
    backendType: getBackendType(),
  };
};

/**
 * Hook for user preferences (Python backend only)
 */
export const useUserPreferences = () => {
  const [preferences, setPreferences] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const getPreferences = async () => {
    if (getBackendType() !== 'python') {
      setError('User preferences not supported by this backend');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      const userPreferences = await ApiService.users.getPreferences();
      setPreferences(userPreferences);
      return { success: true, preferences: userPreferences };
    } catch (error) {
      console.error('Get preferences error:', error);
      setError('Failed to load preferences');
      return { success: false, error: 'Failed to load preferences' };
    } finally {
      setIsLoading(false);
    }
  };

  const updatePreferences = async (newPreferences) => {
    if (getBackendType() !== 'python') {
      throw new Error('User preferences not supported by this backend');
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      const updatedPreferences = await ApiService.users.updatePreferences(newPreferences);
      setPreferences(updatedPreferences);
      return { success: true, preferences: updatedPreferences };
    } catch (error) {
      console.error('Update preferences error:', error);
      setError('Failed to update preferences');
      return { success: false, error: 'Failed to update preferences' };
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (getBackendType() === 'python') {
      getPreferences();
    }
  }, []);

  return {
    preferences,
    isLoading,
    error,
    getPreferences,
    updatePreferences,
  };
};

export default useAuth;