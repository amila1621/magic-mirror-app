import apiClient from '../apiClient';

// Mock fetch
global.fetch = jest.fn();

describe('apiClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetch.mockClear();
  });

  describe('GET request', () => {
    it('should make successful GET request', async () => {
      const mockResponse = { data: 'test' };
      fetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      const result = await apiClient.get('/test-endpoint');

      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/test-endpoint'),
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        })
      );
      expect(result).toEqual(mockResponse);
    });

    it('should handle GET request errors', async () => {
      fetch.mockResolvedValue({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ error: 'Not found' }),
      });

      await expect(apiClient.get('/test-endpoint')).rejects.toThrow();
    });
  });

  describe('POST request', () => {
    it('should make successful POST request', async () => {
      const mockResponse = { success: true };
      const postData = { name: 'test' };
      
      fetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      const result = await apiClient.post('/test-endpoint', postData);

      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/test-endpoint'),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify(postData),
        })
      );
      expect(result).toEqual(mockResponse);
    });

    it('should handle POST request errors', async () => {
      const postData = { name: 'test' };
      fetch.mockResolvedValue({
        ok: false,
        status: 422,
        json: () => Promise.resolve({ error: 'Validation failed' }),
      });

      await expect(apiClient.post('/test-endpoint', postData)).rejects.toThrow();
    });
  });

  describe('Authentication token', () => {
    it('should include auth token in headers when available', async () => {
      const mockResponse = { data: 'test' };
      fetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      });

      // Mock the auth store
      const originalUseAuthStore = require('../../store/zustand/authStore').default;
      const mockUseAuthStore = jest.fn(() => ({
        token: 'test-token',
      }));
      
      jest.doMock('../../store/zustand/authStore', () => ({
        default: mockUseAuthStore,
      }));

      await apiClient.get('/test-endpoint');

      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/test-endpoint'),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-token',
          }),
        })
      );
    });
  });

  describe('Network error handling', () => {
    it('should handle network errors', async () => {
      fetch.mockRejectedValue(new Error('Network error'));

      await expect(apiClient.get('/test-endpoint')).rejects.toThrow('Network error');
    });
  });
});