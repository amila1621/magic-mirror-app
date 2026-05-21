import apiClient from './apiClient';

const wardrobeApi = {
  // Get user's wardrobe items with optional filtering
  getWardrobe: async (filters = {}) => {
    try {
      const queryParams = new URLSearchParams();
      
      // Add filters to query params
      if (filters.category) queryParams.append('category', filters.category);
      if (filters.item_type) queryParams.append('item_type', filters.item_type);
      if (filters.color) queryParams.append('color', filters.color);
      if (filters.formality_level) queryParams.append('formality_level', filters.formality_level);
      if (filters.season) queryParams.append('season', filters.season);
      if (filters.per_page) queryParams.append('per_page', filters.per_page);
      
      const queryString = queryParams.toString();
      const url = `/wardrobe/${queryString ? `?${queryString}` : ''}`;
      
      const response = await apiClient.get(url);
      return response;
    } catch (error) {
      console.error('Get wardrobe error:', error);
      throw error;
    }
  },

  // Get wardrobe statistics
  getWardrobeStats: async () => {
    try {
      const response = await apiClient.get('/wardrobe/stats/summary');
      return response;
    } catch (error) {
      console.error('Get wardrobe stats error:', error);
      throw error;
    }
  },

  // Get outfit suggestions based on wardrobe
  getOutfitSuggestions: async (occasion = null, limit = 10) => {
    try {
      const params = new URLSearchParams();
      if (occasion) params.append('occasion', occasion);
      if (limit) params.append('suggestions', limit.toString()); // Convert to string for URL
      
      const queryString = params.toString();
      const url = `/wardrobe/suggestions${queryString ? `?${queryString}` : ''}`;
      const response = await apiClient.get(url);
      return response;
    } catch (error) {
      console.error('Get outfit suggestions error:', error);
      throw error;
    }
  },

  // Get specific wardrobe item
  getWardrobeItem: async (id) => {
    try {
      const response = await apiClient.get(`/wardrobe/${id}`);
      return response;
    } catch (error) {
      console.error('Get wardrobe item error:', error);
      throw error;
    }
  },

  // Update wardrobe item
  updateWardrobeItem: async (id, data) => {
    try {
      const response = await apiClient.put(`/wardrobe/${id}`, data);
      return response;
    } catch (error) {
      console.error('Update wardrobe item error:', error);
      throw error;
    }
  },

  // Delete wardrobe item
  deleteWardrobeItem: async (id) => {
    try {
      const response = await apiClient.delete(`/wardrobe/${id}`);
      return response;
    } catch (error) {
      console.error('Delete wardrobe item error:', error);
      throw error;
    }
  },

  // Toggle favorite status
  toggleFavorite: async (id, isFavorite) => {
    try {
      const response = await apiClient.put(`/wardrobe/${id}`, {
        is_favorite: isFavorite
      });
      return response;
    } catch (error) {
      console.error('Toggle favorite error:', error);
      throw error;
    }
  },

  getWardrobeMission: async () => {
    try {
      const response = await apiClient.get('/wardrobe/mission');
      return response;
    } catch (error) {
      console.error('Get wardrobe mission error:', error);
      throw error;
    }
  }
};

export default wardrobeApi;