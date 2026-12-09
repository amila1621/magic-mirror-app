// Platform admin API client (docs/B2B Implementation Plan.md section 12): a
// separate client instance with its own refresh-token key, so an admin
// session and a brand session never mix.

import { createClient } from './client.js';

const PORTAL_BASE = import.meta.env.VITE_API_BASE || '/api/v1/b2b/portal';
const BASE = import.meta.env.VITE_PLATFORM_API_BASE || PORTAL_BASE.replace(/\/portal\/?$/, '/platform');
const client = createClient(BASE, 'mm_platform_refresh');

export const {
  request: platformRequest,
  setSession: setPlatformSession,
  clearSession: clearPlatformSession,
  hasStoredSession: hasPlatformSession,
  onSessionEnd: onPlatformSessionEnd,
  __test: __platformTest,
} = client;

const r = client.request;
const code = (c) => ({ 'X-Platform-Code': c });

export const platformApi = {
  login: (email, password, otp) =>
    r('/auth/login', { method: 'POST', body: { email, password, code: otp }, auth: false }),
  logout: () => r('/auth/logout', { method: 'POST' }),
  setupStart: (token) => r('/auth/setup/start', { method: 'POST', body: { token }, auth: false }),
  setupComplete: (token, password, otp) =>
    r('/auth/setup/complete', { method: 'POST', body: { token, password, code: otp }, auth: false }),
  me: () => r('/me'),

  brands: () => r('/brands'),
  createBrand: (body) => r('/brands', { method: 'POST', body }),
  brand: (slug) => r(`/brands/${encodeURIComponent(slug)}`),
  updateBrand: (slug, changes) => r(`/brands/${encodeURIComponent(slug)}`, { method: 'PATCH', body: changes }),
  deleteBrand: (slug, otp) =>
    r(`/brands/${encodeURIComponent(slug)}?confirm=${encodeURIComponent(slug)}`, { method: 'DELETE', headers: code(otp) }),

  users: (slug) => r(`/brands/${encodeURIComponent(slug)}/users`),
  inviteUser: (slug, email, role, name) =>
    r(`/brands/${encodeURIComponent(slug)}/users`, {
      method: 'POST',
      body: name ? { email, role, name } : { email, role },
    }),
  resendInvite: (slug, id) => r(`/brands/${encodeURIComponent(slug)}/users/${id}/resend-invite`, { method: 'POST' }),
  updateUser: (slug, id, changes) =>
    r(`/brands/${encodeURIComponent(slug)}/users/${id}`, { method: 'PATCH', body: changes }),
  removeUser: (slug, id) => r(`/brands/${encodeURIComponent(slug)}/users/${id}`, { method: 'DELETE' }),

  admins: () => r('/admins'),
  inviteAdmin: (email, name, otp) =>
    r('/admins', { method: 'POST', body: name ? { email, name } : { email }, headers: code(otp) }),
  updateAdmin: (id, status, otp) => r(`/admins/${id}`, { method: 'PATCH', body: { status }, headers: code(otp) }),
  resetAdmin: (id, otp) => r(`/admins/${id}/reset`, { method: 'POST', headers: code(otp) }),
};
