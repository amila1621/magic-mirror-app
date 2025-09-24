import SecureStorage from './secureStorage';

/**
 * Secure storage adapter for Zustand persistence
 */
const secureZustandStorage = {
  getItem: async (name) => {
    try {
      const value = await SecureStorage.getItem(name);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      console.error('Error parsing stored value:', error);
      // Return null gracefully for first-run scenarios
      return null;
    }
  },
  
  setItem: async (name, value) => {
    try {
      const serializedValue = JSON.stringify(value);
      return await SecureStorage.setItem(name, serializedValue);
    } catch (error) {
      console.error('Error serializing value:', error);
      return false;
    }
  },
  
  removeItem: async (name) => {
    return await SecureStorage.removeItem(name);
  },
};

export default secureZustandStorage;