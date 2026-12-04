// A session-holding API client. The brand portal and the platform admin area
// each get their own instance (own base URL, own refresh-token key), so the
// two kinds of sign-in never share tokens or refresh state.
//
// Tokens: the access token lives only in memory. The refresh token lives in
// sessionStorage: it survives a page reload but is gone when the tab closes,
// and it is never in localStorage or a cookie. A 401 refreshes once (concurrent
// 401s share one refresh) and retries. Only a refused refresh (401/403) ends
// the session; a 502 or 429 during refresh keeps it.
//
// Errors: the API answers {error: {code, message, retry_after}}. Anything else
// (nginx 413/502, a network failure, a CORS-blocked response) becomes an
// ApiError with a generic message, never a crash.

export class ApiError extends Error {
  constructor(status, code, message, retryAfter = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const GENERIC = {
  0: 'Could not reach the server. Check your connection and try again.',
  413: 'That file is too large.',
  429: 'Too many requests. Please wait a moment and try again.',
  502: 'The service is restarting. Please try again in a minute.',
  503: 'This service is not available right now.',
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
  return new ApiError(res.status, `http_${res.status}`, GENERIC[res.status] || `Request failed (${res.status}).`, header);
}

export function createClient(baseUrl, storageKey) {
  const BASE = baseUrl.replace(/\/$/, '');
  let accessToken = null;
  let refreshing = null;
  const endListeners = new Set();

  function readRefresh() {
    try {
      return window.sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }

  function writeRefresh(token) {
    try {
      if (token) window.sessionStorage.setItem(storageKey, token);
      else window.sessionStorage.removeItem(storageKey);
    } catch {
      // Storage blocked (private mode): the session then lasts until reload.
    }
  }

  function setSession(tokens) {
    accessToken = tokens.access_token;
    writeRefresh(tokens.refresh_token);
  }

  function clearSession() {
    const hadSession = accessToken !== null || readRefresh() !== null;
    accessToken = null;
    writeRefresh(null);
    if (hadSession) endListeners.forEach((fn) => fn());
  }

  function hasStoredSession() {
    return accessToken !== null || readRefresh() !== null;
  }

  function onSessionEnd(fn) {
    endListeners.add(fn);
    return () => endListeners.delete(fn);
  }

  async function send(path, init) {
    try {
      return await fetch(`${BASE}${path}`, init);
    } catch {
      throw new ApiError(0, 'network', GENERIC[0]);
    }
  }

  function refreshSession() {
    if (!refreshing) {
      refreshing = (async () => {
        const token = readRefresh();
        if (!token) throw new ApiError(401, 'portal_auth_invalid', 'Please sign in again.');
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
   * request('/me') -> parsed JSON (null for 204, and for a 202 with no body).
   * options: method, body (JSON), form (FormData), headers, auth (default
   * true), blob (return {blob}).
   */
  async function request(path, { method = 'GET', body, form, headers: extra, auth = true, blob = false } = {}) {
    const build = () => {
      const headers = { Accept: blob ? 'text/csv' : 'application/json', ...(extra || {}) };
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

    if (auth && !accessToken && readRefresh()) await refreshSession();
    let res = await send(path, build());
    if (auth && res.status === 401) {
      await refreshSession();
      res = await send(path, build());
      if (res.status === 401) clearSession();
    }
    if (!res.ok) throw await toError(res);
    if (blob) return { blob: await res.blob() };
    if (res.status === 204) return null;
    if (res.status === 202) {
      // Some 202s carry a body (POST /catalog/sync returns {sync_id}).
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    }
    return res.json();
  }

  return {
    request,
    setSession,
    clearSession,
    hasStoredSession,
    onSessionEnd,
    refreshSession,
    __test: {
      reset() {
        accessToken = null;
        refreshing = null;
        endListeners.clear();
        writeRefresh(null);
      },
      get accessToken() {
        return accessToken;
      },
    },
  };
}
