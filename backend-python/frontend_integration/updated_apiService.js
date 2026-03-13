/**
 * Updated API Service for Python FastAPI Backend
 * Supports both Python (FastAPI) and Laravel backends with automatic detection
 */

import apiClient, { getBackendType } from './updated_apiClient';

// Python backend endpoints (FastAPI)
const PYTHON_ENDPOINTS = {
  // Health check
  health: '/health',
  
  // Authentication endpoints
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    logout: '/auth/logout',
    refresh: '/auth/refresh',
    me: '/auth/me',
    updateProfile: '/auth/profile',
    changePassword: '/auth/change-password',
  },
  
  // User endpoints
  users: {
    profile: '/users/profile',
    updateProfile: '/users/profile',
    preferences: '/users/style-preferences',
    updatePreferences: '/users/style-preferences',
    stats: '/users/stats',
    upgrade: '/users/upgrade',
  },
  
  // Outfit endpoints
  outfits: {
    list: '/outfits',
    create: '/outfits',
    get: (id) => `/outfits/${id}`,
    update: (id) => `/outfits/${id}`,
    delete: (id) => `/outfits/${id}`,
    analyze: '/outfits/analyze',
    uploadImage: '/outfits/upload-image',
    favorite: (id) => `/outfits/${id}/favorite`,
    wardrobeItems: (id) => `/outfits/${id}/wardrobe-items`,
  },
  
  // Wardrobe endpoints
  wardrobe: {
    list: '/wardrobe',
    get: (id) => `/wardrobe/${id}`,
    update: (id) => `/wardrobe/${id}`,
    delete: (id) => `/wardrobe/${id}`,
    search: '/wardrobe/search',
    categories: '/wardrobe/categories/list',
    colorPalette: '/wardrobe/colors/palette',
    stats: '/wardrobe/stats/summary',
    filter: '/wardrobe/filter',
  },
  
  // System endpoints
  system: {
    health: '/system/health',
    cacheHealth: '/system/cache/health',
    cacheStats: '/system/cache/stats',
  },
};

// Laravel backend endpoints (legacy)
const LARAVEL_ENDPOINTS = {
  health: '/ping',
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    logout: '/auth/logout',
    me: '/auth/profile',
  },
  outfits: {
    list: '/outfits',
    create: '/outfits',
    get: (id) => `/outfits/${id}`,
    update: (id) => `/outfits/${id}`,
    delete: (id) => `/outfits/${id}`,
  },
  insights: {
    list: '/insights',
    get: (id) => `/insights/${id}`,
    generate: (outfitId) => `/insights/generate/${outfitId}`,
  },
};

// Get appropriate endpoints based on backend type
const getEndpoints = () => {
  return getBackendType() === 'python' ? PYTHON_ENDPOINTS : LARAVEL_ENDPOINTS;
};

// Helper function to create FormData for file uploads
const createFormData = (data, fileField = 'image') => {
  const formData = new FormData();
  
  Object.keys(data).forEach(key => {
    if (key === fileField && data[key]) {
      // Handle file upload
      formData.append(key, data[key]);
    } else if (typeof data[key] === 'object' && data[key] !== null) {
      // Handle objects (convert to JSON string for Python backend)
      if (getBackendType() === 'python') {
        formData.append(key, JSON.stringify(data[key]));
      } else {
        formData.append(key, JSON.stringify(data[key]));
      }
    } else if (data[key] !== undefined && data[key] !== null) {
      // Handle primitive values
      formData.append(key, data[key].toString());
    }
  });
  
  return formData;
};

/**
 * API Service with methods for all endpoints
 */
