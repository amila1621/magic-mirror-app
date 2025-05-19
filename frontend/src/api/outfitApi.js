import apiClient from './apiClient';
import useAuthStore from '../store/zustand/authStore';

// Outfit API service for handling outfit analysis and management
const outfitApi = {
  // Analyze an outfit from an image
  analyzeOutfit: async (imageUri, occasion) => {
    try {
      // Create form data for image upload
      const formData = new FormData();
      
      // Add the image file
      const filename = imageUri.split('/').pop();
      const match = /\.(\w+)$/.exec(filename);
      const type = match ? `image/${match[1]}` : 'image/jpeg';
      
      formData.append('image', {
        uri: imageUri,
        name: filename,
        type,
      });
      
      // Add the occasion if provided
      if (occasion) {
        formData.append('occasion', occasion);
      }
      
      // Get auth token from Zustand store
      const authToken = useAuthStore.getState().token;
      
      // Make the API request with form data and explicit authorization
      const response = await apiClient.post('/outfits/analyze', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'Authorization': `Bearer ${authToken}`,
        },
      });
      
      return response;
    } catch (error) {
      console.error('Outfit analysis error:', error);
      throw error;
    }
  },
  
  // Get all outfits for the current user
  getOutfits: async () => {
    try {
      const response = await apiClient.get('/outfits');
      return response;
    } catch (error) {
      console.error('Get outfits error:', error);
      throw error;
    }
  },
  
  // Get a specific outfit by ID
  getOutfit: async (outfitId) => {
    try {
      const response = await apiClient.get(`/outfits/${outfitId}`);
      return response;
    } catch (error) {
      console.error(`Get outfit ${outfitId} error:`, error);
      throw error;
    }
  },
  
  // Get saved/favorite outfits (lookbook)
  getLookbook: async () => {
    try {
      const response = await apiClient.get('/outfits/lookbook');
      return response;
    } catch (error) {
      console.error('Get lookbook error:', error);
      throw error;
    }
  },
  
  // Update an outfit (e.g., mark as favorite, add tags)
  updateOutfit: async (outfitId, data) => {
    try {
      const response = await apiClient.put(`/outfits/${outfitId}`, data);
      return response;
    } catch (error) {
      console.error(`Update outfit ${outfitId} error:`, error);
      throw error;
    }
  },
  
  // Delete an outfit
  deleteOutfit: async (outfitId) => {
    try {
      const response = await apiClient.delete(`/outfits/${outfitId}`);
      return response;
    } catch (error) {
      console.error(`Delete outfit ${outfitId} error:`, error);
      throw error;
    }
  }
};

export default outfitApi;