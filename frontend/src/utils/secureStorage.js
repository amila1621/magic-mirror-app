import * as Keychain from 'react-native-keychain';

const SERVICE_NAME = 'FashionInsightApp';

class SecureStorage {
  /**
   * Store data securely
   * @param {string} key - The key to store the data under
   * @param {string} value - The value to store
   * @returns {Promise<boolean>} - Success status
   */
  static async setItem(key, value) {
    try {
      const result = await Keychain.setGenericPassword(key, value, {
        service: `${SERVICE_NAME}_${key}`
      });
      return result !== false;
    } catch (error) {
      console.error('SecureStorage setItem error:', error);
      return false;
    }
  }

  /**
   * Get data from secure storage
   * @param {string} key - The key to retrieve
   * @returns {Promise<string|null>} - The stored value or null
   */
  static async getItem(key) {
    try {
      const credentials = await Keychain.getGenericPassword({
        service: `${SERVICE_NAME}_${key}`
      });
      
      if (credentials && credentials.password) {
        return credentials.password;
      }
      return null;
    } catch (error) {
      console.error('SecureStorage getItem error:', error);
      
      // If data is corrupted, clear it and return null
      if (error.message && (
        error.message.includes('Decryption failed') ||
        error.message.includes('Authentication tag verification failed') ||
        error.message.includes('corrupted')
      )) {
        console.warn(`Clearing corrupted keychain data for key: ${key}`);
        await this.removeItem(key);
      }
      
      return null;
    }
  }

  /**
   * Remove data from secure storage
   * @param {string} key - The key to remove
   * @returns {Promise<boolean>} - Success status
   */
  static async removeItem(key) {
    try {
      // Use resetGenericPassword instead of resetInternetCredentials
      // as it might be more compatible
      const result = await Keychain.resetGenericPassword({
        service: `${SERVICE_NAME}_${key}`
      });
      return result !== false;
    } catch (error) {
      console.error('SecureStorage removeItem error:', error);
      
      // If the specific item doesn't exist, that's actually success
      if (error.message && (
        error.message.includes('not found') || 
        error.message.includes('not exist') ||
        error.message.includes('No password found')
      )) {
        return true;
      }
      
      return false;
    }
  }

  /**
   * Clear all secure storage data for this app
   * @returns {Promise<boolean>} - Success status
   */
  static async clear() {
    try {
      // For complete clearing, we'd need to track all keys
      // For now, clear the main auth token
      await this.removeItem('authToken');
      await this.removeItem('userInfo');
      return true;
    } catch (error) {
      console.error('SecureStorage clear error:', error);
      return false;
    }
  }

  /**
   * Check if keychain is available
   * @returns {Promise<boolean>} - Availability status
   */
  static async isAvailable() {
    try {
      await Keychain.getSupportedBiometryType();
      return true;
    } catch (error) {
      console.error('SecureStorage availability check error:', error);
      return false;
    }
  }
}

export default SecureStorage;