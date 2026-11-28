/*
 * Try-on views (plan 6.2 step 7): consent sheet, person photo, waiting,
 * result, error. Presentational only; TryOn.jsx owns the flow. Every view is a
 * Screen keyed by step, so focus moves to its heading when the step changes.
 */
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.js';
import Screen from '../components/Screen.jsx';
import Icon from '../components/Icon.jsx';

const TITLE_ID = 'mm-tryon-title';
const isHttp = (url) => typeof url === 'string' && /^https?:\/\//.test(url);

/** The product being tried on: thumbnail and name. */
function ProductLine({ product }) {
  const { t } = useI18n();
  return (
    <div className="mm-tryon-product">
      {isHttp(product.image_url) && <img src={product.image_url} alt="" width="48" height="64" />}
      <span>{t('tryon.trying', { name: product.name })}</span>
    </div>
  );
}

/** Consent before the first try-on of a session. */
export function ConsentView({ product, config, notice, busy, failed, onAgree, onCancel }) {
  const { t } = useI18n();
  const privacy = config.privacy_url && /^https?:\/\//.test(config.privacy_url) ? config.privacy_url : null;
  return (
    <Screen key="consent" titleId={TITLE_ID} title={t('tryon.consent_title')} subtitle={t('tryon.consent_intro', { name: product.name })}>
      {notice && (
        <div className="mm-note" role="status">
          <Icon name="alert" size={20} />
          <p className="mm-note-title">{t(notice === 'changed' ? 'tryon.consent_changed' : 'tryon.consent_again')}</p>
        </div>
      )}
      <ul className="mm-notes">
        <li>
          <Icon name="sparkle" />
          <span>{t('tryon.consent_partner')}</span>
        </li>
        <li>
          <Icon name="image" />
          <span>{t('tryon.consent_not_stored')}</span>
        </li>
        <li>
          <Icon name="check" />
          <span>{t('tryon.consent_age', { age: config.min_age })}</span>
        </li>
      </ul>
      {privacy && (
        <p className="mm-small">
          <a href={privacy} target="_blank" rel="noopener noreferrer">
            {t('intro.privacy_link')}
          </a>
        </p>
      )}
      {failed && (
        <p className="mm-small mm-notice" role="alert">
          <Icon name="alert" size={16} /> {t('tryon.consent_failed')}
        </p>
      )}
      <div className="mm-actions">
        <button type="button" className="mm-btn mm-btn-primary" onClick={onAgree} disabled={busy} aria-busy={busy}>
          {t('tryon.agree')}
        </button>
        <button type="button" className="mm-btn" onClick={onCancel}>
          {t('tryon.cancel')}
        </button>
      </div>
    </Screen>
  );
}

