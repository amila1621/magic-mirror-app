/*
 * Try-on flow (plan 6.2 step 7, contract 4.2 /tryon-consent and /tryon):
 *   consent (first try-on of the session) -> photo -> waiting -> result | error
 *
 * Privacy: the person photo and the generated image live only in memory. The
 * returned data URL is decoded into a Blob and shown through a blob: URL that
 * is revoked when the result is replaced or this view closes; nothing is
 * written to localStorage, sessionStorage, IndexedDB or the Cache API.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { prepareImage } from '../../lib/image.js';
import { ConsentView, ErrorView, PhotoView, ResultView, WaitingView } from './TryOnViews.jsx';

// retry_after above this (seconds) means a daily cap, not a short rate limit.
const DAILY_LIMIT_AFTER_S = 600;

const DATA_URL_PREFIX = 'data:image/jpeg;base64,';

/** "data:image/jpeg;base64,..." -> {url (blob:), width, height}; throws on anything else. */
async function toImage(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(DATA_URL_PREFIX)) throw new Error('bad image');
  const bin = atob(dataUrl.slice(DATA_URL_PREFIX.length));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { url, width: img.naturalWidth, height: img.naturalHeight };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/**
 * Props:
 *   product        ProductCard being tried on
 *   config         BrandConfig (consent_version, min_age, privacy_url)
 *   consented      consent for config.consent_version was given in this session
 *   person         last person photo {blob, url, width, height} or null
 *   client         API client
 *   onConsented(v) / onConsentLost()  session consent bookkeeping
 *   refreshConfig() -> Promise<BrandConfig>   after consent_version_mismatch
 *   onPerson(photo)   a new person photo (the app owns and revokes it)
 *   onFeatureOff()    the brand has try-on switched off
 *   cartState, canAddToCart, onAddToCart   same add_to_cart bridge as Results
 *   onClose({another})  back to the look; another: pick another item to try on
 *   direct         opened from a product page, not a look: "another" means
 *                  another photo of the same item, and closing closes the widget
 */
export default function TryOn(props) {
  const { product, config, consented, person, client, cartState, canAddToCart, onAddToCart } = props;
  const [step, setStep] = useState(consented ? 'photo' : 'consent');
  const [notice, setNotice] = useState(null); // 'changed' | 'again'
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentFailed, setConsentFailed] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [image, setImage] = useState(null);
  const [errorCode, setErrorCode] = useState(null);
  const run = useRef({ ctrl: null, id: 0 });
  const rerunAfterConsent = useRef(false);
  const latest = useRef(props);
  latest.current = props;

  // Revoke the result's blob: URL whenever it is replaced or the view closes.
  useEffect(() => () => image && URL.revokeObjectURL(image.url), [image]);
  // Leaving the view cancels a running try-on and ignores its late answer.
  useEffect(
    () => () => {
      run.current.id += 1;
      if (run.current.ctrl) run.current.ctrl.abort();
    },
    []
  );

  const fail = useCallback((code) => {
    if (code === 'feature_disabled') latest.current.onFeatureOff();
    setErrorCode(code);
    setStep('error');
  }, []);

  const tryOn = useCallback(
    async (photo) => {
      if (run.current.ctrl) run.current.ctrl.abort();
      const ctrl = new AbortController();
      const id = ++run.current.id;
      run.current.ctrl = ctrl;
      setImage(null);
      setStep('waiting');
      try {
        const res = await client.tryon(photo.blob, product.sku, ctrl.signal);
        const img = await toImage(res && res.image).catch(() => null);
        if (id !== run.current.id) {
          if (img) URL.revokeObjectURL(img.url);
          return;
        }
        if (!img) return fail('tryon_unavailable');
        setImage(img);
        setStep('result');
      } catch (err) {
        if (id !== run.current.id) return;
        const code = (err && err.code) || 'internal_error';
        if (code === 'aborted') return setStep('photo');
        if (code === 'consent_required') {
          // The server has no consent for this session (e.g. it was re-created).
          latest.current.onConsentLost();
          rerunAfterConsent.current = true;
          setNotice('again');
          return setStep('consent');
        }
        // A per-shopper daily try-on cap answers rate_limited with retry_after
        // until UTC midnight: say so instead of "wait a moment" and a retry.
        if (code === 'rate_limited' && err.retryAfter > DAILY_LIMIT_AFTER_S) return fail('tryon_daily_limit');
        fail(code);
      } finally {
        if (run.current.ctrl === ctrl) run.current.ctrl = null;
      }
    },
    [client, product.sku, fail]
  );

  async function agree() {
    setConsentBusy(true);
    setConsentFailed(false);
    const version = config.consent_version;
    try {
      await client.tryonConsent(version);
      latest.current.onConsented(version);
      setNotice(null);
      const p = latest.current.person;
      if (rerunAfterConsent.current && p) {
        rerunAfterConsent.current = false;
        tryOn(p);
      } else setStep('photo');
    } catch (err) {
      const code = err && err.code;
      if (code === 'consent_version_mismatch') {
        // The consent text changed since this session started: load the new
        // config and ask again for the new version.
        try {
          const cfg = await latest.current.refreshConfig();
          if (!cfg.features || !cfg.features.tryon) return fail('feature_disabled');
          setNotice('changed');
        } catch {
          setConsentFailed(true);
        }
      } else if (code === 'feature_disabled') fail(code);
      else setConsentFailed(true);
    } finally {
      setConsentBusy(false);
    }
  }

  async function onFile(file) {
    setPreparing(true);
    try {
      const photo = await prepareImage(file);
      latest.current.onPerson(photo);
      tryOn(photo);
    } catch (err) {
      fail((err && err.code) || 'invalid_image');
    } finally {
      setPreparing(false);
    }
  }

  function cancel() {
    run.current.id += 1;
    if (run.current.ctrl) run.current.ctrl.abort();
    setStep('photo');
  }

  function onErrorAction(action) {
    if (action === 'retry' && person) tryOn(person);
    else if (action === 'another' && props.direct) props.onClose({ another: false });
    else if (action === 'photo') setStep('photo');
    else props.onClose({ another: action === 'another' });
  }

  switch (step) {
    case 'consent':
      return (
        <ConsentView
          product={product}
          config={config}
          notice={notice}
          busy={consentBusy}
          failed={consentFailed}
          onAgree={agree}
          onCancel={() => props.onClose({ another: false })}
        />
      );
    case 'photo':
      return (
        <PhotoView
          product={product}
          person={person}
          busy={preparing}
          onFile={onFile}
          onSamePhoto={() => tryOn(person)}
        />
      );
    case 'waiting':
      return <WaitingView product={product} person={person} onCancel={cancel} />;
    case 'result':
      return (
        <ResultView
          product={product}
          image={image}
          cartState={cartState}
          canAddToCart={canAddToCart}
          onAddToCart={onAddToCart}
          onAnother={props.direct ? () => setStep('photo') : () => props.onClose({ another: true })}
          onDone={() => props.onClose({ another: false })}
          direct={props.direct}
        />
      );
    default:
      return <ErrorView code={errorCode} canRetry={Boolean(person)} direct={props.direct} onAction={onErrorAction} />;
  }
}
