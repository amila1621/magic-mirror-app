// Brand portal API client (docs/B2B Implementation Plan.md section 11.4).
// Session handling and errors live in client.js; this file holds the portal's
// own client instance and its endpoints.

import { ApiError, createClient } from './client.js';

export { ApiError };

const BASE = import.meta.env.VITE_API_BASE || '/api/v1/b2b/portal';
const portal = createClient(BASE, 'mm_portal_refresh');

export const {
  request,
  setSession,
  clearSession,
  hasStoredSession,
  onSessionEnd,
  refreshSession,
  __test,
} = portal;

// --- Endpoints ---------------------------------------------------------------

export const api = {
  login: (email, password) =>
    request('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  forgotPassword: (email) =>
    request('/auth/forgot-password', { method: 'POST', body: { email }, auth: false }),
  resetPassword: (token, password) =>
    request('/auth/reset-password', { method: 'POST', body: { token, password }, auth: false }),
  acceptInvite: (token, password, name) =>
    request('/auth/accept-invite', {
      method: 'POST',
      body: name ? { token, password, name } : { token, password },
      auth: false,
    }),

  me: () => request('/me'),
  changePassword: (current_password, new_password) =>
    request('/me/password', { method: 'POST', body: { current_password, new_password } }),

  brand: () => request('/brand'),
  updateBrand: (changes) => request('/brand', { method: 'PATCH', body: changes }),

  keys: () => request('/keys'),
  createKey: (kind, label) =>
    request('/keys', { method: 'POST', body: label ? { kind, label } : { kind } }),
  revokeKey: (prefix) => request(`/keys/${encodeURIComponent(prefix)}`, { method: 'DELETE' }),

  products: (tagStatus) =>
    request(`/products?limit=500${tagStatus ? `&tag_status=${encodeURIComponent(tagStatus)}` : ''}`),
  updateProduct: (sku, changes) =>
    request(`/products/${encodeURIComponent(sku)}`, { method: 'PATCH', body: changes }),
  importCatalog: (file, withTags) => {
    const form = new FormData();
    form.append('file', file);
    form.append('with_tags', withTags ? 'true' : 'false');
    return request('/catalog/import', { method: 'POST', form });
  },
  startSync: () => request('/catalog/sync', { method: 'POST', body: {} }),

  sizeCharts: () => request('/size-charts'),
  sizeChartTemplate: () => request('/size-charts/template.csv', { blob: true }),
  uploadSizeChart: (file, fields) => {
    const form = new FormData();
    form.append('file', file);
    form.append('name', fields.name);
    form.append('category', fields.category);
    if (fields.audience) form.append('audience', fields.audience);
    if (fields.size_system) form.append('size_system', fields.size_system);
    form.append('replace', fields.replace ? 'true' : 'false');
    return request('/size-charts', { method: 'POST', form });
  },
  updateSizeChart: (id, chart) => request(`/size-charts/${id}`, { method: 'PUT', body: chart }),
  approveSizeChart: (id) => request(`/size-charts/${id}/approve`, { method: 'POST' }),
  defaultSizeChart: (id) => request(`/size-charts/${id}/default`, { method: 'POST' }),
  deleteSizeChart: (id) => request(`/size-charts/${id}`, { method: 'DELETE' }),
  fitNotes: () => request('/fit-notes'),
  setFitNote: (sku, fit) => request(`/products/${encodeURIComponent(sku)}/fit`, { method: 'PUT', body: fit }),
  deleteFitNote: (sku) => request(`/products/${encodeURIComponent(sku)}/fit`, { method: 'DELETE' }),
  sync: (id) => request(`/catalog/sync/${encodeURIComponent(id)}`),

  usage: (period) => request(`/usage${period ? `?period=${period}` : ''}`),
  analytics: (from, to) => request(`/analytics/summary?from=${from}&to=${to}`),
  wardrobe: (period) => request(`/analytics/wardrobe?period=${period}`),
  exportCsv: (period) =>
    request(`/analytics/export.csv?period=${period}`, { blob: true }),

  users: () => request('/users'),
  inviteUser: (email, role, name) =>
    request('/users', { method: 'POST', body: name ? { email, role, name } : { email, role } }),
  updateUser: (id, changes) => request(`/users/${id}`, { method: 'PATCH', body: changes }),
  removeUser: (id) => request(`/users/${id}`, { method: 'DELETE' }),
  resendInvite: (id) => request(`/users/${id}/resend-invite`, { method: 'POST' }),
};
