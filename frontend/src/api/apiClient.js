import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '@env';
import useAuthStore from '../store/zustand/authStore';
import { Platform } from 'react-native';
import errorLogger from '../utils/errorLogger';

// Enhanced debugging for network issues
console.log('API_BASE_URL from env:', API_BASE_URL);
console.log('Platform OS:', Platform.OS);
console.log('Platform Constants:', Platform.constants);

// DNS resolution failure error message to detect
const DNS_ERROR_MESSAGE = "Unable to resolve host";

// Determine if this is running on an emulator
const isEmulator = Platform.OS === 'android' && (
  Platform.constants?.isEmulator || 
  Platform.constants?.Model?.includes('sdk') ||
  Platform.constants?.Model?.includes('emulator') ||
  Platform.constants?.Fingerprint?.includes('generic') ||
  Platform.constants?.ServerHost?.includes('10.0.2.2')
);

console.log('isEmulator detected:', isEmulator);

// API URLs for Python backend - PRODUCTION READY
const API_URLS = [
  // Primary: Current AWS Python backend
  'http://3.70.225.95:8000/api/v1',
  // Previous server for fallback
  'http://44.219.188.106:8000/api/v1',
  // Production Python backend domain
  'https://api.magicmirror.live/api/v1',
  // Environment variable override
  API_BASE_URL,
  // For Android emulators, prioritize 10.0.2.2
  ...(isEmulator ? 
    ['http://10.0.2.2:8000/api/v1'] : 
    []),
  // Development fallbacks
  'http://localhost:8000/api/v1',
  'http://10.226.20.94:8000/api/v1',
  'http://192.168.1.104:8000/api/v1',
  // Old Laravel backend as final fallbacks
  'https://magicmirror.live/api',
  'http://18.192.213.28/api',
  'https://mirror.dubaigulfwork.com/api',
  'http://63.179.11.50/api',
].filter(Boolean);

// Reset last successful URL to force fresh connection attempts
let lastSuccessfulUrl = null;

// Find first valid URL from the list, prioritizing the last known working URL
const getBaseUrl = () => {
  if (lastSuccessfulUrl) {
    console.log('Using last successful URL:', lastSuccessfulUrl);
    return lastSuccessfulUrl;
  }
  
  console.log('Available API URLs:', API_URLS);
  for (const url of API_URLS) {
    if (url) {
      console.log('Selected API URL:', url);
      return url;
    }
  }
  const fallback = 'http://localhost:8000/api/v1';
  console.log('Using final fallback URL:', fallback);
  return fallback;
};

// Create Axios instance with default config
const apiClient = axios.create({
  baseURL: getBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
  timeout: 30000, // 30 seconds timeout
});

// Detect if we're using Python backend vs Laravel backend
const isPythonBackend = (url) => {
  return url.includes('/api/v1') || url.includes(':8000');
};

// Add request interceptor to attach auth token to requests
apiClient.interceptors.request.use(
  async (config) => {
    try {
      // First try to get token from Zustand store
      const token = useAuthStore.getState().token;
      
      // If token exists in store, use it
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
        return config;
      }
      
      // Fallback to AsyncStorage if not in store
      const storedToken = await AsyncStorage.getItem('auth_token');
      
      // If token exists in storage, add it to the request headers
      if (storedToken) {
        config.headers.Authorization = `Bearer ${storedToken}`;
      }
    } catch (error) {
      console.error('Auth token retrieval error:', error);
      // Continue with request even if token retrieval fails
    }
    
    return config;
  },
  (error) => {
    // Handle request error
    return Promise.reject(error);
  }
);

