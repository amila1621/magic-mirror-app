/**
 * API Service Configuration
 * Centralizes all API-related configuration and provides utility functions for API calls
 */

// Base API URL configuration - points to the backend server
export const API_CONFIG = {
  BASE_URL: 'http://10.0.2.2:8000/api', // Special IP for Android emulator to reach host's localhost
  TIMEOUT: 30000, // 30 seconds timeout
};

// Headers used in API requests
const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
};

/**
 * Add authorization token to headers
 * @param {string} token - JWT token
 * @returns {Object} Headers with authorization
 */
export const authHeaders = (token) => {
  return {
    ...DEFAULT_HEADERS,
    'Authorization': `Bearer ${token}`,
  };
};

/**
 * Generic API request function
 * @param {string} endpoint - API endpoint (without base URL)
 * @param {Object} options - Fetch options
 * @returns {Promise<Object>} Response data
 */
export const apiRequest = async (endpoint, options = {}) => {
  try {
    const url = `${API_CONFIG.BASE_URL}${endpoint}`;
    
    // Set default headers if not provided
    if (!options.headers) {
      options.headers = DEFAULT_HEADERS;
    }
    
    // Set timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT);
    options.signal = controller.signal;
    
    const response = await fetch(url, options);
    clearTimeout(timeoutId);
    
    // Parse response
    const data = await response.json();
    
    // Check for error response
    if (!response.ok) {
      throw new Error(data.message || 'An error occurred');
    }
    
    return data;
  } catch (error) {
    // Handle network errors or timeout
    if (error.name === 'AbortError') {
      throw new Error('Request timeout');
    }
    
    throw error;
  }
};

/**
 * API Service object with methods for each endpoint group
 */
const ApiService = {
  // Test connection with ping endpoint
  ping: () => apiRequest('/ping'),
  
  auth: {
    register: (userData) => apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData),
    }),
    
    login: (credentials) => apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),
    
    getProfile: (token) => apiRequest('/auth/profile', {
      headers: authHeaders(token),
    }),
  },
  
  outfits: {
    getAll: (token) => apiRequest('/outfits', {
      headers: authHeaders(token),
    }),
    
    getById: (token, id) => apiRequest(`/outfits/${id}`, {
      headers: authHeaders(token),
    }),
    
    create: async (token, outfitData) => {
      // For file uploads, we need to use FormData
      const formData = new FormData();
      
      if (outfitData.image) {
        formData.append('image', outfitData.image);
      }
      
      formData.append('title', outfitData.title || '');
      formData.append('description', outfitData.description || '');
      
      if (outfitData.tags) {
        formData.append('tags', JSON.stringify(outfitData.tags));
      }
      
      const url = `${API_CONFIG.BASE_URL}/outfits`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          // Don't set Content-Type for FormData
        },
        body: formData,
      });
      
      return await response.json();
    },
    
    update: (token, id, outfitData) => apiRequest(`/outfits/${id}`, {
      method: 'PUT',
      headers: authHeaders(token),
      body: JSON.stringify(outfitData),
    }),
    
    delete: (token, id) => apiRequest(`/outfits/${id}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    }),
    
    toggleSave: (token, id) => apiRequest(`/outfits/${id}/save`, {
      method: 'PUT',
      headers: authHeaders(token),
    }),
  },
  
  insights: {
    getAll: (token) => apiRequest('/insights', {
      headers: authHeaders(token),
    }),
    
    getById: (token, id) => apiRequest(`/insights/${id}`, {
      headers: authHeaders(token),
    }),
    
    getByOutfit: (token, outfitId) => apiRequest(`/insights/outfit/${outfitId}`, {
      headers: authHeaders(token),
    }),
    
    generate: (token, outfitId) => apiRequest(`/insights/generate/${outfitId}`, {
      method: 'POST',
      headers: authHeaders(token),
    }),
    
    update: (token, id, insightData) => apiRequest(`/insights/${id}`, {
      method: 'PUT',
      headers: authHeaders(token),
      body: JSON.stringify(insightData),
    }),
    
    delete: (token, id) => apiRequest(`/insights/${id}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    }),
  },
};

export default ApiService;