/** Person photo: camera or gallery, or the photo used for the last try-on. */
export function PhotoView({ product, person, busy, onFile, onSamePhoto }) {
  const { t } = useI18n();
  function pick(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) onFile(file);
  }
  return (
    <Screen key="photo" titleId={TITLE_ID} title={t('tryon.photo_title')} subtitle={t('tryon.photo_hint')}>
      <ProductLine product={product} />
      <div className="mm-note">
        <Icon name="person" size={20} />
        <p className="mm-note-body">{t('tryon.photo_clothes_tip')}</p>
      </div>
      <div className="mm-actions">
        {person && (
          <button type="button" className="mm-btn mm-btn-primary" onClick={onSamePhoto} disabled={busy}>
            <img className="mm-tryon-thumb" src={person.url} alt="" width="28" height="28" />
            <span>{t('tryon.same_photo')}</span>
          </button>
        )}
        <label className={`mm-btn${person ? '' : ' mm-btn-primary'} mm-file${busy ? ' is-disabled' : ''}`}>
          <Icon name="camera" />
          <span>{t('capture.take_photo')}</span>
          <input type="file" accept="image/*" capture="user" onChange={pick} disabled={busy} />
        </label>
        <label className={`mm-btn mm-file${busy ? ' is-disabled' : ''}`}>
          <Icon name="image" />
          <span>{t('capture.choose_photo')}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/*" onChange={pick} disabled={busy} />
        </label>
      </div>
      <p className="mm-small">{t('tryon.photo_privacy')}</p>
      {busy && (
        <p className="mm-small" role="status" aria-live="polite">
          {t('capture.processing')}
        </p>
      )}
    </Screen>
  );
}

// Elapsed seconds -> progress message. Try-on usually takes 30-120 s.
const STAGES = [
  [0, 'tryon.waiting_sending'],
  [8, 'tryon.waiting_fitting'],
  [50, 'tryon.waiting_long'],
];

/** Waiting for /tryon: staged progress text, the photo, cancel. */
export function WaitingView({ product, person, onCancel }) {
  const { t } = useI18n();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const stage = STAGES.filter(([from]) => seconds >= from).pop()[1];
  return (
    <Screen key="waiting" titleId={TITLE_ID} title={t('tryon.waiting_title')} subtitle={t('tryon.waiting_note')}>
      <section aria-busy="true">
        <p className="mm-status" role="status" aria-live="polite">
          {t(stage, { name: product.name })}
        </p>
        <div className="mm-progress" aria-hidden="true">
          <span />
        </div>
        {person && (
          <div className="mm-photo mm-scanning mm-tryon-photo" style={{ aspectRatio: `${person.width} / ${person.height}` }}>
            <img src={person.url} alt="" />
          </div>
        )}
      </section>
      <div className="mm-actions">
        <button type="button" className="mm-btn" onClick={onCancel}>
          {t('tryon.cancel')}
        </button>
      </div>
    </Screen>
  );
}

/** The generated image (blob: URL in memory), AI label, add to cart, next steps. */
export function ResultView({ product, image, cartState, canAddToCart, onAddToCart, onAnother, onDone, direct }) {
  const { t } = useI18n();
  return (
    <Screen key="result" titleId={TITLE_ID} title={t('tryon.result_title')}>
      <p className="mm-ai-label mm-tryon-ai">
        <Icon name="sparkle" size={16} /> {t('tryon.ai_generated')}
      </p>
      <figure className="mm-tryon-result" style={{ aspectRatio: `${image.width} / ${image.height}` }}>
        <img src={image.url} alt={t('tryon.result_alt', { name: product.name })} width={image.width} height={image.height} />
      </figure>
      <p className="mm-small">{t('tryon.result_note')}</p>
      <div className="mm-actions">
        {canAddToCart && (
          <button
            type="button"
            className="mm-btn mm-btn-primary"
            onClick={() => onAddToCart(product)}
            disabled={cartState === 'pending' || cartState === 'added'}
            aria-busy={cartState === 'pending'}
            aria-label={cartState ? undefined : t('results.add_to_cart_label', { name: product.name })}
          >
            {cartState === 'pending' ? t('results.adding') : cartState === 'added' ? t('results.added') : t('results.add_to_cart')}
          </button>
        )}
        <button type="button" className="mm-btn" onClick={onAnother}>
          {t(direct ? 'errors.action_new_photo' : 'tryon.another_item')}
        </button>
        <button type="button" className="mm-btn mm-btn-ghost" onClick={onDone}>
          {t(direct ? 'common.close' : 'tryon.done')}
        </button>
      </div>
      {cartState === 'failed' && (
        <p className="mm-small mm-notice" role="status">
          <Icon name="alert" size={16} /> {t('results.add_failed')}
        </p>
      )}
    </Screen>
  );
}

// Error code -> [message key prefix, actions]. Actions: retry (same photo),
// photo (pick a new photo), another (back to the look to pick another item),
// done (back to the look).
const ERRORS = {
  not_tryable: ['tryon.errors.not_tryable', ['another']],
  sku_not_found: ['tryon.errors.not_tryable', ['another']],
  quota_exceeded: ['tryon.errors.busy', ['done']],
  tryon_capacity: ['tryon.errors.busy', ['done']],
  tryon_daily_limit: ['tryon.errors.daily', ['done']],
  feature_disabled: ['tryon.errors.off', ['done']],
  // On try-on, invalid_image also covers the AI rejecting the pose or content.
  invalid_image: ['tryon.errors.photo', ['photo', 'done']],
  unsupported_media_type: ['errors.invalid_image', ['photo', 'done']],
  image_too_large: ['errors.image_too_large', ['photo', 'done']],
  offline: ['errors.offline', ['retry', 'done']],
  rate_limited: ['errors.rate_limited', ['retry', 'done']],
};
const FALLBACK = ['tryon.errors.unavailable', ['retry', 'done']]; // image_fetch_failed, tryon_unavailable, ...

const ACTION_LABEL = {
  retry: 'errors.action_retry',
  photo: 'errors.action_new_photo',
  another: 'tryon.another_item',
  done: 'tryon.done',
};

// direct: try-on opened from a product page. There is no look to go back to,
// so "another item" and "back to your look" both become "Close".
export function ErrorView({ code, canRetry, onAction, direct }) {
  const { t } = useI18n();
  const [key, actions] = ERRORS[code] || FALLBACK;
  const shown = [
    ...new Set(actions.filter((a) => a !== 'retry' || canRetry).map((a) => (direct && a === 'another' ? 'done' : a))),
  ];
  const label = (a) => (direct && a === 'done' ? t('common.close') : t(ACTION_LABEL[a]));
  return (
    <Screen key={`error-${code}`} titleId={TITLE_ID} title={t(`${key}_title`)} subtitle={t(`${key}_body`)} className="mm-center">
      <div className="mm-state-icon" aria-hidden="true">
        <Icon name="alert" size={32} />
      </div>
      <div className="mm-actions">
        {shown.map((a, i) => (
          <button
            key={a}
            type="button"
            className={`mm-btn${i === 0 ? ' mm-btn-primary' : ''}`}
            onClick={() => onAction(a)}
          >
            {label(a)}
          </button>
        ))}
      </div>
    </Screen>
  );
}
