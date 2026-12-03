import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.js';
import { prepareImage } from '../../lib/image.js';
import { errorAction } from '../flow.js';
import Screen from '../components/Screen.jsx';
import ItemCrop from '../components/ItemCrop.jsx';
import Icon from '../components/Icon.jsx';
import Capture from './Capture.jsx';
import Request from './Request.jsx';
import { ProductCard } from './Results.jsx';
import { ErrorState, Loading } from './States.jsx';

/*
 * Phase 4 (plan 6.2 screen 8): "Style it with what you own", opened from a
 * shop product page (loader open({sku, mode: 'style_owned'})).
 *
 * loading -> intro (the shop's product) -> capture -> scanning -> pick (own
 * items, multi-select; skipped for one item) -> request -> styling -> result
 * (advice, one note per own item, 0-3 extra products) | unavailable | error
 *
 * The photo lives in memory only and is uploaded to /recognize alone; /style
 * gets the recognition token. Back from the first step closes the widget.
 */

const isHttp = (url) => typeof url === 'string' && /^https?:\/\//.test(url);

function toError(err, step) {
  const code = (err && err.code) || 'internal_error';
  return { code, retryAfter: err && err.retryAfter, action: errorAction(code, step) };
}

function AnchorProduct({ product, brand }) {
  const { t } = useI18n();
  return (
    <div className="mm-anchor">
      <div className="mm-anchor-media">
        {isHttp(product.image_url) && <img src={product.image_url} alt={product.name} width="96" height="128" />}
      </div>
      <div>
        {brand && <p className="mm-small">{t('style.from_shop', { brand })}</p>}
        <p className="mm-card-title">{product.name}</p>
      </div>
    </div>
  );
}

