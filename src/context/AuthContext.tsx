import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import * as api from '../api/client';
import type { User } from '../types';
import { usePersistentState } from './usePersistentState';

interface AuthContextValue {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { firstName: string; lastName: string; email: string; password: string }) => Promise<void>;
  updateUser: (data: Pick<User, 'firstName' | 'lastName' | 'email'>) => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = usePersistentState<User | null>('aja.user', null);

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
    async (data) => setUser(await api.updateUser(data)),
    [setUser],
  );

  const signOut = useCallback(() => {
    api.tokenStore.clear();
    setUser(null);
  }, [setUser]);

  const value = useMemo(
    () => ({ user: user && api.tokenStore.get() ? user : null, login, register, updateUser, signOut }),
    [user, login, register, updateUser, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
