import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearSession, hasStoredSession, onSessionEnd, setSession } from './api.js';

const AuthContext = createContext(null);

const RANK = { viewer: 0, admin: 1, owner: 2 };

/** The UI shows or hides by role; the server still decides every request. */
export function roleAtLeast(role, min) {
  return (RANK[role] ?? -1) >= RANK[min];
}

export function AuthProvider({ children }) {
  // loading | signedOut | signedIn | unreachable
  const [status, setStatus] = useState(hasStoredSession() ? 'loading' : 'signedOut');
  const [me, setMe] = useState(null);
  const [notice, setNotice] = useState(null);

  const loadMe = useCallback(async () => {
    const data = await api.me();
    setMe(data);
    setStatus('signedIn');
    return data;
  }, []);

  // Start-up: a refused session (401/403) goes to sign-in; anything else
  // (server restarting, rate limit, offline) keeps the session and offers a retry.
  const resume = useCallback(() => {
    setStatus('loading');
    loadMe().catch((err) => {
      if (err.status === 401 || err.status === 403) {
        clearSession();
        setStatus('signedOut');
      } else {
        setStatus('unreachable');
      }
    });
  }, [loadMe]);

  useEffect(() => {
    if (status === 'loading') resume();
    // Run once on start-up only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () =>
      onSessionEnd(() => {
        setMe(null);
        setStatus('signedOut');
        setNotice('auth.sessionEnded'); // an i18n key, shown by Login
      }),
    [],
  );

  const signIn = useCallback(
    async (tokens) => {
      setSession(tokens);
      setNotice(null);
      return loadMe();
    },
    [loadMe],
  );

  const login = useCallback(
    async (email, password) => signIn(await api.login(email, password)),
    [signIn],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Signing out locally is what matters; the token expires anyway.
    }
    clearSession();
    setMe(null);
    setStatus('signedOut');
    setNotice(null);
  }, []);

  const value = useMemo(
    () => ({
      status,
      me,
      role: me?.user.role,
      brand: me?.brand,
      notice,
      login,
      signIn,
      logout,
      refreshMe: loadMe,
      resume,
      can: (min) => roleAtLeast(me?.user.role, min),
    }),
    [status, me, notice, login, signIn, logout, loadMe, resume],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
