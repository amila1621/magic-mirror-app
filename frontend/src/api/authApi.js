import apiClient from './apiClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import useAuthStore from '../store/zustand/authStore';

// Authentication API service
const authApi = {
  // Register a new user
  register: async (userData) => {
    try {
      // Get Zustand store actions outside React components
      const registerSuccess = useAuthStore.getState().registerSuccess;
      const registerFailure = useAuthStore.getState().registerFailure;
      
      // Call the API
      const response = await apiClient.post('/auth/register', userData);
      
      // If successful, update auth state
      if (response && response.token) {
        // Store the auth token and user data
        await AsyncStorage.setItem('auth_token', response.token);
        await AsyncStorage.setItem('user_data', JSON.stringify(response.user));
        
        // Update Zustand store
        registerSuccess({
          user: response.user,
          token: response.token
        });
      }
      
      return response;
    } catch (error) {
      // Update Zustand store with error
      useAuthStore.getState().registerFailure(error.message || 'Registration failed');
      console.error('Registration error:', error);
      throw error;
    }
  },
  
  // Login an existing user
  login: async (credentials) => {
    try {
      // Get Zustand store actions outside React components
      const loginSuccess = useAuthStore.getState().loginSuccess;
      const loginFailure = useAuthStore.getState().loginFailure;
      
      // Call the API
      const response = await apiClient.post('/auth/login', credentials);
      
      // If successful, update auth state
      if (response && response.token) {
        // Store the auth token and user data
        await AsyncStorage.setItem('auth_token', response.token);
        await AsyncStorage.setItem('user_data', JSON.stringify(response.user));
        
        // Update Zustand store
        loginSuccess({
          user: response.user,
          token: response.token
        });
      }
      
      return response;
    } catch (error) {
      // Update Zustand store with error
      useAuthStore.getState().loginFailure(error.message || 'Login failed');
      console.error('Login error:', error);
      throw error;
    }
  },
  
  // Logout the current user
  logout: async () => {
    try {
      // Get Zustand store logout action
      const logoutAction = useAuthStore.getState().logout;
      
      // Call the logout endpoint
      const response = await apiClient.post('/auth/logout');
      
      // Regardless of the response, clear local storage
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('user_data');
      
      // Update Zustand store
      logoutAction();
      
      return response;
    } catch (error) {
      console.error('Logout error:', error);
      
      // Even if the API call fails, still clear local storage and update store
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('user_data');
      useAuthStore.getState().logout();
      
      throw error;
    }
  },
  
  // Check if user is logged in
  isAuthenticated: async () => {
    try {
      const token = await AsyncStorage.getItem('auth_token');
      return !!token; // Convert to boolean
    } catch (error) {
      console.error('Auth check error:', error);
      return false;
    }
  },
  
  // Get the current user data
  getCurrentUser: async () => {
    try {
      const userData = await AsyncStorage.getItem('user_data');
      return userData ? JSON.parse(userData) : null;
    } catch (error) {
      console.error('Get user data error:', error);
      return null;
    }
  },

  // Send forgot password email
  forgotPassword: async (email) => {
    try {
      const response = await apiClient.post('/auth/forgot-password', { email });
      return response;
    } catch (error) {
      console.error('Forgot password error:', error);
      throw error;
    }
  },

  // Reset password with token
  resetPassword: async (resetData) => {
    try {
      const response = await apiClient.post('/auth/reset-password', resetData);
      return response;
    } catch (error) {
      console.error('Reset password error:', error);
      throw error;
    }
  },

  // Verify reset token
  verifyResetToken: async (token) => {
    try {
      const response = await apiClient.post('/auth/verify-reset-token', { token });
      return response;
    } catch (error) {
      console.error('Verify reset token error:', error);
      throw error;
    }
  }
};

export default authApi;