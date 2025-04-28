/**
 * Frontend API Testing Helper
 * Provides utility functions for testing API integration between frontend and backend
 */

import ApiService, { API_CONFIG } from '../services/apiService';

/**
 * Register a new test user
 * @param {Object} userData - User registration data
 * @returns {Promise<Object>} Response data
 */
export const registerTestUser = async (userData = {}) => {
  const defaultUser = {
    name: 'Test User',
    email: `test-${Date.now()}@example.com`,
    password: 'Password123!'
  };

  try {
    return await ApiService.auth.register({ ...defaultUser, ...userData });
  } catch (error) {
    console.error('Error registering test user:', error);
    throw error;
  }
};

/**
 * Login a user
 * @param {Object} credentials - Login credentials
 * @returns {Promise<Object>} Response data including authentication token
 */
export const loginUser = async (credentials) => {
  try {
    return await ApiService.auth.login(credentials);
  } catch (error) {
    console.error('Error logging in:', error);
    throw error;
  }
};

/**
 * Get user profile
 * @param {string} token - Authentication token
 * @returns {Promise<Object>} User profile data
 */
export const getUserProfile = async (token) => {
  try {
    return await ApiService.auth.getProfile(token);
  } catch (error) {
    console.error('Error getting user profile:', error);
    throw error;
  }
};

/**
 * Upload a test outfit
 * @param {string} token - Authentication token
 * @param {Object} outfitData - Outfit data
 * @returns {Promise<Object>} Created outfit data
 */
export const createTestOutfit = async (token, outfitData = {}) => {
  // Create mock image blob if none provided
  const mockImage = outfitData.image || 
    new Blob(['test image content'], { type: 'image/jpeg' });
  
  const outfitWithImage = {
    ...outfitData,
    image: mockImage,
    title: outfitData.title || 'Test Outfit',
    description: outfitData.description || 'Test outfit description'
  };

  try {
    return await ApiService.outfits.create(token, outfitWithImage);
  } catch (error) {
    console.error('Error creating test outfit:', error);
    throw error;
  }
};

/**
 * Generate insights for an outfit
 * @param {string} token - Authentication token
 * @param {string} outfitId - ID of the outfit
 * @returns {Promise<Object>} Generated insights
 */
export const generateInsights = async (token, outfitId) => {
  try {
    return await ApiService.insights.generate(token, outfitId);
  } catch (error) {
    console.error('Error generating insights:', error);
    throw error;
  }
};

/**
 * Clean up test data (use in test teardown)
 * @param {string} token - Authentication token
 * @param {string} outfitId - ID of the outfit to delete
 * @returns {Promise<void>}
 */
export const cleanupTestData = async (token, outfitId) => {
  if (outfitId) {
    try {
      await ApiService.outfits.delete(token, outfitId);
    } catch (error) {
      console.error('Error cleaning up test data:', error);
    }
  }
};