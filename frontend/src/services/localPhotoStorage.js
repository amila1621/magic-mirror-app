import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Logger from '../utils/logger';

const PHOTOS_DIR = `${FileSystem.documentDirectory}outfit_photos/`;
const PHOTOS_INDEX_KEY = 'local_photos_index';
const MAX_STORAGE_SIZE = 500 * 1024 * 1024; // 500MB limit

class LocalPhotoStorage {
  constructor() {
    this.initialized = false;
    this.photosIndex = {};
    this.init();
  }

  async init() {
    try {
      // Create photos directory if it doesn't exist
      const dirInfo = await FileSystem.getInfoAsync(PHOTOS_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(PHOTOS_DIR, { intermediates: true });
      }

      // Load photos index from AsyncStorage
      await this.loadPhotosIndex();
      
      // Clean up orphaned files
      await this.cleanupOrphanedFiles();
      
      this.initialized = true;
    } catch (error) {
      Logger.error('Failed to initialize local photo storage:', error);
    }
  }

  async loadPhotosIndex() {
    try {
      const indexData = await AsyncStorage.getItem(PHOTOS_INDEX_KEY);
      this.photosIndex = indexData ? JSON.parse(indexData) : {};
    } catch (error) {
      Logger.error('Failed to load photos index:', error);
      this.photosIndex = {};
    }
  }

  async savePhotosIndex() {
    try {
      await AsyncStorage.setItem(PHOTOS_INDEX_KEY, JSON.stringify(this.photosIndex));
    } catch (error) {
      Logger.error('Failed to save photos index:', error);
    }
  }

