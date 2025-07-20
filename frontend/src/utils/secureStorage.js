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
      const result = await Keychain.setInternetCredentials(
        `${SERVICE_NAME}_${key}`,
        key,
        value
      );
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
      const credentials = await Keychain.getInternetCredentials(
        `${SERVICE_NAME}_${key}`
      );
      
      if (credentials && credentials.password) {
        return credentials.password;
      }
      return null;
    } catch (error) {
      console.error('SecureStorage getItem error:', error);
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
      // Try the newer API first (v10+)
      const result = await Keychain.resetInternetCredentials(
        `${SERVICE_NAME}_${key}`,
        {}
      );
      return result !== false;
    } catch (error) {
      console.error('SecureStorage removeItem error (trying fallback):', error);
      
      // Fallback to older API if the new one fails
      try {
        const result = await Keychain.resetInternetCredentials(
          `${SERVICE_NAME}_${key}`
        );
        return result !== false;
      } catch (fallbackError) {
        console.error('SecureStorage removeItem fallback error:', fallbackError);
        return false;
      }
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
      const result = await Keychain.getSupportedBiometryType();
      return true;
    } catch (error) {
      console.error('SecureStorage availability check error:', error);
      return false;
    }
  }
}

export default SecureStorage;