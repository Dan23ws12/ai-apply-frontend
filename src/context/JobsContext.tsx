import { createContext, useCallback, useContext, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { AppliedJob, ApplicationDocuments, Job, JobSearchFilters } from '../types';
import { WEBSITE_OPTIONS } from '../constants';
import { usePersistentState } from './usePersistentState';

/**
 * Client-side job state: saved jobs, applied jobs, open application tabs and
 * the last search. TODO(backend): replace with API calls (job status SAVED / APPLIED).
 */
interface JobsContextValue {
  savedJobs: Job[];
  appliedJobs: AppliedJob[];
  /** Jobs with an open tab on the Job applications page. */
  applicationTabs: Job[];
  isSaved: (id: string) => boolean;
  isApplied: (id: string) => boolean;
  saveJob: (job: Job) => void;
  unsaveJob: (id: string) => void;
  openApplicationTab: (job: Job) => void;
  closeApplicationTab: (id: string) => void;
  /** Records the application and removes the job from saved jobs and open tabs. */
  markApplied: (job: Job, documents: ApplicationDocuments) => void;
  search: SearchState;
  setSearch: Dispatch<SetStateAction<SearchState>>;
}

export interface SearchState {
  query: string;
  filters: JobSearchFilters;
  /** True while the "All websites" option is ticked. */
  allWebsites: boolean;
  results: Job[] | null;
}

export const DEFAULT_FILTERS: JobSearchFilters = {
  location: '',
  datePosted: 'PAST_WEEK',
  websites: WEBSITE_OPTIONS.map((o) => o.value),
  workModels: [],
  employmentTypes: [],
};

const JobsContext = createContext<JobsContextValue | null>(null);

export function JobsProvider({ children }: { children: ReactNode }) {
  const [savedJobs, setSavedJobs] = usePersistentState<Job[]>('aja.savedJobs', []);
  const [appliedJobs, setAppliedJobs] = usePersistentState<AppliedJob[]>('aja.appliedJobs', []);
  const [applicationTabs, setApplicationTabs] = usePersistentState<Job[]>('aja.applicationTabs', []);
  // Search results live for the browser session only.
  const [search, setSearch] = useState<SearchState>({ query: '', filters: DEFAULT_FILTERS, allWebsites: true, results: null });

  const isSaved = useCallback((id: string) => savedJobs.some((j) => j.id === id), [savedJobs]);
  const isApplied = useCallback((id: string) => appliedJobs.some((a) => a.job.id === id), [appliedJobs]);

  const saveJob = useCallback(
    (job: Job) => setSavedJobs((list) => (list.some((j) => j.id === job.id) ? list : [job, ...list])),
    [setSavedJobs],
  );
  const unsaveJob = useCallback((id: string) => setSavedJobs((list) => list.filter((j) => j.id !== id)), [setSavedJobs]);

  const openApplicationTab = useCallback(
    (job: Job) => setApplicationTabs((tabs) => (tabs.some((j) => j.id === job.id) ? tabs : [...tabs, job])),
    [setApplicationTabs],
  );
  const closeApplicationTab = useCallback(
    (id: string) => setApplicationTabs((tabs) => tabs.filter((j) => j.id !== id)),
    [setApplicationTabs],
  );

  const markApplied = useCallback(
    (job: Job, documents: ApplicationDocuments) => {
      setAppliedJobs((list) => [
        { job, documents, appliedAt: new Date().toISOString() },
        ...list.filter((a) => a.job.id !== job.id),
      ]);
      setSavedJobs((list) => list.filter((j) => j.id !== job.id));
      setApplicationTabs((tabs) => tabs.filter((j) => j.id !== job.id));
    },
    [setAppliedJobs, setSavedJobs, setApplicationTabs],
  );

  const value = useMemo(
    () => ({
      savedJobs, appliedJobs, applicationTabs, isSaved, isApplied, saveJob, unsaveJob,
      openApplicationTab, closeApplicationTab, markApplied, search, setSearch,
    }),
    [savedJobs, appliedJobs, applicationTabs, isSaved, isApplied, saveJob, unsaveJob,
      openApplicationTab, closeApplicationTab, markApplied, search],
  );
  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
}

export function useJobs() {
  const ctx = useContext(JobsContext);
  if (!ctx) throw new Error('useJobs must be used inside JobsProvider');
  return ctx;
}
