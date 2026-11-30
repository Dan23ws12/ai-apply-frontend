import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type Dispatch, type ReactNode, type SetStateAction,
} from 'react';
import * as api from '../api/client';
import type { AppliedJob, ApplicationDocuments, Job, JobSearchFilters } from '../types';
import { useAuth } from './AuthContext';
import { clearSearchCache, readSearchCache } from '../utils/searchCache';
import { usePersistentState } from './usePersistentState';

/**
 * Saved jobs, applied jobs, open application tabs and the last search.
 * Real mode: saved / applied lists come from the backend (/api/jobs/saved, /applied) and
 * every change is sent to it. Mock mode: they are kept in this browser.
 */
interface JobsContextValue {
  savedJobs: Job[];
  appliedJobs: AppliedJob[];
  /** Jobs with an open tab on the Job applications page (kept in this browser). */
  applicationTabs: Job[];
  isSaved: (id: string) => boolean;
  isApplied: (id: string) => boolean;
  saveJob: (job: Job) => void;
  unsaveJob: (id: string) => void;
  openApplicationTab: (job: Job) => void;
  closeApplicationTab: (id: string) => void;
  /** Records the application and removes the job from saved jobs and open tabs. */
  markApplied: (job: Job, documents: ApplicationDocuments) => Promise<void>;
  /** Reloads the applied list (fresh document links). */
  refreshApplied: () => Promise<void>;
  /** Last failed save / unsave / load, shown in a banner. */
  error: string | null;
  clearError: () => void;
  search: SearchState;
  setSearch: Dispatch<SetStateAction<SearchState>>;
  /** Empties the Job Search page and its reload cache. */
  resetSearch: () => void;
}

export interface SearchState {
  query: string;
  filters: JobSearchFilters;
  /** True while the "All websites" option is ticked. */
  allWebsites: boolean;
  results: Job[] | null;
  /** Message from the backend about the last search, e.g. a backup provider was used. */
  warning?: string;
  /** Backend search run of the results (real mode), for refreshing them after a reload. */
  runId?: string;
  /** When the results' search ran (ISO). */
  savedAt?: string;
}

export const DEFAULT_FILTERS: JobSearchFilters = {
  location: '',
  datePosted: 'PAST_WEEK',
  // "All websites" is ticked by default (SearchState.allWebsites), which needs no list.
  websites: [],
  workModels: [],
  employmentTypes: [],
};

export const EMPTY_SEARCH: SearchState = { query: '', filters: DEFAULT_FILTERS, allWebsites: true, results: null };

/** The user's cached search (it survives a page reload), or an empty one. */
function initialSearch(userId: string | undefined): SearchState {
  const cached = readSearchCache(userId);
  if (!cached) return EMPTY_SEARCH;
  const { query, filters, allWebsites, results, warning, runId, savedAt } = cached;
  return { query, filters: { ...DEFAULT_FILTERS, ...filters }, allWebsites, results, warning, runId, savedAt };
}

