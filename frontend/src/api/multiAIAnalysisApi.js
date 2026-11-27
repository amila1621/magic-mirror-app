import apiClient from './apiClient';
import Logger from '../utils/logger';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Multi-AI Analysis API
 * Handles feature-based AI analysis requests (Quick Score, Detailed, Search, Try-On)
 */

const ENDPOINTS = {
  QUICK_SCORE: '/analyze/quick',
  DETAILED_ANALYSIS: '/analyze/detailed',
  STYLE_SEARCH: '/analyze/search',
  VIRTUAL_TRYON: '/analyze/tryon',
  QUOTA_STATUS: '/analyze/quota/status',
  BATCH_ANALYSIS: '/analyze/batch'
};

const CACHE_KEYS = {
  QUICK_SCORE: 'quick_score_cache_',
  QUOTA_STATUS: 'quota_status_cache'
};

class MultiAIAnalysisApi {

  /**
   * Quick Score Analysis - Fast outfit scoring with MMFashion
   * @param {string} imageUri - Local image URI or base64
   * @param {Object} options - Analysis options
   * @returns {Promise<Object>} Quick score results
   */
  static async quickScore(imageUri, options = {}) {
    try {
      Logger.network('Quick Score Analysis', 'Starting fast analysis');
      const startTime = Date.now();
      const { signal, ...restOptions } = options;

      // Check cache first for identical images
      const cacheKey = `${CACHE_KEYS.QUICK_SCORE}${options.imageHash || 'unknown'}`;
      
      const formData = new FormData();
      formData.append('image', {
        uri: imageUri,
        type: 'image/jpeg',
        name: 'outfit.jpg'
      });
      
      formData.append('request_data', JSON.stringify({
        quick_mode: true,
        include_detected_items: true,
        include_insights: true,
        ...restOptions
      }));

      const response = await apiClient.post(ENDPOINTS.QUICK_SCORE, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        // Prevent axios from JSON-serializing the FormData — send it as-is to
        // React Native's native XHR which correctly adds the multipart boundary
        transformRequest: (data) => data,
        timeout: 60000,
        signal,
      });

      const processingTime = Date.now() - startTime;
      Logger.debug(`Quick Score completed in ${processingTime}ms`);

      const result = {
        ...response.data,
        client_processing_time_ms: processingTime,
        feature_type: 'quick_score',
        timestamp: new Date().toISOString()
      };

      // Cache successful results
      try {
        await AsyncStorage.setItem(cacheKey, JSON.stringify({
          data: result,
          timestamp: Date.now(),
          expires: Date.now() + (24 * 60 * 60 * 1000) // 24 hour cache
        }));
      } catch (cacheError) {
        Logger.warn('Failed to cache quick score result:', cacheError);
      }

      return result;

    } catch (error) {
      Logger.error('Quick Score Analysis failed:', error);
      
      // Try to return cached result on error
      if (options.imageHash) {
        const cachedResult = await this._getCachedResult(`${CACHE_KEYS.QUICK_SCORE}${options.imageHash}`);
        if (cachedResult) {
          Logger.info('Returning cached quick score due to API error');
          return { ...cachedResult, from_cache: true };
        }
      }

      throw error;
    }
  }

  /**
   * Detailed Analysis - Comprehensive fashion insights with Claude AI
   * @param {string} imageUri - Local image URI or base64
   * @param {Object} mmFashionContext - Context from quick score analysis
   * @param {Object} userContext - User preferences and context
   * @returns {Promise<Object>} Detailed analysis results
   */
  static async detailedAnalysis(imageUri, mmFashionContext = null, userContext = {}, options = {}) {
    const { signal } = options;
    try {
      Logger.auth('Detailed Analysis', 'Starting comprehensive analysis');
      const startTime = Date.now();

      const formData = new FormData();
      formData.append('image', {
        uri: imageUri,
        type: 'image/jpeg',
        name: 'outfit.jpg'
      });

      // Include MMFashion context for enhanced analysis
      formData.append('request_data', JSON.stringify({
        mmfashion_context: mmFashionContext,
        user_context: {
          style_preferences: userContext.stylePreferences || [],
          body_type: userContext.bodyType || '',
          occasion: userContext.occasion || 'general',
          season: userContext.season || 'spring',
          ...userContext
        },
        analysis_focus: [
          'general_impression',
          'style_breakdown',
          'color_analysis',
          'fit_proportion',
          'suggestions',
          'trend_alignment'
        ]
      }));

      const response = await apiClient.post(ENDPOINTS.DETAILED_ANALYSIS, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        transformRequest: (data) => data,
        timeout: 90000, // 90s timeout for detailed analysis (Claude calls take 20-60s)
        signal,
      });

      const processingTime = Date.now() - startTime;
      Logger.debug(`Detailed Analysis completed in ${processingTime}ms`);

      return {
        ...response.data,
        client_processing_time_ms: processingTime,
        feature_type: 'detailed_analysis',
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      Logger.error('Detailed Analysis failed:', error);
      throw error;
    }
  }

  /**
   * Style Search - Find similar outfits using FashionCLIP
   * @param {string} query - Text query or image URI
   * @param {Object} filters - Search filters
   * @returns {Promise<Object>} Style search results
   */
  static async styleSearch(query, filters = {}) {
    try {
      Logger.network('Style Search', 'Starting semantic search');
      
      const requestData = {
        query: query,
        search_type: typeof query === 'string' ? 'text_to_outfit' : 'outfit_to_similar',
        filters: {
          max_results: 20,
          min_confidence: 0.7,
          style_categories: [],
          color_palette: [],
          occasion: [],
          ...filters
        },
        include_metadata: true
      };

      const response = await apiClient.post(ENDPOINTS.STYLE_SEARCH, requestData, {
        timeout: 8000 // 8s timeout for search
      });

      return {
        ...response.data,
        feature_type: 'style_search',
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      Logger.error('Style Search failed:', error);
      throw new Error(`Style search failed: ${error.message}`);
    }
  }

  /**
   * Virtual Try-On via FASHN (Premium; needs try-on consent).
   * The server resizes both photos and strips EXIF before they reach FASHN,
   * and never stores the result.
   * @param {string} personImageUri - Local URI of the user's photo
   * @param {string} garmentImageUri - Local URI of the garment photo
   * @param {Object} options - { category: 'auto'|'tops'|'bottoms'|'one-pieces',
   *                             garmentPhotoType: 'auto'|'flat-lay'|'model' }
   * @returns {Promise<{resultImage: string, quotaRemaining: number}>} resultImage is a JPEG data URI
   * @throws Error with .code (e.g. consent_required, premium_required, quota_exceeded,
   *         tryon_bad_input, tryon_unavailable) and .status
   */
  static async virtualTryOn(personImageUri, garmentImageUri, options = {}) {
    const formData = new FormData();
    formData.append('image', { uri: personImageUri, type: 'image/jpeg', name: 'person.jpg' });
    formData.append('garment_image', { uri: garmentImageUri, type: 'image/jpeg', name: 'garment.jpg' });
    formData.append('request_data', JSON.stringify({
      category: options.category || 'auto',
      garment_photo_type: options.garmentPhotoType || 'auto',
      // true only for coats and other bulky/layered garments; otherwise FASHN
      // removes the clothes in the person photo first and fits to the body.
      segmentation_free: options.segmentationFree === true,
    }));

    try {
      const response = await apiClient.post(ENDPOINTS.VIRTUAL_TRYON, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        transformRequest: (data) => data,
        timeout: 60000, // FASHN takes ~8-15s; server gives up after 45s
      });
      return {
        resultImage: response.data?.results?.result_image,
        quotaRemaining: response.data?.quota_remaining,
      };
    } catch (error) {
      const detail = error.responseData?.detail;
      const tryOnError = new Error(
        (typeof detail === 'object' && detail?.message) || error.message || 'Virtual try-on failed'
      );
      tryOnError.code = (typeof detail === 'object' && detail?.error) ||
        (error.noResponse ? 'network_error' : 'tryon_failed');
      tryOnError.status = error.status;
      Logger.error('Virtual Try-On failed:', tryOnError.code, tryOnError.status);
      throw tryOnError;
    }
  }

  /**
   * Get user quota status for all features
   * @returns {Promise<Object>} Quota status per feature
   */
  static async getQuotaStatus() {
    try {
      // Check cache first
      const cachedStatus = await this._getCachedResult(CACHE_KEYS.QUOTA_STATUS);
      if (cachedStatus && (Date.now() - cachedStatus.timestamp) < 60000) { // 1 minute cache
        return cachedStatus.data;
      }

      const response = await apiClient.get(ENDPOINTS.QUOTA_STATUS);
      
      const result = {
        ...response.data,
        timestamp: new Date().toISOString()
      };

      // Cache quota status
      await AsyncStorage.setItem(CACHE_KEYS.QUOTA_STATUS, JSON.stringify({
        data: result,
        timestamp: Date.now()
      }));

      return result;

    } catch (error) {
      Logger.error('Quota status check failed:', error);
      
      // Return cached data only if it's still fresh (within 1 minute)
      const cachedStatus = await this._getCachedResult(CACHE_KEYS.QUOTA_STATUS);
      if (cachedStatus && (Date.now() - cachedStatus.timestamp) < 60000) {
        return { ...cachedStatus.data, from_cache: true };
      }
      
      throw new Error(`Quota check failed: ${error.message}`);
    }
  }

  /**
   * Batch Analysis - Run multiple AI features on single image
   * @param {string} imageUri - Image to analyze
   * @param {Array} features - Features to run ['quick_score', 'detailed_analysis', 'style_search']
   * @param {Object} context - Additional context for analysis
   * @returns {Promise<Object>} Combined results from all features
   */
  static async batchAnalysis(imageUri, features = ['quick_score'], context = {}) {
    try {
      Logger.network('Batch Analysis', `Running ${features.length} features`);
      const startTime = Date.now();

      const formData = new FormData();
      formData.append('image', {
        uri: imageUri,
        type: 'image/jpeg',
        name: 'outfit.jpg'
      });

      formData.append('features', JSON.stringify(features));
      formData.append('context', JSON.stringify(context));

      const response = await apiClient.post(ENDPOINTS.BATCH_ANALYSIS, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        transformRequest: (data) => data,
        timeout: 15000, // 15s timeout for batch processing
      });

      const processingTime = Date.now() - startTime;
      Logger.debug(`Batch Analysis completed in ${processingTime}ms`);

      return {
        ...response.data,
        client_processing_time_ms: processingTime,
        feature_type: 'batch_analysis',
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      Logger.error('Batch Analysis failed:', error);
      throw new Error(`Batch analysis failed: ${error.message}`);
    }
  }

  /**
   * Helper method to get cached results
   * @private
   */
  static async _getCachedResult(cacheKey) {
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        // Check if cache has expired
        if (parsed.expires && Date.now() > parsed.expires) {
          await AsyncStorage.removeItem(cacheKey);
          return null;
        }
        return parsed;
      }
    } catch (error) {
      Logger.warn('Cache read error:', error);
    }
    return null;
  }
}

export default MultiAIAnalysisApi;