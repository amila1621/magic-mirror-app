import axios from 'axios';
import i18n from '../i18n';
import {
  API_BASE_URL,
  FALLBACK_API_URL_1,
  FALLBACK_API_URL_2,
  AWS_PRIMARY_URL,
  AWS_SECONDARY_URL,
  LOCAL_NETWORK_URL_1,
  LOCAL_NETWORK_URL_2
} from '@env';
import useAuthStore from '../store/zustand/authStore';
import { Platform } from 'react-native';
import errorLogger from '../utils/errorLogger';
import Logger from '../utils/logger';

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

// API URLs from environment variables - Security compliant
const API_URLS = [
  // Primary API URL from environment
  API_BASE_URL,
  // Fallback URLs from environment
  FALLBACK_API_URL_1,
  FALLBACK_API_URL_2,
  // AWS server URLs from environment
  AWS_PRIMARY_URL,
  AWS_SECONDARY_URL,
  // Local network URLs (development only)
  ...(process.env.NODE_ENV !== 'production' ? [
    LOCAL_NETWORK_URL_1,
    LOCAL_NETWORK_URL_2,
    // Android emulator URL for development
    ...(isEmulator ? [FALLBACK_API_URL_2] : [])
  ] : [])
].filter(Boolean);

// Log env info once on first use, not at module import time
let didLogEnvInfo = false;
const logEnvInfoOnce = () => {
  if (didLogEnvInfo) return;
  didLogEnvInfo = true;
  Logger.log('API_BASE_URL from env:', API_BASE_URL);
  Logger.log('Platform OS:', Platform.OS);
  Logger.log('Platform Constants:', Platform.constants);
  Logger.log('isEmulator detected:', isEmulator);
};

// Reset last successful URL to force fresh connection attempts
let lastSuccessfulUrl = null;

// Singleton promise for token refresh — prevents concurrent 401s from firing
// multiple simultaneous refresh requests with the same (soon-to-be-invalid) token.
let refreshPromise = null;

