import apiClient from './apiClient';
import Logger from '../utils/logger';
import { imageCache } from '../utils/imageCache';

/**
 * Search API Client for Phase 3 Search & Discovery Features
 * Connects to backend search endpoints deployed in Phase 2
 */
class SearchApiClient {
  constructor() {
    this.baseEndpoint = '/search';
    this.indexingEndpoint = '/indexing';
  }

  /**
   * Search outfits by text query
   * @param {string} query - Search query text
   * @param {Object} options - Search options
   * @param {Array} options.filters - Filter criteria
   * @param {number} options.limit - Results limit (default 20)
   * @param {number} options.offset - Results offset for pagination
   * @param {string} options.sortBy - Sort criteria
   * @returns {Promise<Object>} Search results
   */
  async searchByText(query, options = {}) {
    try {
      Logger.log('🔍 Searching by text:', { query, options });

      const {
        filters = [],
        limit = 20,
        offset = 0,
        sortBy = 'relevance'
      } = options;

      const requestData = {
        query,
        filters: this.formatFilters(filters),
        limit,
        offset,
        sort_by: sortBy,
        include_styles: true,
        include_trends: true
      };

      const response = await apiClient.post(`${this.baseEndpoint}/text`, requestData);
      
      if (response.status === 200) {
        const results = this.processSearchResults(response.data);
        Logger.log('✅ Text search successful:', { 
          query, 
          resultCount: results.outfits?.length || 0 
        });
        return results;
      }
      
      throw new Error(`Search failed with status: ${response.status}`);
    } catch (error) {
      Logger.error('❌ Text search failed:', error);
      throw this.handleSearchError(error, 'text search');
    }
  }

  /**
   * Search for visually similar outfits
   * @param {string} imageUri - Local image URI or base64 data
   * @param {Object} options - Search options
   * @returns {Promise<Object>} Similar outfits
   */
  async searchSimilar(imageUri, options = {}) {
    try {
      Logger.log('🔍 Searching similar outfits:', { imageUri: imageUri.substring(0, 50) + '...' });

      const {
        limit = 20,
        similarity_threshold = 0.7,
        include_metadata = true
      } = options;

      // Convert image to base64 if needed
      const imageData = await this.prepareImageForUpload(imageUri);
      
      const requestData = {
        image: imageData,
        limit,
        similarity_threshold,
        include_metadata
      };

      const response = await apiClient.post(`${this.baseEndpoint}/similar`, requestData);
      
      if (response.status === 200) {
        const results = this.processSearchResults(response.data);
        Logger.log('✅ Similar search successful:', { 
          resultCount: results.outfits?.length || 0 
        });
        return results;
      }
      
      throw new Error(`Similar search failed with status: ${response.status}`);
    } catch (error) {
      Logger.error('❌ Similar search failed:', error);
      throw this.handleSearchError(error, 'similar search');
    }
  }

  /**
   * Get trending outfits
   * @param {Object} options - Trending options
   * @returns {Promise<Object>} Trending outfits
   */
  async getTrending(options = {}) {
    try {
      Logger.log('📈 Fetching trending outfits:', options);

      const {
        timeframe = '24h',
        limit = 20,
        category = null,
        min_score = null
      } = options;

      const params = new URLSearchParams({
        timeframe,
        limit: limit.toString()
      });

      if (category) params.append('category', category);
      if (min_score) params.append('min_score', min_score.toString());

      const response = await apiClient.get(`${this.baseEndpoint}/trending?${params}`);
      
      if (response.status === 200) {
        const results = this.processSearchResults(response.data);
        Logger.log('✅ Trending fetch successful:', { 
          timeframe,
          resultCount: results.outfits?.length || 0 
        });
        return results;
      }
      
      throw new Error(`Trending fetch failed with status: ${response.status}`);
    } catch (error) {
      Logger.error('❌ Trending fetch failed:', error);
      throw this.handleSearchError(error, 'trending fetch');
    }
  }

  /**
   * Get personalized discovery feed
   * @param {Object} userPreferences - User preference data
   * @param {Object} options - Discovery options
   * @returns {Promise<Object>} Personalized recommendations
   */
  async getDiscoveryFeed(userPreferences = {}, options = {}) {
    try {
      Logger.log('🎯 Fetching discovery feed:', { userPreferences, options });

      const {
        limit = 30,
        diversity_factor = 0.5,
        include_new = true,
        exclude_seen = true
      } = options;

      const requestData = {
        user_preferences: userPreferences,
        limit,
        diversity_factor,
        include_new,
        exclude_seen
      };

      const response = await apiClient.post(`${this.baseEndpoint}/discover`, requestData);
      
      if (response.status === 200) {
        const results = this.processDiscoveryResults(response.data);
        Logger.log('✅ Discovery feed successful:', { 
          resultCount: results.outfits?.length || 0 
        });
        return results;
      }
      
      throw new Error(`Discovery feed failed with status: ${response.status}`);
    } catch (error) {
      Logger.error('❌ Discovery feed failed:', error);
      throw this.handleSearchError(error, 'discovery feed');
    }
  }

  /**
   * Get search suggestions for autocomplete
   * @param {string} partial - Partial query text
   * @param {number} limit - Number of suggestions
   * @returns {Promise<Array>} Search suggestions
   */
  async getSearchSuggestions(partial, limit = 10) {
    try {
      if (!partial || partial.length < 2) {
        return [];
      }

      Logger.log('💡 Getting search suggestions:', { partial });

      const params = new URLSearchParams({
        q: partial,
        limit: limit.toString()
      });

      const response = await apiClient.get(`${this.baseEndpoint}/suggestions?${params}`);
      
      if (response.status === 200) {
        const suggestions = response.data.suggestions || [];
        Logger.log('✅ Suggestions retrieved:', { count: suggestions.length });
        return suggestions;
      }
      
      return [];
    } catch (error) {
      Logger.error('❌ Suggestions fetch failed:', error);
      // Return empty array on failure rather than throwing
      return [];
    }
  }

