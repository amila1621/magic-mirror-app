import apiClient from './apiClient';
import useAuthStore from '../store/zustand/authStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ErrorHandler from '../utils/errorHandler';
import Logger from '../utils/logger';
import imageCacheService from '../services/imageCacheService';
import * as FileSystem from 'expo-file-system';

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
        Logger.log('Error caching data:', cacheError);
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
          Logger.log(`Using cached data for ${cacheKey} from ${new Date(parsed.timestamp)}`);
          return parsed.data;
        }
      } catch (cacheError) {
        Logger.log('Error reading cache:', cacheError);
      }
    }
    
    // Only retry on network errors
    if (error.message === 'Network Error' && retries > 0) {
      Logger.log(`Network error, retrying... (${MAX_RETRIES - retries + 1}/${MAX_RETRIES})`);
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
        Logger.debug(' ANALYZE OUTFIT REQUEST');
        Logger.log('Image URI:', imageUri);
        Logger.log('Occasion:', occasion);
        Logger.log('API Base URL:', apiClient.defaults.baseURL);
        
        // Create form data for image upload
        const formData = new FormData();
        
        // Add the image file
        const filename = imageUri.split('/').pop();
        const match = /\.(\w+)$/.exec(filename);
        const type = match ? `image/${match[1]}` : 'image/jpeg';
        
        Logger.log('Image filename:', filename);
        Logger.log('Image type:', type);
        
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
        Logger.log('Auth token present:', !!authToken);
        Logger.log('Auth token (first 20 chars):', authToken?.substring(0, 20) + '...');
        
        Logger.log('🚀 Sending request to /outfits/analyze');
        
        // Make the API request with form data and explicit authorization
        const response = await apiClient.post('/outfits/analyze', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
        });
        
        Logger.debug(' Analysis response received');
        Logger.log('Response status:', response.status);
        Logger.log('Response data keys:', Object.keys(response.data || {}));
        
        // Debug logging for response structure
        Logger.log('🔍 analyzeOutfit response structure:');
        Logger.log('🔍 response:', typeof response, Object.keys(response || {}));
        Logger.log('🔍 response.data:', typeof response?.data, Object.keys(response?.data || {}));
        Logger.log('🔍 response.data.outfit_id:', response?.data?.outfit_id);
        Logger.log('🔍 response.outfit_id:', response?.outfit_id);
        
        // Store image reference if outfit was created with an ID
        const outfitId = response?.data?.outfit_id || response?.outfit_id;
        if (outfitId) {
          try {
            Logger.log('✅ About to store image reference for outfit:', outfitId);
            const imageRef = await imageCacheService.storeOutfitImageRef(outfitId, imageUri);
            Logger.log('📱 Image reference stored for outfit:', outfitId);
          } catch (error) {
            Logger.error('Failed to store image reference:', error);
            // Don't fail the whole request if image caching fails
          }
        } else {
          Logger.log('❌ No outfit_id found in response, skipping image caching');
        }
        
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
        Logger.error('❌ Outfit analysis error:', error);
        Logger.error('Error details:', {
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
        
        Logger.log('🚨 AFTER API CALL - analyzeOutfitBase64');
        
        // Debug logging for response structure
        Logger.log('🔍 analyzeOutfitBase64 response structure:');
        Logger.log('🔍 response:', typeof response, Object.keys(response || {}));
        Logger.log('🔍 response.data:', typeof response?.data, Object.keys(response?.data || {}));
        Logger.log('🔍 response.data.outfit_id:', response?.data?.outfit_id);
        Logger.log('🔍 response.outfit_id:', response?.outfit_id);
        
        // Store image reference if outfit was created with an ID
        const outfitId = response?.data?.outfit_id || response?.outfit_id;
        if (outfitId) {
          try {
            Logger.log('✅ About to store image reference for outfit:', outfitId);
            await imageCacheService.storeOutfitImageRef(outfitId, `data:${mimeType};base64,${base64String}`);
            Logger.log('📱 Image reference stored for outfit:', outfitId);
          } catch (error) {
            Logger.error('Failed to store image reference:', error);
            // Don't fail the whole request if image caching fails
          }
        } else {
          Logger.log('❌ No outfit_id found in response, skipping image caching');
        }
        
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
        Logger.error('Base64 outfit analysis error:', error);
        throw error;
      }
    });
  },
  
  // Get all outfits for the current user
  getOutfits: async () => {
    return retryRequest(async () => {
      try {
        Logger.log('\n📋 === GET OUTFITS REQUEST ===');
        const authToken = useAuthStore.getState().token;
        Logger.auth(' Token at request time:', authToken ? `EXISTS (${authToken.substring(0, 20)}...)` : '❌ MISSING');
        
        const response = await apiClient.get('/outfits');
        Logger.debug(' GET /outfits SUCCESS:', response.data);
        return response;
      } catch (error) {
        Logger.error('❌ GET /outfits ERROR:', error.response?.status, error.response?.data || error.message);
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
        Logger.error(`Get outfit ${outfitId} error:`, error);
        throw error;
      }
    }, `${CACHE_KEYS.OUTFIT_DETAILS}${outfitId}`);
  },
  
  // Get saved/favorite outfits (lookbook)
  getLookbook: async () => {
    // Force fresh data by not using cache
    try {
      Logger.log('🔥 FORCING FRESH LOOKBOOK REQUEST - NO CACHE');
      const response = await apiClient.get('/outfits/lookbook');
      
      // Helper: resolve thumbnail for one outfit — device cache first, then recover from
      // local_photo_reference (the original URI stored in the DB by saveToLookbook).
      const resolveOutfitThumbnail = async (outfit) => {
        try {
          // 1. Try device cache (fastest, always correct)
          const imageRef = await imageCacheService.getOutfitImageRef(outfit.id);
          if (imageRef) {
            outfit.thumbnail_url = imageRef.thumbnailUri;
            outfit.has_local_image = true;
            return;
          }

          // 2. Cache miss — try to recover from local_photo_reference stored in DB
          const localRef = outfit.local_photo_reference;
          if (localRef) {
            try {
              const fileInfo = await FileSystem.getInfoAsync(localRef);
              if (fileInfo.exists) {
                // Re-cache so future loads are instant
                await imageCacheService.storeOutfitImageRef(outfit.id, localRef);
                const recovered = await imageCacheService.getOutfitImageRef(outfit.id);
                if (recovered) {
                  outfit.thumbnail_url = recovered.thumbnailUri;
                  outfit.has_local_image = true;
                  Logger.log(`♻️ Recovered image for outfit ${outfit.id} from local_photo_reference`);
                  return;
                }
              }
            } catch (_) {
              // local_photo_reference may be stale — ignore
            }
          }

          outfit.has_local_image = false;
        } catch (error) {
          Logger.error(`Failed to resolve thumbnail for outfit ${outfit.id}:`, error);
          outfit.has_local_image = false;
        }
      };

      // Add cached image URLs to outfits
      Logger.log('🔍 LOOKBOOK DEBUG - Processing favorites...');
      if (response.data && response.data.favorites && Array.isArray(response.data.favorites)) {
          Logger.log(`🔍 Found ${response.data.favorites.length} favorite outfits`);
          for (const outfit of response.data.favorites) {
            await resolveOutfitThumbnail(outfit);
          }
          Logger.log('🔍 LOOKBOOK DEBUG - Final favorites with thumbnails:', response.data.favorites.map(f => ({ id: f.id, has_local_image: f.has_local_image, thumbnail_url: f.thumbnail_url })));
        }

        // Also check recent outfits if they exist
        if (response.data && response.data.recent && Array.isArray(response.data.recent)) {
          for (const outfit of response.data.recent) {
            await resolveOutfitThumbnail(outfit);
          }
        }
        
        return response;
      } catch (error) {
        Logger.error('Get lookbook error:', error);
        throw error;
      }
  },
  
  // Update an outfit (e.g., mark as favorite, add tags)
  updateOutfit: async (outfitId, data) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.put(`/outfits/${outfitId}`, data);
        return response;
      } catch (error) {
        Logger.error(`Update outfit ${outfitId} error:`, error);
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
        Logger.error(`Delete outfit ${outfitId} error:`, error);
        throw error;
      }
    });
  },
  
  // Save an outfit to lookbook
  saveToLookbook: async (analysisResults) => {
    return retryRequest(async () => {
      try {
        const suggestions = (analysisResults.suggestions || []).map(s =>
          typeof s === 'object' ? (s.suggestion || s.text || String(s)) : s
        );
        // Normalize colors: accept {name, hex} objects or plain strings
        // Backend expects List[str] for Pydantic validation, so we JSON-encode objects
        const rawColors = analysisResults.colors?.secondary || [];
        const normalizedColors = rawColors.map(c =>
          typeof c === 'string' ? c : JSON.stringify(c)
        );

        // Normalize occasions: accept {name, score} objects or plain strings
        const rawOccasions = analysisResults.occasions_suited || [];
        const normalizedOccasions = rawOccasions.map(o =>
          typeof o === 'string' ? o : (o.name || String(o))
        );

        const response = await apiClient.post('/outfits/save', {
          image_url: analysisResults.image_url || null,
          style: analysisResults.style || 'Saved Outfit',
          style_elements: analysisResults.style_elements || [],
          colors: normalizedColors,
          suggestions,
          overall_score: analysisResults.overall_score || null,
          overall_impression: analysisResults.overall_impression || null,
          overall_tone: analysisResults.overall_tone || [],
          occasions_suited: normalizedOccasions,
          feature_type: analysisResults.feature_type || null,
        });

        // Store the device-local image reference so Lookbook can show the thumbnail.
        // The image lives on the user's device (not the server) — we link the new
        // outfit_id to the local URI so getLookbook() can find it via imageCacheService.
        const newOutfitId = response.data?.outfit_id;
        const localImageUri = analysisResults.image_url;
        if (newOutfitId && localImageUri) {
          try {
            await imageCacheService.storeOutfitImageRef(newOutfitId, localImageUri);
            Logger.log('📱 Image reference stored for saved outfit:', newOutfitId);
          } catch (cacheErr) {
            Logger.warn('Failed to store image ref for saved outfit:', cacheErr);
            // Non-critical — don't fail the save
          }
        }

        return response;
      } catch (error) {
        Logger.error('Save to lookbook error:', error);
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
        Logger.error('Style analysis error:', error);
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
        Logger.error('Color analysis error:', error);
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
        Logger.error('Get recommendations error:', error);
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
        Logger.error('Get style trends error:', error);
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
        Logger.error('Get color palette error:', error);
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
        Logger.error('Get match score error:', error);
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
        Logger.error('Share outfit error:', error);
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
        Logger.error('Get outfit history error:', error);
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
        Logger.error('Search outfits error:', error);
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
        Logger.error('Get similar outfits error:', error);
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
        Logger.error('Rate outfit error:', error);
        throw error;
      }
    });
  },

  // Clear outfit cache
  clearCache: async () => {
    try {
      const keys = Object.values(CACHE_KEYS);
      await AsyncStorage.multiRemove(keys);
      Logger.log('Outfit cache cleared');
    } catch (error) {
      Logger.error('Error clearing outfit cache:', error);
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
    Logger.log('getUserAnalysisHistory: Backend endpoint not implemented yet');
    return [];
  },

  // === FEATURE-BASED AI ANALYSIS METHODS ===
  
  // Quick Score Analysis - MMFashion service for instant feedback (0.5-1s response)
  quickScore: async (imageUri, occasion) => {
    return retryRequest(async () => {
      try {
        Logger.debug('🚀 QUICK SCORE REQUEST');
        Logger.log('Image URI:', imageUri);
        Logger.log('Occasion:', occasion);
        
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
        
        // Add analysis request for quick score
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        const authToken = useAuthStore.getState().token;
        
        Logger.log('🚀 Sending request to /analyze/quick');
        
        // Make the API request to the new quick score endpoint
        const response = await apiClient.post('/analyze/quick', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
          timeout: 5000, // 5 second timeout for quick analysis
        });
        
        Logger.debug('✅ Quick score response received');
        Logger.log('Response status:', response.status);
        Logger.log('Response data:', response.data);
        
        return {
          ...response,
          featureType: 'quick_score',
          processingTime: response.data?.processing_time || '0.5s',
          quotaUsed: true
        };
      } catch (error) {
        Logger.error('❌ Quick score error:', error);
        throw error;
      }
    });
  },

  // Detailed Analysis - Enhanced Claude service for comprehensive insights (3-5s response)
  detailedAnalysis: async (imageUri, occasion) => {
    return retryRequest(async () => {
      try {
        Logger.debug('🚀 DETAILED ANALYSIS REQUEST');
        Logger.log('Image URI:', imageUri);
        Logger.log('Occasion:', occasion);
        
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
        
        // Add analysis request for detailed analysis
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true,
          include_detailed_insights: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        const authToken = useAuthStore.getState().token;
        
        Logger.log('🚀 Sending request to /analyze/detailed');
        
        // Make the API request to the new detailed analysis endpoint
        const response = await apiClient.post('/analyze/detailed', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
          timeout: 10000, // 10 second timeout for detailed analysis
        });
        
        Logger.debug('✅ Detailed analysis response received');
        Logger.log('Response status:', response.status);
        Logger.log('Response data keys:', Object.keys(response.data || {}));
        
        return {
          ...response,
          featureType: 'detailed_analysis',
          processingTime: response.data?.processing_time || '4s',
          quotaUsed: true
        };
      } catch (error) {
        Logger.error('❌ Detailed analysis error:', error);
        throw error;
      }
    });
  },

  // Style Search - Find similar outfits and inspiration (2s response)
  styleSearch: async (imageUri, occasion) => {
    return retryRequest(async () => {
      try {
        Logger.debug('🚀 STYLE SEARCH REQUEST');
        Logger.log('Image URI:', imageUri);
        Logger.log('Occasion:', occasion);
        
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
        
        // Add analysis request for style search
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        const authToken = useAuthStore.getState().token;
        
        Logger.log('🚀 Sending request to /analyze/search');
        
        // Make the API request to the new style search endpoint
        const response = await apiClient.post('/analyze/search', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
          timeout: 8000, // 8 second timeout for style search
        });
        
        Logger.debug('✅ Style search response received');
        Logger.log('Response status:', response.status);
        Logger.log('Response data keys:', Object.keys(response.data || {}));
        
        return {
          ...response,
          featureType: 'style_search',
          processingTime: response.data?.processing_time || '2s',
          quotaUsed: true
        };
      } catch (error) {
        Logger.error('❌ Style search error:', error);
        throw error;
      }
    });
  },

  // Virtual Try-On - See how items look on you (15s response)
  virtualTryOn: async (imageUri, occasion) => {
    return retryRequest(async () => {
      try {
        Logger.debug('🚀 VIRTUAL TRY-ON REQUEST');
        Logger.log('Image URI:', imageUri);
        Logger.log('Occasion:', occasion);
        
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
        
        // Add analysis request for virtual try-on
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true,
          include_virtual_tryon: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        const authToken = useAuthStore.getState().token;
        
        Logger.log('🚀 Sending request to /analyze/tryon');
        
        // Make the API request to the new virtual try-on endpoint
        const response = await apiClient.post('/analyze/tryon', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
          timeout: 30000, // 30 second timeout for virtual try-on
        });
        
        Logger.debug('✅ Virtual try-on response received');
        Logger.log('Response status:', response.status);
        Logger.log('Response data keys:', Object.keys(response.data || {}));
        
        return {
          ...response,
          featureType: 'virtual_tryon',
          processingTime: response.data?.processing_time || '15s',
          quotaUsed: true
        };
      } catch (error) {
        Logger.error('❌ Virtual try-on error:', error);
        throw error;
      }
    });
  },

  // Quick Score with base64 image data
  quickScoreBase64: async (base64Data, occasion) => {
    return retryRequest(async () => {
      try {
        // Validate and process base64Data similar to analyzeOutfitBase64
        if (!base64Data || typeof base64Data !== 'string') {
          throw new Error('Invalid base64 data provided');
        }

        let base64String;
        let mimeType = 'image/jpeg';
        
        if (base64Data.includes('data:')) {
          const parts = base64Data.split(',');
          if (parts.length !== 2) {
            throw new Error('Invalid data URI format');
          }
          base64String = parts[1];
          const headerParts = parts[0].split(':');
          if (headerParts.length >= 2) {
            const typeAndEncoding = headerParts[1].split(';')[0];
            if (typeAndEncoding) {
              mimeType = typeAndEncoding;
            }
          }
        } else {
          base64String = base64Data;
        }

        const formData = new FormData();
        
        formData.append('image', {
          uri: `data:${mimeType};base64,${base64String}`,
          name: 'outfit.jpg',
          type: mimeType,
        });
        
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        const authToken = useAuthStore.getState().token;
        
        const response = await apiClient.post('/analyze/quick', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
          timeout: 5000,
        });
        
        return {
          ...response,
          featureType: 'quick_score',
          processingTime: response.data?.processing_time || '0.5s',
          quotaUsed: true
        };
      } catch (error) {
        Logger.error('Quick score base64 error:', error);
        throw error;
      }
    });
  },

  // Detailed Analysis with base64 image data
  detailedAnalysisBase64: async (base64Data, occasion) => {
    return retryRequest(async () => {
      try {
        // Validate and process base64Data similar to analyzeOutfitBase64
        if (!base64Data || typeof base64Data !== 'string') {
          throw new Error('Invalid base64 data provided');
        }

        let base64String;
        let mimeType = 'image/jpeg';
        
        if (base64Data.includes('data:')) {
          const parts = base64Data.split(',');
          if (parts.length !== 2) {
            throw new Error('Invalid data URI format');
          }
          base64String = parts[1];
          const headerParts = parts[0].split(':');
          if (headerParts.length >= 2) {
            const typeAndEncoding = headerParts[1].split(';')[0];
            if (typeAndEncoding) {
              mimeType = typeAndEncoding;
            }
          }
        } else {
          base64String = base64Data;
        }

        const formData = new FormData();
        
        formData.append('image', {
          uri: `data:${mimeType};base64,${base64String}`,
          name: 'outfit.jpg',
          type: mimeType,
        });
        
        const analysisRequest = {
          occasion: occasion || 'casual',
          use_preferences: true,
          include_detailed_insights: true
        };
        formData.append('analysis_request', JSON.stringify(analysisRequest));
        
        const authToken = useAuthStore.getState().token;
        
        const response = await apiClient.post('/analyze/detailed', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
            'Authorization': `Bearer ${authToken}`,
          },
          timeout: 10000,
        });
        
        return {
          ...response,
          featureType: 'detailed_analysis',
          processingTime: response.data?.processing_time || '4s',
          quotaUsed: true
        };
      } catch (error) {
        Logger.error('Detailed analysis base64 error:', error);
        throw error;
      }
    });
  },

  // Get user quotas for all feature types
  getUserQuotas: async () => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get('/user/quotas');
        return response;
      } catch (error) {
        Logger.error('Get user quotas error:', error);
        // Return default quotas if API fails
        return {
          data: {
            quotas: {
              quick_score: { used: 0, limit: 10, period: 'daily' },
              detailed_analysis: { used: 0, limit: 3, period: 'monthly' },
              style_search: { used: 0, limit: 20, period: 'daily' },
              virtual_tryon: { used: 0, limit: 10, period: 'monthly' }
            }
          }
        };
      }
    });
  },

  // Check quota availability for a specific feature
  checkQuotaAvailable: async (featureType) => {
    return retryRequest(async () => {
      try {
        const response = await apiClient.get(`/user/quotas/${featureType}/check`);
        return response;
      } catch (error) {
        Logger.error(`Check quota for ${featureType} error:`, error);
        // Return available if API fails (fail-safe)
        return {
          data: {
            available: true,
            remaining: 1
          }
        };
      }
    });
  },

  // Image Cache Management Functions
  getCacheStats: async () => {
    try {
      return await imageCacheService.getCacheStats();
    } catch (error) {
      Logger.error('Failed to get cache stats:', error);
      return { totalItems: 0, totalSizeMB: '0', lastUpdated: 0 };
    }
  },

  clearImageCache: async () => {
    try {
      const success = await imageCacheService.clearCache();
      if (success) {
        Logger.log('🗑️ Image cache cleared successfully');
      }
      return success;
    } catch (error) {
      Logger.error('Failed to clear image cache:', error);
      return false;
    }
  },

  getThumbnail: async (imageUri, outfitId = null) => {
    try {
      return await imageCacheService.getThumbnail(imageUri, outfitId);
    } catch (error) {
      Logger.error('Failed to get thumbnail:', error);
      return { uri: imageUri, fromCache: false, error: error.message };
    }
  }
};

export default outfitApi;