import { useState } from 'react';
import { Alert, Badge, Button, CopyBox, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { formatDate } from '../lib/format.js';
import { platformApi } from '../lib/platform.js';
import { useLoad } from '../lib/useLoad.js';
import { useAdminAuth } from './adminAuth.jsx';
import { CodeField } from './AdminAuthPages.jsx';

function SetupLinkBox({ link, onClose }) {
  return (
    <div className="reveal" role="status">
      <p className="eyebrow">Setup link</p>
      <p>
        Send this to <strong>{link.admin.email}</strong> over a private channel. It works once and expires in 24 hours.
        Anyone with it can create the account, so treat it like a password.
      </p>
      <CopyBox value={link.setup_url} label="Setup link" />
      <Button type="button" variant="ghost" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}

export default function Admins() {
  const { me } = useAdminAuth();
  const admins = useLoad(() => platformApi.admins(), []);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [link, setLink] = useState(null);
  const [resetting, setResetting] = useState(null);
  const [code, setCode] = useState('');
  const [rowError, setRowError] = useState(null);

  async function invite(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setLink(await platformApi.inviteAdmin(email.trim(), name.trim() || undefined));
      setEmail('');
      setName('');
      admins.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function act(id, fn) {
    setRowError(null);
    try {
      const out = await fn();
      if (out?.setup_url) setLink(out);
      setResetting(null);
      setCode('');
      admins.reload();
    } catch (err) {
      setRowError({ id, err });
    }
  }

  return (
    <>
      <PageHeader eyebrow="Platform" title="Admins">
        People at Magic Mirror who can manage every shop. Each signs in with a password and an authenticator app.
      </PageHeader>

      {link && <SetupLinkBox link={link} onClose={() => setLink(null)} />}

      <Section id="a-new" title="Add an admin" aside="You get a setup link to pass on; nothing is emailed.">
        <form className="toolbar" onSubmit={invite}>
          <Field label="Email">
            {(id) => <input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
          </Field>
          <Field label="Name" hint="Optional.">
            {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />}
          </Field>
          <Button type="submit" busy={busy}>
            Create setup link
          </Button>
        </form>
        <Alert error={error} />
      </Section>

      <Section id="a-list" title="Team">
        {admins.loading && !admins.data && <Loading />}
        <Alert error={admins.error} />
        {admins.data && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Admin</th>
                  <th scope="col">Status</th>
                  <th scope="col">Last sign-in</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {admins.data.map((a) => {
                  const self = a.id === me.id;
                  return (
                    <tr key={a.id}>
                      <td>
                        <span className="cell-title">
                          {a.name || a.email}
                          {self && <span className="you"> (you)</span>}
                        </span>
                        {a.name && <span className="cell-sub">{a.email}</span>}
                        {rowError?.id === a.id && <Alert error={rowError.err} />}
                        {resetting === a.id && (
                          <form
                            className="inline-confirm"
                            onSubmit={(e) => {
                              e.preventDefault();
                              act(a.id, () => platformApi.resetAdmin(a.id, code));
                            }}
                          >
                            <p className="hint">
                              Clears their password and authenticator and signs them out. Confirm with your own code.
                            </p>
                            <CodeField value={code} onChange={setCode} label="Your code" />
                            <span className="confirm">
                              <Button type="submit" variant="danger" disabled={code.length !== 6}>
                                Reset account
                              </Button>
                              <button type="button" className="btn btn-ghost" onClick={() => { setResetting(null); setCode(''); }}>
                                Cancel
                              </button>
                            </span>
                          </form>
                        )}
                      </td>
                      <td>
                        <Badge tone={a.status === 'active' ? 'ok' : a.status === 'invited' ? 'neutral' : 'warn'}>{a.status}</Badge>
                      </td>
                      <td>{a.last_login_at ? formatDate(a.last_login_at) : '—'}</td>
                      <td className="actions">
                        {!self && a.status !== 'invited' && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => act(a.id, () => platformApi.updateAdmin(a.id, a.status === 'active' ? 'disabled' : 'active'))}
                          >
                            {a.status === 'active' ? 'Disable' : 'Enable'}
                          </button>
                        )}
                        {!self && (
                          <button type="button" className="btn btn-ghost btn-danger-text" onClick={() => setResetting(a.id)}>
                            {a.status === 'invited' ? 'New setup link' : 'Reset'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">
          Lost your own phone? Another admin can reset you, or run on the server:{' '}
          <span className="mono">python -m app.cli.platform_admin reset --email …</span>
        </p>
      </Section>
    </>
  );
}
