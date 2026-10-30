/*
 * Screen flow (plan 6.2) as a reducer:
 * boot -> intro -> capture -> scanning -> select -> request -> matching -> results | empty
 * Any step can go to error; the error's action decides where "retry" leads.
 */

export const initialState = {
  phase: 'boot',
  photo: null, // {blob, url, width, height}; memory only, never uploaded except to /recognize
  recognition: null, // RecognizeResponse
  item: null, // RecognizedItem
  look: null, // MatchResponse
  occasion: null,
  requestText: '',
  retries: 0, // "Find other items" attempts on this photo
  retryFrom: null, // phase to return to when a retry finds nothing new
  noOther: false, // the last retry found no other items
  error: null, // {code, retryAfter, action: 'retry_scan'|'retry_match'|'retry_boot'|'new_photo'|'rescan'|null}
};

// Error code -> action the error screen offers.
const ACTIONS = {
  no_garment: 'new_photo',
  invalid_image: 'new_photo',
  image_too_large: 'new_photo',
  unsupported_media_type: 'new_photo',
  recognition_expired: 'rescan',
  recognition_invalid: 'rescan',
  recognition_mismatch: 'rescan',
  item_not_found: 'rescan',
  match_limit: 'rescan',
  quota_exceeded: null,
  invalid_key: null,
  wrong_key_kind: null,
  origin_not_allowed: null,
  brand_inactive: null,
  b2b_disabled: null,
  feature_disabled: null,
};

// "Find other items" re-sends the same photo at most this often per photo.
export const MAX_RETRIES = 2;

export function errorAction(code, step) {
  if (code in ACTIONS) return ACTIONS[code];
  return `retry_${step}`; // offline, rate_limited, ai_unavailable, internal_error, ...
}

export function reducer(state, action) {
  switch (action.type) {
    case 'ready':
      return { ...state, phase: 'intro', error: null };
    case 'go':
      return { ...state, phase: action.phase, error: null };
    case 'photo':
      if (state.photo && state.photo.url !== action.photo.url) URL.revokeObjectURL(state.photo.url);
      return { ...state, photo: action.photo };
    case 'scanning':
      return {
        ...state,
        phase: 'scanning',
        recognition: null,
        item: null,
        look: null,
        retries: 0,
        retryFrom: null,
        noOther: false,
        error: null,
      };
    case 'retrying':
      // Keeps the current recognition so "no other items" can return to it.
      return { ...state, phase: 'scanning', retryFrom: state.phase, noOther: false, error: null };
    case 'no_other':
      return { ...state, phase: state.retryFrom || 'select', retries: state.retries + 1, noOther: true };
    case 'recognized': {
      const { recognition } = action;
      const single = recognition.items.length === 1;
      return {
        ...state,
        recognition,
        look: null,
        retries: action.retry ? state.retries + 1 : state.retries,
        noOther: false,
        item: single ? recognition.items[0] : null,
        phase: single ? 'request' : 'select',
      };
    }
    case 'select':
      return { ...state, item: action.item, phase: 'request', noOther: false };
    case 'request':
      return { ...state, occasion: action.occasion, requestText: action.text };
    case 'matching':
      return { ...state, phase: 'matching', error: null };
    case 'matched':
      return { ...state, look: action.look, phase: action.look.empty_reason ? 'empty' : 'results' };
    case 'error':
      return { ...state, phase: 'error', error: action.error };
    case 'back': {
      const back = {
        capture: 'intro',
        select: 'capture',
        request: state.recognition && state.recognition.items.length > 1 ? 'select' : 'capture',
        results: 'request',
        empty: 'request',
      }[state.phase];
      return back ? { ...state, phase: back, error: null } : state;
    }
    default:
      return state;
  }
}
