/*
 * Widget API client (plan 4.2). The frame only calls its own origin: nginx
 * (prod) or the Vite proxy (dev) forwards /api/v1/b2b/ to the API.
 *
 * Request bodies follow app/schemas/b2b.py exactly; the request models forbid
 * extra fields, so only the documented keys are ever sent.
 *
 * With VITE_MOCK_API=1 every call is answered by src/lib/mock/server.js, which
 * is a separate lazy chunk and is dropped from normal builds.
 */

const BASE = '/api/v1/b2b';
const TIMEOUT_MS = 30000;
const TRYON_TIMEOUT_MS = 180000;
const MOCK = import.meta.env.VITE_MOCK_API === '1';

export class ApiError extends Error {
  constructor(status, code, message, retryAfter = null, body = null) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.body = body;
  }
}

async function transport(path, init) {
  if (MOCK) {
    const { mockFetch } = await import('./mock/server.js');
    return mockFetch(BASE + path, init);
  }
  return fetch(BASE + path, init);
}

const STATUS_CODES = {
  400: 'invalid_image',
  401: 'session_invalid',
  413: 'image_too_large',
  415: 'unsupported_media_type',
  422: 'validation_error',
  429: 'rate_limited',
  503: 'ai_unavailable',
};

async function toError(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error, e.g. from nginx */
  }
  const env = body && body.error && typeof body.error === 'object' ? body.error : null;
  const header = Number(res.headers.get('Retry-After'));
  const retryAfter =
    env && Number.isInteger(env.retry_after) ? env.retry_after : Number.isFinite(header) && header > 0 ? header : null;
  const code = (env && env.code) || STATUS_CODES[res.status] || 'internal_error';
  return new ApiError(res.status, code, env && env.message, retryAfter, body);
}

// signal: the caller's AbortSignal (e.g. "Cancel" while a try-on runs); an
// abort through it is the code "aborted", a timeout stays "offline".
async function request(path, { method = 'GET', headers = {}, body, keepalive = false, timeout = TIMEOUT_MS, signal } = {}) {
  if (signal && signal.aborted) throw new ApiError(0, 'aborted');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  if (signal) signal.addEventListener('abort', onAbort);
  let res;
  try {
    res = await transport(path, { method, headers, body, keepalive, signal: ctrl.signal, credentials: 'omit' });
  } catch {
    throw new ApiError(0, signal && signal.aborted ? 'aborted' : 'offline');
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return null;
  return res.json();
}

const json = (value) => JSON.stringify(value);

/** Drops undefined/null/empty-string keys so optional fields are simply absent. */
function compact(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== '') out[k] = v;
  return out;
}

/**
 * createClient({key, hostOrigin, language, sku})
 * Holds the session token and re-creates the session once on session_invalid.
 */
export function createClient({ key, hostOrigin, language, sku }) {
  let token = null;
  // One in-flight session request shared by every caller, so calls made at the
  // same moment without a token (or after the same 401) start one session, not
  // one each. Cleared on settle; after a failure the next call tries again.
  let pending = null;

  function startSession() {
    if (!pending) {
      pending = request('/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Brand-Key': key },
        body: json(compact({ host_origin: hostOrigin, language, sku })),
      })
        .then((res) => {
          token = res.session_token;
          return res; // {session_token, expires_in, session_id, config}
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  }

  async function authed(path, init = {}, retried = false) {
    if (pending || !token) await startSession();
    const used = token;
    try {
      return await request(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${used}` } });
    } catch (err) {
      if (!retried && err.status === 401 && err.code === 'session_invalid') {
        // Only the first caller rejected with this token drops it; the rest
        // join that refresh, or reuse the token it already produced.
        if (token === used) token = null;
        return authed(path, init, true);
      }
      throw err;
    }
  }

  return {
    startSession,

    getConfig() {
      return authed('/config');
    },

    /**
     * RecognizeResponse: {recognition_token, expires_in, multi_item, items[]}
     * excludeToken: the previous scan's recognition_token, to ask for items
     * other than the ones it returned ("Find other items").
     */
    recognize(blob, lang, excludeToken) {
      // A fresh FormData per attempt: a body stream cannot be sent twice.
      return authed('/recognize', {
        method: 'POST',
        get body() {
          const form = new FormData();
          form.append('image', blob, 'photo.jpg');
          if (lang) form.append('language', lang);
          if (excludeToken) form.append('exclude_token', excludeToken);
          return form;
        },
      });
    },

    /** MatchRequest -> MatchResponse */
    match({ recognitionToken, itemId, requestText, lang }) {
      return authed('/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json(
          compact({
            recognition_token: recognitionToken,
            item_id: itemId,
            request_text: requestText ? requestText.slice(0, 300) : undefined,
            language: lang,
          })
        ),
      });
    },

    /**
     * StyleRequest -> StyleResponse {look_id, advice, pairings[{item_id, note}],
     * products[0..3]} (Phase 4: the shop's product styled with the shopper's
     * own items). itemIds: some of the scan's items; omitted = all of them.
     */
    style({ recognitionToken, anchorSku, itemIds, requestText, lang }) {
      return authed('/style', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json(
          compact({
            recognition_token: recognitionToken,
            anchor_sku: anchorSku,
            item_ids: itemIds && itemIds.length ? itemIds : undefined,
            request_text: requestText ? requestText.slice(0, 300) : undefined,
            language: lang,
          })
        ),
      });
    },

    /**
     * ProductSummary {sku, name, url, image_url, price, currency, tryon_available}
     * for direct try-on from a product page; 404 sku_not_found.
     */
    product(sku) {
      return authed(`/product?sku=${encodeURIComponent(sku)}`);
    },

    /**
     * Wardrobe Insights opt-in: InsightsConsentRequest -> {consented_at};
     * 403 feature_disabled, 409 consent_version_mismatch.
     */
    insightsConsent(consentVersion) {
      return authed('/insights-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json({ consent_version: consentVersion }),
      });
    },

    /** Withdraws the Wardrobe Insights opt-in; 204, always allowed. */
    withdrawInsightsConsent() {
      return authed('/insights-consent', { method: 'DELETE' });
    },

    /** TryonConsentRequest -> {consented_at}; 409 consent_version_mismatch. */
    tryonConsent(consentVersion) {
      return authed('/tryon-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json({ consent_version: consentVersion }),
      });
    },

    /**
     * Multipart person_image + sku -> {image: "data:image/jpeg;base64,...", sku}.
     * Try-on can take up to ~2 minutes; nginx allows 180 s on this route.
     */
    tryon(blob, sku, signal) {
      return authed('/tryon', {
        method: 'POST',
        timeout: TRYON_TIMEOUT_MS,
        signal,
        get body() {
          const form = new FormData();
          form.append('person_image', blob, 'person.jpg');
          form.append('sku', sku);
          return form;
        },
      });
    },

    /** EventCreateRequest; fire-and-forget, never throws. */
    event(type, { lookId, sku, value } = {}) {
      return authed('/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json(compact({ type, look_id: lookId, sku, value })),
        keepalive: true,
      }).catch(() => null);
    },
  };
}