const JobsContext = createContext<JobsContextValue | null>(null);
const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export function JobsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // Mock mode keeps these in localStorage; real mode loads them from the API (memory only).
  const [localSaved, setLocalSaved] = usePersistentState<Job[]>('aja.savedJobs', []);
  const [localApplied, setLocalApplied] = usePersistentState<AppliedJob[]>('aja.appliedJobs', []);
  const [remoteSaved, setRemoteSaved] = useState<Job[]>([]);
  const [remoteApplied, setRemoteApplied] = useState<AppliedJob[]>([]);
  const savedJobs = api.USE_MOCKS ? localSaved : remoteSaved;
  const appliedJobs = api.USE_MOCKS ? localApplied : remoteApplied;
  const setSaved = api.USE_MOCKS ? setLocalSaved : setRemoteSaved;
  const setApplied = api.USE_MOCKS ? setLocalApplied : setRemoteApplied;

  const [applicationTabs, setApplicationTabs] = usePersistentState<Job[]>('aja.applicationTabs', []);
  const [error, setError] = useState<string | null>(null);
  // The last search. Restored from sessionStorage after a page reload (utils/searchCache.ts).
  const [search, setSearch] = useState<SearchState>(() => initialSearch(user?.id));
  const resetSearch = useCallback(() => {
    clearSearchCache();
    setSearch(EMPTY_SEARCH);
  }, []);
  // Sign-out or another user: never show the previous user's search.
  const searchOwner = useRef(user?.id);
  useEffect(() => {
    if (searchOwner.current === user?.id) return;
    searchOwner.current = user?.id;
    setSearch(initialSearch(user?.id));
  }, [user?.id]);

  const refreshApplied = useCallback(async () => {
    if (api.USE_MOCKS) return;
    setRemoteApplied(await api.getAppliedJobs());
  }, []);

  // Load the lists after sign-in; clear them on sign-out.
  useEffect(() => {
    if (api.USE_MOCKS) return;
    if (!user) {
      setRemoteSaved([]);
      setRemoteApplied([]);
      return;
    }
    let cancelled = false;
    Promise.all([api.getSavedJobs(), api.getAppliedJobs()]).then(
      ([saved, applied]) => {
        if (cancelled) return;
        setRemoteSaved(saved);
        setRemoteApplied(applied);
      },
      (err) => !cancelled && setError(message(err, 'Could not load your saved and applied jobs')),
    );
    return () => {
      cancelled = true;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const isSaved = useCallback((id: string) => savedJobs.some((j) => j.id === id), [savedJobs]);
  const isApplied = useCallback((id: string) => appliedJobs.some((a) => a.job.id === id), [appliedJobs]);

  // Save / unsave update the list straight away and undo the change if the API call fails.
  const saveJob = useCallback(
    (job: Job) => {
      setSaved((list) => (list.some((j) => j.id === job.id) ? list : [job, ...list]));
      if (api.USE_MOCKS) return;
      api.saveJob(job.id).then(
        (fresh) => setRemoteSaved((list) => list.map((j) => (j.id === fresh.id ? fresh : j))),
        (err) => {
          setRemoteSaved((list) => list.filter((j) => j.id !== job.id));
          setError(message(err, 'Could not save the job'));
        },
      );
    },
    [setSaved],
  );

  const unsaveJob = useCallback(
    (id: string) => {
      const removed = savedJobs.find((j) => j.id === id);
      setSaved((list) => list.filter((j) => j.id !== id));
      if (api.USE_MOCKS) return;
      api.unsaveJob(id).catch((err) => {
        if (removed) setRemoteSaved((list) => [removed, ...list]);
        setError(message(err, 'Could not remove the job from saved jobs'));
      });
    },
    [savedJobs, setSaved],
  );

  const openApplicationTab = useCallback(
    (job: Job) => setApplicationTabs((tabs) => (tabs.some((j) => j.id === job.id) ? tabs : [...tabs, job])),
    [setApplicationTabs],
  );
  const closeApplicationTab = useCallback(
    (id: string) => setApplicationTabs((tabs) => tabs.filter((j) => j.id !== id)),
    [setApplicationTabs],
  );

  /** Throws if the backend refuses, so the caller can show the error where the user clicked. */
  const markApplied = useCallback(
    async (job: Job, documents: ApplicationDocuments) => {
      const entry: AppliedJob = api.USE_MOCKS
        ? { job, documents, appliedAt: new Date().toISOString() }
        : await api.markApplied(job.id);
      setApplied((list) => [entry, ...list.filter((a) => a.job.id !== job.id)]);
      setSaved((list) => list.filter((j) => j.id !== job.id));
      setApplicationTabs((tabs) => tabs.filter((j) => j.id !== job.id));
    },
    [setApplied, setSaved, setApplicationTabs],
  );

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(
    () => ({
      savedJobs, appliedJobs, applicationTabs, isSaved, isApplied, saveJob, unsaveJob,
      openApplicationTab, closeApplicationTab, markApplied, refreshApplied, error, clearError, search, setSearch, resetSearch,
    }),
    [savedJobs, appliedJobs, applicationTabs, isSaved, isApplied, saveJob, unsaveJob,
      openApplicationTab, closeApplicationTab, markApplied, refreshApplied, error, clearError, search, resetSearch],
  );
  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
}

export function useJobs() {
  const ctx = useContext(JobsContext);
  if (!ctx) throw new Error('useJobs must be used inside JobsProvider');
  return ctx;
}