// Find first valid URL from the list, prioritizing the last known working URL
const getBaseUrl = () => {
  logEnvInfoOnce();
  if (lastSuccessfulUrl) {
    Logger.log('Using last successful URL:', lastSuccessfulUrl);
    return lastSuccessfulUrl;
  }
  
  Logger.log('Available API URLs:', API_URLS);
  for (const url of API_URLS) {
    if (url) {
      Logger.log('Selected API URL:', url);
      return url;
    }
  }
  const fallback = 'https://api.magicmirror.live/api/v1';
  Logger.log('Using final fallback URL:', fallback);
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

// Wait for Zustand persist to finish rehydrating (up to 2 seconds)
const waitForHydration = () => {
  return new Promise((resolve) => {
    if (useAuthStore.persist.hasHydrated()) {
      resolve();
      return;
    }
    const unsub = useAuthStore.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
    // Safety timeout: don't block requests forever
    setTimeout(resolve, 2000);
  });
};

// Add request interceptor to attach auth token to requests
apiClient.interceptors.request.use(
  async (config) => {
    try {
      Logger.log('\n🔍 === API REQUEST INTERCEPTOR ===' );
      Logger.log('📍 Endpoint:', config.url);
      Logger.log('📍 Method:', config.method?.toUpperCase());
      Logger.log('📍 Full URL:', (config.baseURL || apiClient.defaults.baseURL) + config.url);

      // Wait for the Zustand store to finish rehydrating from secure storage
      // before reading the token — avoids race-condition 401s on startup.
      await waitForHydration();

      // First try to get token from Zustand store
      const token = useAuthStore.getState().token;
      const isLoggedIn = useAuthStore.getState().isLoggedIn;

      Logger.auth(' Zustand State:');
      Logger.log('  - isLoggedIn:', isLoggedIn);
      Logger.log('  - token:', token ? `EXISTS (${token.substring(0, 20)}...)` : '❌ MISSING');

      // Skip attaching the access token to the refresh endpoint — the expired
      // access token would cause the server to reject the request before it
      // even reads the refresh token from the body.
      const isRefreshCall = config.url?.includes('/auth/refresh');

      if (token && !isRefreshCall) {
        config.headers.Authorization = `Bearer ${token}`;
        Logger.debug(' Token attached from Zustand store');
        Logger.network(' Authorization header:', `Bearer ${token.substring(0, 20)}...`);
      } else if (!token && !isRefreshCall) {
        Logger.warn(' NO TOKEN FOUND - Request will be sent without authentication');
      }

      config.headers['Accept-Language'] = i18n.language ?? 'en';
    } catch (error) {
      Logger.error('❌ Auth token retrieval error:', error);
      // Continue with request even if token retrieval fails
    }

    Logger.debug(' === END REQUEST INTERCEPTOR ===\n');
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
          Logger.log('Setting last successful URL:', baseUrl);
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
    Logger.log('\n❌ === API ERROR INTERCEPTOR ===');
    Logger.log('📍 Endpoint:', error.config?.url);
    Logger.log('📍 Method:', error.config?.method?.toUpperCase());
    Logger.log('📍 Full URL:', (error.config?.baseURL || apiClient.defaults.baseURL) + error.config?.url);
    
    // Add more detailed error information to help with debugging
    const enhancedError = error;
    
    if (error.response) {
      // The server responded with a status code outside the 2xx range
      Logger.log('🔴 Error response status:', error.response.status);
      Logger.log('🔴 Error response data:', JSON.stringify(error.response.data, null, 2));
      
      // Special handling for 403 authentication errors
      if (error.response.status === 403) {
        Logger.log('\n⚠️ === 403 FORBIDDEN ERROR - AUTHENTICATION ISSUE ===');
        const token = useAuthStore.getState().token;
        Logger.auth(' Token in Zustand:', token ? 'EXISTS' : '❌ MISSING');
        Logger.network(' Authorization header sent:', error.config?.headers?.Authorization ? 'YES' : '❌ NO');
        if (error.config?.headers?.Authorization) {
          Logger.network(' Header value:', error.config.headers.Authorization.substring(0, 30) + '...');
        }
        Logger.warn(' === END 403 ANALYSIS ===\n');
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
        } else if (typeof detail === 'object' && detail !== null) {
          // detail is a structured error object (e.g. quota_exceeded) —
          // extract a string for Error.message but preserve originals on responseData
          enhancedError.message = detail.message || detail.error || JSON.stringify(detail);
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
      
      // Log API error — skip 401s that will be retried via token refresh
      const willRetry = error.response.status === 401 &&
        useAuthStore.getState().isLoggedIn &&
        !error.config?._retry;
      if (!willRetry) {
        errorLogger.logApiError(
          error,
          error.config?.url || 'Unknown endpoint',
          error.config?.data || null,
          error.response.data
        );
      }
    } else if (error.request) {
      // The request was made but no response was received
      Logger.log('Error request:', error.request);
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
        
        Logger.log('Connection error detected, trying next URL');
        
        // Try to switch to a different URL for the next request
        const currentUrl = apiClient.defaults.baseURL;
        const currentIndex = API_URLS.indexOf(currentUrl);
        
        // Find the next URL to try
        if (currentIndex !== -1 && currentIndex < API_URLS.length - 1) {
          const nextUrl = API_URLS[currentIndex + 1];
          Logger.log(`Switching from ${currentUrl} to ${nextUrl}`);
          apiClient.defaults.baseURL = nextUrl;
        } else {
          // Cycle back to the first URL
          Logger.log(`Cycling back to ${API_URLS[0]}`);
          apiClient.defaults.baseURL = API_URLS[0];
        }
        
        // Clear last successful URL since the current one failed
        if (lastSuccessfulUrl === currentUrl) {
          lastSuccessfulUrl = null;
        }
      }
    } else {
      // Something happened in setting up the request
      Logger.log('Error message:', error.message);
    }
    
    // Handle unauthorized errors (token expired)
    // Only logout if the user was actually logged in — prevents a timing race
    // where the store hasn't rehydrated yet from wiping the persisted token.
    if (error.response && error.response.status === 401) {
      const originalRequest = error.config;
      const currentlyLoggedIn = useAuthStore.getState().isLoggedIn;

      if (currentlyLoggedIn && !originalRequest._retry) {
        // Mark so we don't retry more than once per request
        originalRequest._retry = true;

        try {
          // Use a singleton promise: if a refresh is already in flight, wait for
          // that one instead of firing a second request with the same refresh token.
          if (!refreshPromise) {
            Logger.log('🔄 Token expired — attempting refresh...');
            const storedRefreshToken = useAuthStore.getState().refreshToken;
            if (!storedRefreshToken) {
              throw new Error('No refresh token available');
            }

            refreshPromise = apiClient
              .post('/auth/refresh', { refresh_token: storedRefreshToken })
              .then((res) => {
                const newToken =
                  res.data?.tokens?.access_token ||
                  res.data?.access_token ||
                  res.data?.token;
                const newRefreshToken =
                  res.data?.tokens?.refresh_token ||
                  res.data?.refresh_token;

                if (!newToken) throw new Error('No access token in refresh response');

                useAuthStore.getState().setToken(newToken);
                if (newRefreshToken) useAuthStore.getState().setRefreshToken(newRefreshToken);
                if (res.data?.user) useAuthStore.getState().setUser(res.data.user);

                Logger.log('✅ Token refreshed successfully');
                return newToken;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }

          const newToken = await refreshPromise;
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return apiClient(originalRequest);
        } catch (refreshError) {
          refreshPromise = null;
          Logger.warn('❌ Token refresh failed — logging out', refreshError?.message);
        }

        // Refresh failed or returned no token — clear everything
        useAuthStore.getState().logout();
      } else if (currentlyLoggedIn && originalRequest._retry) {
        // Already retried — the refresh token itself is expired, log out
        useAuthStore.getState().logout();
      }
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