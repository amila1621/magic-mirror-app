import { useState } from 'react';
import { Alert, Button, Field, PageHeader, Section } from '../components/ui.jsx';
import { api, setSession } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDateTime, passwordProblem } from '../lib/format.js';
import { valueLabel, t } from '../lib/i18n.jsx';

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
    const issue = passwordProblem(next) || (next !== confirm ? t('password.differ') : null);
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
      <PageHeader eyebrow={t('account.eyebrow')} title={me.user.name || me.user.email}>
        <span className="mono">{me.user.email}</span> · {t('account.roleOf', { role: valueLabel('role', me.user.role), brand: me.brand.name })}
        {me.user.last_login_at && <> · {t('account.lastSignIn', { when: formatDateTime(me.user.last_login_at) })}</>}
      </PageHeader>

      <Section id="a-pw" title={t('account.change')} aside={t('account.changeAside')}>
        <form onSubmit={submit} className="stack narrow">
          <Field label={t('account.current')}>
            {(id) => (
              <input id={id} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            )}
          </Field>
          <Field label={t('auth.newPassword')} hint={t('account.newHint')} error={problem}>
            {(id) => (
              <input id={id} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
            )}
          </Field>
          <Field label={t('account.repeat')}>
            {(id) => (
              <input id={id} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            )}
          </Field>
          <Alert error={error} />
          {done && <Alert tone="info">{t('account.changed')}</Alert>}
          <Button type="submit" busy={busy}>
            {t('account.change')}
          </Button>
        </form>
      </Section>

      <Section id="a-out" title={t('account.everywhere')} aside={t('account.everywhereAside')}>
        <Button type="button" variant="secondary" onClick={logout}>
          {t('account.everywhere')}
        </Button>
      </Section>
    </>
  );
}
