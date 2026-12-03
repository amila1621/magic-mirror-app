import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createClient } from '../lib/api.js';
import { createBridge } from '../lib/bridge.js';
import { prepareImage } from '../lib/image.js';
import { I18nContext, loadLanguage, makeT, normalizeLanguage } from './i18n/index.js';
import { applyBranding } from './theme.js';
import { MAX_RETRIES, errorAction, initialState, reducer } from './flow.js';
import Header from './components/Header.jsx';
import Intro from './screens/Intro.jsx';
import Capture from './screens/Capture.jsx';
import Select from './screens/Select.jsx';
import Request from './screens/Request.jsx';
import Results from './screens/Results.jsx';
import TryOn from './screens/TryOn.jsx';
import StyleOwned from './screens/StyleOwned.jsx';
import { ErrorView } from './screens/TryOnViews.jsx';
import { EmptyState, ErrorState, Loading } from './screens/States.jsx';

const params = new URLSearchParams(location.search);
const FRAME = {
  key: params.get('key') || '',
  lang: params.get('lang') || navigator.language,
  sku: params.get('sku') || undefined,
  mode: params.get('mode') || 'complete_look',
  origin: params.get('origin') || '',
};
const CART_TIMEOUT_MS = 10000;

function toError(err, step) {
  const code = (err && err.code) || 'internal_error';
  return { code, retryAfter: err && err.retryAfter, action: errorAction(code, step) };
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [lang, setLang] = useState('en');
  const [i18nVersion, setI18nVersion] = useState(0);
  const [config, setConfig] = useState(null);
  const [cart, setCart] = useState({}); // sku -> 'pending' | 'added' | 'failed'
  const client = useMemo(
    () => createClient({ key: FRAME.key, hostOrigin: FRAME.origin, language: FRAME.lang, sku: FRAME.sku }),
    []
  );
  const bridgeRef = useRef(null);
  const booted = useRef(false);
  // Direct try-on asked for before the session was ready (first open).
  const pendingDirect = useRef(FRAME.mode === 'tryon' && FRAME.sku ? FRAME.sku : null);
  const openDirectRef = useRef(() => {});
  const directSeq = useRef(0);
  const configRef = useRef(null);
  const cartTimers = useRef({});
  const lookRef = useRef(null);
  // Phase 4: "Style it with what you own" from a product page (mode
  // "style_owned"): {sku, key} while open; its look id once styled.
  const [style, setStyle] = useState(null);
  const [styleLookId, setStyleLookId] = useState(null);
  const pendingStyle = useRef(FRAME.mode === 'style_owned' && FRAME.sku ? FRAME.sku : null);
  const styleRef = useRef(null);
  styleRef.current = style;
  const styleBack = useRef(null);
  const styleSeq = useRef(0);
  lookRef.current = style ? (styleLookId ? { look_id: styleLookId } : null) : state.look;
  // Try-on (Phase 3): the product being tried on, the consent version agreed
  // in this session, the shopper's photo (memory only), and a brand switch-off.
  // direct: opened from the shop's product page ("Try on" button, mode
  // "tryon") rather than from a look; then product is null while it loads and
  // errorCode is set when it cannot be tried on.
  const [tryon, setTryon] = useState(null); // {product, key, direct?, errorCode?}
  const [consentedVersion, setConsentedVersion] = useState(null);
  const [person, setPerson] = useState(null);
  const [tryonOff, setTryonOff] = useState(false);
  const tryonRef = useRef(null);
  tryonRef.current = tryon;
  const tryonReturn = useRef(null); // {el, scrollY} to restore on close
  // Wardrobe Insights: the shopper's opt-in checkbox (unticked by default) and
  // the consent version stored for this session, if any.
  const [insightsChecked, setInsightsChecked] = useState(false);
  const insightsSent = useRef(null);

  const t = useMemo(() => makeT(lang), [lang, i18nVersion]);
  const i18n = useMemo(() => ({ lang, t }), [lang, t]);

  const switchLanguage = useCallback(async (tag) => {
    const cfg = configRef.current;
    const wanted = normalizeLanguage(tag);
    const next = cfg && wanted && cfg.languages.includes(wanted) ? wanted : cfg ? cfg.default_language : 'en';
    await Promise.all([loadLanguage('en'), loadLanguage(next)]);
    document.documentElement.lang = next;
    setLang(next);
    setI18nVersion((v) => v + 1);
  }, []);

  const reportError = useCallback((error) => {
    dispatch({ type: 'error', error });
    if (bridgeRef.current) bridgeRef.current.send('mm:error', { code: error.code });
  }, []);

  // --- Boot: bridge, session, config, language -------------------------------
  const boot = useCallback(async () => {
    dispatch({ type: 'go', phase: 'boot' });
    if (!FRAME.key) {
      reportError({ code: 'invalid_key', action: null });
      return;
    }
    try {
      const session = await client.startSession();
      configRef.current = session.config;
      setConfig(session.config);
      applyBranding(session.config.branding);
      await switchLanguage(FRAME.lang);
      dispatch({ type: 'ready' });
      client.event('widget_opened');
      booted.current = true;
      if (pendingDirect.current) {
        const sku = pendingDirect.current;
        pendingDirect.current = null;
        openDirectRef.current(sku);
      }
      if (pendingStyle.current) {
        const sku = pendingStyle.current;
        pendingStyle.current = null;
        openStyleRef.current(sku);
      }
    } catch (err) {
      reportError(toError(err, 'boot'));
    }
  }, [client, reportError, switchLanguage]);

  useEffect(() => {
    const bridge = createBridge(FRAME.origin, (msg) => {
      if (msg.type === 'mm:open') {
        client.event('widget_opened');
        // The same frame serves the floating "Complete my look" button and the
        // product page's "Try on" button; each open says which one it was.
        if (msg.mode === 'tryon' && msg.sku) {
          if (booted.current) openDirectRef.current(msg.sku);
          else pendingDirect.current = msg.sku;
        } else if (msg.mode === 'style_owned' && msg.sku) {
          if (tryonRef.current && tryonRef.current.direct) setTryon(null);
          if (booted.current) openStyleRef.current(msg.sku);
          else pendingStyle.current = msg.sku;
        } else {
          if (tryonRef.current && tryonRef.current.direct) setTryon(null);
          if (styleRef.current) setStyle(null);
        }
      }
      if (msg.type === 'mm:set_language') switchLanguage(msg.lang);
      if (msg.type === 'mm:cart_result') {
        clearTimeout(cartTimers.current[msg.sku]);
        setCart((c) => (c[msg.sku] === 'pending' ? { ...c, [msg.sku]: msg.ok ? 'added' : 'failed' } : c));
        const look = lookRef.current;
        if (msg.ok && look) client.event('add_to_cart', { sku: msg.sku, lookId: look.look_id });
      }
    });
    bridgeRef.current = bridge;
    bridge.send('mm:ready');
    boot();

    const root = document.getElementById('root');
    let last = 0;
    const ro = new ResizeObserver(() => {
      const height = Math.ceil(root.scrollHeight);
      if (height !== last) {
        last = height;
        bridge.send('mm:resize', { height });
      }
    });
    ro.observe(root);
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (tryonRef.current) closeTryOnRef.current({ another: false });
      else bridge.send('mm:close');
    };
    document.addEventListener('keydown', onKey);
    return () => {
      ro.disconnect();
      document.removeEventListener('keydown', onKey);
      bridge.destroy();
    };
  }, [boot, client, switchLanguage]);

  // --- Wardrobe Insights opt-in -------------------------------------------------
  // The opt-in is stored just before a scan, so it covers that scan; unticking
  // withdraws it at once. A failed opt-in never blocks the scan (without it
  // nothing is counted), but a withdrawal that has not reached the server
  // does: the scan stops with its usual error rather than be counted.
  const withdrawInsights = useCallback(async () => {
    if (!insightsSent.current) return;
    await client.withdrawInsightsConsent();
    insightsSent.current = null;
  }, [client]);

  const syncInsights = useCallback(async () => {
    const cfg = configRef.current;
    if (!cfg || !cfg.features.wardrobe_insights) return;
    if (!insightsChecked) return withdrawInsights(); // throws: the scan fails, retryable
    const version = cfg.insights_consent_version;
    if (insightsSent.current === version) return;
    try {
      await client.insightsConsent(version);
      insightsSent.current = version;
    } catch {
      // Not stored: this scan is simply not counted.
    }
  }, [client, insightsChecked, withdrawInsights]);

  const onInsightsChange = useCallback(
    (checked) => {
      setInsightsChecked(checked);
      // A failure here is retried, and must succeed, before the next scan.
      if (!checked) withdrawInsights().catch(() => {});
    },
    [withdrawInsights]
  );

  const insights =
    config && config.features.wardrobe_insights
      ? { brand: config.brand_name, age: config.min_age, checked: insightsChecked, onChange: onInsightsChange }
      : null;

  // --- Steps ------------------------------------------------------------------
  const scan = useCallback(
    async (photo) => {
      dispatch({ type: 'scanning' });
      try {
        await syncInsights();
        const recognition = await client.recognize(photo.blob, lang);
        dispatch({ type: 'recognized', recognition });
      } catch (err) {
        reportError(toError(err, 'scan'));
      }
    },
    [client, lang, reportError, syncInsights]
  );

  // "Find other items": the same prepared photo again, excluding what the
  // previous scan returned. 422 no_garment here means nothing else was found;
  // the previous items stay on screen.
  const findOther = useCallback(async () => {
    const { photo, recognition } = state;
    if (!photo || !recognition) return;
    dispatch({ type: 'retrying' });
    try {
      const next = await client.recognize(photo.blob, lang, recognition.recognition_token);
      dispatch({ type: 'recognized', recognition: next, retry: true });
    } catch (err) {
      if (err && err.code === 'no_garment') dispatch({ type: 'no_other' });
      else reportError({ ...toError(err, 'scan'), retryOther: true });
    }
  }, [client, lang, reportError, state]);

  const onPhoto = useCallback(
    async (file) => {
      try {
        const photo = await prepareImage(file);
        dispatch({ type: 'photo', photo });
        await scan(photo);
      } catch (err) {
        reportError(toError(err, 'scan'));
      }
    },
    [scan, reportError]
  );

  const onCaptured = useCallback(
    (photo) => {
      dispatch({ type: 'photo', photo });
      scan(photo);
    },
    [scan]
  );

  const runMatch = useCallback(
    async (requestText) => {
      dispatch({ type: 'matching' });
      setCart({});
      try {
        const look = await client.match({
          recognitionToken: state.recognition.recognition_token,
          itemId: state.item.item_id,
          requestText,
          lang,
        });
        dispatch({ type: 'matched', look });
      } catch (err) {
        reportError(toError(err, 'match'));
      }
    },
    [client, lang, reportError, state.recognition, state.item]
  );

  const onSubmitRequest = useCallback(
    ({ occasion, text }) => {
      dispatch({ type: 'request', occasion, text });
      const chip = occasion ? t(`occasions.${occasion}`) : '';
      const combined = chip && text ? `${chip}. ${text}` : chip || text;
      runMatch(combined.trim());
    },
    [runMatch, t]
  );

  const onErrorAction = useCallback(() => {
    const { error, photo } = state;
    if (!error) return;
    if (error.action === 'retry_boot') boot();
    else if (error.action === 'new_photo') dispatch({ type: 'go', phase: 'capture' });
    else if (error.action === 'retry_scan' && error.retryOther && state.recognition) findOther();
    else if ((error.action === 'rescan' || error.action === 'retry_scan') && photo) scan(photo);
    else if (error.action === 'retry_match' && state.recognition && state.item) {
      onSubmitRequest({ occasion: state.occasion, text: state.requestText });
    } else dispatch({ type: 'go', phase: 'capture' });
  }, [state, boot, scan, findOther, onSubmitRequest]);

  // --- Results actions ------------------------------------------------------
  const onView = useCallback(
    (product) => {
      const lookId = state.look && state.look.look_id;
      client.event('match_clicked', { sku: product.sku, lookId });
      bridgeRef.current.send('mm:product_click', { sku: product.sku, url: product.url, look_id: lookId });
    },
    [client, state.look]
  );

  const onAddToCart = useCallback(
    (product, styleLook) => {
      const lookId = styleLook || (state.look && state.look.look_id);
      setCart((c) => ({ ...c, [product.sku]: 'pending' }));
      bridgeRef.current.send('mm:add_to_cart', { sku: product.sku, look_id: lookId });
      clearTimeout(cartTimers.current[product.sku]);
      cartTimers.current[product.sku] = setTimeout(() => {
        setCart((c) => (c[product.sku] === 'pending' ? { ...c, [product.sku]: 'failed' } : c));
      }, CART_TIMEOUT_MS);
    },
    [state.look]
  );

  const onFeedback = useCallback(
    (value) => {
      if (state.look) client.event('feedback', { lookId: state.look.look_id, value });
    },
    [client, state.look]
  );

  // --- Try-on ---------------------------------------------------------------
  const replacePerson = useCallback((photo) => {
    setPerson((prev) => {
      if (prev && (!photo || prev.url !== photo.url)) URL.revokeObjectURL(prev.url);
      return photo;
    });
  }, []);

  const openTryOn = useCallback((product) => {
    tryonReturn.current = { el: document.activeElement, scrollY: window.scrollY };
    setTryon((prev) => ({ product, key: (prev ? prev.key : 0) + 1 }));
    window.scrollTo(0, 0);
  }, []);

  // Direct try-on: load the product, then the same consent -> photo ->
  // result flow as from a look. Errors show on the try-on error screen.
  const openDirect = useCallback(
    async (sku) => {
      directSeq.current += 1;
      const key = directSeq.current;
      setTryon({ product: null, key, direct: true });
      window.scrollTo(0, 0);
      let next;
      try {
        const product = await client.product(sku);
        const cfg = configRef.current;
        if (product.tryon_available) next = { product };
        else next = { errorCode: cfg && cfg.features && cfg.features.tryon ? 'not_tryable' : 'feature_disabled' };
      } catch (err) {
        next = { errorCode: (err && err.code) || 'tryon_unavailable' };
      }
      // Ignore a late answer for a try-on that was closed or replaced.
      setTryon((prev) => (prev && prev.direct && prev.key === key ? { ...prev, ...next } : prev));
    },
    [client]
  );
  openDirectRef.current = openDirect;

  // Style it with what you own: a fresh flow per open (key), over any screen.
  const openStyle = useCallback((sku) => {
    styleSeq.current += 1;
    setStyleLookId(null);
    setStyle({ sku, key: styleSeq.current });
    window.scrollTo(0, 0);
  }, []);
  const openStyleRef = useRef(openStyle);
  openStyleRef.current = openStyle;

  // Like direct try-on: the style flow has no screen to go back to.
  const closeStyle = useCallback(() => {
    setStyle(null);
    setStyleLookId(null);
    if (bridgeRef.current) bridgeRef.current.send('mm:close');
  }, []);

  const onStyleView = useCallback(
    (product, lookId) => {
      client.event('match_clicked', { sku: product.sku, lookId });
      bridgeRef.current.send('mm:product_click', { sku: product.sku, url: product.url, look_id: lookId });
    },
    [client]
  );

  // another: back to the look to pick another item; the photo is kept for it.
  // Otherwise the shopper is done with try-on and the photo is dropped.
  // Direct try-on has no look to go back to: closing it closes the widget.
  const closeTryOn = useCallback(
    ({ another }) => {
      const direct = Boolean(tryonRef.current && tryonRef.current.direct);
      setTryon(null);
      if (direct) {
        replacePerson(null);
        tryonReturn.current = null;
        if (bridgeRef.current) bridgeRef.current.send('mm:close');
        return;
      }
      if (!another) replacePerson(null);
      const back = tryonReturn.current;
      tryonReturn.current = null;
      requestAnimationFrame(() => {
        if (!back) return;
        window.scrollTo(0, back.scrollY);
        if (back.el && back.el.isConnected) back.el.focus();
      });
    },
    [replacePerson]
  );
  const closeTryOnRef = useRef(closeTryOn);
  closeTryOnRef.current = closeTryOn;

  const refreshConfig = useCallback(async () => {
    const cfg = await client.getConfig();
    configRef.current = cfg;
    setConfig(cfg);
    return cfg;
  }, [client]);

  // A new look or photo ends any open try-on from a look.
  useEffect(() => {
    if (state.phase !== 'results' && tryonRef.current && !tryonRef.current.direct) setTryon(null);
  }, [state.phase]);

  const tryonEnabled = Boolean(config && config.features && config.features.tryon) && !tryonOff;

  const bridge = bridgeRef.current;
  const canClose = Boolean(bridge && bridge.connected);
  const showBack = ['capture', 'select', 'request', 'results', 'empty'].includes(state.phase);
  const canFindOther = Boolean(state.photo) && state.retries < MAX_RETRIES && !state.noOther;
  const singleItem = Boolean(state.recognition) && state.recognition.items.length === 1;

  let screen;
  switch (state.phase) {
    case 'boot':
      screen = <Loading kind="boot" />;
      break;
    case 'intro':
      screen = <Intro config={config} onStart={() => dispatch({ type: 'go', phase: 'capture' })} />;
      break;
    case 'capture':
      screen = (
        <Capture
          onFile={onPhoto}
          onCaptured={onCaptured}
          onError={(e) => reportError(toError(e, 'scan'))}
          insights={insights}
        />
      );
      break;
    case 'scanning':
      screen = <Loading kind={state.retryFrom ? 'finding_other' : 'scanning'} photo={state.photo} />;
      break;
    case 'select':
      screen = (
        <Select
          photo={state.photo}
          items={state.recognition.items}
          onSelect={(item) => dispatch({ type: 'select', item })}
          noOther={state.noOther}
          onFindOther={canFindOther ? findOther : null}
        />
      );
      break;
    case 'request':
      screen = (
        <Request
          item={state.item}
          initialOccasion={state.occasion}
          initialText={state.requestText}
          onSubmit={onSubmitRequest}
          noOther={singleItem && state.noOther}
          onFindOther={singleItem && canFindOther ? findOther : null}
        />
      );
      break;
    case 'matching':
      screen = <Loading kind="matching" />;
      break;
    case 'results':
      screen = (
        <Results
          look={state.look}
          item={state.item}
          photo={state.photo}
          cart={cart}
          canAddToCart={canClose}
          onView={onView}
          onAddToCart={onAddToCart}
          onFeedback={onFeedback}
          onTryOn={tryonEnabled ? openTryOn : null}
          onAnotherRequest={() => dispatch({ type: 'go', phase: 'request' })}
          onAnotherItem={() =>
            dispatch({ type: 'go', phase: state.recognition.items.length > 1 ? 'select' : 'capture' })
          }
          onNewPhoto={() => dispatch({ type: 'go', phase: 'capture' })}
        />
      );
      break;
    case 'empty':
      screen = (
        <EmptyState
          onAnotherRequest={() => dispatch({ type: 'go', phase: 'request' })}
          onAnotherItem={() =>
            dispatch({ type: 'go', phase: state.recognition.items.length > 1 ? 'select' : 'capture' })
          }
        />
      );
      break;
    default:
      screen = <ErrorState error={state.error} onAction={onErrorAction} />;
  }

  // Try-on sits over Results, which stays mounted (hidden) so its feedback and
  // cart state survive and focus can return to the button that opened it.
  const tryonOpen = Boolean(tryon) && (state.phase === 'results' || Boolean(tryon.direct));
  const styleOpen = Boolean(style) && !tryonOpen && state.phase !== 'boot' && Boolean(config);
  const styleView = styleOpen ? (
    <StyleOwned
      key={style.key}
      sku={style.sku}
      config={config}
      client={client}
      cart={cart}
      canAddToCart={canClose}
      onView={onStyleView}
      onAddToCart={onAddToCart}
      onLook={setStyleLookId}
      insights={insights}
      beforeScan={syncInsights}
      onClose={closeStyle}
      backRef={styleBack}
    />
  ) : null;
  let tryonView = null;
  if (tryonOpen && tryon.errorCode) {
    tryonView = (
      <ErrorView key={tryon.key} code={tryon.errorCode} canRetry={false} direct onAction={() => closeTryOn({ another: false })} />
    );
  } else if (tryonOpen && !tryon.product) {
    tryonView = <Loading kind="boot" />;
  } else if (tryonOpen) tryonView = (
    <TryOn
      key={tryon.key}
      product={tryon.product}
      config={config}
      consented={consentedVersion === config.consent_version}
      person={person}
      client={client}
      onConsented={setConsentedVersion}
      onConsentLost={() => setConsentedVersion(null)}
      refreshConfig={refreshConfig}
      onPerson={replacePerson}
      onFeatureOff={() => setTryonOff(true)}
      cartState={cart[tryon.product.sku]}
      canAddToCart={canClose}
      onAddToCart={onAddToCart}
      onClose={closeTryOn}
      direct={Boolean(tryon.direct)}
    />
  );

  return (
    <I18nContext.Provider value={i18n}>
      <div className="mm-app">
        <Header
          config={config}
          onBack={
            tryonOpen
              ? () => closeTryOn({ another: false })
              : styleOpen
                ? () => styleBack.current && styleBack.current()
                : showBack
                  ? () => dispatch({ type: 'back' })
                  : null
          }
          onClose={canClose ? () => bridge.send('mm:close') : null}
        />
        <main className="mm-main">
          {/* The look flow keeps its state in the reducer, so it is not mounted
              under the style flow (no duplicate screen headings or ids). */}
          {!styleOpen && <div hidden={tryonOpen}>{screen}</div>}
          {styleView}
          {tryonView}
        </main>
      </div>
    </I18nContext.Provider>
  );
}
