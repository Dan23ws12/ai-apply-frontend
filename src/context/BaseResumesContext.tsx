import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getBaseResumes } from '../api/client';
import type { BaseResumeStatus, PositionType } from '../types';
import { useAuth } from './AuthContext';

/**
 * The signed-in user's base resumes (one per position type), loaded once and refreshed after any
 * change. Job cards and the documents workspace use it to warn when a job's position type has no
 * base resume (docs/base-resume-uploads-plan.md §8).
 */
interface BaseResumesContextValue {
  resumes: BaseResumeStatus[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** The status for one position type (undefined until loaded). */
  get: (type: PositionType) => BaseResumeStatus | undefined;
  /** True when a base resume for this position type is uploaded. */
  has: (type: PositionType) => boolean;
}

const BaseResumesContext = createContext<BaseResumesContextValue | null>(null);

export function BaseResumesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  // The last load, and whose it was: another user's resumes are never shown (sign-out, sign-in).
  const [loaded, setLoaded] = useState<{ userId: string; resumes: BaseResumeStatus[]; error: string | null } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const current = useRef(userId);
  useEffect(() => { current.current = userId; }, [userId]);

  // State is only set after the request, so loading doesn't trigger extra renders from the effect.
  const load = useCallback(async (id: string) => {
    let next: { resumes?: BaseResumeStatus[]; error: string | null };
    try {
      next = { resumes: await getBaseResumes(), error: null };
    } catch (e) {
      next = { error: e instanceof Error ? e.message : 'Could not load your base resumes' };
    }
    if (current.current !== id) return; // signed out or switched user meanwhile
    setLoaded((prev) => ({
      userId: id,
      resumes: next.resumes ?? (prev?.userId === id ? prev.resumes : []),
      error: next.error,
    }));
  }, []);

  useEffect(() => {
    if (userId) void load(userId);
  }, [userId, load]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setRefreshing(true);
    try {
      await load(userId);
    } finally {
      setRefreshing(false);
    }
  }, [userId, load]);

  const mine = userId !== null && loaded?.userId === userId ? loaded : null;
  const resumes = useMemo(() => mine?.resumes ?? [], [mine]);
  const loading = userId !== null && (mine === null || refreshing);
  const error = mine?.error ?? null;

  const value = useMemo<BaseResumesContextValue>(() => ({
    resumes,
    loading,
    error,
    refresh,
    get: (type) => resumes.find((r) => r.position_type === type),
    has: (type) => resumes.some((r) => r.position_type === type && r.uploaded),
  }), [resumes, loading, error, refresh]);

  return <BaseResumesContext.Provider value={value}>{children}</BaseResumesContext.Provider>;
}

export function useBaseResumes(): BaseResumesContextValue {
  const ctx = useContext(BaseResumesContext);
  if (!ctx) throw new Error('useBaseResumes must be used inside BaseResumesProvider');
  return ctx;
}
