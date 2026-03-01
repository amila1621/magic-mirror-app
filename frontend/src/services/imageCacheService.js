/**
 * Image Cache Service
 * Handles local image caching, thumbnail generation, and storage management
 * Maintains privacy by keeping images only on user's device
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import Logger from '../utils/logger';

// Cache configuration
const CACHE_CONFIG = {
  // Maximum cache size in bytes (50MB)
  MAX_CACHE_SIZE: 50 * 1024 * 1024,
  // Maximum number of cached images
  MAX_CACHE_COUNT: 100,
  // Thumbnail dimensions
  THUMBNAIL_SIZE: { width: 200, height: 200 },
  // Cache expiry (30 days)
  CACHE_EXPIRY_MS: 30 * 24 * 60 * 60 * 1000,
  // Storage keys
  STORAGE_KEYS: {
    CACHE_INDEX: 'image_cache_index',
    CACHE_STATS: 'image_cache_stats',
  }
};

class ImageCacheService {
  constructor() {
    this.cacheDir = `${FileSystem.documentDirectory}ImageCache/`;
    this.initializeCache();
  }

  /**
   * Initialize cache directory and load cache index
   */
  async initializeCache() {
    try {
      // Create cache directory if it doesn't exist
      const dirInfo = await FileSystem.getInfoAsync(this.cacheDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(this.cacheDir, { intermediates: true });
        Logger.log('📁 Image cache directory created');
      }

      // Load cache index
      await this.loadCacheIndex();
      
      // Clean expired items
      await this.cleanExpiredCache();
    } catch (error) {
      Logger.error('Failed to initialize image cache:', error);
    }
  }

  /**
   * Load cache index from storage
   */
  async loadCacheIndex() {
    try {
      const indexData = await AsyncStorage.getItem(CACHE_CONFIG.STORAGE_KEYS.CACHE_INDEX);
      this.cacheIndex = indexData ? JSON.parse(indexData) : {};
    } catch (error) {
      Logger.error('Failed to load cache index:', error);
      this.cacheIndex = {};
    }
  }

  /**
   * Save cache index to storage
   */
  async saveCacheIndex() {
    try {
      await AsyncStorage.setItem(
        CACHE_CONFIG.STORAGE_KEYS.CACHE_INDEX,
        JSON.stringify(this.cacheIndex)
      );
    } catch (error) {
      Logger.error('Failed to save cache index:', error);
    }
  }

  /**
   * Generate a cache key for an image
   */
  generateCacheKey(imageUri, type = 'thumbnail') {
    const timestamp = Date.now();
    const hash = this.simpleHash(imageUri + timestamp);
    return `${type}_${hash}`;
  }

  /**
   * Simple hash function for generating cache keys
   */
  simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * Create and cache a thumbnail for an image
   */
  async createThumbnail(imageUri, outfitId = null) {
    try {
      Logger.log('🖼️ Creating thumbnail for:', imageUri);

      // Generate cache key
      const cacheKey = outfitId || this.generateCacheKey(imageUri);
      const thumbnailPath = `${this.cacheDir}${cacheKey}.jpg`;

      // Check if thumbnail already exists
      if (this.cacheIndex[cacheKey]) {
        const fileInfo = await FileSystem.getInfoAsync(this.cacheIndex[cacheKey].path);
        if (fileInfo.exists) {
          Logger.log('✅ Thumbnail cache hit:', cacheKey);
          return {
            uri: this.cacheIndex[cacheKey].path,
            cacheKey,
            fromCache: true
          };
        } else {
          // Remove invalid cache entry
          delete this.cacheIndex[cacheKey];
        }
      }

      // Copy original image to cache directory (thumbnail generation will be handled by UI)
      await FileSystem.copyAsync({
        from: imageUri,
        to: thumbnailPath,
      });

      // Get file size
      const fileInfo = await FileSystem.getInfoAsync(thumbnailPath);
      
      // Update cache index
      this.cacheIndex[cacheKey] = {
        path: thumbnailPath,
        originalUri: imageUri,
        createdAt: Date.now(),
        size: fileInfo.size,
        type: 'thumbnail'
      };

      await this.saveCacheIndex();
      await this.updateCacheStats();

      Logger.log('✅ Thumbnail created and cached:', cacheKey);

      return {
        uri: thumbnailPath,
        cacheKey,
        fromCache: false
      };

    } catch (error) {
      Logger.error('Failed to create thumbnail:', error);
      
      // Return original URI as fallback
      return {
        uri: imageUri,
        cacheKey: null,
        fromCache: false,
        error: error.message
      };
    }
  }

  /**
   * Get cached thumbnail or create new one
   */
  async getThumbnail(imageUri, outfitId = null) {
    try {
      const cacheKey = outfitId || this.generateCacheKey(imageUri);
      
      // Try to get from cache first
      if (this.cacheIndex[cacheKey]) {
        const fileInfo = await FileSystem.getInfoAsync(this.cacheIndex[cacheKey].path);
        if (fileInfo.exists) {
          return {
            uri: this.cacheIndex[cacheKey].path,
            cacheKey,
            fromCache: true
          };
        }
      }

      // Create new thumbnail
      return await this.createThumbnail(imageUri, outfitId);
    } catch (error) {
      Logger.error('Failed to get thumbnail:', error);
      return {
        uri: imageUri,
        cacheKey: null,
        fromCache: false,
        error: error.message
      };
    }
  }

  /**
   * Store local image reference for an analyzed outfit
   */
  async storeOutfitImageRef(outfitId, imageUri) {
    try {
      // Create thumbnail for the outfit
      const thumbnail = await this.createThumbnail(imageUri, `outfit_${outfitId}`);
      
      // Store the reference
      const imageRef = {
        outfitId,
        originalUri: imageUri,
        thumbnailUri: thumbnail.uri,
        cacheKey: thumbnail.cacheKey,
        storedAt: Date.now()
      };

      // Store in AsyncStorage for quick lookup
      await AsyncStorage.setItem(`outfit_image_${outfitId}`, JSON.stringify(imageRef));

      Logger.log('📱 Outfit image reference stored:', outfitId);
      return imageRef;
    } catch (error) {
      Logger.error('Failed to store outfit image reference:', error);
      return null;
    }
  }

  /**
   * Get stored image reference for an outfit
   */
  async getOutfitImageRef(outfitId) {
    try {
      const imageRefData = await AsyncStorage.getItem(`outfit_image_${outfitId}`);
      if (!imageRefData) return null;

      const imageRef = JSON.parse(imageRefData);
      
      // Verify thumbnail still exists
      const fileInfo = await FileSystem.getInfoAsync(imageRef.thumbnailUri);
      if (!fileInfo.exists) {
        // Remove invalid reference
        await AsyncStorage.removeItem(`outfit_image_${outfitId}`);
        return null;
      }

      return imageRef;
    } catch (error) {
      Logger.error('Failed to get outfit image reference:', error);
      return null;
    }
  }

  /**
   * Clean expired cache items
   */
  async cleanExpiredCache() {
    try {
      const now = Date.now();
      const expiredKeys = [];

      for (const [key, item] of Object.entries(this.cacheIndex)) {
        if (now - item.createdAt > CACHE_CONFIG.CACHE_EXPIRY_MS) {
          expiredKeys.push(key);
        }
      }

      // Remove expired files and index entries
      for (const key of expiredKeys) {
        try {
          await FileSystem.deleteAsync(this.cacheIndex[key].path);
          delete this.cacheIndex[key];
        } catch (error) {
          // File might already be deleted
          delete this.cacheIndex[key];
        }
      }

      if (expiredKeys.length > 0) {
        await this.saveCacheIndex();
        Logger.log(`🧹 Cleaned ${expiredKeys.length} expired cache items`);
      }
    } catch (error) {
      Logger.error('Failed to clean expired cache:', error);
    }
  }

  /**
   * Enforce cache size limits
   */
  async enforceCacheLimits() {
    try {
      const cacheItems = Object.entries(this.cacheIndex);
      
      // Check if we exceed count limit
      if (cacheItems.length > CACHE_CONFIG.MAX_CACHE_COUNT) {
        // Sort by creation time (oldest first)
        cacheItems.sort((a, b) => a[1].createdAt - b[1].createdAt);
        
        const itemsToRemove = cacheItems.slice(0, cacheItems.length - CACHE_CONFIG.MAX_CACHE_COUNT);
        
        for (const [key, item] of itemsToRemove) {
          try {
            await FileSystem.deleteAsync(item.path);
            delete this.cacheIndex[key];
          } catch (error) {
            delete this.cacheIndex[key];
          }
        }

        await this.saveCacheIndex();
        Logger.log(`🧹 Removed ${itemsToRemove.length} items due to count limit`);
      }

      // Check cache size (simplified - you could implement more sophisticated size tracking)
      await this.updateCacheStats();
      
    } catch (error) {
      Logger.error('Failed to enforce cache limits:', error);
    }
  }

  /**
   * Update cache statistics
   */
  async updateCacheStats() {
    try {
      const stats = {
        totalItems: Object.keys(this.cacheIndex).length,
        lastUpdated: Date.now(),
      };

      await AsyncStorage.setItem(
        CACHE_CONFIG.STORAGE_KEYS.CACHE_STATS,
        JSON.stringify(stats)
      );
    } catch (error) {
      Logger.error('Failed to update cache stats:', error);
    }
  }

  /**
   * Get cache statistics
   */
  async getCacheStats() {
    try {
      const statsData = await AsyncStorage.getItem(CACHE_CONFIG.STORAGE_KEYS.CACHE_STATS);
      const stats = statsData ? JSON.parse(statsData) : { totalItems: 0, lastUpdated: 0 };

      // Calculate approximate size
      let totalSize = 0;
      for (const item of Object.values(this.cacheIndex)) {
        totalSize += item.size || 0;
      }

      return {
        ...stats,
        totalSizeMB: (totalSize / (1024 * 1024)).toFixed(2),
        maxSizeMB: (CACHE_CONFIG.MAX_CACHE_SIZE / (1024 * 1024)).toFixed(0)
      };
    } catch (error) {
      Logger.error('Failed to get cache stats:', error);
      return { totalItems: 0, totalSizeMB: '0', lastUpdated: 0 };
    }
  }

  /**
   * Clear all cache
   */
  async clearCache() {
    try {
      // Remove all cached files
      await FileSystem.deleteAsync(this.cacheDir);
      await FileSystem.makeDirectoryAsync(this.cacheDir, { intermediates: true });

      // Clear index
      this.cacheIndex = {};
      await this.saveCacheIndex();

      // Clear outfit image references
      const keys = await AsyncStorage.getAllKeys();
      const outfitImageKeys = keys.filter(key => key.startsWith('outfit_image_'));
      await AsyncStorage.multiRemove(outfitImageKeys);

      Logger.log('🗑️ Image cache cleared');
      return true;
    } catch (error) {
      Logger.error('Failed to clear cache:', error);
      return false;
    }
  }
}

// Export singleton instance
export default new ImageCacheService();