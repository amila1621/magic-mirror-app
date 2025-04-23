import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

// Shared storage implementation with error handling
const asyncStorageImplementation = {
  getItem: async (name) => {
    try {
      const value = await AsyncStorage.getItem(name);
      return value ? JSON.parse(value) : null;
    } catch (e) {
      console.error(`Error getting item '${name}' from storage:`, e);
      return null;
    }
  },
  setItem: async (name, value) => {
    try {
      await AsyncStorage.setItem(name, JSON.stringify(value));
    } catch (e) {
      console.error(`Error setting item '${name}' to storage:`, e);
    }
  },
  removeItem: async (name) => {
    try {
      await AsyncStorage.removeItem(name);
    } catch (e) {
      console.error(`Error removing item '${name}' from storage:`, e);
    }
  },
};

// Export a ready-to-use storage for Zustand persist middleware
export const zustandStorage = createJSONStorage(() => asyncStorageImplementation);

// Export raw implementation for other uses if needed
export default asyncStorageImplementation;