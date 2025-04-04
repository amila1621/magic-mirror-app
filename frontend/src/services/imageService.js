// src/services/imageService.js
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * Service to handle image operations throughout the app
 */
export const imageService = {
  /**
   * Optimizes an image for upload by resizing and compressing it
   * @param {string} uri - The URI of the image to optimize
   * @param {Object} options - Options for optimization
   * @returns {Promise<string>} - The URI of the optimized image
   */
  optimizeImage: async (
    uri, 
    { maxWidth = 1200, maxHeight = 1600, quality = 0.7 } = {}
  ) => {
    try {
      // Get image info to determine dimensions
      const fileInfo = await FileSystem.getInfoAsync(uri);
      if (!fileInfo.exists) {
        throw new Error('Image file does not exist');
      }

      // First resize the image to reduce memory usage during processing
      const manipResult = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: maxWidth, height: maxHeight } }],
        { compress: quality, format: ImageManipulator.SaveFormat.JPEG }
      );

      console.log(`Image optimized: ${Math.round(fileInfo.size / 1024)}KB → ${Math.round(manipResult.size / 1024)}KB`);
      
      return manipResult.uri;
    } catch (error) {
      console.error('Error optimizing image:', error);
      // Return original image if optimization fails
      return uri;
    }
  },

  /**
   * Converts a local image URI to a format suitable for API upload
   * @param {string} uri - The URI of the image
   * @returns {Object} - Object with uri, name, and type properties
   */
  prepareForUpload: (uri) => {
    const filename = uri.split('/').pop();
    // Infer the type of the image from its filename
    const match = /\.(\w+)$/.exec(filename);
    const type = match ? `image/${match[1]}` : 'image';
    
    return {
      uri: Platform.OS === 'android' ? uri : uri.replace('file://', ''),
      name: filename,
      type
    };
  },

  /**
   * Creates a FormData object with the image for API upload
   * @param {string} uri - The URI of the image
   * @param {string} fieldName - The field name for the form data
   * @param {Object} additionalFields - Additional fields to include in form data
   * @returns {FormData} - FormData object ready for upload
   */
  createFormData: (uri, fieldName = 'image', additionalFields = {}) => {
    const formData = new FormData();
    const imageData = imageService.prepareForUpload(uri);
    
    formData.append(fieldName, imageData);
    
    // Add any additional fields to the form data
    Object.keys(additionalFields).forEach(key => {
      formData.append(key, additionalFields[key]);
    });
    
    return formData;
  }
};

export default imageService;