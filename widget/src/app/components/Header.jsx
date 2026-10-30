import { useI18n } from '../i18n/index.js';
import Icon from './Icon.jsx';

/** Brand header: back (when possible), brand logo or name, close (when embedded). */
export default function Header({ config, onBack, onClose }) {
  const { t } = useI18n();
  const logo = config && config.branding && config.branding.logo_url;
  const safeLogo = typeof logo === 'string' && logo.startsWith('https://') ? logo : null;
  return (
    <header className="mm-header">
      <div className="mm-header-slot">
        {onBack && (
          <button type="button" className="mm-icon-btn" onClick={onBack} aria-label={t('common.back')}>
            <Icon name="back" />
          </button>
        )}
      </div>
      <div className="mm-brand">
        {config &&
          (safeLogo ? (
            <img src={safeLogo} alt={config.brand_name} className="mm-logo" height="28" />
          ) : (
            <span className="mm-brand-name">{config.brand_name}</span>
          ))}
      </div>
      <div className="mm-header-slot mm-header-end">
        {onClose && (
          <button type="button" className="mm-icon-btn" onClick={onClose} aria-label={t('common.close_label')}>
            <Icon name="close" />
          </button>
        )}
      </div>
    </header>
  );
}
