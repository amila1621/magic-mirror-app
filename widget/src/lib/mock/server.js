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
import errors from './fixtures/errors.json';

const CLIENT_EVENTS = ['widget_opened', 'match_clicked', 'add_to_cart', 'feedback'];
const MATCH_FIELDS = ['recognition_token', 'item_id', 'request_text', 'language'];
const RECOGNIZE_FIELDS = ['image', 'language', 'exclude_token'];
const SESSION_FIELDS = ['visitor_id', 'host_origin', 'language', 'sku'];
const LOOK_ID_RE = /^[0-9a-f]{32}$/;

const log = (window.__mmMock = window.__mmMock || { requests: [], events: [], tokens: [] });
const state = { sessionToken: null, recognition: null, matchCalls: 0, sessionFailed: false, expiredSent: false };

function scenario() {
  return window.__mmMockScenario || new URLSearchParams(location.search).get('mock') || 'default';
}

const clone = (v) => JSON.parse(JSON.stringify(v));
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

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

  await delay(path === '/recognize' || path === '/match' ? 700 : 120);

  if (method === 'POST' && path === '/session') {
    if (sc === 'invalid_key' || !/^mm_pub_/.test(headers['X-Brand-Key'] || '')) return fail('invalid_key');
    if (!body || !hasOnly(body, SESSION_FIELDS) || !body.host_origin) return fail('validation_error');
    const res = clone(session);
    res.session_token = `mock.session.${randomHex(12)}`;
    state.sessionToken = res.session_token;
    return respond(201, res);
  }

  if (!authorised(headers)) return fail('session_invalid');
  if (sc === 'session_expired' && !state.sessionFailed) {
    state.sessionFailed = true;
    state.sessionToken = null;
    return fail('session_invalid');
  }

  if (method === 'GET' && path === '/config') return respond(200, clone(brandConfig));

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
    return respond(200, res);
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
