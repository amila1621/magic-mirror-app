import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiCache } from './memoization';

const AI_CACHE_PREFIX = 'ai_analysis_';
const CACHE_EXPIRY = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
const MAX_CACHE_SIZE = 50; // Maximum number of cached analyses

class AIAnalysisCache {
  constructor() {
    this.memoryCache = new Map();
    this.initializeCache();
  }

  async initializeCache() {
    try {
      // Load cache metadata
      const cacheMetadata = await AsyncStorage.getItem(`${AI_CACHE_PREFIX}metadata`);
      if (cacheMetadata) {
        const metadata = JSON.parse(cacheMetadata);
        // Clean up expired entries
        await this.cleanupExpiredEntries(metadata);
      }
    } catch (error) {
      console.warn('Failed to initialize AI analysis cache:', error);
    }
  }

  // Generate cache key from image data
  generateCacheKey(imageUri, analysisType = 'outfit') {
    // Create a hash-like key from image URI and analysis type
    const key = `${imageUri}_${analysisType}`.replace(/[^a-zA-Z0-9]/g, '_');
    return `${AI_CACHE_PREFIX}${key}`;
  }

  // Store analysis result in cache
  async storeAnalysis(imageUri, analysisType, analysisResult) {
    try {
      const cacheKey = this.generateCacheKey(imageUri, analysisType);
      const timestamp = Date.now();
      
      const cacheData = {
        result: analysisResult,
        timestamp,
        imageUri,
        analysisType,
        version: '1.0'
      };

      // Store in memory cache
      this.memoryCache.set(cacheKey, cacheData);

      // Store in persistent storage
      await AsyncStorage.setItem(cacheKey, JSON.stringify(cacheData));

      // Update cache metadata
      await this.updateCacheMetadata(cacheKey, timestamp);

      console.log(`AI analysis cached for ${analysisType}:`, cacheKey);
      return true;
    } catch (error) {
      console.error('Failed to store AI analysis:', error);
      return false;
    }
  }

  // Retrieve analysis result from cache
  async getAnalysis(imageUri, analysisType) {
    try {
      const cacheKey = this.generateCacheKey(imageUri, analysisType);
      
      // Check memory cache first
      if (this.memoryCache.has(cacheKey)) {
        const cached = this.memoryCache.get(cacheKey);
        if (this.isValidCache(cached)) {
          console.log(`AI analysis retrieved from memory cache: ${cacheKey}`);
          return cached.result;
        } else {
          this.memoryCache.delete(cacheKey);
        }
      }

      // Check persistent storage
      const cachedData = await AsyncStorage.getItem(cacheKey);
      if (cachedData) {
        const parsed = JSON.parse(cachedData);
        if (this.isValidCache(parsed)) {
          // Add back to memory cache
          this.memoryCache.set(cacheKey, parsed);
          console.log(`AI analysis retrieved from storage: ${cacheKey}`);
          return parsed.result;
        } else {
          // Remove expired cache
          await this.removeFromCache(cacheKey);
        }
      }

      return null;
    } catch (error) {
      console.error('Failed to retrieve AI analysis:', error);
      return null;
    }
  }

  // Check if cached data is still valid
  isValidCache(cacheData) {
    if (!cacheData || !cacheData.timestamp) return false;
    return (Date.now() - cacheData.timestamp) < CACHE_EXPIRY;
  }

  // Update cache metadata
  async updateCacheMetadata(cacheKey, timestamp) {
    try {
      const metadataKey = `${AI_CACHE_PREFIX}metadata`;
      const existingMetadata = await AsyncStorage.getItem(metadataKey);
      
      let metadata = {};
      if (existingMetadata) {
        metadata = JSON.parse(existingMetadata);
      }

      metadata[cacheKey] = {
        timestamp,
        lastAccessed: Date.now()
      };

      // Enforce cache size limit
      const keys = Object.keys(metadata);
      if (keys.length > MAX_CACHE_SIZE) {
        // Remove oldest entries
        const sortedKeys = keys.sort((a, b) => metadata[a].timestamp - metadata[b].timestamp);
        const keysToRemove = sortedKeys.slice(0, keys.length - MAX_CACHE_SIZE);
        
        for (const keyToRemove of keysToRemove) {
          await this.removeFromCache(keyToRemove);
          delete metadata[keyToRemove];
        }
      }

      await AsyncStorage.setItem(metadataKey, JSON.stringify(metadata));
    } catch (error) {
      console.error('Failed to update cache metadata:', error);
    }
  }

  // Remove specific entry from cache
  async removeFromCache(cacheKey) {
    try {
      // Remove from memory cache
      this.memoryCache.delete(cacheKey);
      
      // Remove from persistent storage
      await AsyncStorage.removeItem(cacheKey);
      
      console.log(`Removed from AI analysis cache: ${cacheKey}`);
    } catch (error) {
      console.error('Failed to remove from cache:', error);
    }
  }

  // Clean up expired cache entries
  async cleanupExpiredEntries(metadata) {
    const now = Date.now();
    const expiredKeys = [];

    for (const [key, data] of Object.entries(metadata)) {
      if (now - data.timestamp > CACHE_EXPIRY) {
        expiredKeys.push(key);
      }
    }

    if (expiredKeys.length > 0) {
      console.log(`Cleaning up ${expiredKeys.length} expired AI analysis entries`);
      
      for (const key of expiredKeys) {
        await this.removeFromCache(key);
        delete metadata[key];
      }

      // Update metadata
      await AsyncStorage.setItem(
        `${AI_CACHE_PREFIX}metadata`,
        JSON.stringify(metadata)
      );
    }
  }

