/*
 * postMessage bridge between the iframe app and the host (plan 6.3).
 * Every message is {ns: "mm", v: 1, type, ...}.
 *
 * iframe -> host: mm:ready, mm:resize {height}, mm:close,
 *                 mm:product_click {sku, url, look_id}, mm:add_to_cart {sku, look_id},
 *                 mm:error {code}
 * host -> iframe: mm:open {sku?, mode?}, mm:set_language {lang}, mm:cart_result {sku, ok}
 *
 * Origin rules:
 * - The parent origin comes from the `origin` query param and is accepted only
 *   if it equals location.ancestorOrigins[0] (where available) or the origin of
 *   document.referrer. It is never "*". If it cannot be verified, nothing is
 *   sent to the parent and the widget runs without host integration.
 * - Incoming window messages are ignored unless event.origin === parentOrigin
 *   and event.source === window.parent.
 * - Native: window.ReactNativeWebView.postMessage or webkit.messageHandlers.mm
 *   receive the same JSON. Native hosts reply by calling
 *   window.MagicMirrorFrame.receive(message) through injected JavaScript.
 */

const NS = 'mm';
const VERSION = 1;
const INBOUND = new Set(['mm:open', 'mm:set_language', 'mm:cart_result']);
const ORIGIN_RE = /^(https:\/\/[a-z0-9.-]+(:\d{1,5})?|http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?|app:\/\/[a-z0-9.-]+)$/;

export function isExactOrigin(value) {
  return typeof value === 'string' && value.length <= 255 && ORIGIN_RE.test(value);
}

/** The verified parent origin, or null when it cannot be verified. */
export function resolveParentOrigin(claimed, win = window) {
  if (win.parent === win) return null; // top-level (brand-app WebView or direct visit)
  if (!isExactOrigin(claimed)) return null;
  const ancestors = win.location.ancestorOrigins;
  if (ancestors && ancestors.length > 0) {
    return ancestors[0] === claimed ? claimed : null;
  }
  if (win.document.referrer) {
    try {
      return new URL(win.document.referrer).origin === claimed ? claimed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function nativeTarget(win) {
  if (win.ReactNativeWebView && typeof win.ReactNativeWebView.postMessage === 'function') {
    return (msg) => win.ReactNativeWebView.postMessage(JSON.stringify(msg));
  }
  const ios = win.webkit && win.webkit.messageHandlers && win.webkit.messageHandlers.mm;
  if (ios && typeof ios.postMessage === 'function') {
    return (msg) => ios.postMessage(msg);
  }
  return null;
}

function validInbound(msg) {
  if (!msg || typeof msg !== 'object' || msg.ns !== NS || msg.v !== VERSION) return false;
  if (!INBOUND.has(msg.type)) return false;
  if (msg.type === 'mm:set_language') return typeof msg.lang === 'string' && msg.lang.length <= 16;
  if (msg.type === 'mm:cart_result') return typeof msg.sku === 'string' && typeof msg.ok === 'boolean';
  return true;
}

/**
 * Creates the bridge. `onMessage(msg)` receives validated host messages.
 * Returns {connected, canAddToCart, send(type, payload), destroy()}.
 */
export function createBridge(claimedOrigin, onMessage, win = window) {
  const parentOrigin = resolveParentOrigin(claimedOrigin, win);
  const native = nativeTarget(win);

  function send(type, payload = {}) {
    const msg = { ...payload, ns: NS, v: VERSION, type };
    if (parentOrigin) win.parent.postMessage(msg, parentOrigin);
    if (native) native(msg);
  }

  function onWindowMessage(event) {
    if (!parentOrigin || event.origin !== parentOrigin || event.source !== win.parent) return;
    if (validInbound(event.data)) onMessage(event.data);
  }
  win.addEventListener('message', onWindowMessage);

  if (native) {
    win.MagicMirrorFrame = {
      receive(raw) {
        let msg = raw;
        if (typeof raw === 'string') {
          try {
            msg = JSON.parse(raw);
          } catch {
            return;
          }
        }
        if (validInbound(msg)) onMessage(msg);
      },
    };
  }

  return {
    connected: Boolean(parentOrigin || native),
    parentOrigin,
    send,
    destroy() {
      win.removeEventListener('message', onWindowMessage);
      if (native) delete win.MagicMirrorFrame;
    },
  };
}
