/*
 * In-browser mock of the widget routes (plan 4.2), used when VITE_MOCK_API=1.
 * Responses are the JSON fixtures next to this file, which follow
 * app/schemas/b2b.py exactly, and requests are validated the way the frozen
 * request models do (extra fields are a 422).
 *
 * Scenario: add ?mock=<name> to the frame URL (or set window.__mmMockScenario).
 *   default             three items, tap-select, four products; "Find other items"
 *                       (exclude_token) returns two different items
 *   single              one item, auto-advances past Select
 *   empty               /match returns empty_reason "no_candidates"
 *   no_garment          /recognize 422 no_garment
 *   no_other            three items; a retry with exclude_token is 422 no_garment
 *   quota               /recognize 429 quota_exceeded
 *   rate_limited        /recognize 429 rate_limited (retry_after 30)
 *   expired             first /match 401 recognition_expired, later calls succeed
 *   ai_unavailable      /match 503 ai_unavailable
 *   session_expired     first authed call 401 session_invalid (client re-creates the session)
 *   invalid_key         /session 401 invalid_key
 *
 * Try-on (Phase 3). Brand config has features.tryon on; /tryon needs a
 * /tryon-consent with the current consent_version in this session, and answers
 * after window.__mmMockTryonDelay ms (default 2500) with a generated JPEG data URL.
 *   tryon_off             features.tryon is false (no "Try it on" buttons)
 *   tryon_mismatch        /config has a newer consent_version than the session's
 *                         config, so the first consent is a 409 consent_version_mismatch
 *   tryon_consent_required  the first /tryon after consent is 403 consent_required
 *   tryon_not_tryable     /tryon 409 not_tryable
 *   tryon_sku_not_found   /tryon 404 sku_not_found
 *   tryon_feature_disabled  /tryon 403 feature_disabled
 *   tryon_quota           /tryon 429 quota_exceeded
 *   tryon_capacity        /tryon 429 tryon_capacity
 *   tryon_daily           /tryon 429 rate_limited (retry_after until midnight)
 *   tryon_fetch_failed    /tryon 502 image_fetch_failed
 *   tryon_unavailable     /tryon 503 tryon_unavailable
 *   tryon_invalid_image   /tryon 400 invalid_image (FASHN could not use the photo: pose, moderation)
 *
 * Wardrobe Insights: features.wardrobe_insights is on (the capture screen shows
 * the opt-in); POST /insights-consent needs the current insights_consent_version
 * and is recorded on window.__mmMock.insights; DELETE withdraws it.
 *   insights_off          features.wardrobe_insights is false (no opt-in shown)
 *   insights_withdraw_fails  DELETE /insights-consent is 503 ai_unavailable
 *
 * Every request and event is recorded on window.__mmMock for tests, and every
 * recognition_token handed out on window.__mmMock.tokens.
 */
import session from './fixtures/session.json';
import brandConfig from './fixtures/brand-config.json';
import recognizeMulti from './fixtures/recognize-multi.json';
import recognizeSingle from './fixtures/recognize-single.json';
import recognizeRetry from './fixtures/recognize-retry.json';
import match from './fixtures/match.json';
import matchEmpty from './fixtures/match-empty.json';
import styleLook from './fixtures/style.json';
import errors from './fixtures/errors.json';
import tryonConsent from './fixtures/tryon-consent.json';

const CLIENT_EVENTS = ['widget_opened', 'match_clicked', 'add_to_cart', 'feedback'];
const MATCH_FIELDS = ['recognition_token', 'item_id', 'request_text', 'language'];
const RECOGNIZE_FIELDS = ['image', 'language', 'exclude_token'];
const STYLE_FIELDS = ['recognition_token', 'anchor_sku', 'item_ids', 'request_text', 'language'];
const SESSION_FIELDS = ['visitor_id', 'host_origin', 'language', 'sku'];
const TRYON_FIELDS = ['person_image', 'sku'];
// Demo catalog: demo-001..demo-029; clothing with model photos (.jpg), the
// rest SVG artwork (widget/public/demo-products).
const DEMO_SKU_MAX = 29;
const DEMO_PHOTO_SKUS = new Set([1, 2, 3, 4, 5, 6, 7, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
const TRYON_ERRORS = {
  tryon_not_tryable: 'not_tryable',
  tryon_sku_not_found: 'sku_not_found',
  tryon_feature_disabled: 'feature_disabled',
  tryon_quota: 'tryon_quota_exceeded',
  tryon_capacity: 'tryon_capacity',
  tryon_daily: 'tryon_daily_limit',
  tryon_fetch_failed: 'image_fetch_failed',
  tryon_unavailable: 'tryon_unavailable',
  tryon_invalid_image: 'tryon_invalid_image',
};
const LOOK_ID_RE = /^[0-9a-f]{32}$/;

const log = (window.__mmMock = window.__mmMock || { requests: [], events: [], tokens: [], tryons: 0 });
const state = {
  sessionToken: null,
  recognition: null,
  matchCalls: 0,
  sessionFailed: false,
  expiredSent: false,
  look: null, // last /match response, for /tryon sku checks
  product: null, // last GET /product response (direct try-on), for /tryon sku checks
  consentVersion: null, // consent given in this session
  consentRequiredSent: false,
};

function scenario() {
  return window.__mmMockScenario || new URLSearchParams(location.search).get('mock') || 'default';
}

const clone = (v) => JSON.parse(JSON.stringify(v));
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/** Resolves after ms, or rejects like fetch when the request is aborted. */
function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const id = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    if (signal) {
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort);
    }
  });
}

