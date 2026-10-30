import { useState } from 'react';
import { useI18n } from '../i18n/index.js';
import Screen from '../components/Screen.jsx';
import { NoOtherNotice } from './States.jsx';

// Shown as chips; the chosen label (in the shopper's language) goes into
// request_text. The API has no occasion field.
export const OCCASION_CHIPS = ['everyday', 'work', 'party', 'date_night', 'wedding_guest', 'holiday'];
const MAX_TEXT = 240; // leaves room for the occasion label within the 300-char request_text

/**
 * Screen 4: optional occasion chip plus free text. When the photo gave a single
 * item (Select was skipped), onFindOther offers "Not this item?" to re-scan.
 */
export default function Request({ item, initialOccasion, initialText, onSubmit, noOther, onFindOther }) {
  const { t } = useI18n();
  const [occasion, setOccasion] = useState(initialOccasion || null);
  const [text, setText] = useState(initialText || '');

  function submit(event) {
    event.preventDefault();
    onSubmit({ occasion, text: text.trim() });
  }

  return (
    <Screen title={t('request.title')} subtitle={t('request.hint')}>
      {noOther && <NoOtherNotice />}
      <div className="mm-item-row">
        <p className="mm-pill">{t('request.styling_item', { label: item.label })}</p>
        {onFindOther && (
          <button
            type="button"
            className="mm-link"
            onClick={onFindOther}
            aria-label={`${t('request.not_this_item')} ${t('select.find_other')}`}
          >
            {t('request.not_this_item')}
          </button>
        )}
      </div>
      <form onSubmit={submit} className="mm-form">
        <fieldset className="mm-fieldset">
          <legend className="mm-label">{t('request.occasions_label')}</legend>
          <div className="mm-chips">
            {OCCASION_CHIPS.map((key) => (
              <button
                key={key}
                type="button"
                className="mm-chip"
                aria-pressed={occasion === key}
                onClick={() => setOccasion(occasion === key ? null : key)}
              >
                {t(`occasions.${key}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="mm-label" htmlFor="mm-request-text">
          {t('request.text_label')}
        </label>
        <textarea
          id="mm-request-text"
          className="mm-textarea"
          rows={3}
          maxLength={MAX_TEXT}
          value={text}
          placeholder={t('request.text_placeholder')}
          onChange={(e) => setText(e.target.value)}
          aria-describedby="mm-request-count"
        />
        <p id="mm-request-count" className="mm-small mm-counter">
          {t('request.counter', { count: text.length, max: MAX_TEXT })}
        </p>
        <div className="mm-actions">
          <button type="submit" className="mm-btn mm-btn-primary">
            {t('request.submit')}
          </button>
        </div>
      </form>
    </Screen>
  );
}
