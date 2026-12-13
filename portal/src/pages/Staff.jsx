import { useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, CopyBox, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDate } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { valueLabel, t } from '../lib/i18n.jsx';

// [role, i18n key of its name, i18n key of what it may do]
const ROLES = [
  ['viewer', 'roleName.viewer', 'staff.viewerText'],
  ['admin', 'roleName.admin', 'staff.adminText'],
  ['owner', 'roleName.owner', 'staff.ownerText'],
];

function InviteResult({ result, onClose }) {
  return (
    <div className="reveal" role="status">
      <p className="eyebrow">{t('staff.invitation')}</p>
      {result.email_sent ? (
        <p>{t('staff.emailed', { email: <strong>{result.user.email}</strong> })}</p>
      ) : (
        <>
          <p>{t('staff.notSent', { email: <strong>{result.user.email}</strong> })}</p>
          <CopyBox value={result.invite_url} label={t('staff.inviteLink')} />
        </>
      )}
      <Button type="button" variant="ghost" onClick={onClose}>
        {t('ui.done')}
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
      <PageHeader eyebrow={t('nav.staff')} title={t('staff.title')}>
        {ROLES.map(([key, name, text]) => (
          <span key={key} className="role-line">
            <strong>{t(name)}</strong> {t(text)}
          </span>
        ))}
      </PageHeader>

      {result && <InviteResult result={result} onClose={() => setResult(null)} />}

      <Section id="s-invite" title={t('staff.invite')}>
        <form className="toolbar" onSubmit={invite}>
          <Field label={t('auth.workEmail')}>
            {(id) => <input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
          </Field>
          <Field label={t('ui.name')} hint={t('ui.optional')}>
            {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />}
          </Field>
          <Field label={t('staff.role')}>
            {(id) => (
              <select id={id} value={role} onChange={(e) => setRole(e.target.value)}>
                {ROLES.map(([key, name]) => (
                  <option key={key} value={key}>
                    {t(name)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button type="submit" busy={inviting}>
            {t('staff.send')}
          </Button>
        </form>
        <Alert error={error} />
      </Section>

      <Section id="s-list" title={t('staff.team')}>
        {users.loading && !users.data && <Loading />}
        <Alert error={users.error} />
        {users.data && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('staff.person')}</th>
                  <th scope="col">{t('staff.role')}</th>
                  <th scope="col">{t('staff.status')}</th>
                  <th scope="col">{t('staff.lastSignIn')}</th>
                  <th scope="col">
                    <span className="sr-only">{t('ui.actions')}</span>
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
                          {self && <span className="you">{t('staff.you')}</span>}
                        </span>
                        {u.name && <span className="cell-sub">{u.email}</span>}
                        {rowError?.id === u.id && <Alert error={rowError.err} />}
                      </td>
                      <td>
                        <select
                          aria-label={t('staff.roleOf', { email: u.email })}
                          value={u.role}
                          disabled={rowBusy === u.id}
                          onChange={(e) => rowAction(u.id, () => api.updateUser(u.id, { role: e.target.value }))}
                        >
                          {ROLES.map(([key, name]) => (
                            <option key={key} value={key}>
                              {t(name)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <Badge tone={u.status === 'active' ? 'ok' : u.status === 'invited' ? 'neutral' : 'warn'}>
                          {valueLabel('userStatus', u.status)}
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
                            {t('staff.resend')}
                          </button>
                        )}
                        {u.status === 'active' && !self && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={rowBusy === u.id}
                            onClick={() => rowAction(u.id, () => api.updateUser(u.id, { status: 'disabled' }))}
                          >
                            {t('staff.disable')}
                          </button>
                        )}
                        {u.status === 'disabled' && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={rowBusy === u.id}
                            onClick={() => rowAction(u.id, () => api.updateUser(u.id, { status: 'active' }))}
                          >
                            {t('staff.enable')}
                          </button>
                        )}
                        {!self && (
                          <ConfirmButton
                            confirmLabel={t('ui.remove')}
                            busy={rowBusy === u.id}
                            onConfirm={() => rowAction(u.id, () => api.removeUser(u.id))}
                          >
                            {t('ui.remove')}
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
        <p className="hint">{t('staff.hint')}</p>
      </Section>
    </>
  );
}