/** Brand config as the server has it now (tryon_mismatch: a newer consent text). */
function currentConfig(sc) {
  const cfg = clone(brandConfig);
  if (sc === 'tryon_off') cfg.features.tryon = false;
  if (sc === 'tryon_mismatch') cfg.consent_version = '2026-11';
  // Phase 4 is on in the mock unless a scenario switches it off.
  cfg.features.style_owned = sc !== 'style_off';
  cfg.features.wardrobe_insights = sc !== 'insights_off';
  return cfg;
}

/** A placeholder try-on result: a small JPEG drawn on a canvas, as a data URL. */
function placeholderJpeg(name) {
  const c = document.createElement('canvas');
  c.width = 360;
  c.height = 480;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 480);
  bg.addColorStop(0, '#eef1f5');
  bg.addColorStop(1, '#d9dee6');
  g.fillStyle = bg;
  g.fillRect(0, 0, 360, 480);
  g.fillStyle = '#9aa3af';
  g.beginPath();
  g.arc(180, 110, 46, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#b45309';
  g.beginPath();
  g.moveTo(110, 175);
  g.lineTo(250, 175);
  g.lineTo(285, 420);
  g.lineTo(75, 420);
  g.closePath();
  g.fill();
  g.fillStyle = '#1f2937';
  g.font = '600 18px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('Mock try-on', 180, 450);
  g.font = '14px system-ui, sans-serif';
  g.fillText(String(name).slice(0, 36), 180, 470);
  return c.toDataURL('image/jpeg', 0.8);
}

function respond(status, body) {
  if (status === 204) return new Response(null, { status });
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function fail(code) {
  const e = errors[code];
  const headers = { 'Content-Type': 'application/json' };
  if (e.body.error.retry_after) headers['Retry-After'] = String(e.body.error.retry_after);
  return new Response(JSON.stringify(e.body), { status: e.status, headers });
}

function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hasOnly(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.includes(k));
}

function authorised(headers) {
  const auth = headers.Authorization || headers.authorization || '';
  return state.sessionToken && auth === `Bearer ${state.sessionToken}`;
}