  // Clear all AI analysis cache
  async clearAllCache() {
    try {
      // Clear memory cache
      this.memoryCache.clear();

      // Get all cache keys
      const keys = await AsyncStorage.getAllKeys();
      const aiCacheKeys = keys.filter(key => key.startsWith(AI_CACHE_PREFIX));

      // Remove all AI cache entries
      if (aiCacheKeys.length > 0) {
        await AsyncStorage.multiRemove(aiCacheKeys);
        console.log(`Cleared ${aiCacheKeys.length} AI analysis cache entries`);
      }
    } catch (error) {
      console.error('Failed to clear AI analysis cache:', error);
    }
  }

  // Get cache statistics
  async getCacheStats() {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const aiCacheKeys = keys.filter(key => key.startsWith(AI_CACHE_PREFIX) && key !== `${AI_CACHE_PREFIX}metadata`);
      
      let totalSize = 0;
      let validEntries = 0;
      let expiredEntries = 0;

      for (const key of aiCacheKeys) {
        const data = await AsyncStorage.getItem(key);
        if (data) {
          totalSize += data.length;
          const parsed = JSON.parse(data);
          if (this.isValidCache(parsed)) {
            validEntries++;
          } else {
            expiredEntries++;
          }
        }
      }

      return {
        totalEntries: aiCacheKeys.length,
        validEntries,
        expiredEntries,
        memoryEntries: this.memoryCache.size,
        totalSize,
        maxSize: MAX_CACHE_SIZE
      };
    } catch (error) {
      console.error('Failed to get cache stats:', error);
      return {
        totalEntries: 0,
        validEntries: 0,
        expiredEntries: 0,
        memoryEntries: 0,
        totalSize: 0,
        maxSize: MAX_CACHE_SIZE
      };
    }
  }

  // Preload analysis for common scenarios
  async preloadAnalysis(imageUri, analysisTypes = ['outfit', 'style', 'color']) {
    const promises = analysisTypes.map(type => this.getAnalysis(imageUri, type));
    
    try {
      const results = await Promise.allSettled(promises);
      const loaded = results.filter(result => result.status === 'fulfilled' && result.value !== null);
      
      if (loaded.length > 0) {
        console.log(`Preloaded ${loaded.length} AI analyses for image`);
      }
      
      return loaded.map(result => result.value);
    } catch (error) {
      console.error('Failed to preload AI analyses:', error);
      return [];
    }
  }

  // Batch store multiple analyses
  async batchStoreAnalyses(analyses) {
    const promises = analyses.map(({ imageUri, analysisType, result }) =>
      this.storeAnalysis(imageUri, analysisType, result)
    );

    try {
      const results = await Promise.allSettled(promises);
      const successful = results.filter(result => result.status === 'fulfilled' && result.value === true);
      
      console.log(`Batch stored ${successful.length}/${analyses.length} AI analyses`);
      return successful.length;
    } catch (error) {
      console.error('Failed to batch store AI analyses:', error);
      return 0;
    }
  }

  // Get similar analyses based on image characteristics
  async getSimilarAnalyses(imageUri, analysisType, limit = 5) {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const aiCacheKeys = keys.filter(key => 
        key.startsWith(AI_CACHE_PREFIX) && 
        key !== `${AI_CACHE_PREFIX}metadata` &&
        key.includes(`_${analysisType}`)
      );

      const similarAnalyses = [];

      for (const key of aiCacheKeys.slice(0, limit)) {
        const data = await AsyncStorage.getItem(key);
        if (data) {
          const parsed = JSON.parse(data);
          if (this.isValidCache(parsed) && parsed.imageUri !== imageUri) {
            similarAnalyses.push({
              imageUri: parsed.imageUri,
              result: parsed.result,
              timestamp: parsed.timestamp
            });
          }
        }
      }

      return similarAnalyses.sort((a, b) => b.timestamp - a.timestamp);
    } catch (error) {
      console.error('Failed to get similar analyses:', error);
      return [];
    }
  }

  // Update cache access time for LRU eviction
  async updateAccessTime(imageUri, analysisType) {
    try {
      const cacheKey = this.generateCacheKey(imageUri, analysisType);
      const metadataKey = `${AI_CACHE_PREFIX}metadata`;
      
      const existingMetadata = await AsyncStorage.getItem(metadataKey);
      if (existingMetadata) {
        const metadata = JSON.parse(existingMetadata);
        if (metadata[cacheKey]) {
          metadata[cacheKey].lastAccessed = Date.now();
          await AsyncStorage.setItem(metadataKey, JSON.stringify(metadata));
        }
      }
    } catch (error) {
      console.error('Failed to update access time:', error);
    }
  }
}

// Export singleton instance
export const aiAnalysisCache = new AIAnalysisCache();

// Hook for using AI analysis cache in React components
export const useAIAnalysisCache = () => {
  const getCachedAnalysis = async (imageUri, analysisType) => {
    const result = await aiAnalysisCache.getAnalysis(imageUri, analysisType);
    if (result) {
      await aiAnalysisCache.updateAccessTime(imageUri, analysisType);
    }
    return result;
  };

  const cacheAnalysis = async (imageUri, analysisType, result) => {
    return await aiAnalysisCache.storeAnalysis(imageUri, analysisType, result);
  };

  const clearCache = async () => {
    return await aiAnalysisCache.clearAllCache();
  };

  const getCacheStats = async () => {
    return await aiAnalysisCache.getCacheStats();
  };

  return {
    getCachedAnalysis,
    cacheAnalysis,
    clearCache,
    getCacheStats,
    preloadAnalysis: aiAnalysisCache.preloadAnalysis.bind(aiAnalysisCache),
    getSimilarAnalyses: aiAnalysisCache.getSimilarAnalyses.bind(aiAnalysisCache)
  };
};

export default aiAnalysisCache;