import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Layout.jsx';
import { Alert, Button, Field } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { passwordProblem, takeHashToken } from '../lib/format.js';

function AuthFrame({ title, lede, children }) {
  return (
    <div className="auth">
      <div className="auth-mirror" aria-hidden="true">
        <Logo className="auth-logo" />
        <p className="auth-wordmark">
          Magic <em>Mirror</em>
        </p>
        <p className="auth-tagline">for brands</p>
      </div>
      <main className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">Brand portal</p>
          <h1>{title}</h1>
          {lede && <p className="auth-lede">{lede}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

function NewPasswordFields({ password, setPassword, confirm, setConfirm, problem }) {
  return (
    <>
      <Field label="New password" hint="At least 12 characters. A short sentence works well." error={problem}>
        {(id) => (
          <input
            id={id}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        )}
      </Field>
      <Field label="Repeat the password">
        {(id) => (
          <input
            id={id}
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        )}
      </Field>
    </>
  );
}

function checkNewPassword(password, confirm) {
  return passwordProblem(password) || (password !== confirm ? 'The two passwords differ.' : null);
}

export function Login() {
  const { status, login, notice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (status === 'signedIn') return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Sign in" lede="Your catalog, keys and shopper analytics, in one place.">
      {notice && <Alert tone="info">{notice}</Alert>}
      <form onSubmit={submit} className="stack">
        <Field label="Work email">
          {(id) => (
            <input
              id={id}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          )}
        </Field>
        <Field label="Password">
          {(id) => (
            <input
              id={id}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          )}
        </Field>
        <Alert error={error} />
        <Button type="submit" busy={busy}>
          Sign in
        </Button>
      </form>
      <p className="auth-foot">
        <Link to="/forgot-password">Forgot your password?</Link>
      </p>
    </AuthFrame>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Reset your password">
      {sent ? (
        <Alert tone="info">
          If {email} has a portal account, a reset link is on its way. It works once and expires in an hour.
        </Alert>
      ) : (
        <form onSubmit={submit} className="stack">
          <Field label="Work email">
            {(id) => (
              <input
                id={id}
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            )}
          </Field>
          <Alert error={error} />
          <Button type="submit" busy={busy}>
            Email me a link
          </Button>
        </form>
      )}
      <p className="auth-foot">
        <Link to="/login">Back to sign in</Link>
      </p>
    </AuthFrame>
  );
}

export function ResetPassword() {
  const [token] = useState(takeHashToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    const issue = checkNewPassword(password, confirm);
    setProblem(issue);
    if (issue) return;
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthFrame title="Link incomplete">
        <Alert>Open the link from your email again; this page needs the whole link.</Alert>
        <p className="auth-foot">
          <Link to="/forgot-password">Ask for a new link</Link>
        </p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Choose a new password" lede="This signs you out on every other device.">
      {done ? (
        <>
          <Alert tone="info">Your password is changed.</Alert>
          <p className="auth-foot">
            <Link to="/login">Sign in</Link>
          </p>
        </>
      ) : (
        <form onSubmit={submit} className="stack">
          <NewPasswordFields {...{ password, setPassword, confirm, setConfirm, problem }} />
          <Alert error={error} />
          {error?.code === 'link_invalid' && (
            <p className="hint">
              <Link to="/forgot-password">Ask for a new link</Link>
            </p>
          )}
          <Button type="submit" busy={busy}>
            Set password
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}

export function AcceptInvite() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [token] = useState(takeHashToken);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    const issue = checkNewPassword(password, confirm);
    setProblem(issue);
    if (issue) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(await api.acceptInvite(token, password, name.trim() || undefined));
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthFrame title="Invite link incomplete">
        <Alert>Open the invite link from your email again; this page needs the whole link.</Alert>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Welcome aboard" lede="Set a password to open your brand portal.">
      <form onSubmit={submit} className="stack">
        <Field label="Your name" hint="Optional. Shown to your colleagues.">
          {(id) => (
            <input id={id} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          )}
        </Field>
        <NewPasswordFields {...{ password, setPassword, confirm, setConfirm, problem }} />
        <Alert error={error} />
        {error?.code === 'link_invalid' && (
          <p className="hint">This invite was used or has expired. Ask the person who invited you to send a new one.</p>
        )}
        <Button type="submit" busy={busy}>
          Open the portal
        </Button>
      </form>
    </AuthFrame>
  );
}
