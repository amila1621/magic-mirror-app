/*
 * MagicMirror loader (plan 6.1, 6.3). Tiny, dependency-free, no React.
 *
 * Embed:
 *   <script src="https://widget.magicmirror.live/v1/loader.js"
 *           data-key="mm_pub_..." data-sku="..." data-lang="fi"
 *           data-mode="complete_look" async></script>
 *
 * Optional attributes:
 *   data-button="none"         do not render the default button; call MagicMirror.open()
 *   data-target="#selector"    render the button inside this element instead of after the script
 *   data-label="..."           button text (default "Complete my look")
 *
 * Host API (window.MagicMirror):
 *   open({sku?, mode?}), close(), setLanguage(lang), on(type, handler)
 *   types: ready, close, product_click, add_to_cart, error
 *   An add_to_cart handler may return a boolean or a Promise<boolean>; the
 *   result is sent back to the frame as mm:cart_result.
 *
 * Styling is applied through element.style (CSSOM) so a strict host CSP that
 * blocks inline <style> elements does not break the widget.
 */
(function () {
  'use strict';
  if (window.MagicMirror && window.MagicMirror.v === 1) return;

  var script =
    document.currentScript || document.querySelector('script[data-key][src*="loader"]');
  if (!script) return;
  var data = script.dataset;
  if (!data.key) {
    console.warn('[MagicMirror] data-key is missing; the widget is disabled.');
    return;
  }

  // The frame lives on the loader's own origin (widget.magicmirror.live in
  // production). This exact origin is the only one we accept messages from.
  var WIDGET_ORIGIN = new URL(script.src, location.href).origin;
  var NS = 'mm';

  var handlers = {};
  var overlay = null;
  var frame = null;
  var ready = false;
  var queue = [];
  var opener = null;
  var savedOverflow = '';

  function css(el, styles) {
    for (var k in styles) el.style[k] = styles[k];
    return el;
  }

  function emit(type, detail) {
    var list = handlers[type] || [];
    var result;
    for (var i = 0; i < list.length; i++) {
      try {
        result = list[i](detail);
      } catch (e) {
        console.error('[MagicMirror] handler failed', e);
      }
    }
    try {
      window.dispatchEvent(new CustomEvent('magicmirror:' + type, { detail: detail }));
    } catch (e) {
      /* old browsers */
    }
    return result;
  }

  function send(type, payload) {
    var msg = { ns: NS, v: 1, type: type };
    for (var k in payload || {}) msg[k] = payload[k];
    if (!frame || !ready) {
      queue.push(msg);
      return;
    }
    frame.contentWindow.postMessage(msg, WIDGET_ORIGIN);
  }

  function frameUrl(opts) {
    var params = new URLSearchParams();
    params.set('key', data.key);
    if (data.lang) params.set('lang', data.lang);
    var sku = opts.sku || data.sku;
    if (sku) params.set('sku', sku);
    params.set('mode', opts.mode || data.mode || 'complete_look');
    params.set('origin', location.origin);
    return WIDGET_ORIGIN + '/frame/?' + params.toString();
  }

  function isSmall() {
    return window.matchMedia('(max-width: 599px)').matches;
  }

  function layout() {
    if (!frame) return;
    var small = isSmall();
    css(frame, {
      width: small ? '100vw' : 'min(480px, 100vw)',
      height: small ? '100%' : 'min(760px, 92vh)',
      borderRadius: small ? '0' : '16px',
    });
  }

  function build(opts) {
    overlay = css(document.createElement('div'), {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483000',
      background: 'rgba(15, 23, 42, 0.55)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    });
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Style assistant');
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });

    frame = css(document.createElement('iframe'), {
      border: '0',
      background: '#fff',
      boxShadow: '0 20px 50px rgba(0, 0, 0, 0.3)',
      display: 'block',
    });
    frame.title = 'Style assistant';
    frame.setAttribute('allow', 'camera');
    // allow-popups-to-escape-sandbox: product pages opened from the frame load
    // as normal pages, not inside this sandbox.
    frame.setAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'
    );
    frame.src = frameUrl(opts);
    layout();
    overlay.appendChild(frame);
    document.body.appendChild(overlay);
  }

  function open(opts) {
    opts = opts || {};
    opener = document.activeElement;
    if (!overlay) {
      build(opts);
    } else {
      overlay.style.display = 'flex';
      send('mm:open', { sku: opts.sku || data.sku || null, mode: opts.mode || data.mode || null });
    }
    savedOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    frame.focus();
  }

  function close() {
    if (!overlay || overlay.style.display === 'none') return;
    overlay.style.display = 'none';
    document.documentElement.style.overflow = savedOverflow;
    emit('close', {});
    if (opener && opener.focus) opener.focus();
  }

  function onMessage(event) {
    if (!frame || event.origin !== WIDGET_ORIGIN || event.source !== frame.contentWindow) return;
    var msg = event.data;
    if (!msg || msg.ns !== NS || msg.v !== 1 || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'mm:ready':
        ready = true;
        while (queue.length) frame.contentWindow.postMessage(queue.shift(), WIDGET_ORIGIN);
        emit('ready', {});
        break;
      case 'mm:resize':
        // Desktop panel only; on small screens the frame is full-screen.
        if (typeof msg.height === 'number' && !isSmall()) {
          var max = Math.round(window.innerHeight * 0.92);
          frame.style.height = Math.max(360, Math.min(max, Math.round(msg.height))) + 'px';
        }
        break;
      case 'mm:close':
        close();
        break;
      case 'mm:product_click':
        // Defence in depth: hand the host only http(s) product links.
        var url = typeof msg.url === 'string' && /^https?:\/\//i.test(msg.url) ? msg.url : null;
        emit('product_click', { sku: msg.sku, url: url, look_id: msg.look_id });
        break;
      case 'mm:add_to_cart':
        var sku = msg.sku;
        // Without a registered handler the shop has no cart hook: report
        // failure so the frame points the shopper to the product page.
        var result = emit('add_to_cart', { sku: sku, look_id: msg.look_id });
        if (!(handlers.add_to_cart || []).length) result = false;
        Promise.resolve(result).then(
          function (ok) {
            send('mm:cart_result', { sku: sku, ok: ok === true });
          },
          function () {
            send('mm:cart_result', { sku: sku, ok: false });
          }
        );
        break;
      case 'mm:error':
        emit('error', { code: msg.code });
        break;
    }
  }

  function renderButton() {
    if (data.button === 'none') return;
    var btn = css(document.createElement('button'), {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '8px',
      minHeight: '44px',
      padding: '10px 16px',
      border: '1px solid currentColor',
      borderRadius: '8px',
      background: 'transparent',
      color: 'inherit',
      font: 'inherit',
      fontWeight: '600',
      cursor: 'pointer',
    });
    btn.type = 'button';
    btn.className = 'mm-open-button';
    btn.textContent = data.label || 'Complete my look';
    btn.addEventListener('click', function () {
      open();
    });
    var target = data.target && document.querySelector(data.target);
    if (target) target.appendChild(btn);
    else if (script.parentNode && script.parentNode !== document.head)
      script.parentNode.insertBefore(btn, script.nextSibling);
    else document.body.appendChild(btn);
  }

  window.addEventListener('message', onMessage);
  window.addEventListener('resize', layout);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });

  window.MagicMirror = {
    v: 1,
    open: open,
    close: close,
    setLanguage: function (lang) {
      if (typeof lang === 'string') send('mm:set_language', { lang: lang });
    },
    on: function (type, fn) {
      (handlers[type] = handlers[type] || []).push(fn);
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderButton);
  } else {
    renderButton();
  }
})();