  generatePhotoId() {
    return `photo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  async savePhotoLocally(photoUri, metadata = {}) {
    if (!this.initialized) {
      await this.init();
    }

    try {
      // Check storage space
      await this.ensureStorageSpace();

      // Generate unique photo ID and filename
      const photoId = this.generatePhotoId();
      const fileName = `${photoId}.jpg`;
      const localPath = `${PHOTOS_DIR}${fileName}`;

      // Copy photo to local storage
      await FileSystem.copyAsync({
        from: photoUri,
        to: localPath,
      });

      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(localPath);
      
      // Create photo record
      const photoRecord = {
        id: photoId,
        localPath,
        fileName,
        createdAt: new Date().toISOString(),
        size: fileInfo.size || 0,
        metadata: {
          ...metadata,
          originalUri: photoUri,
        },
      };

      // Add to index
      this.photosIndex[photoId] = photoRecord;
      await this.savePhotosIndex();

      return {
        success: true,
        photoId,
        localPath,
        photoRecord,
      };
    } catch (error) {
      Logger.error('Failed to save photo locally:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  async getLocalPhoto(photoId) {
    if (!this.initialized) {
      await this.init();
    }

    try {
      const photoRecord = this.photosIndex[photoId];
      if (!photoRecord) {
        return {
          success: false,
          error: 'Photo not found',
        };
      }

      // Check if file still exists
      const fileInfo = await FileSystem.getInfoAsync(photoRecord.localPath);
      if (!fileInfo.exists) {
        // Remove from index if file doesn't exist
        delete this.photosIndex[photoId];
        await this.savePhotosIndex();
        return {
          success: false,
          error: 'Photo file not found',
        };
      }

      return {
        success: true,
        photoRecord,
        uri: photoRecord.localPath,
      };
    } catch (error) {
      Logger.error('Failed to get local photo:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  async deleteLocalPhoto(photoId) {
    if (!this.initialized) {
      await this.init();
    }

    try {
      const photoRecord = this.photosIndex[photoId];
      if (!photoRecord) {
        return {
          success: false,
          error: 'Photo not found',
        };
      }

      // Delete physical file
      await FileSystem.deleteAsync(photoRecord.localPath, { idempotent: true });

      // Remove from index
      delete this.photosIndex[photoId];
      await this.savePhotosIndex();

      return {
        success: true,
        message: 'Photo deleted successfully',
      };
    } catch (error) {
      Logger.error('Failed to delete local photo:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  async getAllLocalPhotos() {
    if (!this.initialized) {
      await this.init();
    }

    try {
      const photos = Object.values(this.photosIndex);
      
      // Sort by creation date (newest first)
      photos.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      // Verify files still exist
      const validPhotos = [];
      for (const photo of photos) {
        const fileInfo = await FileSystem.getInfoAsync(photo.localPath);
        if (fileInfo.exists) {
          validPhotos.push(photo);
        } else {
          // Remove from index if file doesn't exist
          delete this.photosIndex[photo.id];
        }
      }

      // Save updated index if any files were removed
      if (validPhotos.length !== photos.length) {
        await this.savePhotosIndex();
      }

      return {
        success: true,
        photos: validPhotos,
        count: validPhotos.length,
      };
    } catch (error) {
      Logger.error('Failed to get all local photos:', error);
      return {
        success: false,
        error: error.message,
        photos: [],
        count: 0,
      };
    }
  }

  async convertToBase64(photoId) {
    try {
      const result = await this.getLocalPhoto(photoId);
      if (!result.success) {
        return result;
      }

      const base64 = await FileSystem.readAsStringAsync(result.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      return {
        success: true,
        base64,
        mimeType: 'image/jpeg',
      };
    } catch (error) {
      Logger.error('Failed to convert photo to base64:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  async ensureStorageSpace() {
    try {
      const totalSize = await this.calculateTotalSize();
      
      if (totalSize > MAX_STORAGE_SIZE) {
        await this.cleanupOldestPhotos();
      }
    } catch (error) {
      Logger.error('Failed to ensure storage space:', error);
    }
  }

  async calculateTotalSize() {
    try {
      let totalSize = 0;
      const photos = Object.values(this.photosIndex);
      
      for (const photo of photos) {
        const fileInfo = await FileSystem.getInfoAsync(photo.localPath);
        if (fileInfo.exists) {
          totalSize += fileInfo.size || 0;
        }
      }
      
      return totalSize;
    } catch (error) {
      Logger.error('Failed to calculate total size:', error);
      return 0;
    }
  }

  async cleanupOldestPhotos() {
    try {
      const photos = Object.values(this.photosIndex);
      
      // Sort by creation date (oldest first)
      photos.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      
      // Remove oldest 20% of photos
      const photosToRemove = Math.ceil(photos.length * 0.2);
      
      for (let i = 0; i < photosToRemove && i < photos.length; i++) {
        await this.deleteLocalPhoto(photos[i].id);
      }
    } catch (error) {
      Logger.error('Failed to cleanup oldest photos:', error);
    }
  }

  async cleanupOrphanedFiles() {
    try {
      // Get all files in photos directory
      const files = await FileSystem.readDirectoryAsync(PHOTOS_DIR);
      
      // Get all indexed file names
      const indexedFiles = Object.values(this.photosIndex).map(photo => photo.fileName);
      
      // Find orphaned files
      const orphanedFiles = files.filter(file => !indexedFiles.includes(file));
      
      // Delete orphaned files
      for (const orphanedFile of orphanedFiles) {
        const orphanedPath = `${PHOTOS_DIR}${orphanedFile}`;
        await FileSystem.deleteAsync(orphanedPath, { idempotent: true });
      }
      
      if (orphanedFiles.length > 0) {
        Logger.log(`Cleaned up ${orphanedFiles.length} orphaned photo files`);
      }
    } catch (error) {
      Logger.error('Failed to cleanup orphaned files:', error);
    }
  }

  async getStorageStats() {
    try {
      if (!this.initialized) {
        await this.init();
      }

      const totalSize = await this.calculateTotalSize();
      const photoCount = Object.keys(this.photosIndex).length;

      return {
        success: true,
        stats: {
          totalPhotos: photoCount,
          totalSize,
          maxSize: MAX_STORAGE_SIZE,
          usagePercentage: (totalSize / MAX_STORAGE_SIZE) * 100,
          availableSpace: MAX_STORAGE_SIZE - totalSize,
        },
      };
    } catch (error) {
      Logger.error('Failed to get storage stats:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  async clearAllPhotos() {
    try {
      if (!this.initialized) {
        await this.init();
      }

      // Delete all photo files
      const photos = Object.values(this.photosIndex);
      for (const photo of photos) {
        await FileSystem.deleteAsync(photo.localPath, { idempotent: true });
      }

      // Clear index
      this.photosIndex = {};
      await this.savePhotosIndex();

      return {
        success: true,
        message: 'All photos cleared successfully',
      };
    } catch (error) {
      Logger.error('Failed to clear all photos:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }
}

// Export singleton instance
export const localPhotoStorage = new LocalPhotoStorage();

export default localPhotoStorage;