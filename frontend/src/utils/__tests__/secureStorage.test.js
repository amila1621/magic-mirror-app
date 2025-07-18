import SecureStorage from '../secureStorage';
import * as Keychain from 'react-native-keychain';

// Mock react-native-keychain
jest.mock('react-native-keychain');

describe('SecureStorage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('setItem', () => {
    it('should store data successfully', async () => {
      Keychain.setInternetCredentials.mockResolvedValue(true);
      
      const result = await SecureStorage.setItem('testKey', 'testValue');
      
      expect(result).toBe(true);
      expect(Keychain.setInternetCredentials).toHaveBeenCalledWith(
        'FashionInsightApp_testKey',
        'testKey',
        'testValue'
      );
    });

    it('should return false when storing fails', async () => {
      Keychain.setInternetCredentials.mockResolvedValue(false);
      
      const result = await SecureStorage.setItem('testKey', 'testValue');
      
      expect(result).toBe(false);
    });

    it('should handle errors gracefully', async () => {
      Keychain.setInternetCredentials.mockRejectedValue(new Error('Storage error'));
      
      const result = await SecureStorage.setItem('testKey', 'testValue');
      
      expect(result).toBe(false);
    });
  });

  describe('getItem', () => {
    it('should retrieve data successfully', async () => {
      Keychain.getInternetCredentials.mockResolvedValue({
        password: 'testValue',
        username: 'testKey'
      });
      
      const result = await SecureStorage.getItem('testKey');
      
      expect(result).toBe('testValue');
      expect(Keychain.getInternetCredentials).toHaveBeenCalledWith('FashionInsightApp_testKey');
    });

    it('should return null when no data found', async () => {
      Keychain.getInternetCredentials.mockResolvedValue(false);
      
      const result = await SecureStorage.getItem('testKey');
      
      expect(result).toBeNull();
    });

    it('should handle errors gracefully', async () => {
      Keychain.getInternetCredentials.mockRejectedValue(new Error('Retrieval error'));
      
      const result = await SecureStorage.getItem('testKey');
      
      expect(result).toBeNull();
    });
  });

  describe('removeItem', () => {
    it('should remove data successfully', async () => {
      Keychain.resetInternetCredentials.mockResolvedValue(true);
      
      const result = await SecureStorage.removeItem('testKey');
      
      expect(result).toBe(true);
      expect(Keychain.resetInternetCredentials).toHaveBeenCalledWith('FashionInsightApp_testKey');
    });

    it('should return false when removal fails', async () => {
      Keychain.resetInternetCredentials.mockResolvedValue(false);
      
      const result = await SecureStorage.removeItem('testKey');
      
      expect(result).toBe(false);
    });

    it('should handle errors gracefully', async () => {
      Keychain.resetInternetCredentials.mockRejectedValue(new Error('Removal error'));
      
      const result = await SecureStorage.removeItem('testKey');
      
      expect(result).toBe(false);
    });
  });

  describe('clear', () => {
    it('should clear main storage items', async () => {
      Keychain.resetInternetCredentials.mockResolvedValue(true);
      
      const result = await SecureStorage.clear();
      
      expect(result).toBe(true);
      expect(Keychain.resetInternetCredentials).toHaveBeenCalledWith('FashionInsightApp_authToken');
      expect(Keychain.resetInternetCredentials).toHaveBeenCalledWith('FashionInsightApp_userInfo');
    });

    it('should handle errors gracefully', async () => {
      Keychain.resetInternetCredentials.mockRejectedValue(new Error('Clear error'));
      
      const result = await SecureStorage.clear();
      
      expect(result).toBe(false);
    });
  });

  describe('isAvailable', () => {
    it('should return true when keychain is available', async () => {
      Keychain.getSupportedBiometryType.mockResolvedValue('TouchID');
      
      const result = await SecureStorage.isAvailable();
      
      expect(result).toBe(true);
    });

    it('should return false when keychain is not available', async () => {
      Keychain.getSupportedBiometryType.mockRejectedValue(new Error('Not available'));
      
      const result = await SecureStorage.isAvailable();
      
      expect(result).toBe(false);
    });
  });
});