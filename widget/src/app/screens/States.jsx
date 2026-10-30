import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.js';
import Screen from '../components/Screen.jsx';
import Icon from '../components/Icon.jsx';

/** Loading: skeletons shaped like the screen that follows. */
export function Loading({ kind, photo }) {
  const { t } = useI18n();
  const scanning = kind === 'scanning' || kind === 'finding_other';
  const message =
    kind === 'finding_other'
      ? t('select.finding_other')
      : kind === 'scanning'
        ? t('states.scanning')
        : kind === 'matching'
          ? t('states.matching')
          : t('common.loading');
  return (
    <section className="mm-screen" aria-busy="true">
      <p className="mm-status" role="status" aria-live="polite">
        {message}
      </p>
      {scanning && photo && (
        <div className="mm-photo mm-scanning" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
          <img src={photo.url} alt="" />
        </div>
      )}
      {kind === 'matching' && (
        <ul className="mm-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="mm-card mm-skeleton-card">
              <div className="mm-card-media mm-skeleton" />
              <div className="mm-card-body">
                <div className="mm-skeleton mm-skeleton-line" />
                <div className="mm-skeleton mm-skeleton-line short" />
              </div>
            </li>
          ))}
        </ul>
      )}
      {kind === 'boot' && (
        <div aria-hidden="true">
          <div className="mm-skeleton mm-skeleton-title" />
          <div className="mm-skeleton mm-skeleton-line" />
          <div className="mm-skeleton mm-skeleton-line short" />
        </div>
      )}
    </section>
  );
}

/** "Find other items" found nothing new; the previous items are still shown. */
export function NoOtherNotice() {
  const { t } = useI18n();
  return (
    <div className="mm-note" role="status">
      <Icon name="search" size={20} />
      <div>
        <p className="mm-note-title">{t('select.no_other_title')}</p>
        <p className="mm-note-body">{t('select.no_other_body')}</p>
      </div>
    </div>
  );
}

/** Empty: /match returned empty_reason "no_candidates". */
export function EmptyState({ onAnotherRequest, onAnotherItem }) {
  const { t } = useI18n();
  return (
    <Screen title={t('states.empty_title')} subtitle={t('states.empty_body')} className="mm-center">
      <div className="mm-state-icon" aria-hidden="true">
        <Icon name="search" size={32} />
      </div>
      <div className="mm-actions">
        <button type="button" className="mm-btn mm-btn-primary" onClick={onAnotherRequest}>
          {t('results.another_request')}
        </button>
        <button type="button" className="mm-btn" onClick={onAnotherItem}>
          {t('results.another_item')}
        </button>
      </div>
    </Screen>
  );
}

// API error code -> message key in widget.errors.
const MESSAGE = {
  offline: 'offline',
  no_garment: 'no_garment',
  invalid_image: 'invalid_image',
  unsupported_media_type: 'invalid_image',
  image_too_large: 'image_too_large',
  quota_exceeded: 'quota_exceeded',
  rate_limited: 'rate_limited',
  recognition_expired: 'recognition_expired',
  recognition_invalid: 'recognition_expired',
  recognition_mismatch: 'recognition_expired',
  item_not_found: 'recognition_expired',
  match_limit: 'match_limit',
  ai_unavailable: 'ai_unavailable',
  invalid_key: 'unavailable',
  wrong_key_kind: 'unavailable',
  origin_not_allowed: 'unavailable',
  brand_inactive: 'unavailable',
  b2b_disabled: 'unavailable',
  feature_disabled: 'unavailable',
};

const ACTION_LABEL = {
  new_photo: 'errors.action_new_photo',
  rescan: 'errors.action_rescan',
};

/** Error: what happened and the one thing to do next. */
export function ErrorState({ error, onAction }) {
  const { t } = useI18n();
  const key = MESSAGE[error.code] || 'generic';
  const [wait, setWait] = useState(error.code === 'rate_limited' && error.retryAfter ? error.retryAfter : 0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  return (
    <Screen title={t(`errors.${key}_title`)} subtitle={t(`errors.${key}_body`)} className="mm-center">
      <div className="mm-state-icon" aria-hidden="true">
        <Icon name="alert" size={32} />
      </div>
      {wait > 0 && (
        <p className="mm-small">
          {t('errors.rate_limited_wait', { seconds: wait })}
        </p>
      )}
      {error.action && (
        <div className="mm-actions">
          <button type="button" className="mm-btn mm-btn-primary" onClick={onAction} disabled={wait > 0}>
            {t(ACTION_LABEL[error.action] || 'errors.action_retry')}
          </button>
        </div>
      )}
    </Screen>
  );
}
