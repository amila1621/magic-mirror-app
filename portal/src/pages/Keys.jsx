import { useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, CopyBox, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { formatDate, formatDateTime } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';

const KINDS = {
  widget: {
    label: 'Widget key',
    note: 'Public. Goes in the script tag on your product pages. Only works on your allowed websites.',
  },
  server: {
    label: 'Server key',
    note: 'Secret. For your backend only (usage and analytics API). Never put it in a web page or an app.',
  },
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
      <PageHeader eyebrow="API keys" title="Keys to your mirror">
        Each key is shown in full once, when you create it. Revoking a key stops it at once; widget sessions already
        open run out within two hours.
      </PageHeader>

      {created && (
        <div className="reveal" role="status">
          <p className="eyebrow">New {KINDS[created.kind].label.toLowerCase()}</p>
          <p>Copy it now. It will not be shown again.</p>
          <CopyBox value={created.key} label="New API key" />
          <Button type="button" variant="ghost" onClick={() => setCreated(null)}>
            I have copied it
          </Button>
        </div>
      )}

      <Section id="k-new" title="Create a key">
        <form className="toolbar" onSubmit={create}>
          <Field label="Type">
            {(id) => (
              <select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="widget">Widget key (public)</option>
                <option value="server">Server key (secret)</option>
              </select>
            )}
          </Field>
          <Field label="Label" hint="Optional, e.g. “Shopify live”.">
            {(id) => <input id={id} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} />}
          </Field>
          <Button type="submit" busy={creating}>
            Create key
          </Button>
        </form>
        <p className="hint">{KINDS[kind].note}</p>
        <Alert error={error} />
      </Section>

      <Section id="k-list" title="Active keys">
        {keys.loading && !keys.data && <Loading />}
        <Alert error={keys.error} />
        {keys.data && active.length === 0 && <p className="empty">No active keys.</p>}
        {active.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Key</th>
                  <th scope="col">Type</th>
                  <th scope="col">Created</th>
                  <th scope="col">Last used</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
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
                      <Badge tone={k.kind === 'server' ? 'warn' : 'neutral'}>{k.kind}</Badge>
                    </td>
                    <td>{formatDate(k.created_at)}</td>
                    <td>{k.last_used_at ? formatDateTime(k.last_used_at) : 'Never'}</td>
                    <td className="actions">
                      <ConfirmButton
                        confirmLabel="Revoke now"
                        busy={revoking === k.key_prefix}
                        onConfirm={() => revoke(k.key_prefix)}
                      >
                        Revoke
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
        <Section id="k-old" title="Revoked">
          <ul className="quiet-list">
            {revoked.map((k) => (
              <li key={k.key_prefix}>
                <span className="mono">{k.key_prefix}</span> · {k.kind} · revoked {formatDate(k.revoked_at)}
                {k.label ? ` · ${k.label}` : ''}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
