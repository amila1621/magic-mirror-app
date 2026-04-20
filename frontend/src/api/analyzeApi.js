import apiClient from './apiClient';

const analyzeApi = {
  /**
   * Generate an AI social media caption from outfit analysis data.
   * @param {Object} payload - CaptionRequest fields
   * @returns {Promise<{caption: string, model_used: string, processing_time_ms: number}>}
   */
  generateCaption: async (payload) => {
    const response = await apiClient.post('/analyze/caption', payload);
    return response.data;
  },
};

export default analyzeApi;
