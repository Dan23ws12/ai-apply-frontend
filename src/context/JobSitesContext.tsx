import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getJobSites } from '../api/client';
import type { JobSite, SearchWebsite } from '../types';

/**
 * The supported job sites, loaded once from the backend (GET /api/job-sites). The backend's
 * src/services/search/sites.ts is the only list of sites: nothing here needs changing to add one.
 */
interface JobSitesContextValue {
  sites: JobSite[];
  /** Sites a login can be saved for. */
  loginSites: JobSite[];
  /** Display name for a site value; unknown values (OTHER, older ones) get the "other" label. */
  siteLabel: (value: string) => string;
  loading: boolean;
  /** Set when the list couldn't be loaded; pages show it and searches use every site. */
  error: string | null;
  retry: () => void;
}

const JobSitesContext = createContext<JobSitesContextValue | null>(null);

export function JobSitesProvider({ children }: { children: ReactNode }) {
  const [sites, setSites] = useState<JobSite[]>([]);
  const [loginValues, setLoginValues] = useState<SearchWebsite[]>([]);
  const [otherLabel, setOtherLabel] = useState('Other site');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getJobSites()
      .then((info) => {
        if (cancelled) return;
        setSites(info.sites);
        setLoginValues(info.loginSites);
        setOtherLabel(info.otherLabel);
      })
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not load the job sites'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const siteLabel = useCallback(
    (value: string) => sites.find((s) => s.value === value)?.label ?? (value === 'OTHER' || sites.length ? otherLabel : value),
    [sites, otherLabel],
  );
  const loginSites = useMemo(
    () => loginValues.map((v) => sites.find((s) => s.value === v) ?? { value: v, label: v, kind: 'board' as const }),
    [loginValues, sites],
  );
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo(
    () => ({ sites, loginSites, siteLabel, loading, error, retry }),
    [sites, loginSites, siteLabel, loading, error, retry],
  );
  return <JobSitesContext.Provider value={value}>{children}</JobSitesContext.Provider>;
}

export function useJobSites() {
  const ctx = useContext(JobSitesContext);
  if (!ctx) throw new Error('useJobSites must be used inside JobSitesProvider');
  return ctx;
}
