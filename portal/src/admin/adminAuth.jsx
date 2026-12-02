import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  clearPlatformSession,
  hasPlatformSession,
  onPlatformSessionEnd,
  platformApi,
  setPlatformSession,
} from '../lib/platform.js';

const AdminAuthContext = createContext(null);

/** Platform admin sign-in, mounted only under /admin so brand pages never
 * start an admin session refresh. */
export function AdminAuthProvider({ children }) {
  // loading | signedOut | signedIn | unreachable
  const [status, setStatus] = useState(hasPlatformSession() ? 'loading' : 'signedOut');
  const [me, setMe] = useState(null);
  const [notice, setNotice] = useState(null);

  const loadMe = useCallback(async () => {
    const data = await platformApi.me();
    setMe(data);
    setStatus('signedIn');
    return data;
  }, []);

  const resume = useCallback(() => {
    setStatus('loading');
    loadMe().catch((err) => {
      if (err.status === 401 || err.status === 403) {
        clearPlatformSession();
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
      onPlatformSessionEnd(() => {
        setMe(null);
        setStatus('signedOut');
        setNotice('Your admin session ended. Please sign in again.');
      }),
    [],
  );

  const signIn = useCallback(
    async (tokens) => {
      setPlatformSession(tokens);
      setNotice(null);
      return loadMe();
    },
    [loadMe],
  );

  const login = useCallback(
    async (email, password, code) => signIn(await platformApi.login(email, password, code)),
    [signIn],
  );

  const logout = useCallback(async () => {
    try {
      await platformApi.logout();
    } catch {
      // The local sign-out is what matters.
    }
    clearPlatformSession();
    setMe(null);
    setStatus('signedOut');
    setNotice(null);
  }, []);

  const value = useMemo(
    () => ({ status, me, notice, login, signIn, logout, resume }),
    [status, me, notice, login, signIn, logout, resume],
  );
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth outside AdminAuthProvider');
  return ctx;
}
