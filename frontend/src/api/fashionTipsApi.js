import apiClient from './apiClient';

const fashionTipsApi = {
  getRandomTips: async (category = 'loading', count = 6, options = {}) => {
    try {
      const response = await apiClient.get('/fashion-tips/random', {
        params: { category, count },
        ...options,
      });
      return response.data?.tips?.map(t => t.tip_text) || [];
    } catch {
      return [];
    }
  },
};

export default fashionTipsApi;
