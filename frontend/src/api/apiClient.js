import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '@env';
import useAuthStore from '../store/zustand/authStore';

// Create Axios instance with default config
const apiClient = axios.create({
  baseURL: API_BASE_URL || 'http://localhost:8000/api', // Fallback if env var is not loaded
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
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
    } else if (error.request) {
      // The request was made but no response was received
      console.log('Error request:', error.request);
      enhancedError.noResponse = true;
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