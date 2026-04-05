import apiClient from '../api/apiClient';

/**
 * Fetch style inspiration images via the backend Unsplash proxy.
 * The Unsplash API key lives server-side; this call goes to our own API
 * with a JWT so the key is never exposed in the mobile bundle.
 *
 * @param {Object} options - Query options
 * @param {string} options.query - Search query for style inspiration
 * @param {number} options.page - Page number
 * @param {number} options.perPage - Items per page
 * @returns {Promise<Object>} Unsplash API response ({ results, total, total_pages })
 */
export const fetchStyleInspiration = async ({ query = 'fashion style', page = 1, perPage = 4 }) => {
  const response = await apiClient.get('/proxy/unsplash/search', {
    params: {
      query,
      page,
      per_page: perPage,
      orientation: 'portrait',
      content_filter: 'high',
    },
  });
  return response.data;
};

/**
 * Fetch popular fashion photos via the backend Unsplash proxy.
 *
 * @param {number} count - Number of random photos to fetch
 * @returns {Promise<Array>} Array of Unsplash photo objects
 */
export const fetchFashionCollection = async (count = 10) => {
  const response = await apiClient.get('/proxy/unsplash/random', {
    params: {
      query: 'fashion style outfit',
      count,
      orientation: 'portrait',
    },
  });
  return response.data;
};
