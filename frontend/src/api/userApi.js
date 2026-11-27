import apiClient from './apiClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import useAuthStore from '../store/zustand/authStore';

// User API service for handling user profiles and subscriptions
const userApi = {
  // Get the user's profile
  getProfile: async (userId) => {
    try {
      const endpoint = userId ? `/users/${userId}` : '/user/profile';
      const response = await apiClient.get(endpoint);
      return response;
    } catch (error) {
      console.error('Get profile error:', error);
      throw error;
    }
  },
  
  // Update the user's profile
  updateProfile: async (profileData) => {
    try {
      const response = await apiClient.put('/user/profile', profileData);
      
      // Update user data in storage if successful
      if (response && response.user) {
        await AsyncStorage.setItem('user_data', JSON.stringify(response.user));
        
        // Update Zustand store with updated user
        const setUser = useAuthStore.getState().setUser;
        setUser(response.user);
      }
      
      return response;
    } catch (error) {
      console.error('Update profile error:', error);
      throw error;
    }
  },
  
  // Get the user's style preferences
  getStylePreferences: async () => {
    try {
      const response = await apiClient.get('/user/style-preferences');
      return response;
    } catch (error) {
      console.error('Get style preferences error:', error);
      throw error;
    }
  },
  
  // Update the user's style preferences
  updateStylePreferences: async (preferencesData) => {
    try {
      const response = await apiClient.put('/user/style-preferences', preferencesData);
      return response;
    } catch (error) {
      console.error('Update style preferences error:', error);
      throw error;
    }
  },
  
  // Change user password
  changePassword: async (passwordData) => {
    try {
      const response = await apiClient.put('/user/password', passwordData);
      return response;
    } catch (error) {
      // Message only: the axios error holds the request body with both passwords.
      console.error('Change password error:', error?.message);
      throw error;
    }
  },
  
  // Get the user's fashion activity data
  getUserActivity: async () => {
    try {
      const response = await apiClient.get('/user/activity');
      return response;
    } catch (error) {
      console.error('Get user activity error:', error);
      throw error;
    }
  },
  
  // Get the user's activity history
  getActivityHistory: async (filter = 'all') => {
    try {
      const response = await apiClient.get(`/user/history?filter=${filter}`);
      return response;
    } catch (error) {
      console.error('Get activity history error:', error);
      throw error;
    }
  },
  
  // Get the user's statistics (combinations, monthly analysis count)
  getUserStats: async () => {
    try {
      const response = await apiClient.get('/user/stats');
      return response;
    } catch (error) {
      console.error('Get user stats error:', error);
      throw error;
    }
  },

  // Get the user's subscription status
  getSubscriptionStatus: async () => {
    try {
      const response = await apiClient.get('/user/subscription');
      return response;
    } catch (error) {
      console.error('Get subscription status error:', error);
      throw error;
    }
  },
  
  // Subscribe the user to a premium plan
  subscribe: async (subscriptionData) => {
    try {
      const response = await apiClient.post('/user/subscription', subscriptionData);
      return response;
    } catch (error) {
      console.error('Subscribe error:', error);
      throw error;
    }
  },
  
  // Cancel the user's subscription
  cancelSubscription: async () => {
    try {
      const response = await apiClient.delete('/user/subscription');
      return response;
    } catch (error) {
      console.error('Cancel subscription error:', error);
      throw error;
    }
  },

  // Upload profile picture
  uploadProfilePicture: async (imageData) => {
    try {
      const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      const fileType = imageData.type || 'image/jpeg';
      if (!ALLOWED_TYPES.includes(fileType.toLowerCase())) {
        throw new Error('Invalid file type. Only JPEG, PNG, and WebP images are allowed.');
      }
      // Use a safe, predictable filename — never trust the caller's filename
      const ext = fileType.split('/')[1].replace('jpeg', 'jpg');
      const safeName = `profile_${Date.now()}.${ext}`;

      const formData = new FormData();
      formData.append('profile_picture', {
        uri: imageData.uri,
        type: fileType,
        name: safeName,
      });

      const response = await apiClient.post('/user/profile/picture', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      
      // Update user data in storage if successful
      if (response && response.user) {
        await AsyncStorage.setItem('user_data', JSON.stringify(response.user));
        
        // Update Zustand store with updated user
        const setUser = useAuthStore.getState().setUser;
        setUser(response.user);
      }
      
      return response;
    } catch (error) {
      console.error('Upload profile picture error:', error);
      throw error;
    }
  },

  // Get user's favorite outfits
  getFavoriteOutfits: async (page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/user/favorites?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get favorite outfits error:', error);
      throw error;
    }
  },

  // Add outfit to favorites
  addToFavorites: async (outfitId) => {
    try {
      const response = await apiClient.post(`/user/favorites/${outfitId}`);
      return response;
    } catch (error) {
      console.error('Add to favorites error:', error);
      throw error;
    }
  },

  // Remove outfit from favorites
  removeFromFavorites: async (outfitId) => {
    try {
      const response = await apiClient.delete(`/user/favorites/${outfitId}`);
      return response;
    } catch (error) {
      console.error('Remove from favorites error:', error);
      throw error;
    }
  },

  // Get user's saved collections
  getCollections: async (page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/user/collections?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get collections error:', error);
      throw error;
    }
  },

  // Create new collection
  createCollection: async (collectionData) => {
    try {
      const response = await apiClient.post('/user/collections', collectionData);
      return response;
    } catch (error) {
      console.error('Create collection error:', error);
      throw error;
    }
  },

  // Search users
  searchUsers: async (query, page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/users/search?q=${encodeURIComponent(query)}&page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Search users error:', error);
      throw error;
    }
  },

  // Get user's wardrobe
  getWardrobe: async (category = null, page = 1, limit = 20) => {
    try {
      const query = category ? `?category=${category}&page=${page}&limit=${limit}` : `?page=${page}&limit=${limit}`;
      const response = await apiClient.get(`/user/wardrobe${query}`);
      return response;
    } catch (error) {
      console.error('Get wardrobe error:', error);
      throw error;
    }
  },

  // Add item to wardrobe
  addToWardrobe: async (itemData) => {
    try {
      const response = await apiClient.post('/user/wardrobe', itemData);
      return response;
    } catch (error) {
      console.error('Add to wardrobe error:', error);
      throw error;
    }
  },

  // Delete account
  deleteAccount: async (confirmationData) => {
    try {
      // Revoke push token before deleting so the server can clean it up
      try {
        await apiClient.delete('/user/push-token');
      } catch (_) {
        // Non-fatal — proceed with deletion even if token revoke fails
      }

      const response = await apiClient.delete('/user/account', { data: confirmationData });

      // Clear local storage after successful deletion
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('user_data');

      return response;
    } catch (error) {
      console.error('Delete account error:', error);
      throw error;
    }
  },

  // Export all user data (GDPR data portability)
  exportData: async () => {
    try {
      const response = await apiClient.get('/user/export');
      return response;
    } catch (error) {
      console.error('Export data error:', error);
      throw error;
    }
  },

  // Request a GDPR data export sent as a JSON attachment to the user's registered email
  requestDataExport: async () => {
    try {
      const response = await apiClient.post('/user/export/email');
      return response;
    } catch (error) {
      console.error('Request data export error:', error);
      throw error;
    }
  },

  // Push notification related APIs
  
  // Update push token
  updatePushToken: async (pushToken) => {
    try {
      const response = await apiClient.put('/user/push-token', { 
        push_token: pushToken,
        platform: Platform.OS 
      });
      return response;
    } catch (error) {
      console.error('Update push token error:', error);
      throw error;
    }
  },

  // Remove push token
  removePushToken: async () => {
    try {
      const response = await apiClient.delete('/user/push-token');
      return response;
    } catch (error) {
      console.error('Remove push token error:', error);
      throw error;
    }
  },

  // Record consent to send try-on photos to FASHN (required before /analyze/tryon)
  acceptTryOnConsent: async () => {
    try {
      const response = await apiClient.post('/user/tryon-consent');
      return response;
    } catch (error) {
      console.error('Accept try-on consent error:', error);
      throw error;
    }
  },

  // Withdraw try-on consent
  withdrawTryOnConsent: async () => {
    try {
      const response = await apiClient.delete('/user/tryon-consent');
      return response;
    } catch (error) {
      console.error('Withdraw try-on consent error:', error);
      throw error;
    }
  },

  getScoreHistory: async (limit = 30) => {
    try {
      const response = await apiClient.get(`/user/score-history?limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get score history error:', error);
      throw error;
    }
  },

  getWeeklyReport: async () => {
    try {
      const response = await apiClient.get('/user/weekly-report');
      return response;
    } catch (error) {
      console.error('Get weekly report error:', error);
      throw error;
    }
  },

};

export default userApi;