const ApiService = {
  // Health check
  async ping() {
    const endpoints = getEndpoints();
    return await apiClient.get(endpoints.health);
  },

  // Authentication methods
  auth: {
    async register(userData) {
      const endpoints = getEndpoints();
      return await apiClient.post(endpoints.auth.register, userData);
    },

    async login(credentials) {
      const endpoints = getEndpoints();
      const response = await apiClient.post(endpoints.auth.login, credentials);
      
      // Handle different response formats
      if (getBackendType() === 'python') {
        return {
          access_token: response.access_token,
          token_type: response.token_type,
          user: response.user || null,
        };
      }
      return response;
    },

    async logout() {
      const endpoints = getEndpoints();
      if (endpoints.auth.logout) {
        return await apiClient.post(endpoints.auth.logout);
      }
      return { success: true };
    },

    async refreshToken() {
      const endpoints = getEndpoints();
      if (endpoints.auth.refresh) {
        return await apiClient.post(endpoints.auth.refresh);
      }
      throw new Error('Token refresh not supported by this backend');
    },

    async getProfile() {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.auth.me || endpoints.users?.profile);
    },

    async updateProfile(profileData) {
      const endpoints = getEndpoints();
      const endpoint = endpoints.auth.updateProfile || endpoints.users?.updateProfile;
      return await apiClient.put(endpoint, profileData);
    },

    async changePassword(passwordData) {
      const endpoints = getEndpoints();
      if (endpoints.auth.changePassword) {
        return await apiClient.post(endpoints.auth.changePassword, passwordData);
      }
      throw new Error('Password change not supported by this backend');
    },
  },

  // User methods
  users: {
    async getProfile() {
      const endpoints = getEndpoints();
      if (endpoints.users?.profile) {
        return await apiClient.get(endpoints.users.profile);
      }
      return ApiService.auth.getProfile();
    },

    async updateProfile(profileData) {
      const endpoints = getEndpoints();
      if (endpoints.users?.updateProfile) {
        return await apiClient.put(endpoints.users.updateProfile, profileData);
      }
      return ApiService.auth.updateProfile(profileData);
    },

    async getPreferences() {
      const endpoints = getEndpoints();
      if (endpoints.users?.preferences) {
        return await apiClient.get(endpoints.users.preferences);
      }
      throw new Error('User preferences not supported by this backend');
    },

    async updatePreferences(preferences) {
      const endpoints = getEndpoints();
      if (endpoints.users?.updatePreferences) {
        return await apiClient.put(endpoints.users.updatePreferences, preferences);
      }
      throw new Error('User preferences not supported by this backend');
    },
  },

  // Outfit methods
  outfits: {
    async getAll(params = {}) {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.outfits.list, { params });
    },

    async getById(id) {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.outfits.get(id));
    },

    async create(outfitData) {
      const endpoints = getEndpoints();
      
      if (outfitData.image) {
        // Handle file upload
        const formData = createFormData(outfitData, 'image');
        
        return await apiClient.post(endpoints.outfits.create, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        });
      }
      
      return await apiClient.post(endpoints.outfits.create, outfitData);
    },

    async analyze(imageData, analysisParams = {}) {
      const endpoints = getEndpoints();
      
      if (!endpoints.outfits.analyze) {
        throw new Error('Outfit analysis not supported by this backend');
      }

      const formData = createFormData({
        image: imageData.image,
        analysis_request: analysisParams,
      }, 'image');

      return await apiClient.post(endpoints.outfits.analyze, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
    },

    async uploadImage(imageData) {
      const endpoints = getEndpoints();
      
      if (!endpoints.outfits.uploadImage) {
        throw new Error('Image upload not supported by this backend');
      }

      const formData = createFormData({ image: imageData }, 'image');

      return await apiClient.post(endpoints.outfits.uploadImage, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
    },

    async update(id, outfitData) {
      const endpoints = getEndpoints();
      return await apiClient.put(endpoints.outfits.update(id), outfitData);
    },

    async delete(id) {
      const endpoints = getEndpoints();
      return await apiClient.delete(endpoints.outfits.delete(id));
    },

    async toggleFavorite(id) {
      const endpoints = getEndpoints();
      
      if (endpoints.outfits.favorite) {
        return await apiClient.post(endpoints.outfits.favorite(id));
      }
      
      // Fallback for Laravel backend
      return await apiClient.put(`/outfits/${id}/save`);
    },

    async getWardrobeItems(id) {
      const endpoints = getEndpoints();
      
      if (endpoints.outfits.wardrobeItems) {
        return await apiClient.get(endpoints.outfits.wardrobeItems(id));
      }
      
      throw new Error('Wardrobe items retrieval not supported by this backend');
    },
  },

  // Wardrobe methods (Python backend only)
  wardrobe: {
    async getAll(params = {}) {
      const endpoints = getEndpoints();
      
      if (!endpoints.wardrobe?.list) {
        throw new Error('Wardrobe management not supported by this backend');
      }
      
      return await apiClient.get(endpoints.wardrobe.list, { params });
    },

    async getById(id) {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.wardrobe.get(id));
    },

    async update(id, itemData) {
      const endpoints = getEndpoints();
      return await apiClient.put(endpoints.wardrobe.update(id), itemData);
    },

    async delete(id) {
      const endpoints = getEndpoints();
      return await apiClient.delete(endpoints.wardrobe.delete(id));
    },

    async search(query, params = {}) {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.wardrobe.search, { 
        params: { q: query, ...params } 
      });
    },

    async getCategories() {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.wardrobe.categories);
    },

    async getColorPalette() {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.wardrobe.colorPalette);
    },

    async getStats() {
      const endpoints = getEndpoints();
      return await apiClient.get(endpoints.wardrobe.stats);
    },

    async filter(filterData, params = {}) {
      const endpoints = getEndpoints();
      return await apiClient.post(endpoints.wardrobe.filter, filterData, { params });
    },
  },

  // Legacy insights methods (Laravel backend)
  insights: {
    async getAll() {
      const endpoints = getEndpoints();
      
      if (endpoints.insights?.list) {
        return await apiClient.get(endpoints.insights.list);
      }
      
      throw new Error('Insights not supported by this backend (use wardrobe methods instead)');
    },

    async getById(id) {
      const endpoints = getEndpoints();
      
      if (endpoints.insights?.get) {
        return await apiClient.get(endpoints.insights.get(id));
      }
      
      throw new Error('Insights not supported by this backend');
    },

    async generateForOutfit(outfitId) {
      const endpoints = getEndpoints();
      
      if (endpoints.insights?.generate) {
        return await apiClient.post(endpoints.insights.generate(outfitId));
      }
      
      // For Python backend, this is handled through outfit analysis
      throw new Error('Use outfit analysis instead for this backend');
    },
  },

  // System methods (Python backend only)
  system: {
    async getHealth() {
      const endpoints = getEndpoints();
      
      if (endpoints.system?.health) {
        return await apiClient.get(endpoints.system.health);
      }
      
      return ApiService.ping();
    },

    async getCacheHealth() {
      const endpoints = getEndpoints();
      
      if (endpoints.system?.cacheHealth) {
        return await apiClient.get(endpoints.system.cacheHealth);
      }
      
      throw new Error('Cache health check not supported by this backend');
    },

    async getCacheStats() {
      const endpoints = getEndpoints();
      
      if (endpoints.system?.cacheStats) {
        return await apiClient.get(endpoints.system.cacheStats);
      }
      
      throw new Error('Cache stats not supported by this backend');
    },
  },
};

export default ApiService;