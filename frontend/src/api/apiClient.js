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

// API URLs for Python backend ONLY - Production First
const API_URLS = [
  // Production domain (HTTPS - HIGHEST PRIORITY)
  'https://api.magicmirror.live/api/v1',
  // Environment variable override
  API_BASE_URL,
  // AWS Python backend IP (fallback)
  'http://3.70.225.95:8000/api/v1',
  // Local network IP for phone testing
  'http://10.23.225.94:8000/api/v1',
  // Local testing
  'http://localhost:8000/api/v1',
  // For Android emulators
  ...(isEmulator ? 
    ['http://10.0.2.2:8000/api/v1'] : 
    []),
  // Network alternatives  
  'http://10.226.20.94:8000/api/v1',
  'http://192.168.1.104:8000/api/v1',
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

// All URLs are Python backend now
const isPythonBackend = (url) => {
  return true; // Always Python backend
};

// Add request interceptor to attach auth token to requests
apiClient.interceptors.request.use(
  async (config) => {
    try {
      console.log('\n🔍 === API REQUEST INTERCEPTOR ===' );
      console.log('📍 Endpoint:', config.url);
      console.log('📍 Method:', config.method?.toUpperCase());
      
      // First try to get token from Zustand store
      const token = useAuthStore.getState().token;
      const isLoggedIn = useAuthStore.getState().isLoggedIn;
      
      console.log('🔐 Zustand State:');
      console.log('  - isLoggedIn:', isLoggedIn);
      console.log('  - token:', token ? `EXISTS (${token.substring(0, 20)}...)` : '❌ MISSING');
      
      // If token exists in store, use it
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
        console.log('✅ Token attached from Zustand store');
        console.log('📤 Authorization header:', `Bearer ${token.substring(0, 20)}...`);
        return config;
      }
      
      // Fallback to AsyncStorage if not in store
      const storedToken = await AsyncStorage.getItem('auth_token');
      
      console.log('💾 AsyncStorage token:', storedToken ? `EXISTS (${storedToken.substring(0, 20)}...)` : '❌ MISSING');
      
      // If token exists in storage, add it to the request headers
      if (storedToken) {
        config.headers.Authorization = `Bearer ${storedToken}`;
        console.log('✅ Token attached from AsyncStorage');
        console.log('📤 Authorization header:', `Bearer ${storedToken.substring(0, 20)}...`);
      } else {
        console.log('⚠️ NO TOKEN FOUND - Request will be sent without authentication');
      }
    } catch (error) {
      console.error('❌ Auth token retrieval error:', error);
      // Continue with request even if token retrieval fails
    }
    
    console.log('🔍 === END REQUEST INTERCEPTOR ===\n');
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
    
    // Return full response object for better error handling and data access
    return response;
  },
  async (error) => {
    console.log('\n❌ === API ERROR INTERCEPTOR ===');
    console.log('📍 Endpoint:', error.config?.url);
    console.log('📍 Method:', error.config?.method?.toUpperCase());
    
    // Add more detailed error information to help with debugging
    const enhancedError = error;
    
    if (error.response) {
      // The server responded with a status code outside the 2xx range
      console.log('🔴 Error response status:', error.response.status);
      console.log('🔴 Error response data:', JSON.stringify(error.response.data, null, 2));
      
      // Special handling for 403 authentication errors
      if (error.response.status === 403) {
        console.log('\n⚠️ === 403 FORBIDDEN ERROR - AUTHENTICATION ISSUE ===');
        const token = useAuthStore.getState().token;
        const storedToken = await AsyncStorage.getItem('auth_token');
        console.log('🔐 Token in Zustand:', token ? 'EXISTS' : '❌ MISSING');
        console.log('💾 Token in Storage:', storedToken ? 'EXISTS' : '❌ MISSING');
        console.log('📤 Authorization header sent:', error.config?.headers?.Authorization ? 'YES' : '❌ NO');
        if (error.config?.headers?.Authorization) {
          console.log('📤 Header value:', error.config.headers.Authorization.substring(0, 30) + '...');
        }
        console.log('⚠️ === END 403 ANALYSIS ===\n');
      }
      enhancedError.responseData = error.response.data;
      enhancedError.status = error.response.status;
      
      // Handle different error formats between Python and Laravel backends
      const currentUrl = apiClient.defaults.baseURL;
      if (isPythonBackend(currentUrl)) {
        // Python backend error format
        const detail = error.response.data?.detail;
        if (Array.isArray(detail)) {
          // Handle validation errors which come as an array of objects
          enhancedError.message = detail.map(err => 
            typeof err === 'object' ? (err.msg || err.message || JSON.stringify(err)) : String(err)
          ).join('; ');
        } else {
          enhancedError.message = detail || 
                                 error.response.data?.message || 
                                 `HTTP ${error.response.status} Error`;
        }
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