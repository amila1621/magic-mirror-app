import { useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, CopyBox, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { formatDate, formatDateTime } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { valueLabel, t } from '../lib/i18n.jsx';

// i18n keys per key kind.
const KINDS = {
  widget: { fresh: 'keys.newWidget', note: 'keys.widgetNote' },
  server: { fresh: 'keys.newServer', note: 'keys.serverNote' },
};

export default function Keys() {
  const keys = useLoad(() => api.keys(), []);
  const [kind, setKind] = useState('widget');
  const [label, setLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(null); // shown once, never stored
  const [error, setError] = useState(null);
  const [revoking, setRevoking] = useState(null);

  async function create(event) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const key = await api.createKey(kind, label.trim() || undefined);
      setCreated(key);
      setLabel('');
      keys.reload();
    } catch (err) {
      setError(err);
    } finally {
      setCreating(false);
    }
  }

  async function revoke(prefix) {
    setRevoking(prefix);
    setError(null);
    try {
      await api.revokeKey(prefix);
      keys.reload();
    } catch (err) {
      setError(err);
    } finally {
      setRevoking(null);
    }
  }

  const active = (keys.data || []).filter((k) => !k.revoked_at);
  const revoked = (keys.data || []).filter((k) => k.revoked_at);

  return (
    <>
      <PageHeader eyebrow={t('nav.keys')} title={t('keys.title')}>
        {t('keys.lede')}
      </PageHeader>

      {created && (
        <div className="reveal" role="status">
          <p className="eyebrow">{t(KINDS[created.kind].fresh)}</p>
          <p>{t('keys.copyNow')}</p>
          <CopyBox value={created.key} label={t('keys.newKey')} />
          <Button type="button" variant="ghost" onClick={() => setCreated(null)}>
            {t('keys.copied')}
          </Button>
        </div>
      )}

      <Section id="k-new" title={t('keys.create')}>
        <form className="toolbar" onSubmit={create}>
          <Field label={t('keys.type')}>
            {(id) => (
              <select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="widget">{t('keys.widgetOption')}</option>
                <option value="server">{t('keys.serverOption')}</option>
              </select>
            )}
          </Field>
          <Field label={t('keys.label')} hint={t('keys.labelHint')}>
            {(id) => <input id={id} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} />}
          </Field>
          <Button type="submit" busy={creating}>
            {t('keys.createButton')}
          </Button>
        </form>
        <p className="hint">{t(KINDS[kind].note)}</p>
        <Alert error={error} />
      </Section>

      <Section id="k-list" title={t('keys.active')}>
        {keys.loading && !keys.data && <Loading />}
        <Alert error={keys.error} />
        {keys.data && active.length === 0 && <p className="empty">{t('keys.none')}</p>}
        {active.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('keys.key')}</th>
                  <th scope="col">{t('keys.type')}</th>
                  <th scope="col">{t('keys.created')}</th>
                  <th scope="col">{t('keys.lastUsed')}</th>
                  <th scope="col">
                    <span className="sr-only">{t('ui.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {active.map((k) => (
                  <tr key={k.key_prefix}>
                    <td>
                      <span className="cell-title mono">
                        {k.kind === 'server' ? 'mm_srv_' : 'mm_pub_'}
                        {k.key_prefix}_…
                      </span>
                      {k.label && <span className="cell-sub">{k.label}</span>}
                    </td>
                    <td>
                      <Badge tone={k.kind === 'server' ? 'warn' : 'neutral'}>{valueLabel('keyKind', k.kind)}</Badge>
                    </td>
                    <td>{formatDate(k.created_at)}</td>
                    <td>{k.last_used_at ? formatDateTime(k.last_used_at) : t('ui.never')}</td>
                    <td className="actions">
                      <ConfirmButton
                        confirmLabel={t('keys.revokeNow')}
                        busy={revoking === k.key_prefix}
                        onConfirm={() => revoke(k.key_prefix)}
                      >
                        {t('keys.revoke')}
                      </ConfirmButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {revoked.length > 0 && (
        <Section id="k-old" title={t('keys.revoked')}>
          <ul className="quiet-list">
            {revoked.map((k) => (
              <li key={k.key_prefix}>
                <span className="mono">{k.key_prefix}</span> · {valueLabel('keyKind', k.kind)} · {t('keys.revokedOn', { date: formatDate(k.revoked_at) })}
                {k.label ? ` · ${k.label}` : ''}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
