import axios from 'axios';

// Unsplash API credentials
const UNSPLASH_ACCESS_KEY = 'REMOVED_SECRET';
const UNSPLASH_API_URL = 'https://api.unsplash.com';

/**
 * Fetch style inspiration images from Unsplash
 * @param {Object} options - Query options
 * @param {string} options.query - Search query for style inspiration
 * @param {number} options.page - Page number
 * @param {number} options.perPage - Items per page
 * @returns {Promise<Object>} Unsplash API response
 */
export const fetchStyleInspiration = async ({ query = 'fashion style', page = 1, perPage = 4 }) => {
  try {
    const response = await axios.get(`${UNSPLASH_API_URL}/search/photos`, {
      params: {
        query: query,
        page: page,
        per_page: perPage,
        orientation: 'portrait',
        content_filter: 'high'
      },
      headers: {
        'Authorization': `Client-ID ${UNSPLASH_ACCESS_KEY}`
      }
    });
    
    return response.data;
  } catch (error) {
    console.error('Unsplash API Error:', error);
    throw error;
  }
};

/**
 * Fetch popular fashion photos from Unsplash
 * @param {number} count - Number of photos to fetch
 * @returns {Promise<Object>} Unsplash API response
 */
export const fetchFashionCollection = async (count = 10) => {
  try {
    // This uses a curated fashion collection from Unsplash
    // You can replace this with a specific collection ID for fashion/style
    const response = await axios.get(`${UNSPLASH_API_URL}/photos/random`, {
      params: {
        query: 'fashion style outfit',
        count: count,
        orientation: 'portrait',
      },
      headers: {
        'Authorization': `Client-ID ${UNSPLASH_ACCESS_KEY}`
      }
    });
    
    return response.data;
  } catch (error) {
    console.error('Unsplash API Error:', error);
    throw error;
  }
};