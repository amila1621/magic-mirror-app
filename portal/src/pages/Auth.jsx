import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Layout.jsx';
import { Alert, Button, Field } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { passwordProblem, takeHashToken } from '../lib/format.js';
import { LanguageSwitch, t } from '../lib/i18n.jsx';

function AuthFrame({ title, lede, children }) {
  return (
    <div className="auth">
      <div className="auth-mirror" aria-hidden="true">
        <Logo className="auth-logo" />
        <p className="auth-wordmark">
          Magic <em>Mirror</em>
        </p>
        <p className="auth-tagline">{t('auth.tagline')}</p>
      </div>
      <main className="auth-panel">
        <div className="auth-card">
          <LanguageSwitch className="auth-lang" />
          <p className="eyebrow">{t('auth.portal')}</p>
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
      <Field label={t('auth.newPassword')} hint={t('auth.newPasswordHint')} error={problem}>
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
      <Field label={t('auth.repeatPassword')}>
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
  return passwordProblem(password) || (password !== confirm ? t('password.differ') : null);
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
    <AuthFrame title={t('auth.signIn')} lede={t('auth.signInLede')}>
      {notice && <Alert tone="info">{t(notice)}</Alert>}
      <form onSubmit={submit} className="stack">
        <Field label={t('auth.workEmail')}>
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
        <Field label={t('auth.password')}>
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
          {t('auth.signIn')}
        </Button>
      </form>
      <p className="auth-foot">
        <Link to="/forgot-password">{t('auth.forgot')}</Link>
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
    <AuthFrame title={t('auth.resetTitle')}>
      {sent ? (
        <Alert tone="info">
          {t('auth.resetSent', { email })}
        </Alert>
      ) : (
        <form onSubmit={submit} className="stack">
          <Field label={t('auth.workEmail')}>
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
            {t('auth.emailLink')}
          </Button>
        </form>
      )}
      <p className="auth-foot">
        <Link to="/login">{t('auth.backToSignIn')}</Link>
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
      <AuthFrame title={t('auth.linkIncomplete')}>
        <Alert>{t('auth.linkIncompleteText')}</Alert>
        <p className="auth-foot">
          <Link to="/forgot-password">{t('auth.askNewLink')}</Link>
        </p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t('auth.chooseNew')} lede={t('auth.chooseNewLede')}>
      {done ? (
        <>
          <Alert tone="info">{t('auth.passwordChanged')}</Alert>
          <p className="auth-foot">
            <Link to="/login">{t('auth.signIn')}</Link>
          </p>
        </>
      ) : (
        <form onSubmit={submit} className="stack">
          <NewPasswordFields {...{ password, setPassword, confirm, setConfirm, problem }} />
          <Alert error={error} />
          {error?.code === 'link_invalid' && (
            <p className="hint">
              <Link to="/forgot-password">{t('auth.askNewLink')}</Link>
            </p>
          )}
          <Button type="submit" busy={busy}>
            {t('auth.setPassword')}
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
      <AuthFrame title={t('auth.inviteIncomplete')}>
        <Alert>{t('auth.inviteIncompleteText')}</Alert>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t('auth.welcome')} lede={t('auth.welcomeLede')}>
      <form onSubmit={submit} className="stack">
        <Field label={t('auth.yourName')} hint={t('auth.yourNameHint')}>
          {(id) => (
            <input id={id} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          )}
        </Field>
        <NewPasswordFields {...{ password, setPassword, confirm, setConfirm, problem }} />
        <Alert error={error} />
        {error?.code === 'link_invalid' && (
          <p className="hint">{t('auth.inviteUsed')}</p>
        )}
        <Button type="submit" busy={busy}>
          {t('auth.openPortal')}
        </Button>
      </form>
    </AuthFrame>
  );
}
