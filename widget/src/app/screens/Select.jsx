import { useI18n } from '../i18n/index.js';
import Screen from '../components/Screen.jsx';
import { NoOtherNotice } from './States.jsx';

/**
 * Screen 3: tap an item on the photo (bbox outlines) or in the chip list.
 * onFindOther (null when no retries are left) re-scans the same photo for
 * items not in this list.
 */
export default function Select({ photo, items, onSelect, noOther, onFindOther }) {
  const { t } = useI18n();
  const boxed = items.filter((i) => i.approx_bbox);
  return (
    <Screen title={t('select.title')} subtitle={t('select.hint')}>
      {noOther && <NoOtherNotice />}
      {photo && (
        <div className="mm-photo" style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
          <img src={photo.url} alt={t('select.photo_alt')} />
          {boxed.map((item) => {
            const b = item.approx_bbox;
            return (
              <button
                key={item.item_id}
                type="button"
                className="mm-bbox"
                style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
                onClick={() => onSelect(item)}
                aria-label={t('select.item_button', { label: item.label })}
                tabIndex={-1}
              >
                <span className="mm-bbox-label" aria-hidden="true">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <ul className="mm-chips" aria-label={t('select.title')}>
        {items.map((item) => (
          <li key={item.item_id}>
            <button
              type="button"
              className="mm-chip"
              onClick={() => onSelect(item)}
              aria-label={t('select.item_button', { label: item.label })}
            >
              {item.colours[0] && item.colours[0].hex && (
                <span className="mm-swatch" style={{ background: item.colours[0].hex }} aria-hidden="true" />
              )}
              {item.label}
            </button>
          </li>
        ))}
      </ul>
      {onFindOther && (
        <div className="mm-actions">
          <button type="button" className="mm-btn" onClick={onFindOther}>
            {t('select.find_other')}
          </button>
        </div>
      )}
    </Screen>
  );
}
