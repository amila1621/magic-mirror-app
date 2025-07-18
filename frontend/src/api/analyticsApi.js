import apiClient from './apiClient';

// Analytics API service
const analyticsApi = {
  // Get outfit analytics
  getOutfitAnalytics: async (outfitId) => {
    try {
      const response = await apiClient.get(`/analytics/outfits/${outfitId}`);
      return response;
    } catch (error) {
      console.error('Get outfit analytics error:', error);
      throw error;
    }
  },

  // Get user style analytics
  getUserStyleAnalytics: async (period = 'month') => {
    try {
      const response = await apiClient.get(`/analytics/style?period=${period}`);
      return response;
    } catch (error) {
      console.error('Get user style analytics error:', error);
      throw error;
    }
  },

  // Get color analytics
  getColorAnalytics: async (period = 'month') => {
    try {
      const response = await apiClient.get(`/analytics/colors?period=${period}`);
      return response;
    } catch (error) {
      console.error('Get color analytics error:', error);
      throw error;
    }
  },

  // Get trend analytics
  getTrendAnalytics: async (category = 'all') => {
    try {
      const response = await apiClient.get(`/analytics/trends?category=${category}`);
      return response;
    } catch (error) {
      console.error('Get trend analytics error:', error);
      throw error;
    }
  },

  // Get outfit performance metrics
  getOutfitPerformance: async (outfitId) => {
    try {
      const response = await apiClient.get(`/analytics/outfits/${outfitId}/performance`);
      return response;
    } catch (error) {
      console.error('Get outfit performance error:', error);
      throw error;
    }
  },

  // Get user engagement metrics
  getUserEngagement: async (period = 'week') => {
    try {
      const response = await apiClient.get(`/analytics/engagement?period=${period}`);
      return response;
    } catch (error) {
      console.error('Get user engagement error:', error);
      throw error;
    }
  },

  // Get style recommendations analytics
  getRecommendationAnalytics: async (period = 'month') => {
    try {
      const response = await apiClient.get(`/analytics/recommendations?period=${period}`);
      return response;
    } catch (error) {
      console.error('Get recommendation analytics error:', error);
      throw error;
    }
  },

  // Get wardrobe analytics
  getWardrobeAnalytics: async () => {
    try {
      const response = await apiClient.get('/analytics/wardrobe');
      return response;
    } catch (error) {
      console.error('Get wardrobe analytics error:', error);
      throw error;
    }
  },

  // Get seasonal trends
  getSeasonalTrends: async (season) => {
    try {
      const response = await apiClient.get(`/analytics/seasonal?season=${season}`);
      return response;
    } catch (error) {
      console.error('Get seasonal trends error:', error);
      throw error;
    }
  },

  // Get AI analysis insights
  getAIInsights: async (analysisId) => {
    try {
      const response = await apiClient.get(`/analytics/ai-insights/${analysisId}`);
      return response;
    } catch (error) {
      console.error('Get AI insights error:', error);
      throw error;
    }
  },

  // Track outfit interaction
  trackOutfitInteraction: async (outfitId, interactionType, data = {}) => {
    try {
      const response = await apiClient.post(`/analytics/outfits/${outfitId}/interactions`, {
        type: interactionType,
        data,
        timestamp: new Date().toISOString()
      });
      return response;
    } catch (error) {
      console.error('Track outfit interaction error:', error);
      throw error;
    }
  },

  // Track user behavior
  trackUserBehavior: async (eventType, eventData = {}) => {
    try {
      const response = await apiClient.post('/analytics/behavior', {
        event_type: eventType,
        event_data: eventData,
        timestamp: new Date().toISOString()
      });
      return response;
    } catch (error) {
      console.error('Track user behavior error:', error);
      throw error;
    }
  },

  // Get usage statistics
  getUsageStatistics: async (period = 'month') => {
    try {
      const response = await apiClient.get(`/analytics/usage?period=${period}`);
      return response;
    } catch (error) {
      console.error('Get usage statistics error:', error);
      throw error;
    }
  }
};

export default analyticsApi;