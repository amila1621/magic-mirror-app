// src/hooks/useAuth.js
import { useState, useCallback } from 'react';
import { Alert } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Import auth-related actions and API
import { 
  setUser, 
  setAuthenticated, 
  clearAuth, 
  setAuthLoading 
} from '../store/slices/authSlice';
import { authApi } from '../api/authApi';
import { errorHandler } from '../utils/errorHandler';

export const useAuth = () => {
  const dispatch = useDispatch();
  const { user, isAuthenticated, loading: initializing } = useSelector(state => state.auth);

  // Check if user is authenticated (called on app load)
  const checkAuth = useCallback(async () => {
    try {
      dispatch(setAuthLoading(true));

      // Try to get token from storage
      const token = await AsyncStorage.getItem('token');
      const userData = await AsyncStorage.getItem('user');

      if (token && userData) {
        // Token exists, validate it with the server
        try {
          // Try to refresh token to ensure it's valid
          await authApi.refreshToken();
          
          // Set user data from storage
          dispatch(setUser(JSON.parse(userData)));
          dispatch(setAuthenticated(true));
        } catch (err) {
          // Token is invalid or expired, clear auth state
          console.log('Token validation failed:', err);
          await logout(false); // Silent logout (no alert)
        }
      } else {
        // No stored credentials
        dispatch(setAuthenticated(false));
      }
    } catch (error) {
      console.error('Auth check error:', error);
      dispatch(setAuthenticated(false));
    } finally {
      dispatch(setAuthLoading(false));
    }
  }, [dispatch]);

  // Login function
  const login = useCallback(async (email, password) => {
    try {
      dispatch(setAuthLoading(true));

      // Call login API
      const response = await authApi.login(email, password);
      const { token, refreshToken, user } = response;
      
      // Store auth data in AsyncStorage
      await AsyncStorage.setItem('token', token);
      await AsyncStorage.setItem('refreshToken', refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(user));
      
      // Update Redux state
      dispatch(setUser(user));
      dispatch(setAuthenticated(true));
      
      return true;
    } catch (error) {
      // Format and handle error message
      const errorMessage = errorHandler(error);
      Alert.alert('Login Failed', errorMessage);
      return false;
    } finally {
      dispatch(setAuthLoading(false));
    }
  }, [dispatch]);

  // Register function
  const register = useCallback(async (userData) => {
    try {
      dispatch(setAuthLoading(true));
      
      // Call registration API
      const response = await authApi.register(userData);
      const { token, refreshToken, user } = response;
      
      // Store auth data in AsyncStorage
      await AsyncStorage.setItem('token', token);
      await AsyncStorage.setItem('refreshToken', refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(user));
      
      // Update Redux state
      dispatch(setUser(user));
      dispatch(setAuthenticated(true));
      
      return true;
    } catch (error) {
      // Format and handle error message
      const errorMessage = errorHandler(error);
      Alert.alert('Registration Failed', errorMessage);
      return false;
    } finally {
      dispatch(setAuthLoading(false));
    }
  }, [dispatch]);

  // Logout function
  const logout = useCallback(async (showAlert = true) => {
    try {
      dispatch(setAuthLoading(true));
      
      // Try to call logout API (but continue even if it fails)
      try {
        await authApi.logout();
      } catch (error) {
        console.log('Logout API error (continuing anyway):', error);
      }
      
      // Clear stored auth data
      await AsyncStorage.removeItem('token');
      await AsyncStorage.removeItem('refreshToken');
      await AsyncStorage.removeItem('user');
      
      // Clear auth state in Redux
      dispatch(clearAuth());
      
      if (showAlert) {
        Alert.alert('Logged Out', 'You have been successfully logged out.');
      }
      
      return true;
    } catch (error) {
      console.error('Logout error:', error);
      
      // Force logout even if there was an error
      dispatch(clearAuth());
      
      if (showAlert) {
        Alert.alert('Logout Error', 'There was an issue during logout, but you have been logged out.');
      }
      
      return false;
    } finally {
      dispatch(setAuthLoading(false));
    }
  }, [dispatch]);

  // Update user profile
  const updateProfile = useCallback(async (profileData) => {
    try {
      dispatch(setAuthLoading(true));
      
      // Call update profile API
      const updatedUser = await authApi.updateProfile(profileData);
      
      // Update stored user data
      await AsyncStorage.setItem('user', JSON.stringify(updatedUser));
      
      // Update Redux state
      dispatch(setUser(updatedUser));
      
      Alert.alert('Success', 'Profile updated successfully.');
      return true;
    } catch (error) {
      const errorMessage = errorHandler(error);
      Alert.alert('Update Failed', errorMessage);
      return false;
    } finally {
      dispatch(setAuthLoading(false));
    }
  }, [dispatch]);

  return {
    user,
    isAuthenticated,
    initializing,
    login,
    register,
    logout,
    checkAuth,
    updateProfile
  };
};

export default useAuth;