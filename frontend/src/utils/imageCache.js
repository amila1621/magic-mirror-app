import { Image } from 'react-native';
import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_DIR = `${FileSystem.cacheDirectory}images/`;
const CACHE_KEY_PREFIX = 'image_cache_';
const MAX_CACHE_SIZE = 100 * 1024 * 1024; // 100MB
const CACHE_EXPIRY = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds

class ImageCache {
  constructor() {
    this.initialized = false;
    this.cacheSize = 0;
    this.init();
  }

  async init() {
    try {
      // Create cache directory if it doesn't exist
      const dirInfo = await FileSystem.getInfoAsync(CACHE_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
      }
      
      // Calculate current cache size
      await this.calculateCacheSize();
      
      this.initialized = true;
    } catch (error) {
      console.warn('Failed to initialize image cache:', error);
    }
  }

  async calculateCacheSize() {
    try {
      const files = await FileSystem.readDirectoryAsync(CACHE_DIR);
      let totalSize = 0;
      
      for (const file of files) {
        const filePath = `${CACHE_DIR}${file}`;
        const fileInfo = await FileSystem.getInfoAsync(filePath);
        if (fileInfo.exists) {
          totalSize += fileInfo.size || 0;
        }
      }
      
      this.cacheSize = totalSize;
    } catch (error) {
      console.warn('Failed to calculate cache size:', error);
      this.cacheSize = 0;
    }
  }

  generateCacheKey(uri) {
    // Create a hash-like key from URI
    return uri.replace(/[^a-zA-Z0-9]/g, '_');
  }

  async getCachedImagePath(uri) {
    if (!this.initialized) {
      await this.init();
    }

    const cacheKey = this.generateCacheKey(uri);
    const cachePath = `${CACHE_DIR}${cacheKey}`;
    
    try {
      // Check if cached file exists
      const fileInfo = await FileSystem.getInfoAsync(cachePath);
      if (fileInfo.exists) {
        // Check if cache is expired
        const cacheData = await AsyncStorage.getItem(`${CACHE_KEY_PREFIX}${cacheKey}`);
        if (cacheData) {
          const { timestamp } = JSON.parse(cacheData);
          if (Date.now() - timestamp < CACHE_EXPIRY) {
            return cachePath;
          } else {
            // Remove expired cache
            await this.removeCachedImage(cacheKey);
          }
        }
      }
    } catch (error) {
      console.warn('Error checking cached image:', error);
    }

    return null;
  }

  async cacheImage(uri) {
    if (!this.initialized) {
      await this.init();
    }

    const cacheKey = this.generateCacheKey(uri);
    const cachePath = `${CACHE_DIR}${cacheKey}`;

    try {
      // Check if we need to free up space
      await this.ensureCacheSpace();

      // Download and cache the image
      const downloadResult = await FileSystem.downloadAsync(uri, cachePath);
      
      if (downloadResult.status === 200) {
        // Store cache metadata
        const cacheData = {
          uri,
          timestamp: Date.now(),
          size: downloadResult.headers['content-length'] || 0,
        };
        
        await AsyncStorage.setItem(
          `${CACHE_KEY_PREFIX}${cacheKey}`,
          JSON.stringify(cacheData)
        );

        // Update cache size
        this.cacheSize += parseInt(cacheData.size) || 0;
        
        return cachePath;
      }
    } catch (error) {
      console.warn('Error caching image:', error);
    }

    return null;
  }

  async removeCachedImage(cacheKey) {
    try {
      const cachePath = `${CACHE_DIR}${cacheKey}`;
      
      // Get file size before deletion
      const fileInfo = await FileSystem.getInfoAsync(cachePath);
      const fileSize = fileInfo.size || 0;
      
      // Remove file and metadata
      await FileSystem.deleteAsync(cachePath, { idempotent: true });
      await AsyncStorage.removeItem(`${CACHE_KEY_PREFIX}${cacheKey}`);
      
      // Update cache size
      this.cacheSize -= fileSize;
    } catch (error) {
      console.warn('Error removing cached image:', error);
    }
  }

  async ensureCacheSpace() {
    if (this.cacheSize >= MAX_CACHE_SIZE) {
      await this.clearOldestCacheEntries();
    }
  }

