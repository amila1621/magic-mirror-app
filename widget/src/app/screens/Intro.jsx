import { useI18n } from '../i18n/index.js';
import Screen from '../components/Screen.jsx';
import Icon from '../components/Icon.jsx';

/** Screen 1: AI disclosure, minimum age, privacy link, Start. */
export default function Intro({ config, onStart }) {
  const { t } = useI18n();
  const privacy = config.privacy_url && /^https?:\/\//.test(config.privacy_url) ? config.privacy_url : null;
  return (
    <Screen title={t('intro.title')} subtitle={t('intro.subtitle', { brand: config.brand_name })}>
      <ul className="mm-notes">
        <li>
          <Icon name="sparkle" />
          <span>{t('intro.ai_disclosure')}</span>
        </li>
        <li>
          <Icon name="image" />
          <span>{t('intro.photo_privacy')}</span>
        </li>
        <li>
          <Icon name="check" />
          <span>{t('intro.min_age', { age: config.min_age })}</span>
        </li>
      </ul>
      {privacy && (
        <p className="mm-small">
          <a href={privacy} target="_blank" rel="noopener noreferrer">
            {t('intro.privacy_link')}
          </a>
        </p>
      )}
      <div className="mm-actions">
        <button type="button" className="mm-btn mm-btn-primary" onClick={onStart}>
          {t('intro.start')}
        </button>
      </div>
    </Screen>
  );
}
