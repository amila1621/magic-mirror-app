import { getLanguage, valueLabel, locale, t } from './i18n.jsx';

export function formatNumber(value) {
  return value === null || value === undefined ? '—' : new Intl.NumberFormat(locale()).format(value);
}

export function formatPercent(rate) {
  if (rate === null || rate === undefined) return '—';
  const digits = rate < 0.1 ? 1 : 0;
  const n = new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(rate * 100);
  // Finnish writes a (no-break) space before the percent sign.
  return getLanguage() === 'fi' ? `${n}\u00a0%` : `${n}%`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(locale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMoney(price, currency) {
  if (price === null || price === undefined) return '—';
  try {
    return new Intl.NumberFormat(locale(), { style: 'currency', currency: currency || 'EUR' }).format(
      Number(price),
    );
  } catch {
    return `${price} ${currency || ''}`.trim();
  }
}

/** YYYY-MM-DD in UTC (the analytics API works in UTC dates). */
export function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

export function currentPeriod(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

export function lastPeriods(count, date = new Date()) {
  const out = [];
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  for (let i = 0; i < count; i += 1) {
    out.push(d.toISOString().slice(0, 7));
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
}

export function daysBetween(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
}

// Password rules mirror app/schemas/b2b_portal.py: 12+ characters, at most
// 72 UTF-8 bytes (bcrypt's limit, enforced rather than truncated).
export function passwordProblem(password) {
  if (password.length < 12) return t('password.tooShort');
  if (new TextEncoder().encode(password).length > 72) return t('password.tooLong');
  return null;
}

let takenToken = null;

/** Read #token=... from the URL, then remove it so it never stays in history.
 * Remembered for the page's lifetime: React's StrictMode runs initialisers
 * twice, and the second call would otherwise find the hash already gone. */
export function takeHashToken() {
  const match = /(?:^|[#&])token=([^&]+)/.exec(window.location.hash);
  if (match) {
    takenToken = decodeURIComponent(match[1]);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return takenToken;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "white shirt" from a Wardrobe Insights item (vocabulary words, _ → space). */
export function garmentLabel(item) {
  const sub = item.sub_type ? valueLabel('subType', item.sub_type) : valueLabel('category', item.category);
  return `${valueLabel('colour', item.main_colour) || ''} ${sub || ''}`.trim();
}
