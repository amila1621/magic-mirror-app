import apiClient from './apiClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import useAuthStore from '../store/zustand/authStore';
import Logger from '../utils/logger';

// Authentication API service
const authApi = {
  // Register a new user
  register: async (userData) => {
    try {
      // Call the API
      const response = await apiClient.post('/auth/register', userData);
      const data = response.data;

      Logger.auth(' Registration API response:', JSON.stringify(data, null, 2));

      // Extract tokens
      const token = data.tokens?.access_token || data.access_token || data.token;
      const refreshToken = data.tokens?.refresh_token || data.refresh_token;

      if (data && token) {
        const user = data.user || data.data?.user || {
          id: data.id,
          name: data.name,
          email: data.email,
          gender: data.gender,
          subscription_type: data.subscription_type || 'free'
        };

        Logger.auth(' Extracted user data:', JSON.stringify(user, null, 2));

        // Store token and user silently so verification endpoints can use the token
        // and EmailVerificationScreen can read user from store instead of nav params.
        // Do NOT call registerSuccess — isLoggedIn stays false until after verification.
        useAuthStore.getState().setToken(token);
        useAuthStore.getState().setRefreshToken(refreshToken);
        useAuthStore.getState().setUser(user);

        return { ...data, user, token };
      }

      return data;
    } catch (error) {
      useAuthStore.getState().registerFailure(error.message || 'Registration failed');
      Logger.error('Registration error:', error);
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
      const data = response.data;

      Logger.auth(' Login API response:', JSON.stringify(data, null, 2));

      // Extract tokens
      const token = data.tokens?.access_token || data.access_token || data.token;
      const refreshToken = data.tokens?.refresh_token || data.refresh_token;

      if (data && token) {
        const user = data.user || data.data?.user || {
          id: data.id,
          name: data.name,
          email: data.email,
          gender: data.gender,
          subscription_type: data.subscription_type || 'free'
        };

        Logger.auth(' Extracted user data for login:', JSON.stringify(user, null, 2));

        loginSuccess({ user, token, refreshToken });
      }

      return data;
    } catch (error) {
      useAuthStore.getState().loginFailure(error.message || 'Login failed');
      Logger.error('Login error:', error);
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
      Logger.error('Logout error:', error);
      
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
      const token = useAuthStore.getState().token;
      return !!token;
    } catch (error) {
      Logger.error('Auth check error:', error);
      return false;
    }
  },

  // Get the current user data
  getCurrentUser: async () => {
    try {
      return useAuthStore.getState().user || null;
    } catch (error) {
      Logger.error('Get user data error:', error);
      return null;
    }
  },

  // Fetch fresh user profile from backend and sync premium status
  fetchMe: async () => {
    try {
      const response = await apiClient.get('/auth/me');
      const user = response.data?.user || response.data;
      if (user) {
        useAuthStore.getState().updateUser({
          ...user,
          subscription: user.is_premium ? 'premium' : 'free',
        });
        const tier = user.is_premium ? 'premium' : 'free';
        const useQuotaStore = require('../store/zustand/quotaStore').default;
        useQuotaStore.getState().updateSubscriptionTier(tier);
      }
      return user;
    } catch (error) {
      Logger.error('Fetch me error:', error);
      throw error;
    }
  },

  // Send forgot password email
  forgotPassword: async (email) => {
    try {
      const response = await apiClient.post('/auth/forgot-password', { email });
      return response;
    } catch (error) {
      Logger.error('Forgot password error:', error);
      throw error;
    }
  },

  // Reset password with token
  resetPassword: async (resetData) => {
    try {
      const response = await apiClient.post('/auth/reset-password', resetData);
      return response;
    } catch (error) {
      Logger.error('Reset password error:', error);
      throw error;
    }
  },

  // Verify reset token
  verifyResetToken: async (token) => {
    try {
      const response = await apiClient.post('/auth/verify-reset-token', { token });
      return response;
    } catch (error) {
      Logger.error('Verify reset token error:', error);
      throw error;
    }
  },

  // Send email verification
  sendEmailVerification: async () => {
    try {
      const response = await apiClient.post('/auth/send-verification');
      return response;
    } catch (error) {
      Logger.error('Send email verification error:', error);
      throw error;
    }
  },

  // Verify email with 6-digit code
  verifyEmail: async (code) => {
    try {
      const response = await apiClient.post('/auth/verify-email', { code });
      
      // Update user data if verification successful
      if (response && response.user) {
        // Update Zustand store with verified user
        const setUser = useAuthStore.getState().setUser;
        setUser(response.user);
      }
      
      return response;
    } catch (error) {
      Logger.error('Verify email error:', error);
      throw error;
    }
  },

  // Change password
  changePassword: async (passwordData) => {
    try {
      const response = await apiClient.post('/auth/change-password', passwordData);

      // The server revokes every old token on a password change and returns a
      // new pair for this session; store it or the next request gets a 401.
      const body = response?.data ?? response;
      const token = body?.tokens?.access_token;
      const newRefreshToken = body?.tokens?.refresh_token;
      if (token) {
        useAuthStore.getState().setToken(token);
        if (newRefreshToken) useAuthStore.getState().setRefreshToken(newRefreshToken);
      }

      return response;
    } catch (error) {
      Logger.error('Change password error:', error);
      throw error;
    }
  },

  // Update user profile
  updateProfile: async (profileData) => {
    try {
      const response = await apiClient.put('/auth/profile', profileData);
      
      // Update user data if successful
      if (response && response.user) {
        // Update Zustand store with updated user
        const setUser = useAuthStore.getState().setUser;
        setUser(response.user);
      }
      
      return response;
    } catch (error) {
      Logger.error('Update profile error:', error);
      throw error;
    }
  },

  // Refresh authentication token
  refreshToken: async () => {
    try {
      const storedRefreshToken = useAuthStore.getState().refreshToken;
      const response = await apiClient.post('/auth/refresh', {
        refresh_token: storedRefreshToken,
      });

      const token = response.data?.tokens?.access_token || response.data?.access_token || response.data?.token;
      const newRefreshToken = response.data?.tokens?.refresh_token || response.data?.refresh_token;

      if (token) {
        useAuthStore.getState().setToken(token);
        if (newRefreshToken) useAuthStore.getState().setRefreshToken(newRefreshToken);
        if (response.data?.user) useAuthStore.getState().setUser(response.data.user);
      }

      return response;
    } catch (error) {
      Logger.error('Refresh token error:', error);
      throw error;
    }
  },

  // Delete account
  deleteAccount: async (confirmationData) => {
    try {
      const response = await apiClient.delete('/auth/account', { data: confirmationData });
      
      // Clear local storage after successful deletion
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('user_data');
      
      // Update Zustand store
      const logout = useAuthStore.getState().logout;
      logout();
      
      return response;
    } catch (error) {
      Logger.error('Delete account error:', error);
      throw error;
    }
  },

  // OAuth login (Google, Facebook, etc.)
  oauthLogin: async (provider, oauthData) => {
    try {
      const response = await apiClient.post(`/auth/oauth/${provider}`, oauthData);
      
      Logger.auth(' OAuth backend response:', JSON.stringify(response, null, 2));
      
      // Extract tokens from response.data (since apiClient returns full response)
      const token = response.data?.access_token || response.data?.token || response.access_token || response.token;
      const refreshToken = response.data?.refresh_token || response.refresh_token;
      const user = response.data?.user || response.user;
      
      Logger.auth(' Extracted token:', token ? `EXISTS (${token.substring(0, 20)}...)` : '❌ MISSING');
      Logger.auth(' Extracted user:', user ? user.email : '❌ MISSING');
      
      // Check if gender selection is needed (gender is null or undefined)
      const needsGenderSelection = user && (user.gender === null || user.gender === undefined);
      
      Logger.auth(' User gender:', user?.gender);
      Logger.auth(' Needs gender selection:', needsGenderSelection);
      
      // If successful, update auth state (but only if gender selection is not needed)
      if (response && token && user) {
        // Only update Zustand store (which triggers navigation) if gender selection is not needed
        if (!needsGenderSelection) {
          Logger.auth(' No gender selection needed, updating auth state...');
          const loginSuccess = useAuthStore.getState().loginSuccess;
          loginSuccess({ user, token, refreshToken });
          Logger.auth(' Auth state updated successfully');
        } else {
          Logger.auth(' Gender selection needed, deferring auth state update');
          // Save tokens now so they're available after gender selection completes
          useAuthStore.getState().setToken(token);
          if (refreshToken) useAuthStore.getState().setRefreshToken(refreshToken);
          // Return response with needs_gender_selection flag
          return {
            ...response.data,
            needs_gender_selection: true,
          };
        }
      } else {
        Logger.log('🔴 Missing required data:');
        Logger.log('  - Token:', token ? 'EXISTS' : '❌ MISSING');
        Logger.log('  - User:', user ? 'EXISTS' : '❌ MISSING');
      }
      
      return response.data || response;
    } catch (error) {
      Logger.error(`OAuth ${provider} login error:`, error);
      throw error;
    }
  },

  // Link OAuth account
  linkOAuth: async (provider, oauthData) => {
    try {
      const response = await apiClient.post(`/auth/oauth/${provider}/link`, oauthData);
      
      // Update user data if successful
      if (response && response.user) {
        // Update Zustand store
        const updateUser = useAuthStore.getState().updateUser;
        updateUser(response.user);
      }

      return response;
    } catch (error) {
      Logger.error(`Link OAuth ${provider} error:`, error);
      throw error;
    }
  },

  // Unlink OAuth account
  unlinkOAuth: async (provider) => {
    try {
      const response = await apiClient.delete(`/auth/oauth/${provider}/unlink`);
      
      // Update user data if successful
      if (response && response.user) {
        // Update Zustand store
        const updateUser = useAuthStore.getState().updateUser;
        updateUser(response.user);
      }

      return response;
    } catch (error) {
      Logger.error(`Unlink OAuth ${provider} error:`, error);
      throw error;
    }
  },

  // Get user sessions
  getSessions: async () => {
    try {
      const response = await apiClient.get('/auth/sessions');
      return response;
    } catch (error) {
      Logger.error('Get sessions error:', error);
      throw error;
    }
  },

  // Revoke session
  revokeSession: async (sessionId) => {
    try {
      const response = await apiClient.delete(`/auth/sessions/${sessionId}`);
      return response;
    } catch (error) {
      Logger.error('Revoke session error:', error);
      throw error;
    }
  },

  // Update user gender
  updateGender: async (gender) => {
    try {
      const response = await apiClient.put('/user/profile', { gender });
      
      // Update user data if successful
      if (response && response.data) {
        // Handle both direct user object and nested data structure
        const userData = response.data.user || response.data || response;

        // Update Zustand store
        const updateUser = useAuthStore.getState().updateUser;
        updateUser(userData);
      }
      
      return response;
    } catch (error) {
      Logger.error('Update gender error:', error);
      throw error;
    }
  }
};

export default authApi;