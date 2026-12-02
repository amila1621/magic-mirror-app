import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Mark } from '../components/Layout.jsx';
import { Alert, Button, CopyBox, Field, Loading } from '../components/ui.jsx';
import { passwordProblem, takeHashToken } from '../lib/format.js';
import { platformApi } from '../lib/platform.js';
import { useAdminAuth } from './adminAuth.jsx';

function AdminFrame({ title, lede, children }) {
  return (
    <div className="auth auth-admin">
      <div className="auth-mirror" aria-hidden="true">
        <Mark className="auth-mark" />
        <p className="auth-wordmark">
          Magic <em>Mirror</em>
        </p>
        <p className="auth-tagline">platform admin</p>
      </div>
      <main className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">Admin area</p>
          <h1>{title}</h1>
          {lede && <p className="auth-lede">{lede}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

function CodeField({ value, onChange, label = 'Authenticator code' }) {
  return (
    <Field label={label} hint="The 6-digit code from your authenticator app.">
      {(id) => (
        <input
          id={id}
          className="mono code-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
          required
        />
      )}
    </Field>
  );
}

export { CodeField };

export function AdminLogin() {
  const { status, login, notice } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (status === 'signedIn') return <Navigate to="/admin" replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password, code);
      navigate(location.state?.from || '/admin', { replace: true });
    } catch (err) {
      setError(err);
      setCode('');
      setBusy(false);
    }
  }

  return (
    <AdminFrame title="Admin sign in" lede="For Magic Mirror staff. Brand teams sign in at the main portal page.">
      {notice && <Alert tone="info">{notice}</Alert>}
      <form onSubmit={submit} className="stack">
        <Field label="Email">
          {(id) => (
            <input id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          )}
        </Field>
        <Field label="Password">
          {(id) => (
            <input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          )}
        </Field>
        <CodeField value={code} onChange={setCode} />
        <Alert error={error} />
        <Button type="submit" busy={busy} disabled={code.length !== 6}>
          Sign in
        </Button>
      </form>
      <p className="auth-foot hint">Lost your phone or password? Another admin can reset your account.</p>
    </AdminFrame>
  );
}

export function AdminSetup() {
  const { signIn } = useAdminAuth();
  const navigate = useNavigate();
  const [token] = useState(takeHashToken);
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!token) return;
    platformApi.setupStart(token).then(setInfo, setLoadError);
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    const issue = passwordProblem(password) || (password !== confirm ? 'The two passwords differ.' : null);
    setProblem(issue);
    if (issue) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(await platformApi.setupComplete(token, password, code));
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err);
      setCode('');
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AdminFrame title="Setup link incomplete">
        <Alert>Open the whole setup link again; this page needs the part after #.</Alert>
      </AdminFrame>
    );
  }
  if (loadError) {
    return (
      <AdminFrame title="Setup link not valid">
        <Alert error={loadError} />
        <p className="hint">Ask another admin for a new link, or run the reset command on the server.</p>
      </AdminFrame>
    );
  }
  if (!info) return <Loading label="Preparing your setup" />;

  return (
    <AdminFrame title="Set up your admin account" lede={`For ${info.email}. Two steps: scan, then choose a password.`}>
      <ol className="setup-steps">
        <li>
          <h2>Add Magic Mirror to your authenticator app</h2>
          <p className="hint">Scan with Google Authenticator, 1Password, Authy or similar.</p>
          <img className="qr" src={info.qr_svg} alt="QR code for your authenticator app" width="200" height="200" />
          <details>
            <summary>Can't scan? Enter the key by hand</summary>
            <CopyBox value={info.secret.replace(/(.{4})/g, '$1 ').trim()} label="Authenticator key" />
          </details>
        </li>
        <li>
          <h2>Choose a password and confirm a code</h2>
          <form onSubmit={submit} className="stack">
            <Field label="Password" hint="At least 12 characters." error={problem}>
              {(id) => (
                <input id={id} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              )}
            </Field>
            <Field label="Repeat the password">
              {(id) => (
                <input id={id} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
              )}
            </Field>
            <CodeField value={code} onChange={setCode} label="Code shown in the app now" />
            <Alert error={error} />
            <Button type="submit" busy={busy} disabled={code.length !== 6}>
              Finish setup
            </Button>
          </form>
        </li>
      </ol>
    </AdminFrame>
  );
}
