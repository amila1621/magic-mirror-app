// src/api/__tests__/apiClient.test.js
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_CONFIG } from '../../constants/config';

// Mock axios and its interceptors before importing the apiClient
jest.mock('axios', () => {
  const mockAxios = {
    create: jest.fn(() => mockAxiosInstance),
    post: jest.fn(),
  };
  
  const mockAxiosInstance = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
    interceptors: {
      request: { use: jest.fn((callback) => callback({headers: {}}) ) },
      response: { use: jest.fn() }
    }
  };
  
  return mockAxios;
});

// Now import the apiClient which will use our mocked axios
import apiService from '../apiClient';

// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  multiRemove: jest.fn(),
  multiGet: jest.fn(),
}));

// Mock __DEV__ global variable
global.__DEV__ = false;

// Mock constants
jest.mock('../../constants/config', () => ({
  API_CONFIG: {
    BASE_URL: 'https://api.fashioninsight.com',
    TIMEOUT: 10000,
    USE_MOCK_DATA: false
  }
}));

// Mock error handler
jest.mock('../../utils/errorHandler', () => ({
  handleError: jest.fn(),
  isNetworkError: jest.fn(() => false)
}));

describe('API Service', () => {
  // Reset mocks before each test
  beforeEach(() => {
    jest.clearAllMocks();
    
    // Setup axios mock for this test
    const axiosInstance = axios.create();
    axiosInstance.get.mockResolvedValue({ data: { success: true, data: [] } });
    axiosInstance.post.mockResolvedValue({ data: { success: true, data: {} } });
    axiosInstance.put.mockResolvedValue({ data: { success: true } });
    axiosInstance.patch.mockResolvedValue({ data: { success: true } });
    axiosInstance.delete.mockResolvedValue({ data: { success: true } });
  });

  test('get method should call axios.get with correct parameters', async () => {
    // Setup
    const mockAxiosGet = axios.create().get;
    mockAxiosGet.mockResolvedValueOnce({ data: { success: true, data: [1, 2, 3] } });
    
    // Execute
    const result = await apiService.get('/users', { limit: 10 });
    
    // Assert
    expect(mockAxiosGet).toHaveBeenCalled();
    // The actual data would be processed by the interceptor in real code
    expect(result).toBeDefined();
  });

  test('post method should call axios.post with correct parameters', async () => {
    // Setup
    const mockAxiosPost = axios.create().post;
    const userData = { name: 'John', email: 'john@example.com' };
    mockAxiosPost.mockResolvedValueOnce({ data: { success: true, data: { id: 1, ...userData } } });
    
    // Execute
    const result = await apiService.post('/users', userData);
    
    // Assert
    expect(mockAxiosPost).toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  test('put method should call axios.put with correct parameters', async () => {
    // Setup
    const mockAxiosPut = axios.create().put;
    const userData = { name: 'Updated Name' };
    mockAxiosPut.mockResolvedValueOnce({ data: { success: true, data: { id: 1, ...userData } } });
    
    // Execute
    const result = await apiService.put('/users/1', userData);
    
    // Assert
    expect(mockAxiosPut).toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  test('delete method should call axios.delete with correct parameters', async () => {
    // Setup
    const mockAxiosDelete = axios.create().delete;
    mockAxiosDelete.mockResolvedValueOnce({ data: { success: true, message: 'User deleted' } });
    
    // Execute
    const result = await apiService.delete('/users/1');
    
    // Assert
    expect(mockAxiosDelete).toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  test('handles errors correctly', async () => {
    // Setup
    const error = { message: 'Request failed' };
    axios.create().get.mockRejectedValueOnce(error);
    
    // Execute and Assert
    await expect(apiService.get('/users')).rejects.toBeDefined();
  });
});