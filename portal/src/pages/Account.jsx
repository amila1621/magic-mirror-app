import { useState } from 'react';
import { Alert, Button, Field, PageHeader, Section } from '../components/ui.jsx';
import { api, setSession } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDateTime, passwordProblem } from '../lib/format.js';

export default function Account() {
  const { me, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const issue = passwordProblem(next) || (next !== confirm ? 'The two passwords differ.' : null);
    setProblem(issue);
    if (issue) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      // Other devices are signed out; this tab continues with the new pair.
      setSession(await api.changePassword(current, next));
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader eyebrow="Your account" title={me.user.name || me.user.email}>
        <span className="mono">{me.user.email}</span> · {me.user.role} of {me.brand.name}
        {me.user.last_login_at && <> · last sign-in {formatDateTime(me.user.last_login_at)}</>}
      </PageHeader>

      <Section id="a-pw" title="Change password" aside="Signs you out on every other device.">
        <form onSubmit={submit} className="stack narrow">
          <Field label="Current password">
            {(id) => (
              <input id={id} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            )}
          </Field>
          <Field label="New password" hint="At least 12 characters." error={problem}>
            {(id) => (
              <input id={id} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
            )}
          </Field>
          <Field label="Repeat the new password">
            {(id) => (
              <input id={id} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            )}
          </Field>
          <Alert error={error} />
          {done && <Alert tone="info">Password changed.</Alert>}
          <Button type="submit" busy={busy}>
            Change password
          </Button>
        </form>
      </Section>

      <Section id="a-out" title="Sign out everywhere" aside="Ends every session of yours, on all devices, including this one.">
        <Button type="button" variant="secondary" onClick={logout}>
          Sign out everywhere
        </Button>
      </Section>
    </>
  );
}
