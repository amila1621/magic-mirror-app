import apiClient from './apiClient';
import useAuthStore from '../store/zustand/authStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ErrorHandler from '../utils/errorHandler';

// Maximum number of retries on network error
const MAX_RETRIES = 2;
const RETRY_DELAY = 1000; // 1 second between retries

// Storage keys for caching
const CACHE_KEYS = {
  OUTFITS: 'cached_outfits',
  LOOKBOOK: 'cached_lookbook',
  OUTFIT_DETAILS: 'cached_outfit_'
};

// Helper for retrying API calls with caching support
const retryRequest = async (apiCall, cacheKey = null, retries = MAX_RETRIES) => {
  try {
    // Try to make the API call
    const response = await apiCall();
    
    // If successful and we have a cache key, update the cache
    if (cacheKey) {
      try {
        await AsyncStorage.setItem(cacheKey, JSON.stringify({
          data: response,
          timestamp: Date.now()
        }));
      } catch (cacheError) {
        console.log('Error caching data:', cacheError);
      }
    }
    
    return response;
  } catch (error) {
    // If we have a cache key, try to load cached data
    if (cacheKey) {
      try {
        const cachedData = await AsyncStorage.getItem(cacheKey);
        if (cachedData) {
          const parsed = JSON.parse(cachedData);
          console.log(`Using cached data for ${cacheKey} from ${new Date(parsed.timestamp)}`);
          return parsed.data;
        }
      } catch (cacheError) {
        console.log('Error reading cache:', cacheError);
      }
    }
    
    // Only retry on network errors
    if (error.message === 'Network Error' && retries > 0) {
      console.log(`Network error, retrying... (${MAX_RETRIES - retries + 1}/${MAX_RETRIES})`);
      // Wait before retrying
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
      return retryRequest(apiCall, cacheKey, retries - 1);
    }
    throw error;
  }
};

