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
const isEmulator = Platform.OS === 'android' && Platform.constants?.isEmulator;

// Fallback URLs in priority order - NEW SERVER FIRST
const API_URLS = [
  // Environment variable configuration - HIGHEST PRIORITY
  API_BASE_URL || 'https://magicmirror.live/api',
  // New server primary endpoints
  'https://magicmirror.live/api',
  'http://18.192.213.28/api',
  // Fallback HTTPS URLs
  'https://mirror.dubaigulfwork.com/api',
  // HTTP fallback for development
  'http://63.179.11.50/api',
  // OLD server (commented out - server offline)
  // 'http://3.79.233.95/api',
  // Local backend for development testing
  'http://192.168.1.104:8000/api',
  // For Android emulators, use 10.0.2.2 which points to host machine's localhost
  ...(isEmulator ? 
    ['http://10.0.2.2:8000/api', 'http://10.0.2.2:8888/api'] : 
    ['http://localhost:8000/api', 'http://localhost:8888/api']),
  // Old server fallback
  'http://192.168.121.94:8000/api'
];

// Last successful URL to prioritize working connections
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
  const fallback = 'http://192.168.121.94:8000/api';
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
        const baseUrl = fullUrl.substring(0, fullUrl.indexOf('/api') + 4);
        if (baseUrl && baseUrl !== lastSuccessfulUrl) {
          console.log('Setting last successful URL:', baseUrl);
          lastSuccessfulUrl = baseUrl;
        }
      } catch (e) {
        // Ignore URL parsing errors
      }
    }
    
    return response.data;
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
      
      // Check if it's a DNS resolution error
      if (error.request._response && error.request._response.includes(DNS_ERROR_MESSAGE)) {
        console.log('DNS resolution error detected');
        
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
      
      // You might want to redirect to login screen here
      // or dispatch a logout action to your state management
    }
    
    // Return the error to be handled by the service
    return Promise.reject(enhancedError);
  }
);

export default apiClient;