  async clearOldestCacheEntries() {
    try {
      // Get all cache keys
      const allKeys = await AsyncStorage.getAllKeys();
      const cacheKeys = allKeys.filter(key => key.startsWith(CACHE_KEY_PREFIX));
      
      // Get cache entries with timestamps
      const cacheEntries = [];
      for (const key of cacheKeys) {
        const data = await AsyncStorage.getItem(key);
        if (data) {
          const parsed = JSON.parse(data);
          cacheEntries.push({
            key: key.replace(CACHE_KEY_PREFIX, ''),
            timestamp: parsed.timestamp,
            size: parsed.size || 0,
          });
        }
      }
      
      // Sort by timestamp (oldest first)
      cacheEntries.sort((a, b) => a.timestamp - b.timestamp);
      
      // Remove oldest entries until we're under the limit
      let freedSpace = 0;
      for (const entry of cacheEntries) {
        await this.removeCachedImage(entry.key);
        freedSpace += entry.size;
        
        if (this.cacheSize - freedSpace < MAX_CACHE_SIZE * 0.8) {
          break;
        }
      }
    } catch (error) {
      console.warn('Error clearing oldest cache entries:', error);
    }
  }

  async clearAll() {
    try {
      // Remove all cached files
      const files = await FileSystem.readDirectoryAsync(CACHE_DIR);
      for (const file of files) {
        await FileSystem.deleteAsync(`${CACHE_DIR}${file}`, { idempotent: true });
      }
      
      // Remove all cache metadata
      const allKeys = await AsyncStorage.getAllKeys();
      const cacheKeys = allKeys.filter(key => key.startsWith(CACHE_KEY_PREFIX));
      await AsyncStorage.multiRemove(cacheKeys);
      
      this.cacheSize = 0;
    } catch (error) {
      console.warn('Error clearing all cache:', error);
    }
  }

  async getCacheStats() {
    try {
      const files = await FileSystem.readDirectoryAsync(CACHE_DIR);
      return {
        totalFiles: files.length,
        totalSize: this.cacheSize,
        maxSize: MAX_CACHE_SIZE,
        usagePercentage: (this.cacheSize / MAX_CACHE_SIZE) * 100,
      };
    } catch (error) {
      console.warn('Error getting cache stats:', error);
      return {
        totalFiles: 0,
        totalSize: 0,
        maxSize: MAX_CACHE_SIZE,
        usagePercentage: 0,
      };
    }
  }

  // Preload image into cache
  async preloadImage(uri) {
    try {
      const cachedPath = await this.getCachedImagePath(uri);
      if (cachedPath) {
        return cachedPath;
      }
      
      return await this.cacheImage(uri);
    } catch (error) {
      console.warn('Error preloading image:', error);
      return null;
    }
  }

  // Get optimized image URI (cached if available, original if not)
  async getOptimizedImageUri(uri) {
    try {
      // Handle different input types
      if (!uri) {
        return null;
      }
      
      // If it's a number (local require), return as-is
      if (typeof uri === 'number') {
        return uri;
      }
      
      // If it's not a string, try to convert or return as-is
      if (typeof uri !== 'string') {
        console.warn('Invalid URI type for image cache:', typeof uri, uri);
        return uri;
      }
      
      // If it's a local file path or doesn't look like a URL, return as-is
      if (!uri.startsWith('http')) {
        return uri;
      }
      
      const cachedPath = await this.getCachedImagePath(uri);
      if (cachedPath) {
        return cachedPath;
      }
      
      // Start caching in background
      this.cacheImage(uri);
      
      // Return original URI for immediate display
      return uri;
    } catch (error) {
      console.warn('Error getting optimized image URI:', error);
      return uri;
    }
  }
}

// Export singleton instance
export const imageCache = new ImageCache();

// Prefetch utility for lists
export const prefetchImages = async (uris, maxConcurrent = 3) => {
  const chunks = [];
  for (let i = 0; i < uris.length; i += maxConcurrent) {
    chunks.push(uris.slice(i, i + maxConcurrent));
  }
  
  for (const chunk of chunks) {
    await Promise.all(
      chunk.map(uri => imageCache.preloadImage(uri))
    );
  }
};

// React Native Image component with caching
export const CachedImage = ({ source, ...props }) => {
  const [optimizedSource, setOptimizedSource] = React.useState(source);
  
  React.useEffect(() => {
    if (source?.uri) {
      imageCache.getOptimizedImageUri(source.uri).then(optimizedUri => {
        setOptimizedSource({ ...source, uri: optimizedUri });
      });
    }
  }, [source]);
  
  return <Image source={optimizedSource} {...props} />;
};

export default imageCache;