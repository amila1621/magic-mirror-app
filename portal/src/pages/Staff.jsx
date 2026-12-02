import { useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, CopyBox, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDate } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';

const ROLES = [
  ['viewer', 'Viewer', 'Sees analytics, usage, products and settings.'],
  ['admin', 'Admin', 'Also changes settings, keys and the catalog.'],
  ['owner', 'Owner', 'Also invites and removes staff.'],
];

function InviteResult({ result, onClose }) {
  return (
    <div className="reveal" role="status">
      <p className="eyebrow">Invitation</p>
      {result.email_sent ? (
        <p>
          We emailed an invite to <strong>{result.user.email}</strong>. The link works once and expires in 7 days.
        </p>
      ) : (
        <>
          <p>
            The email could not be sent. Pass this link to <strong>{result.user.email}</strong> yourself. It works once
            and expires in 7 days.
          </p>
          <CopyBox value={result.invite_url} label="Invite link" />
        </>
      )}
      <Button type="button" variant="ghost" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}

export default function Staff() {
  const { me } = useAuth();
  const users = useLoad(() => api.users(), []);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('viewer');
  const [inviting, setInviting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [rowBusy, setRowBusy] = useState(null);
  const [rowError, setRowError] = useState(null);

  async function invite(event) {
    event.preventDefault();
    setInviting(true);
    setError(null);
    try {
      setResult(await api.inviteUser(email.trim(), role, name.trim() || undefined));
      setEmail('');
      setName('');
      users.reload();
    } catch (err) {
      setError(err);
    } finally {
      setInviting(false);
    }
  }

  async function rowAction(id, action) {
    setRowBusy(id);
    setRowError(null);
    try {
      const out = await action();
      if (out && out.invite_url !== undefined) setResult(out);
      users.reload();
    } catch (err) {
      setRowError({ id, err });
    } finally {
      setRowBusy(null);
    }
  }

  return (
    <>
      <PageHeader eyebrow="Staff" title="Who works the mirror">
        {ROLES.map(([key, label, text]) => (
          <span key={key} className="role-line">
            <strong>{label}</strong> {text}
          </span>
        ))}
      </PageHeader>

      {result && <InviteResult result={result} onClose={() => setResult(null)} />}

      <Section id="s-invite" title="Invite a colleague">
        <form className="toolbar" onSubmit={invite}>
          <Field label="Work email">
            {(id) => <input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
          </Field>
          <Field label="Name" hint="Optional.">
            {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />}
          </Field>
          <Field label="Role">
            {(id) => (
              <select id={id} value={role} onChange={(e) => setRole(e.target.value)}>
                {ROLES.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button type="submit" busy={inviting}>
            Send invite
          </Button>
        </form>
        <Alert error={error} />
      </Section>

      <Section id="s-list" title="Team">
        {users.loading && !users.data && <Loading />}
        <Alert error={users.error} />
        {users.data && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Last sign-in</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.data.map((u) => {
                  const self = u.id === me.user.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <span className="cell-title">
                          {u.name || u.email}
                          {self && <span className="you"> (you)</span>}
                        </span>
                        {u.name && <span className="cell-sub">{u.email}</span>}
                        {rowError?.id === u.id && <Alert error={rowError.err} />}
                      </td>
                      <td>
                        <select
                          aria-label={`Role of ${u.email}`}
                          value={u.role}
                          disabled={rowBusy === u.id}
                          onChange={(e) => rowAction(u.id, () => api.updateUser(u.id, { role: e.target.value }))}
                        >
                          {ROLES.map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <Badge tone={u.status === 'active' ? 'ok' : u.status === 'invited' ? 'neutral' : 'warn'}>
                          {u.status}
                        </Badge>
                      </td>
                      <td>{u.last_login_at ? formatDate(u.last_login_at) : '—'}</td>
                      <td className="actions">
                        {u.status === 'invited' && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={rowBusy === u.id}
                            onClick={() => rowAction(u.id, () => api.resendInvite(u.id))}
                          >
                            Resend invite
                          </button>
                        )}
                        {u.status === 'active' && !self && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={rowBusy === u.id}
                            onClick={() => rowAction(u.id, () => api.updateUser(u.id, { status: 'disabled' }))}
                          >
                            Disable
                          </button>
                        )}
                        {u.status === 'disabled' && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={rowBusy === u.id}
                            onClick={() => rowAction(u.id, () => api.updateUser(u.id, { status: 'active' }))}
                          >
                            Enable
                          </button>
                        )}
                        {!self && (
                          <ConfirmButton
                            confirmLabel="Remove"
                            busy={rowBusy === u.id}
                            onConfirm={() => rowAction(u.id, () => api.removeUser(u.id))}
                          >
                            Remove
                          </ConfirmButton>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">A brand always keeps at least one active owner. Changing someone's role signs them out.</p>
      </Section>
    </>
  );
}
