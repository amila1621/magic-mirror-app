// Outfit API service for the Fashion Insight App
import apiService from './apiClient';

// Outfit endpoints
const OUTFIT_ENDPOINTS = {
  ANALYZE: '/outfits/analyze',
  HISTORY: '/outfits/history',
  DETAIL: '/outfits',  // Will be appended with /:id
};

// Outfit service functions
const outfitApi = {
  /**
   * Analyze an outfit image
   * 
   * Uploads an outfit image to the server for AI analysis and returns
   * detailed insights about colors, style, and recommendations.
   * 
   * @param {string} imageUri - Local URI of the outfit image
   * @param {Object} options - Additional analysis options
   * @param {string} options.occasion - Occasion for the outfit (e.g., 'casual', 'formal')
   * @param {string} options.season - Season for the outfit (e.g., 'summer', 'winter')
   * @returns {Promise<Object>} - Detailed outfit analysis results
   */
  analyzeOutfit: async (imageUri, options = {}) => {
    try {
      // Upload image with additional fields
      const response = await apiService.uploadImage(
        OUTFIT_ENDPOINTS.ANALYZE,
        imageUri,
        options
      );
      
      return response;
    } catch (error) {
      // Check if this is a subscription limit error
      if (error.code === 'subscription/limit-reached') {
        throw {
          code: 'subscription/limit-reached',
          message: 'You\'ve reached your daily analysis limit. Upgrade to Premium for unlimited analyses.',
          limitReached: true
        };
      }
      
      throw error;
    }
  },
  
  /**
   * Get outfit analysis history
   * 
   * Retrieves the user's past outfit analyses, with pagination support.
   * 
   * @param {Object} options - Query options
   * @param {number} options.page - Page number for pagination (default: 1)
   * @param {number} options.limit - Number of items per page (default: 10)
   * @returns {Promise<Object>} - Paginated outfit history
   */
  getHistory: async (options = { page: 1, limit: 10 }) => {
    return apiService.get(OUTFIT_ENDPOINTS.HISTORY, options);
  },
  
  /**
   * Get details for a specific outfit analysis
   * 
   * Retrieves the complete details for a previously analyzed outfit.
   * 
   * @param {string} outfitId - ID of the outfit analysis to retrieve
   * @returns {Promise<Object>} - Complete outfit analysis data
   */
  getOutfitDetails: async (outfitId) => {
    return apiService.get(`${OUTFIT_ENDPOINTS.DETAIL}/${outfitId}`);
  },
  
  /**
   * Delete an outfit analysis from history
   * 
   * Removes a specific outfit analysis from the user's history.
   * 
   * @param {string} outfitId - ID of the outfit analysis to delete
   * @returns {Promise<Object>} - Response indicating deletion status
   */
  deleteOutfit: async (outfitId) => {
    return apiService.delete(`${OUTFIT_ENDPOINTS.DETAIL}/${outfitId}`);
  },
  
  /**
   * Update outfit analysis metadata
   * 
   * Allows updating metadata such as notes or tags for an outfit analysis.
   * 
   * @param {string} outfitId - ID of the outfit analysis to update
   * @param {Object} updateData - Data to update (notes, tags, etc.)
   * @returns {Promise<Object>} - Updated outfit data
   */
  updateOutfitMetadata: async (outfitId, updateData) => {
    return apiService.patch(`${OUTFIT_ENDPOINTS.DETAIL}/${outfitId}`, updateData);
  },
};

export default outfitApi;