const numberFormat = new Intl.NumberFormat('en-GB');

export function formatNumber(value) {
  return value === null || value === undefined ? '—' : numberFormat.format(value);
}

export function formatPercent(rate) {
  if (rate === null || rate === undefined) return '—';
  return `${(rate * 100).toFixed(rate < 0.1 ? 1 : 0)}%`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMoney(price, currency) {
  if (price === null || price === undefined) return '—';
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'EUR' }).format(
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
  if (password.length < 12) return 'Use at least 12 characters.';
  if (new TextEncoder().encode(password).length > 72) return 'That password is too long (72 bytes at most).';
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
  const words = (v) => (v || '').replaceAll('_', ' ');
  return `${words(item.main_colour)} ${words(item.sub_type || item.category)}`.trim();
}
