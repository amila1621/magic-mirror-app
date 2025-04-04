// Base API client for the Fashion Insight App
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_CONFIG } from '../constants/config';
import { handleError, isNetworkError } from '../utils/errorHandler';

// Create an axios instance with default configuration
const apiClient = axios.create({
  baseURL: `${API_CONFIG.BASE_URL}`,
  timeout: API_CONFIG.TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

// Track if we're currently refreshing the token to prevent multiple refreshes
let isRefreshing = false;
// Store pending requests that should be retried after token refresh
let pendingRequests = [];

// Process all pending requests with the new token
const processPendingRequests = (token) => {
  pendingRequests.forEach(callback => callback(token));
  pendingRequests = [];
};

// Intercept requests to add authentication token and handle other request preprocessing
apiClient.interceptors.request.use(
  async (config) => {
    try {
      // Get token from storage for authenticated requests
      const token = await AsyncStorage.getItem('authToken');
      
      // If token exists, add to headers
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      
      // Add app version to headers
      config.headers['X-App-Version'] = '1.0.0';
      
      return config;
    } catch (error) {
      // If there's an error getting the token, proceed without it
      console.error('Error setting up request:', error);
      return config;
    }
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Intercept responses to handle common errors, token refresh, and response processing
apiClient.interceptors.response.use(
  (response) => {
    // Extract the relevant data from the response
    return response.data;
  },
  async (error) => {
    const originalRequest = error.config;
    
    // Handle network errors with a specific message
    if (isNetworkError(error)) {
      return Promise.reject({
        code: 'network-error',
        message: 'Unable to connect to the server. Please check your internet connection.'
      });
    }
    
    // Handle timeout errors
    if (error.code === 'ECONNABORTED') {
      return Promise.reject({
        code: 'timeout',
        message: 'The request timed out. Please try again.'
      });
    }
    
    // Handle 401 Unauthorized - Token expired
    if (error.response && error.response.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        // If we're already refreshing, queue this request
        return new Promise(resolve => {
          pendingRequests.push((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            resolve(apiClient(originalRequest));
          });
        });
      }
      
      originalRequest._retry = true;
      isRefreshing = true;
      
      try {
        // Get refresh token from storage
        const refreshToken = await AsyncStorage.getItem('refreshToken');
        
        if (!refreshToken) {
          // No refresh token, user needs to login again
          // Clear any stored auth data
          await AsyncStorage.multiRemove(['authToken', 'refreshToken', 'user']);
          
          // Signal authentication failure to the app
          return Promise.reject({
            code: 'auth/expired-token',
            message: 'Your session has expired. Please log in again.'
          });
        }
        
        // Call token refresh endpoint
        const refreshResponse = await axios.post(
          `${API_CONFIG.BASE_URL}/auth/refresh`,
          { refreshToken },
          { headers: { 'Content-Type': 'application/json' } }
        );
        
        if (!refreshResponse.data.success) {
          throw new Error('Token refresh failed');
        }
        
        // Save new tokens
        const { token } = refreshResponse.data;
        await AsyncStorage.setItem('authToken', token);
        
        // Update authorization header for the original request
        originalRequest.headers.Authorization = `Bearer ${token}`;
        
        // Process any pending requests with the new token
        processPendingRequests(token);
        
        // Reset refreshing flag
        isRefreshing = false;
        
        // Retry original request with new token
        return apiClient(originalRequest);
      } catch (refreshError) {
        // Refresh failed, clear tokens and reject
        isRefreshing = false;
        await AsyncStorage.multiRemove(['authToken', 'refreshToken', 'user']);
        
        return Promise.reject({
          code: 'auth/expired-token',
          message: 'Your session has expired. Please log in again.'
        });
      }
    }
    
    // Handle server errors (500)
    if (error.response && error.response.status >= 500) {
      return Promise.reject({
        code: 'server-error',
        message: 'Something went wrong on our end. Please try again later.'
      });
    }
    
    // Pass through API error responses
    if (error.response && error.response.data) {
      return Promise.reject(error.response.data);
    }
    
    // Default error handling
    return Promise.reject(error);
  }
);

// Utility functions for common request types
const apiService = {
  // GET request with optional query parameters
  get: async (url, params, options = {}) => {
    try {
      return await apiClient.get(url, { params, ...options });
    } catch (error) {
      handleError(error, `API GET ${url}`);
      throw error;
    }
  },
  
  // POST request with data
  post: async (url, data, options = {}) => {
    try {
      return await apiClient.post(url, data, options);
    } catch (error) {
      handleError(error, `API POST ${url}`);
      throw error;
    }
  },
  
  // PUT request to update data
  put: async (url, data, options = {}) => {
    try {
      return await apiClient.put(url, data, options);
    } catch (error) {
      handleError(error, `API PUT ${url}`);
      throw error;
    }
  },
  
  // PATCH request for partial updates
  patch: async (url, data, options = {}) => {
    try {
      return await apiClient.patch(url, data, options);
    } catch (error) {
      handleError(error, `API PATCH ${url}`);
      throw error;
    }
  },
  
  // DELETE request
  delete: async (url, options = {}) => {
    try {
      return await apiClient.delete(url, options);
    } catch (error) {
      handleError(error, `API DELETE ${url}`);
      throw error;
    }
  },
  
  // Special method for image uploads with multipart/form-data
  uploadImage: async (url, imageUri, additionalFields = {}) => {
    try {
      // Create form data
      const formData = new FormData();
      
      // Add image to form data
      // Get filename from URI
      const uriParts = imageUri.split('/');
      const fileName = uriParts[uriParts.length - 1];
      
      formData.append('image', {
        uri: imageUri,
        type: 'image/jpeg', // Assuming JPEG format
        name: fileName || 'outfit.jpg',
      });
      
      // Add any additional fields
      Object.keys(additionalFields).forEach(key => {
        formData.append(key, additionalFields[key]);
      });
      
      // Make the request with multipart/form-data content type
      return await apiClient.post(url, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
    } catch (error) {
      handleError(error, `API Upload ${url}`);
      throw error;
    }
  },
};

export default apiService;