// Add response interceptor to handle common responses
apiClient.interceptors.response.use(
  (response) => {
    // Process successful responses
    
    // Store this URL as successful for future requests
    if (response.config && response.config.url) {
      try {
        const fullUrl = response.config.url;
        let baseUrl;
        
        // Handle different URL patterns
        if (fullUrl.includes('/api/v1')) {
          baseUrl = fullUrl.substring(0, fullUrl.indexOf('/api/v1') + 7);
        } else if (fullUrl.includes('/api')) {
          baseUrl = fullUrl.substring(0, fullUrl.indexOf('/api') + 4);
        }
        
        if (baseUrl && baseUrl !== lastSuccessfulUrl) {
          console.log('Setting last successful URL:', baseUrl);
          lastSuccessfulUrl = baseUrl;
        }
      } catch (e) {
        // Ignore URL parsing errors
      }
    }
    
    // Handle different response formats
    const currentUrl = apiClient.defaults.baseURL;
    
    if (isPythonBackend(currentUrl)) {
      // Python backend returns data directly
      return response.data;
    } else {
      // Laravel backend might wrap data
      return response.data.data || response.data;
    }
  },
  async (error) => {
    console.log('API Error:', error);
    
    // Add more detailed error information to help with debugging
    const enhancedError = error;
    
    if (error.response) {
      // The server responded with a status code outside the 2xx range
      console.log('Error response data:', error.response.data);
      console.log('Error response status:', error.response.status);
      enhancedError.responseData = error.response.data;
      enhancedError.status = error.response.status;
      
      // Handle different error formats between Python and Laravel backends
      const currentUrl = apiClient.defaults.baseURL;
      if (isPythonBackend(currentUrl)) {
        // Python backend error format
        enhancedError.message = error.response.data?.detail || 
                               error.response.data?.message || 
                               `HTTP ${error.response.status} Error`;
      } else {
        // Laravel backend error format
        enhancedError.message = error.response.data?.message || 
                               `HTTP ${error.response.status} Error`;
      }
      
      // Log API error
      errorLogger.logApiError(
        error,
        error.config?.url || 'Unknown endpoint',
        error.config?.data || null,
        error.response.data
      );
    } else if (error.request) {
      // The request was made but no response was received
      console.log('Error request:', error.request);
      enhancedError.noResponse = true;
      
      // Log network error
      errorLogger.logNetworkError(
        error,
        error.config?.url || 'Unknown URL',
        error.config?.method?.toUpperCase() || 'GET'
      );
      
      // Check if it's a DNS resolution error or connection refused
      const errorMessage = error.request._response || error.message || '';
      if (errorMessage.includes(DNS_ERROR_MESSAGE) || 
          errorMessage.includes('Network Error') ||
          errorMessage.includes('Connection failed')) {
        
        console.log('Connection error detected, trying next URL');
        
        // Try to switch to a different URL for the next request
        const currentUrl = apiClient.defaults.baseURL;
        const currentIndex = API_URLS.indexOf(currentUrl);
        
        // Find the next URL to try
        if (currentIndex !== -1 && currentIndex < API_URLS.length - 1) {
          const nextUrl = API_URLS[currentIndex + 1];
          console.log(`Switching from ${currentUrl} to ${nextUrl}`);
          apiClient.defaults.baseURL = nextUrl;
        } else {
          // Cycle back to the first URL
          console.log(`Cycling back to ${API_URLS[0]}`);
          apiClient.defaults.baseURL = API_URLS[0];
        }
        
        // Clear last successful URL since the current one failed
        if (lastSuccessfulUrl === currentUrl) {
          lastSuccessfulUrl = null;
        }
      }
    } else {
      // Something happened in setting up the request
      console.log('Error message:', error.message);
    }
    
    // Handle unauthorized errors (token expired)
    if (error.response && error.response.status === 401) {
      // Clear user data from storage
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('user_data');
      
      // Clear Zustand store
      useAuthStore.getState().logout();
      
      // You might want to redirect to login screen here
      // or dispatch a logout action to your state management
    }
    
    // Return the error to be handled by the service
    return Promise.reject(enhancedError);
  }
);

// Helper function to check backend type
export const getBackendType = () => {
  const currentUrl = apiClient.defaults.baseURL;
  return isPythonBackend(currentUrl) ? 'python' : 'laravel';
};

// Helper function to get current base URL
export const getCurrentBaseUrl = () => {
  return apiClient.defaults.baseURL;
};

export default apiClient;