function Pick({ photo, items, picked, onToggle, onSubmit, product }) {
  const { t } = useI18n();
  return (
    <Screen title={t('style.pick_title')} subtitle={t('style.pick_hint', { product: product.name })}>
      {photo && (
        <div className="mm-photo" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
          <img src={photo.url} alt={t('select.photo_alt')} />
        </div>
      )}
      <ul className="mm-chips" aria-label={t('style.pick_title')}>
        {items.map((item) => (
          <li key={item.item_id}>
            <button
              type="button"
              className="mm-chip"
              aria-pressed={picked.includes(item.item_id)}
              aria-label={t('style.pick_item_label', { label: item.label })}
              onClick={() => onToggle(item.item_id)}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>
      <div className="mm-actions">
        <button type="button" className="mm-btn mm-btn-primary" onClick={onSubmit} disabled={picked.length === 0}>
          {t('style.pick_submit')}
        </button>
      </div>
    </Screen>
  );
}

function StyleResult(props) {
  const { look, product, brand, photo, items, cart, canAddToCart, onView, onAddToCart, onFeedback } = props;
  const { t } = useI18n();
  const [feedback, setFeedback] = useState(null);
  const byId = Object.fromEntries(items.map((i) => [i.item_id, i]));
  const pairings = look.pairings.filter((p) => byId[p.item_id]);

  function vote(value) {
    if (feedback) return;
    setFeedback(value);
    onFeedback(value);
  }

  return (
    <Screen title={t('style.result_title')}>
      <p className="mm-ai-label">
        <Icon name="sparkle" size={16} /> {t('common.ai_label')}
      </p>
      <AnchorProduct product={product} brand={brand} />
      <p className="mm-advice">{look.advice}</p>
      {pairings.length > 0 && (
        <>
          <h2 className="mm-label">{t('style.your_items_title')}</h2>
          <ul className="mm-pairings">
            {pairings.map((p) => {
              const item = byId[p.item_id];
              const label = t('style.your_item', { label: item.label });
              return (
                <li key={p.item_id} className="mm-pairing">
                  <ItemCrop photo={photo} bbox={item.approx_bbox} label={label} />
                  <div>
                    <p className="mm-card-title">{label}</p>
                    <p className="mm-reason">{p.note}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {look.products.length > 0 && (
        <>
          <h2 className="mm-label">{t('style.extras_title')}</h2>
          <ul className="mm-grid">
            {look.products.map((p) => (
              <ProductCard
                key={p.sku}
                product={p}
                cartState={cart[p.sku]}
                canAddToCart={canAddToCart}
                canTryOn={false}
                onView={onView}
                onAddToCart={onAddToCart}
                onTryOn={null}
              />
            ))}
          </ul>
        </>
      )}
      <div className="mm-feedback">
        {feedback ? (
          <p className="mm-small" role="status">
            {t('results.feedback_thanks')}
          </p>
        ) : (
          <>
            <span className="mm-small" id="mm-style-feedback-prompt">
              {t('results.feedback_prompt')}
            </span>
            <div role="group" aria-labelledby="mm-style-feedback-prompt" className="mm-actions-row">
              <button type="button" className="mm-icon-btn" onClick={() => vote('up')} aria-label={t('results.feedback_up')}>
                <Icon name="up" />
              </button>
              <button type="button" className="mm-icon-btn" onClick={() => vote('down')} aria-label={t('results.feedback_down')}>
                <Icon name="down" />
              </button>
            </div>
          </>
        )}
      </div>
      <div className="mm-actions">
        <button type="button" className="mm-btn" onClick={props.onAnotherRequest}>
          {t('style.another_request')}
        </button>
        <button type="button" className="mm-btn mm-btn-ghost" onClick={props.onNewPhoto}>
          {t('style.new_photo')}
        </button>
      </div>
    </Screen>
  );
}

const BACK = { intro: null, capture: 'intro', pick: 'capture', result: 'request', error: 'capture' };

/**
 * Props: sku, config, client, cart, canAddToCart, onView(product, lookId),
 * onAddToCart(product, lookId), onLook(lookId|null), onClose(), backRef (set
 * to this flow's Back handler, which the shared Header calls).
 */
export default function StyleOwned(props) {
  const { sku, config, client, cart, canAddToCart, onLook, onClose, backRef, insights, beforeScan } = props;
  const { t, lang } = useI18n();
  const [step, setStep] = useState('loading');
  const [product, setProduct] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [recognition, setRecognition] = useState(null);
  const [picked, setPicked] = useState([]);
  const [request, setRequest] = useState({ occasion: null, text: '' });
  const [look, setLook] = useState(null);
  const [error, setError] = useState(null);
  const brand = config && config.brand_name;
  const enabled = Boolean(config && config.features && config.features.style_owned);

  const load = useCallback(async () => {
    setStep('loading');
    if (!enabled) {
      setStep('unavailable');
      return;
    }
    try {
      setProduct(await client.product(sku));
      setStep('intro');
    } catch (err) {
      if (err && err.code === 'sku_not_found') setStep('unavailable');
      else {
        setError(toError(err, 'load'));
        setStep('error');
      }
    }
  }, [client, sku, enabled]);

  useEffect(() => {
    load();
  }, [load]);

  // The photo URL is released when the flow closes.
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  const fail = useCallback((err, at) => {
    setError(toError(err, at));
    setStep('error');
  }, []);

  const scan = useCallback(
    async (p) => {
      setStep('scanning');
      setLook(null);
      onLook(null);
      try {
        if (beforeScan) await beforeScan();
        const rec = await client.recognize(p.blob, lang);
        setRecognition(rec);
        setPicked(rec.items.map((i) => i.item_id));
        setStep(rec.items.length === 1 ? 'request' : 'pick');
      } catch (err) {
        fail(err, 'scan');
      }
    },
    [client, lang, fail, onLook, beforeScan]
  );

  const onFile = useCallback(
    async (file) => {
      try {
        const p = await prepareImage(file);
        setPhoto(p);
        await scan(p);
      } catch (err) {
        fail(err, 'scan');
      }
    },
    [scan, fail]
  );

  const runStyle = useCallback(
    async ({ occasion, text }) => {
      setRequest({ occasion, text });
      setStep('styling');
      const chip = occasion ? t(`occasions.${occasion}`) : '';
      const combined = (chip && text ? `${chip}. ${text}` : chip || text).trim();
      try {
        const all = recognition.items.length;
        const next = await client.style({
          recognitionToken: recognition.recognition_token,
          anchorSku: sku,
          itemIds: picked.length < all ? picked : undefined,
          requestText: combined,
          lang,
        });
        setLook(next);
        onLook(next.look_id);
        setStep('result');
      } catch (err) {
        if (err && err.code === 'sku_not_found') setStep('unavailable');
        else fail(err, 'style');
      }
    },
    [client, sku, recognition, picked, lang, t, fail, onLook]
  );

  const onErrorAction = useCallback(() => {
    if (!error) return;
    if (error.action === 'retry_load') load();
    else if ((error.action === 'rescan' || error.action === 'retry_scan') && photo) scan(photo);
    else if (error.action === 'retry_style' && recognition) runStyle(request);
    else setStep('capture');
  }, [error, photo, recognition, request, load, scan, runStyle]);

  const back = useCallback(() => {
    if (step === 'request') {
      setStep(recognition && recognition.items.length > 1 ? 'pick' : 'capture');
      return;
    }
    const to = BACK[step];
    if (to) setStep(to);
    else onClose();
  }, [step, recognition, onClose]);
  if (backRef) backRef.current = back;

  const lookId = look && look.look_id;
  switch (step) {
    case 'loading':
      return <Loading kind="boot" />;
    case 'unavailable':
      return (
        <Screen title={t('style.unavailable_title')} subtitle={t('style.unavailable_body')} className="mm-center">
          <div className="mm-state-icon" aria-hidden="true">
            <Icon name="alert" size={32} />
          </div>
          <div className="mm-actions">
            <button type="button" className="mm-btn mm-btn-primary" onClick={onClose}>
              {t('common.close')}
            </button>
          </div>
        </Screen>
      );
    case 'intro':
      return (
        <Screen title={t('style.title')} subtitle={t('style.subtitle', { product: product.name })}>
          <AnchorProduct product={product} brand={brand} />
          <p className="mm-small">{t('intro.ai_disclosure')}</p>
          <p className="mm-small">{t('style.photo_privacy')}</p>
          {config && config.min_age ? <p className="mm-small">{t('intro.min_age', { age: config.min_age })}</p> : null}
          {config && isHttp(config.privacy_url) && (
            <p className="mm-small">
              <a href={config.privacy_url} target="_blank" rel="noopener noreferrer">
                {t('intro.privacy_link')}
              </a>
            </p>
          )}
          <div className="mm-actions">
            <button type="button" className="mm-btn mm-btn-primary" onClick={() => setStep('capture')}>
              {t('style.start')}
            </button>
          </div>
        </Screen>
      );
    case 'capture':
      return (
        <Capture
          onFile={onFile}
          onCaptured={(p) => {
            setPhoto(p);
            scan(p);
          }}
          onError={(e) => fail(e, 'scan')}
          insights={insights}
        />
      );
    case 'scanning':
      return <Loading kind="scanning" photo={photo} />;
    case 'pick':
      return (
        <Pick
          photo={photo}
          items={recognition.items}
          picked={picked}
          product={product}
          onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
          onSubmit={() => setStep('request')}
        />
      );
    case 'request':
      return (
        <Request
          item={{ label: product.name }}
          initialOccasion={request.occasion}
          initialText={request.text}
          onSubmit={runStyle}
        />
      );
    case 'styling':
      return (
        <section className="mm-screen" aria-busy="true">
          <p className="mm-status" role="status" aria-live="polite">
            {t('style.styling')}
          </p>
          <div aria-hidden="true">
            <div className="mm-skeleton mm-skeleton-title" />
            <div className="mm-skeleton mm-skeleton-line" />
            <div className="mm-skeleton mm-skeleton-line short" />
          </div>
        </section>
      );
    case 'result':
      return (
        <StyleResult
          look={look}
          product={product}
          brand={brand}
          photo={photo}
          items={recognition.items}
          cart={cart}
          canAddToCart={canAddToCart}
          onView={(p) => props.onView(p, lookId)}
          onAddToCart={(p) => props.onAddToCart(p, lookId)}
          onFeedback={(value) => client.event('feedback', { lookId, value })}
          onAnotherRequest={() => setStep('request')}
          onNewPhoto={() => setStep('capture')}
        />
      );
    default:
      return <ErrorState error={error || { code: 'internal_error', action: 'retry_load' }} onAction={onErrorAction} />;
  }
}
