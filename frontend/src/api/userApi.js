import apiClient from './apiClient';

// User API service for handling user profiles and subscriptions
const userApi = {
  // Get the user's profile
  getProfile: async () => {
    try {
      const response = await apiClient.get('/user/profile');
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
      console.error('Change password error:', error);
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
  }
};

export default userApi;