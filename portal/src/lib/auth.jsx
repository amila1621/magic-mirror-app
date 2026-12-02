import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearSession, hasStoredSession, onSessionEnd, setSession } from './api.js';

const AuthContext = createContext(null);

const RANK = { viewer: 0, admin: 1, owner: 2 };

/** The UI shows or hides by role; the server still decides every request. */
export function roleAtLeast(role, min) {
  return (RANK[role] ?? -1) >= RANK[min];
}

export function AuthProvider({ children }) {
  // loading | signedOut | signedIn
  const [status, setStatus] = useState(hasStoredSession() ? 'loading' : 'signedOut');
  const [me, setMe] = useState(null);
  const [notice, setNotice] = useState(null);

  const loadMe = useCallback(async () => {
    const data = await api.me();
    setMe(data);
    setStatus('signedIn');
    return data;
  }, []);

  useEffect(() => {
    if (status === 'loading') {
      loadMe().catch(() => {
        clearSession();
        setStatus('signedOut');
      });
    }
    // Run once on start-up only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () =>
      onSessionEnd(() => {
        setMe(null);
        setStatus('signedOut');
        setNotice('Your session ended. Please sign in again.');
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
      can: (min) => roleAtLeast(me?.user.role, min),
    }),
    [status, me, notice, login, signIn, logout, loadMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
