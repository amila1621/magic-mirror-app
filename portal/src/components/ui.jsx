import { useEffect, useId, useState } from 'react';
import { has, locale, t } from '../lib/i18n.jsx';

// API error codes with a text of our own (en.js / fi.js "error.<code>"); any
// other code shows the server's message. validation_error is left out on
// purpose: its server message names the field at fault.
export function errorText(error) {
  if (!error) return null;
  if (error.code === 'rate_limited' || error.status === 429) {
    const wait = error.retryAfter ? ` ${t('error.retryIn', { seconds: error.retryAfter })}` : '';
    return `${t('error.rateLimited')}${wait}`;
  }
  if (error.code && has(`error.${error.code}`)) return t(`error.${error.code}`);
  return error.message || t('error.generic');
}

export function Alert({ error, tone = 'error', children }) {
  const text = error ? errorText(error) : children;
  if (!text) return null;
  return (
    <p className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {text}
    </p>
  );
}

export function PageHeader({ eyebrow, title, children }) {
  return (
    <header className="page-header">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {children && <div className="page-lede">{children}</div>}
    </header>
  );
}

export function Section({ title, aside, children, id }) {
  return (
    <section className="section" aria-labelledby={id}>
      <div className="section-head">
        <h2 id={id}>{title}</h2>
        {aside && <p className="section-aside">{aside}</p>}
      </div>
      <div className="section-body">{children}</div>
    </section>
  );
}

export function Field({ label, hint, error, children, wide }) {
  const id = useId();
  const child = typeof children === 'function' ? children(id) : children;
  return (
    <div className={`field${wide ? ' field-wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {child}
      {hint && !error && <p className="hint">{hint}</p>}
      {error && <p className="hint hint-error">{error}</p>}
    </div>
  );
}

export function Button({ variant = 'primary', busy, children, ...props }) {
  return (
    <button className={`btn btn-${variant}`} disabled={busy || props.disabled} {...props}>
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Loading({ label = t('ui.loading') }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}…
    </div>
  );
}

/** A stat set as a large serif numeral on a ledger rule. */
export function Figure({ label, value, note }) {
  return (
    <div className="figure">
      <span className="figure-value">{value}</span>
      <span className="figure-label">{label}</span>
      {note && <span className="figure-note">{note}</span>}
    </div>
  );
}

export function Meter({ count, limit, hard }) {
  const pct = limit > 0 ? Math.min(100, Math.round((count / limit) * 100)) : 0;
  const level = pct >= 100 ? 'full' : pct >= 80 ? 'high' : 'ok';
  return (
    <div className={`meter meter-${level}`}>
      <div className="meter-track" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={count}>
        <div className="meter-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="meter-text">
        {t('ui.meter', { count: count.toLocaleString(locale()), limit: limit.toLocaleString(locale()) })}
        {' · '}
        {hard ? t('ui.hardLimit') : t('ui.softLimit')}
      </span>
    </div>
  );
}

export function CopyBox({ value, label }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="copybox">
      <code aria-label={label}>{value}</code>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            // Clipboard blocked: the value is selectable.
          }
        }}
      >
        {copied ? t('ui.copied') : t('ui.copy')}
      </button>
    </div>
  );
}

/** Two-step inline confirmation instead of a browser dialog. */
export function ConfirmButton({ children, confirmLabel = t('ui.confirm'), onConfirm, busy, variant = 'danger' }) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button type="button" className={`btn btn-ghost btn-${variant}-text`} onClick={() => setArmed(true)}>
        {children}
      </button>
    );
  }
  return (
    <span className="confirm">
      <Button
        type="button"
        variant={variant}
        busy={busy}
        onClick={async () => {
          await onConfirm();
          setArmed(false);
        }}
      >
        {confirmLabel}
      </Button>
      <button type="button" className="btn btn-ghost" onClick={() => setArmed(false)}>
        Cancel
      </button>
    </span>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
