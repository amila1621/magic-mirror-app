import apiClient from './apiClient';

const subscriptionApi = {
  getStatus: async () => {
    const response = await apiClient.get('/subscriptions/status');
    return response.data;
  },

  cancel: async () => {
    const response = await apiClient.post('/subscriptions/cancel');
    return response.data;
  },

  getConfig: async () => {
    const response = await apiClient.get('/subscriptions/config');
    return response.data;
  },

  createPaymentIntent: async (plan) => {
    const response = await apiClient.post('/subscriptions/create-payment-intent', { plan });
    return response.data;
  },

  getPortalUrl: async () => {
    const response = await apiClient.get('/subscriptions/portal');
    return response.data;
  },
};

export default subscriptionApi;