export async function mockFetch(url, init = {}) {
  const path = url.replace('/api/v1/b2b', '');
  const method = init.method || 'GET';
  const headers = init.headers || {};
  const sc = scenario();
  let body = init.body;
  if (typeof body === 'string') body = JSON.parse(body);
  const logged =
    body instanceof FormData
      ? Object.fromEntries(Array.from(body.entries(), ([k, v]) => [k, typeof v === 'string' ? v : '[blob]']))
      : body;
  log.requests.push({ method, path, body: logged });

  if (path === '/tryon') {
    const ms = Number.isFinite(window.__mmMockTryonDelay) ? window.__mmMockTryonDelay : 2500;
    await abortableDelay(ms, init.signal);
  } else {
    await delay(path === '/recognize' || path === '/match' || path === '/style' ? 700 : 120);
  }

  if (method === 'POST' && path === '/session') {
    if (sc === 'invalid_key' || !/^mm_pub_/.test(headers['X-Brand-Key'] || '')) return fail('invalid_key');
    if (!body || !hasOnly(body, SESSION_FIELDS) || !body.host_origin) return fail('validation_error');
    const res = clone(session);
    if (sc === 'tryon_off') res.config.features.tryon = false;
    res.config.features.style_owned = currentConfig(sc).features.style_owned;
    res.config.features.wardrobe_insights = currentConfig(sc).features.wardrobe_insights;
    log.insights = null; // the opt-in belongs to the session
    res.session_token = `mock.session.${randomHex(12)}`;
    state.sessionToken = res.session_token;
    state.consentVersion = null; // consent belongs to the session
    return respond(201, res);
  }

  if (!authorised(headers)) return fail('session_invalid');
  if (sc === 'session_expired' && !state.sessionFailed) {
    state.sessionFailed = true;
    state.sessionToken = null;
    return fail('session_invalid');
  }

  if (method === 'GET' && path === '/config') return respond(200, currentConfig(sc));

  if (method === 'POST' && path === '/recognize') {
    if (!(body instanceof FormData) || !(body.get('image') instanceof Blob)) return fail('invalid_image');
    if (!Array.from(body.keys()).every((k) => RECOGNIZE_FIELDS.includes(k))) return fail('validation_error');
    const exclude = body.get('exclude_token');
    // exclude_token must be the token of the scan being retried.
    if (exclude !== null && (!state.recognition || exclude !== state.recognition.recognition_token)) {
      return fail('recognition_invalid');
    }
    if (sc === 'no_garment' || (exclude && sc === 'no_other')) return fail('no_garment');
    if (sc === 'quota') return fail('quota_exceeded');
    if (sc === 'rate_limited') return fail('rate_limited');
    const res = clone(exclude ? recognizeRetry : sc === 'single' ? recognizeSingle : recognizeMulti);
    res.recognition_token = `mock.recognition.${randomHex(16)}`;
    state.recognition = res;
    state.matchCalls = 0;
    log.tokens.push(res.recognition_token);
    return respond(200, res);
  }

  if (method === 'POST' && path === '/match') {
    if (!body || !hasOnly(body, MATCH_FIELDS)) return fail('validation_error');
    if (typeof body.request_text === 'string' && body.request_text.length > 300) return fail('validation_error');
    if (!state.recognition || body.recognition_token !== state.recognition.recognition_token) {
      return fail('recognition_invalid');
    }
    state.matchCalls += 1;
    // Only the first /match of the page expires; matchCalls restarts per scan.
    if (sc === 'expired' && !state.expiredSent) {
      state.expiredSent = true;
      state.recognition = null;
      return fail('recognition_expired');
    }
    if (state.matchCalls > 5) return fail('match_limit');
    const item = state.recognition.items.find((i) => i.item_id === body.item_id);
    if (!item) return fail('item_not_found');
    if (sc === 'ai_unavailable') return fail('ai_unavailable');
    const res = clone(sc === 'empty' ? matchEmpty : match);
    res.look_id = randomHex(16);
    res.item = { item_id: item.item_id, label: item.label };
    for (const p of res.products) p.image_url = new URL(p.image_url, location.origin).href;
    state.look = res;
    return respond(200, res);
  }

  // POST /style (Phase 4): the shop's product styled with the shopper's own
  // items. The anchor is any demo SKU (as /product); pairings and extras keep
  // only what the request allows, like the real route.
  if (method === 'POST' && path === '/style') {
    if (!body || !hasOnly(body, STYLE_FIELDS)) return fail('validation_error');
    if (typeof body.request_text === 'string' && body.request_text.length > 300) return fail('validation_error');
    if (!currentConfig(sc).features.style_owned) return fail('feature_disabled');
    if (!state.recognition || body.recognition_token !== state.recognition.recognition_token) {
      return fail('recognition_invalid');
    }
    const m = /^demo-0(\d\d)$/i.exec(body.anchor_sku || '');
    if (!m || Number(m[1]) < 1 || Number(m[1]) > DEMO_SKU_MAX) return fail('sku_not_found');
    const known = state.recognition.items.map((i) => i.item_id);
    const ids = body.item_ids === undefined ? known : body.item_ids;
    if (!Array.isArray(ids) || !ids.length || !ids.every((id) => known.includes(id))) return fail('item_not_found');
    if (sc === 'ai_unavailable') return fail('ai_unavailable');
    const res = clone(styleLook);
    res.look_id = randomHex(16);
    res.pairings = res.pairings.filter((p) => ids.includes(p.item_id));
    res.products = res.products.filter((p) => p.sku.toLowerCase() !== body.anchor_sku.toLowerCase());
    for (const p of res.products) p.image_url = new URL(p.image_url, location.origin).href;
    state.look = res;
    log.styles = (log.styles || []).concat([{ ...body }]);
    return respond(200, res);
  }

  // GET /product?sku= (direct try-on from a product page). The demo catalog's
  // tops, bottoms and one-pieces are tryable; the rest (shoes, bags,
  // jewellery, swimwear) are not, as in the real demo-brand catalog.
  if (method === 'GET' && path.startsWith('/product?')) {
    const sku = new URLSearchParams(path.slice('/product?'.length)).get('sku');
    if (!sku) return fail('validation_error');
    const m = /^demo-0(\d\d)$/i.exec(sku);
    if (!m || Number(m[1]) < 1 || Number(m[1]) > DEMO_SKU_MAX) return fail('sku_not_found');
    const n = Number(m[1]);
    const product = {
      sku,
      name: `Demo item ${n}`,
      url: `https://shop.example.com/products/${sku.toLowerCase()}`,
      image_url: new URL(`/demo-products/${sku.toLowerCase()}.${DEMO_PHOTO_SKUS.has(n) ? 'jpg' : 'svg'}`, location.origin).href,
      price: '49.00',
      currency: 'EUR',
      tryon_available: currentConfig(sc).features.tryon && (n <= 8 || n >= 17),
    };
    state.product = product;
    return respond(200, product);
  }

  if (method === 'POST' && path === '/tryon-consent') {
    if (!body || !hasOnly(body, ['consent_version']) || typeof body.consent_version !== 'string') {
      return fail('validation_error');
    }
    if (body.consent_version !== currentConfig(sc).consent_version) return fail('consent_version_mismatch');
    state.consentVersion = body.consent_version;
    return respond(200, clone(tryonConsent));
  }

  if (method === 'POST' && path === '/insights-consent') {
    if (!body || !hasOnly(body, ['consent_version']) || typeof body.consent_version !== 'string') {
      return fail('validation_error');
    }
    const cfg = currentConfig(sc);
    if (!cfg.features.wardrobe_insights) return fail('feature_disabled');
    if (body.consent_version !== cfg.insights_consent_version) return fail('consent_version_mismatch');
    log.insights = body.consent_version;
    return respond(200, { consented_at: new Date().toISOString() });
  }

  if (method === 'DELETE' && path === '/insights-consent') {
    if (sc === 'insights_withdraw_fails') return fail('ai_unavailable');
    log.insights = null;
    return respond(204);
  }

  if (method === 'POST' && path === '/tryon') {
    if (!(body instanceof FormData) || !(body.get('person_image') instanceof Blob)) return fail('invalid_image');
    if (!Array.from(body.keys()).every((k) => TRYON_FIELDS.includes(k)) || !body.get('sku')) {
      return fail('validation_error');
    }
    const cfg = currentConfig(sc);
    if (!cfg.features.tryon || sc === 'tryon_feature_disabled') return fail('feature_disabled');
    if (state.consentVersion !== cfg.consent_version) return fail('consent_required');
    if (sc === 'tryon_consent_required' && !state.consentRequiredSent) {
      state.consentRequiredSent = true;
      state.consentVersion = null;
      return fail('consent_required');
    }
    if (TRYON_ERRORS[sc]) return fail(TRYON_ERRORS[sc]);
    const sku = body.get('sku');
    const product =
      (state.look && state.look.products.find((p) => p.sku === sku)) ||
      (state.product && state.product.sku === sku ? state.product : null);
    if (!product) return fail('sku_not_found');
    if (!product.tryon_available) return fail('not_tryable');
    log.tryons += 1;
    return respond(200, { image: placeholderJpeg(product.name), sku: product.sku });
  }

  if (method === 'POST' && path === '/events') {
    const ok =
      body &&
      hasOnly(body, ['type', 'look_id', 'sku', 'value']) &&
      CLIENT_EVENTS.includes(body.type) &&
      (body.type === 'feedback') === (body.value !== undefined) &&
      (body.value === undefined || body.value === 'up' || body.value === 'down') &&
      (!['match_clicked', 'add_to_cart'].includes(body.type) || Boolean(body.sku)) &&
      (body.look_id === undefined || LOOK_ID_RE.test(body.look_id));
    if (!ok) return fail('invalid_event');
    log.events.push(body);
    return respond(204);
  }

  if (method === 'DELETE' && path === '/session') {
    state.sessionToken = null;
    return respond(204);
  }

  return respond(404, { error: { code: 'not_found', message: 'Not found.', retry_after: null } });
}
