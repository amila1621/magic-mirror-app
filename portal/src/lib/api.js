// Brand portal API client (docs/B2B Implementation Plan.md section 11.4).
//
// Tokens: the access token (15 min) lives only in memory. The refresh token
// lives in sessionStorage: it survives a page reload but is gone when the tab
// closes, and it is never in localStorage or a cookie. A 401 refreshes once
// (concurrent 401s share one refresh) and retries; if the refresh fails the
// session ends and listeners are told, so the app returns to the sign-in page.
//
// Errors: the API answers {error: {code, message, retry_after}}. Anything else
// (nginx 413/502, a network failure, a CORS-blocked response) becomes an
// ApiError with a generic message, never a crash.

const BASE = (import.meta.env.VITE_API_BASE || '/api/v1/b2b/portal').replace(/\/$/, '');
const REFRESH_KEY = 'mm_portal_refresh';

export class ApiError extends Error {
  constructor(status, code, message, retryAfter = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

let accessToken = null;
let refreshing = null;
const endListeners = new Set();

function readRefresh() {
  try {
    return window.sessionStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

function writeRefresh(token) {
  try {
    if (token) window.sessionStorage.setItem(REFRESH_KEY, token);
    else window.sessionStorage.removeItem(REFRESH_KEY);
  } catch {
    // Storage blocked (private mode): the session then lasts until reload.
  }
}

export function setSession(tokens) {
  accessToken = tokens.access_token;
  writeRefresh(tokens.refresh_token);
}

export function clearSession() {
  const hadSession = accessToken !== null || readRefresh() !== null;
  accessToken = null;
  writeRefresh(null);
  if (hadSession) endListeners.forEach((fn) => fn());
}

export function hasStoredSession() {
  return accessToken !== null || readRefresh() !== null;
}

/** Called when the session ends on its own (refresh refused). */
export function onSessionEnd(fn) {
  endListeners.add(fn);
  return () => endListeners.delete(fn);
}

const GENERIC = {
  0: 'Could not reach the server. Check your connection and try again.',
  413: 'That file is too large.',
  429: 'Too many requests. Please wait a moment and try again.',
  502: 'The service is restarting. Please try again in a minute.',
  503: 'The brand portal is not available right now.',
  504: 'The server took too long to answer. Please try again.',
};

async function toError(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    // not JSON (nginx error page)
  }
  const header = Number(res.headers.get('retry-after')) || null;
  const err = body && body.error;
  if (err && typeof err.code === 'string') {
    return new ApiError(res.status, err.code, err.message || 'Request failed', err.retry_after ?? header);
  }
  const message = GENERIC[res.status] || `Request failed (${res.status}).`;
  return new ApiError(res.status, `http_${res.status}`, message, header);
}

async function send(path, init) {
  try {
    return await fetch(`${BASE}${path}`, init);
  } catch {
    throw new ApiError(0, 'network', GENERIC[0]);
  }
}

export function refreshSession() {
  if (!refreshing) {
    refreshing = (async () => {
      const token = readRefresh();
      if (!token) {
        throw new ApiError(401, 'portal_auth_invalid', 'Please sign in again.');
      }
      const res = await send('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refresh_token: token }),
      });
      if (!res.ok) {
        const err = await toError(res);
        if (res.status === 401 || res.status === 403) clearSession();
        throw err;
      }
      const tokens = await res.json();
      setSession(tokens);
      return tokens;
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

/**
 * request('/me') -> parsed JSON (null for 204).
 * options: method, body (JSON), form (FormData), auth (default true),
 *          blob (return {blob, filename}).
 */
export async function request(path, { method = 'GET', body, form, auth = true, blob = false } = {}) {
  const build = () => {
    const headers = { Accept: blob ? 'text/csv' : 'application/json' };
    let payload;
    if (form) {
      payload = form; // the browser sets multipart Content-Type with its boundary
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    return { method, headers, body: payload };
  };

  if (auth && !accessToken && readRefresh()) {
    await refreshSession();
  }
  let res = await send(path, build());
  if (auth && res.status === 401) {
    // refreshSession ends the session itself when the refresh is refused
    // (401/403). Any other failure (a 502 during a deploy, a 429) keeps it, so
    // a brief outage never signs anyone out.
    await refreshSession();
    res = await send(path, build());
    if (res.status === 401) {
      clearSession();
    }
  }
  if (!res.ok) throw await toError(res);
  if (blob) return { blob: await res.blob() };
  if (res.status === 204 || res.status === 202) return null;
  return res.json();
}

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

  usage: (period) => request(`/usage${period ? `?period=${period}` : ''}`),
  analytics: (from, to) => request(`/analytics/summary?from=${from}&to=${to}`),
  exportCsv: (period) =>
    request(`/analytics/export.csv?period=${period}`, { blob: true }),

  users: () => request('/users'),
  inviteUser: (email, role, name) =>
    request('/users', { method: 'POST', body: name ? { email, role, name } : { email, role } }),
  updateUser: (id, changes) => request(`/users/${id}`, { method: 'PATCH', body: changes }),
  removeUser: (id) => request(`/users/${id}`, { method: 'DELETE' }),
  resendInvite: (id) => request(`/users/${id}/resend-invite`, { method: 'POST' }),
};

// Exposed for tests only.
export const __test = {
  reset() {
    accessToken = null;
    refreshing = null;
    endListeners.clear();
    writeRefresh(null);
  },
  get accessToken() {
    return accessToken;
  },
};
