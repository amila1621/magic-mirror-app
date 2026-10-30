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
  const configRef = useRef(null);
  const cartTimers = useRef({});
  const lookRef = useRef(null);
  lookRef.current = state.look;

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
    } catch (err) {
      reportError(toError(err, 'boot'));
    }
  }, [client, reportError, switchLanguage]);

  useEffect(() => {
    const bridge = createBridge(FRAME.origin, (msg) => {
      if (msg.type === 'mm:open') client.event('widget_opened');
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
      if (e.key === 'Escape') bridge.send('mm:close');
    };
    document.addEventListener('keydown', onKey);
    return () => {
      ro.disconnect();
      document.removeEventListener('keydown', onKey);
      bridge.destroy();
    };
  }, [boot, client, switchLanguage]);

  // --- Steps ------------------------------------------------------------------
  const scan = useCallback(
    async (photo) => {
      dispatch({ type: 'scanning' });
      try {
        const recognition = await client.recognize(photo.blob, lang);
        dispatch({ type: 'recognized', recognition });
      } catch (err) {
        reportError(toError(err, 'scan'));
      }
    },
    [client, lang, reportError]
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
    (product) => {
      const lookId = state.look && state.look.look_id;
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
      screen = <Capture onFile={onPhoto} onCaptured={onCaptured} onError={(e) => reportError(toError(e, 'scan'))} />;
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

  return (
    <I18nContext.Provider value={i18n}>
      <div className="mm-app">
        <Header
          config={config}
          onBack={showBack ? () => dispatch({ type: 'back' }) : null}
          onClose={canClose ? () => bridge.send('mm:close') : null}
        />
        <main className="mm-main">{screen}</main>
      </div>
    </I18nContext.Provider>
  );
}
