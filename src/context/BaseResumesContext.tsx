import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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
  const [resumes, setResumes] = useState<BaseResumeStatus[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setResumes([]);
      return;
    }
    setLoading(true);
    try {
      setResumes(await getBaseResumes());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your base resumes');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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
