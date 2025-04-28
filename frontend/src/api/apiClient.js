import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '@env';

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
    // Get the token from AsyncStorage
    const token = await AsyncStorage.getItem('auth_token');
    
    // If token exists, add it to the request headers
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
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
    // Handle unauthorized errors (token expired)
    if (error.response && error.response.status === 401) {
      // Clear user data from storage
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('user_data');
      
      // You might want to redirect to login screen here
      // or dispatch a logout action to your state management
    }
    
    // Return the error to be handled by the service
    return Promise.reject(error);
  }
);

export default apiClient;