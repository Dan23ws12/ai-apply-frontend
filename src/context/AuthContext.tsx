import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import * as api from '../api/client';
import type { User } from '../types';
import { usePersistentState } from './usePersistentState';
import { clearAllDrafts } from '../utils/placementDrafts';

interface AuthContextValue {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { firstName: string; lastName: string; email: string; password: string }) => Promise<void>;
  updateUser: (data: Pick<User, 'firstName' | 'lastName'>) => Promise<void>;
  /** Signs out this browser only. */
  signOut: () => void;
  /** Signs out every device, including this one. */
  signOutEverywhere: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = usePersistentState<User | null>('aja.user', null);

  // The API rejected the saved token (expired, or signed out from another device).
  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener(api.UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(api.UNAUTHORIZED_EVENT, onUnauthorized);
  }, [setUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      api.tokenStore.set(res.token);
      setUser(res.user);
    },
    [setUser],
  );

  const register = useCallback<AuthContextValue['register']>(
    async (data) => {
      const res = await api.register(data);
      api.tokenStore.set(res.token);
      setUser(res.user);
    },
    [setUser],
  );

  const updateUser = useCallback<AuthContextValue['updateUser']>(
    async (data) => {
      const updated = await api.updateUser(data);
      setUser((u) => (u ? { ...u, ...updated } : u));
    },
    [setUser],
  );

  const signOut = useCallback(() => {
    // End the session on the server too; sign out locally even if that call fails.
    api.logout().catch(() => {});
    api.tokenStore.clear();
    clearAllDrafts(); // unsaved placement rules (another person may sign in on this tab)
    setUser(null);
  }, [setUser]);

  const signOutEverywhere = useCallback(async () => {
    await api.logoutAll();
    api.tokenStore.clear();
    clearAllDrafts();
    setUser(null);
  }, [setUser]);

  const value = useMemo(
    () => ({ user: user && api.tokenStore.get() ? user : null, login, register, updateUser, signOut, signOutEverywhere }),
    [user, login, register, updateUser, signOut, signOutEverywhere],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
