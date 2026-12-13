import { useState } from 'react';
import { useI18n } from '../i18n/index.js';
import Screen from '../components/Screen.jsx';
import ItemCrop from '../components/ItemCrop.jsx';
import Icon from '../components/Icon.jsx';

function formatPrice(price, currency, lang) {
  if (price === null || price === undefined || !currency) return null;
  const n = Number(price);
  if (!Number.isFinite(n)) return null;
  try {
    return new Intl.NumberFormat(lang, { style: 'currency', currency }).format(n);
  } catch {
    return `${price} ${currency}`;
  }
}

const isHttp = (url) => typeof url === 'string' && /^https?:\/\//.test(url);

export function ProductCard({ product, cartState, canAddToCart, canTryOn, onView, onAddToCart, onTryOn }) {
  const { t, lang } = useI18n();
  // AI reason when present; otherwise the deterministic fallback reason key.
  const reason = product.reason || (product.reason_key ? t(`reasons.${product.reason_key}`) : null);
  const price = formatPrice(product.price, product.currency, lang);
  const url = isHttp(product.url) ? product.url : null;
  // Brand fit note: a translated shift label and the brand's own short note.
  const fit = product.fit
    ? [product.fit.shift ? t(`fit.${product.fit.shift}`) : null, product.fit.note || null]
        .filter(Boolean)
        .join(' · ')
    : '';
  return (
    <li className="mm-card">
      <div className="mm-card-media">
        {isHttp(product.image_url) && (
          <img src={product.image_url} alt={product.name} loading="lazy" width="300" height="400" />
        )}
      </div>
      <div className="mm-card-body">
        <h3 className="mm-card-title">{product.name}</h3>
        {price && <p className="mm-price">{price}</p>}
        {fit && <p className="mm-fit">{fit}</p>}
        {reason && <p className="mm-reason">{reason}</p>}
        <div className="mm-card-actions">
          {url && (
            <a
              className="mm-btn mm-btn-small"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onView(product)}
              aria-label={t('results.view_label', { name: product.name })}
            >
              {t('results.view')}
            </a>
          )}
          {canAddToCart && (
            <button
              type="button"
              className="mm-btn mm-btn-small mm-btn-primary"
              onClick={() => onAddToCart(product)}
              disabled={cartState === 'pending' || cartState === 'added'}
              aria-busy={cartState === 'pending'}
              aria-label={cartState ? undefined : t('results.add_to_cart_label', { name: product.name })}
            >
              {cartState === 'pending' ? t('results.adding') : cartState === 'added' ? t('results.added') : t('results.add_to_cart')}
            </button>
          )}
        </div>
        {canTryOn && product.tryon_available === true && (
          <button
            type="button"
            className="mm-btn mm-btn-small mm-tryon-btn"
            data-tryon-sku={product.sku}
            onClick={() => onTryOn(product)}
            aria-label={t('tryon.button_label', { name: product.name })}
          >
            <Icon name="person" size={16} />
            <span>{t('tryon.button')}</span>
          </button>
        )}
        {cartState === 'failed' && (
          <p className="mm-small mm-notice" role="status">
            <Icon name="alert" size={16} /> {t('results.add_failed')}
          </p>
        )}
      </div>
    </li>
  );
}

/** Screen 5: outfit board (CSS grid collage), product cards, feedback, next steps. */
export default function Results(props) {
  const { look, item, photo, cart, canAddToCart, onView, onAddToCart, onFeedback, onTryOn } = props;
  const { t } = useI18n();
  const [feedback, setFeedback] = useState(null);

  function vote(value) {
    if (feedback) return;
    setFeedback(value);
    onFeedback(value);
  }

  return (
    <Screen title={t('results.title')} subtitle={t('results.built_around', { label: look.item.label })}>
      <p className="mm-ai-label">
        <Icon name="sparkle" size={16} /> {t('common.ai_label')}
      </p>
      <div className="mm-board">
        <figure className="mm-board-item">
          <ItemCrop
            photo={photo}
            bbox={item && item.approx_bbox}
            label={t('results.your_item', { label: look.item.label })}
          />
          <figcaption className="mm-small">{t('results.your_item', { label: look.item.label })}</figcaption>
        </figure>
        {look.look_note && <p className="mm-look-note">{look.look_note}</p>}
      </div>
      <ul className="mm-grid">
        {look.products.map((p) => (
          <ProductCard
            key={p.sku}
            product={p}
            cartState={cart[p.sku]}
            canAddToCart={canAddToCart}
            canTryOn={Boolean(onTryOn)}
            onView={onView}
            onAddToCart={onAddToCart}
            onTryOn={onTryOn}
          />
        ))}
      </ul>
      <div className="mm-feedback">
        {feedback ? (
          <p className="mm-small" role="status">
            {t('results.feedback_thanks')}
          </p>
        ) : (
          <>
            <span className="mm-small" id="mm-feedback-prompt">
              {t('results.feedback_prompt')}
            </span>
            <div role="group" aria-labelledby="mm-feedback-prompt" className="mm-actions-row">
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
          {t('results.another_request')}
        </button>
        <button type="button" className="mm-btn mm-btn-ghost" onClick={props.onAnotherItem}>
          {t('results.another_item')}
        </button>
        <button type="button" className="mm-btn mm-btn-ghost" onClick={props.onNewPhoto}>
          {t('results.new_photo')}
        </button>
      </div>
    </Screen>
  );
}