// Outfit API service for handling outfit analysis and management
const outfitApi = {
  // Analyze an outfit from an image
  analyzeOutfit: async (imageUri, occasion) => {
    return retryRequest(async () => {
      try {
        console.log('🔍 ANALYZE OUTFIT REQUEST');
        console.log('Image URI:', imageUri);
        console.log('Occasion:', occasion);
        console.log('API Base URL:', apiClient.defaults.baseURL);
        
        // Create form data for image upload
        const formData = new FormData();
        
        // Add the image file
        const filename = imageUri.split('/').pop();
        const match = /\.(\w+)$/.exec(filename);
        const type = match ? `image/${match[1]}` : 'image/jpeg';
        
        console.log('Image filename:', filename);
        console.log('Image type:', type);
        
        formData.append('image', {
          uri: imageUri,
          name: filename,
          type,
        });
        
        // Add analysis request as JSON string (required by Python backend)
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        // Get auth token from Zustand store
        const authToken = useAuthStore.getState().token;
        console.log('Auth token present:', !!authToken);
        console.log('Auth token (first 20 chars):', authToken?.substring(0, 20) + '...');
        
        console.log('🚀 Sending request to /outfits/analyze');
        
        // Make the API request with form data and explicit authorization
        const response = await apiClient.post('/outfits/analyze', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
        });
        
        console.log('✅ Analysis response received');
        console.log('Response status:', response.status);
        console.log('Response data keys:', Object.keys(response.data || {}));
        
        // Enhanced response processing for Python backend
        return {
          ...response,
          // Add enhanced data processing
          enhanced: {
            wardrobeInsights: response?.wardrobe_items?.map(item => ({
              type: item.type,
              category: item.category,
              color: item.color,
              colorHex: item.color_hex,
              pattern: item.pattern || 'solid',
              material: item.material_estimate,
              formality: item.formality || 'casual',
              fitStyle: item.fit_style || 'regular',
              confidence: item.confidence || 0.8
            })) || [],
            styleAssessment: response?.insights?.style_assessment || {},
            colorAnalysis: response?.insights?.color_analysis || {},
            fitAnalysis: response?.insights?.fit_analysis || {},
            occasionAnalysis: response?.insights?.occasion_analysis || {},
            overallRating: response?.overall_rating || 0.7,
            confidenceScore: response?.confidence_score || 0.7,
            suggestions: response?.suggestions || []
          }
        };
      } catch (error) {
        console.error('❌ Outfit analysis error:', error);
        console.error('Error details:', {
          message: error.message,
          response: error.response?.data,
          status: error.response?.status,
          url: error.config?.url,
          baseURL: error.config?.baseURL
        });
        throw error;
      }
    });
  },

  // Analyze an outfit from base64 image data (for local storage privacy)
  // Note: Uses data URI directly without blob conversion for React Native compatibility
  analyzeOutfitBase64: async (base64Data, occasion) => {
    return retryRequest(async () => {
      try {
        // Validate base64Data
        if (!base64Data || typeof base64Data !== 'string') {
          throw new Error('Invalid base64 data provided');
        }

        // Handle both data URI format and plain base64 strings
        let base64String;
        let mimeType = 'image/jpeg'; // Default mime type
        
        if (base64Data.includes('data:')) {
          // Data URI format: data:image/jpeg;base64,/9j/4AAQSkZJRgABA...
          const parts = base64Data.split(',');
          if (parts.length !== 2) {
            throw new Error('Invalid data URI format');
          }
          
          base64String = parts[1];
          // Extract mime type from data URI
          const headerParts = parts[0].split(':');
          if (headerParts.length >= 2) {
            const typeAndEncoding = headerParts[1].split(';')[0];
            if (typeAndEncoding) {
              mimeType = typeAndEncoding;
            }
          }
        } else {
          // Plain base64 string
          base64String = base64Data;
        }

        // Create form data for image upload using data URI directly
        const formData = new FormData();
        
        // Add the image file using data URI (React Native compatible)
        formData.append('image', {
          uri: `data:${mimeType};base64,${base64String}`,
          name: 'outfit.jpg',
          type: mimeType,
        });
        
        // Add analysis request as JSON string (required by Python backend)
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        // Get auth token from Zustand store
        const authToken = useAuthStore.getState().token;
        
        // Make the API request with form data
        const response = await apiClient.post('/outfits/analyze', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
        });
        
        // Enhanced response processing for Python backend
        return {
          ...response,
          // Add enhanced data processing for base64 analysis
          enhanced: {
            wardrobeInsights: response?.wardrobe_items?.map(item => ({
              type: item.type,
              category: item.category,
              color: item.color,
              colorHex: item.color_hex,
              pattern: item.pattern || 'solid',
              material: item.material_estimate,
              formality: item.formality || 'casual',
              fitStyle: item.fit_style || 'regular',
              confidence: item.confidence || 0.8
            })) || [],
            styleAssessment: response?.insights?.style_assessment || {},
            colorAnalysis: response?.insights?.color_analysis || {},
            fitAnalysis: response?.insights?.fit_analysis || {},
            occasionAnalysis: response?.insights?.occasion_analysis || {},
            overallRating: response?.overall_rating || 0.7,
            confidenceScore: response?.confidence_score || 0.7,
            suggestions: response?.suggestions || []
          }
        };
      } catch (error) {
        console.error('Base64 outfit analysis error:', error);
        throw error;
      }
    });
  },
  
  // Get all outfits for the current user
  getOutfits: async () => {
    return retryRequest(async () => {
      try {
        console.log('\n📋 === GET OUTFITS REQUEST ===');
        const authToken = useAuthStore.getState().token;
        console.log('🔐 Token at request time:', authToken ? `EXISTS (${authToken.substring(0, 20)}...)` : '❌ MISSING');
        
        const response = await apiClient.get('/outfits');
        console.log('✅ GET /outfits SUCCESS:', response.data);
        return response;
      } catch (error) {
        console.error('❌ GET /outfits ERROR:', error.response?.status, error.response?.data || error.message);
        throw error;
      }
    }, CACHE_KEYS.OUTFITS);
  },
  
  // Get a specific outfit by ID
  getOutfit: async (outfitId) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get(`/outfits/${outfitId}`);
        return response;
      } catch (error) {
        console.error(`Get outfit ${outfitId} error:`, error);
        throw error;
      }
    }, `${CACHE_KEYS.OUTFIT_DETAILS}${outfitId}`);
  },
  
  // Get saved/favorite outfits (lookbook)
  getLookbook: async () => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get('/outfits/lookbook');
        return response;
      } catch (error) {
        console.error('Get lookbook error:', error);
        throw error;
      }
    }, CACHE_KEYS.LOOKBOOK);
  },
  
  // Update an outfit (e.g., mark as favorite, add tags)
  updateOutfit: async (outfitId, data) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.put(`/outfits/${outfitId}`, data);
        return response;
      } catch (error) {
        console.error(`Update outfit ${outfitId} error:`, error);
        throw error;
      }
    });
  },
  
  // Delete an outfit
  deleteOutfit: async (outfitId) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.delete(`/outfits/${outfitId}`);
        return response;
      } catch (error) {
        console.error(`Delete outfit ${outfitId} error:`, error);
        throw error;
      }
    });
  },
  
  // Save an outfit to lookbook
  saveToLookbook: async (analysisResults) => {
    return retryRequest(async () => {
      try {
        // Check if we have an outfit_id from the analysis response
        let outfitId = analysisResults.outfit_id || analysisResults.id;
        let response;
        
        if (!outfitId) {
          // If no ID exists, we need to create a new outfit first
          const outfitData = {
            title: analysisResults.style || 'Saved Outfit',
            image_url: analysisResults.image_url,
            tags: analysisResults.style ? [analysisResults.style.toLowerCase()] : [],
            // Add these additional fields for better details display
            analysis_summary: `This outfit best represents a ${analysisResults.style?.toLowerCase() || 'casual'} style, 
            which is appropriate for ${analysisResults.occasion || 'everyday'} settings.`,
            style_analysis: analysisResults.style || 'Casual',
            // If there are colors, save them too
            colors: analysisResults.colors?.secondary || [],
            // Store recommendations if available
            recommendations: Array.isArray(analysisResults.suggestions) 
              ? analysisResults.suggestions.map(sugg => typeof sugg === 'object' ? sugg.suggestion || sugg.text || String(sugg) : sugg).join(". ")
              : ''
          };
          
          response = await apiClient.post('/outfits', outfitData);
          outfitId = response.data?.id;
        }
        
        if (!outfitId) {
          throw new Error('Failed to create or identify outfit');
        }
        
        // Now mark the outfit as favorite (add to lookbook)
        response = await apiClient.put(`/outfits/${outfitId}`, {
          is_favorite: true
        });
        
        return response;
      } catch (error) {
        console.error('Save to lookbook error:', error);
        throw error;
      }
    });
  },

  // Analyze style from an image
  analyzeStyle: async (imageData) => {
    return retryRequest(async () => {
      try {
        const formData = new FormData();
        
        if (typeof imageData === 'string') {
          // Image URI
          const filename = imageData.split('/').pop();
          const match = /\.(\w+)$/.exec(filename);
          const type = match ? `image/${match[1]}` : 'image/jpeg';
          
          formData.append('image', {
            uri: imageData,
            name: filename,
            type,
          });
        } else if (imageData.imageUri) {
          // Object with imageUri
          const filename = imageData.imageUri.split('/').pop();
          const match = /\.(\w+)$/.exec(filename);
          const type = match ? `image/${match[1]}` : 'image/jpeg';
          
          formData.append('image', {
            uri: imageData.imageUri,
            name: filename,
            type,
          });
        }
        
        const authToken = useAuthStore.getState().token;
        
        const response = await apiClient.post('/outfits/analyze-style', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
        });
        
        return response;
      } catch (error) {
        console.error('Style analysis error:', error);
        throw error;
      }
    });
  },

  // Analyze colors from an image
  analyzeColors: async (imageData) => {
    return retryRequest(async () => {
      try {
        const formData = new FormData();
        
        if (typeof imageData === 'string') {
          // Image URI
          const filename = imageData.split('/').pop();
          const match = /\.(\w+)$/.exec(filename);
          const type = match ? `image/${match[1]}` : 'image/jpeg';
          
          formData.append('image', {
            uri: imageData,
            name: filename,
            type,
          });
        } else if (imageData.imageUri) {
          // Object with imageUri
          const filename = imageData.imageUri.split('/').pop();
          const match = /\.(\w+)$/.exec(filename);
          const type = match ? `image/${match[1]}` : 'image/jpeg';
          
          formData.append('image', {
            uri: imageData.imageUri,
            name: filename,
            type,
          });
        }
        
        const authToken = useAuthStore.getState().token;
        
        const response = await apiClient.post('/outfits/analyze-colors', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
        });
        
        return response;
      } catch (error) {
        console.error('Color analysis error:', error);
        throw error;
      }
    });
  },

  // Get outfit recommendations based on preferences
  getRecommendations: async (preferences = {}) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.post('/outfits/recommendations', preferences);
        return response;
      } catch (error) {
        console.error('Get recommendations error:', error);
        throw error;
      }
    });
  },

  // Get style trends
  getStyleTrends: async (category = 'all') => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get(`/outfits/trends?category=${category}`);
        return response;
      } catch (error) {
        console.error('Get style trends error:', error);
        throw error;
      }
    });
  },

  // Get color palette for outfit
  getColorPalette: async (outfitId) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get(`/outfits/${outfitId}/colors`);
        return response;
      } catch (error) {
        console.error('Get color palette error:', error);
        throw error;
      }
    });
  },

  // Get outfit match score
  getMatchScore: async (outfitId) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get(`/outfits/${outfitId}/match-score`);
        return response;
      } catch (error) {
        console.error('Get match score error:', error);
        throw error;
      }
    });
  },

  // Share outfit
  shareOutfit: async (outfitId, shareData) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.post(`/outfits/${outfitId}/share`, shareData);
        return response;
      } catch (error) {
        console.error('Share outfit error:', error);
        throw error;
      }
    });
  },

  // Get outfit history
  getOutfitHistory: async (page = 1, limit = 20) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get(`/outfits/history?page=${page}&limit=${limit}`);
        return response;
      } catch (error) {
        console.error('Get outfit history error:', error);
        throw error;
      }
    });
  },

  // Search outfits
  searchOutfits: async (query, filters = {}) => {
    return retryRequest(async () => {
      try {
        const params = new URLSearchParams({
          q: query,
          ...filters
        });
        const response = await apiClient.get(`/outfits/search?${params}`);
        return response;
      } catch (error) {
        console.error('Search outfits error:', error);
        throw error;
      }
    });
  },

  // Get similar outfits
  getSimilarOutfits: async (outfitId, limit = 10) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get(`/outfits/${outfitId}/similar?limit=${limit}`);
        return response;
      } catch (error) {
        console.error('Get similar outfits error:', error);
        throw error;
      }
    });
  },

  // Rate outfit
  rateOutfit: async (outfitId, rating) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.post(`/outfits/${outfitId}/rate`, { rating });
        return response;
      } catch (error) {
        console.error('Rate outfit error:', error);
        throw error;
      }
    });
  },

  // Clear outfit cache
  clearCache: async () => {
    try {
      const keys = Object.values(CACHE_KEYS);
      await AsyncStorage.multiRemove(keys);
      console.log('Outfit cache cleared');
    } catch (error) {
      console.error('Error clearing outfit cache:', error);
    }
  },

  // Get user's analysis history for personalized insights
  // Note: This endpoint doesn't exist yet on the backend, so we'll simulate it
  getUserAnalysisHistory: async () => {
    // Simulate API response - in future this should call actual endpoint
    // return retryRequest(async () => {
    //   const response = await apiClient.get('/outfits/user/history');
    //   // ... API logic
    // }, 'user_analysis_history');
    
    // For now, return empty array to avoid 404 errors
    console.log('getUserAnalysisHistory: Backend endpoint not implemented yet');
    return [];
  }
};

export default outfitApi;