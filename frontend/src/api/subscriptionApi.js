import apiClient from './apiClient';

const subscriptionApi = {
  getConfig: async () => {
    const response = await apiClient.get('/subscriptions/config');
    return response.data;
  },

  getStatus: async () => {
    const response = await apiClient.get('/subscriptions/status');
    return response.data;
  },

  cancel: async () => {
    const response = await apiClient.post('/subscriptions/cancel');
    return response.data;
  },

};

export default subscriptionApi;