  /**
   * Get user's search history
   * @param {number} limit - Number of history items
   * @returns {Promise<Array>} Search history
   */
  async getSearchHistory(limit = 20) {
    try {
      Logger.log('📚 Fetching search history');

      const params = new URLSearchParams({
        limit: limit.toString()
      });

      const response = await apiClient.get(`${this.baseEndpoint}/history?${params}`);
      
      if (response.status === 200) {
        const history = response.data.history || [];
        Logger.log('✅ Search history retrieved:', { count: history.length });
        return history;
      }
      
      return [];
    } catch (error) {
      Logger.error('❌ Search history fetch failed:', error);
      return [];
    }
  }

  /**
   * Index a single outfit for search
   * @param {number} outfitId - Outfit ID to index
   * @returns {Promise<Object>} Indexing result
   */
  async indexOutfit(outfitId) {
    try {
      Logger.log('📇 Indexing outfit:', outfitId);

      const response = await apiClient.post(`${this.indexingEndpoint}/outfit/${outfitId}`);
      
      if (response.status === 200) {
        Logger.log('✅ Outfit indexed successfully:', outfitId);
        return response.data;
      }
      
      throw new Error(`Indexing failed with status: ${response.status}`);
    } catch (error) {
      Logger.error('❌ Outfit indexing failed:', error);
      throw this.handleSearchError(error, 'outfit indexing');
    }
  }

  /**
   * Get indexing service statistics
   * @returns {Promise<Object>} Index stats
   */
  async getIndexStats() {
    try {
      Logger.log('📊 Fetching index stats');

      const response = await apiClient.get(`${this.indexingEndpoint}/stats`);
      
      if (response.status === 200) {
        Logger.log('✅ Index stats retrieved');
        return response.data;
      }
      
      throw new Error(`Stats fetch failed with status: ${response.status}`);
    } catch (error) {
      Logger.error('❌ Index stats fetch failed:', error);
      return {
        total_indexed: 0,
        status: 'error',
        service: 'indexing'
      };
    }
  }

  /**
   * Process and normalize search results
   * @private
   */
  processSearchResults(data) {
    const outfits = data.outfits || data.results || [];
    
    return {
      outfits: outfits.map(outfit => ({
        id: outfit.id,
        imageUrl: outfit.image_url || outfit.imageUrl,
        thumbnailUrl: outfit.thumbnail_url || outfit.thumbnailUrl,
        score: outfit.score || outfit.quick_score_overall || 0,
        title: outfit.title || outfit.description || 'Untitled Outfit',
        tags: outfit.tags || [],
        category: outfit.category || 'general',
        colors: outfit.colors || [],
        similarity: outfit.similarity || null,
        metadata: outfit.metadata || {}
      })),
      total: data.total || outfits.length,
      hasMore: data.has_more || false,
      searchId: data.search_id || null,
      processingTime: data.processing_time_ms || null
    };
  }

  /**
   * Process discovery feed results
   * @private
   */
  processDiscoveryResults(data) {
    const sections = data.sections || [];
    
    return {
      sections: sections.map(section => ({
        title: section.title || 'Recommended',
        outfits: (section.outfits || []).map(outfit => ({
          id: outfit.id,
          imageUrl: outfit.image_url || outfit.imageUrl,
          thumbnailUrl: outfit.thumbnail_url || outfit.thumbnailUrl,
          score: outfit.score || 0,
          title: outfit.title || 'Untitled Outfit',
          tags: outfit.tags || [],
          reasonShown: outfit.reason_shown || 'Recommended for you'
        })),
        type: section.type || 'general'
      })),
      total: data.total || 0,
      refreshId: data.refresh_id || null
    };
  }

  /**
   * Format filters for API consumption
   * @private
   */
  formatFilters(filters) {
    if (!Array.isArray(filters)) {
      return {};
    }

    const formatted = {};
    
    filters.forEach(filter => {
      if (filter.type && filter.value !== undefined) {
        formatted[filter.type] = filter.value;
      }
    });

    return formatted;
  }

  /**
   * Prepare image for upload (convert to base64 if needed)
   * @private
   */
  async prepareImageForUpload(imageUri) {
    try {
      // Check if already base64
      if (imageUri.startsWith('data:image/') || imageUri.startsWith('base64:')) {
        return imageUri;
      }

      // Check cache first
      const cachedData = await imageCache.get(imageUri);
      if (cachedData && cachedData.base64) {
        return cachedData.base64;
      }

      // For React Native, we'll need to read the file
      // This is a simplified implementation - you may need platform-specific handling
      return imageUri; // Return URI for now, backend should handle URLs
    } catch (error) {
      Logger.error('❌ Image preparation failed:', error);
      throw new Error('Failed to prepare image for upload');
    }
  }

  /**
   * Handle search API errors consistently
   * @private
   */
  handleSearchError(error, operation) {
    const errorMsg = error.responseData?.detail || 
                    error.responseData?.message || 
                    error.message || 
                    `${operation} failed`;

    // Create user-friendly error messages
    if (error.status === 401 || error.status === 403) {
      return new Error('Please log in to use search features');
    }

    if (error.status === 429) {
      return new Error('Search limit reached. Please try again later.');
    }

    if (error.status >= 500) {
      return new Error('Search service temporarily unavailable. Please try again.');
    }

    return new Error(errorMsg);
  }
}

// Export singleton instance
export default new SearchApiClient();