import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type Dispatch, type ReactNode, type SetStateAction,
} from 'react';
import * as api from '../api/client';
import type {
  AppliedJob, AppliedListQuery, AppliedStatus, AppliedSummary, ApplicationDocuments, Job, JobSearchFilters, StatusChangeRequest,
} from '../types';
import { APPLIED_STATUSES, localDay } from '../utils/applicationStatus';
import { applyQueryLocally } from '../utils/applicationFilters';
import { useAuth } from './AuthContext';
import { clearSearchCache, readSearchCache } from '../utils/searchCache';
import { usePersistentState } from './usePersistentState';
import { pageOf, type Paged } from '../utils/pagination';

/**
 * Saved jobs, applied jobs, open application tabs and the last search.
 * Real mode: the context holds only the ids of saved / applied jobs (/api/jobs/saved/ids,
 * /applied/ids), so any job can show its Saved / Applied state; the lists themselves are loaded
 * one page (jobs) at a time with loadSavedPage / loadAppliedPage. Every change is sent to the
 * backend. Mock mode: the full lists are kept in this browser and paged here.
 */
interface JobsContextValue {
  /** How many jobs are saved (not applied) / applied, for the sidebar counts. */
  savedCount: number;
  appliedCount: number;
  /** One page (jobs) of the saved jobs, newest first. */
  loadSavedPage: (page: number) => Promise<Paged<Job>>;
  /** One page (jobs) of the applied jobs, filtered and sorted (default newest first), with fresh document links. */
  loadAppliedPage: (page: number, query?: AppliedListQuery) => Promise<Paged<AppliedJob>>;
  /**
   * Changes the status of a job you applied to (PATCH /api/jobs/:id/status) and reloads the lists.
   * Throws the API's error (field messages, status_change_pending, ...) for the dialog to show.
   */
  changeStatus: (jobId: string, change: StatusChangeRequest, idempotencyKey: string) => Promise<AppliedJob>;
  /** Counts per status and the next interviews, for the dashboard. */
  loadAppliedSummary: () => Promise<AppliedSummary>;
  /** Changes after a save, un-save or "applied" has reached the backend, so paged lists reload. */
  listsVersion: number;
  /** False until the saved / applied ids have loaded (real mode), so isSaved can't be trusted yet. */
  idsReady: boolean;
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
/** A change to the saved or applied id list. */
interface IdChange {
  list: 'saved' | 'applied';
  id: string;
  add: boolean;
}
const withId = (ids: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set(ids).add(id);
const withoutId = (ids: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  const next = new Set(ids);
  next.delete(id);
  return next;
};

export function JobsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // Mock mode keeps the lists in localStorage; real mode keeps only the ids (memory only).
  const [localSaved, setLocalSaved] = usePersistentState<Job[]>('aja.savedJobs', []);
  const [localApplied, setLocalApplied] = usePersistentState<AppliedJob[]>('aja.appliedJobs', []);
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());
  const [appliedIds, setAppliedIds] = useState<ReadonlySet<string>>(new Set());
  const [listsVersion, setListsVersion] = useState(0);
  const [idsLoaded, setIdsLoaded] = useState(false);
  const idsReady = api.USE_MOCKS || idsLoaded;
  const bumpLists = useCallback(() => setListsVersion((v) => v + 1), []);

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

  /**
   * Changes made while the id lists are loading (null when not loading). They are applied again
   * on top of the loaded lists, so a save or "applied" made meanwhile isn't overwritten.
   */
  const pendingIdChanges = useRef<IdChange[] | null>(null);
  const changeIds = useCallback((list: IdChange['list'], id: string, add: boolean) => {
    pendingIdChanges.current?.push({ list, id, add });
    (list === 'saved' ? setSavedIds : setAppliedIds)((ids) => (add ? withId(ids, id) : withoutId(ids, id)));
  }, []);

  // Load the ids after sign-in; clear them on sign-out.
  useEffect(() => {
    if (api.USE_MOCKS) return;
    setIdsLoaded(false);
    pendingIdChanges.current = null;
    if (!user) {
      setSavedIds(new Set());
      setAppliedIds(new Set());
      return;
    }
    let cancelled = false;
    const pending: IdChange[] = [];
    pendingIdChanges.current = pending;
    Promise.all([api.getSavedJobIds(), api.getAppliedJobIds()]).then(
      ([saved, applied]) => {
        if (cancelled) return;
        const lists = { saved: new Set(saved), applied: new Set(applied) };
        for (const c of pending) {
          if (c.add) lists[c.list].add(c.id);
          else lists[c.list].delete(c.id);
        }
        pendingIdChanges.current = null;
        setSavedIds(lists.saved);
        setAppliedIds(lists.applied);
        setIdsLoaded(true);
      },
      (err) => !cancelled && setError(message(err, 'Could not load your saved and applied jobs')),
    );
    return () => {
      cancelled = true;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const isApplied = useCallback(
    (id: string) => (api.USE_MOCKS ? localApplied.some((a) => a.job.id === id) : appliedIds.has(id)),
    [localApplied, appliedIds],
  );
  // Applied jobs leave the saved list.
  const isSaved = useCallback(
    (id: string) => !isApplied(id) && (api.USE_MOCKS ? localSaved.some((j) => j.id === id) : savedIds.has(id)),
    [localSaved, savedIds, isApplied],
  );
  const savedCount = api.USE_MOCKS
    ? localSaved.filter((j) => !isApplied(j.id)).length
    : [...savedIds].filter((id) => !appliedIds.has(id)).length;
  const appliedCount = api.USE_MOCKS ? localApplied.length : appliedIds.size;

  // Mock lists through a ref, so the loaders keep one identity and always read the latest list.
  const mockLists = useRef({ localSaved, localApplied });
  mockLists.current = { localSaved, localApplied };
  const loadSavedPage = useCallback(async (page: number) => {
    if (!api.USE_MOCKS) return api.getSavedJobs(page);
    const { localSaved: saved, localApplied: applied } = mockLists.current;
    return pageOf(saved.filter((j) => !applied.some((a) => a.job.id === j.id)), page);
  }, []);
  const loadAppliedPage = useCallback(async (page: number, query: AppliedListQuery = {}) => {
    if (!api.USE_MOCKS) return api.getAppliedJobs(page, undefined, query);
    return pageOf(applyQueryLocally(mockLists.current.localApplied, query), page);
  }, []);

  // Save / unsave update the state straight away and undo the change if the API call fails.
  const saveJob = useCallback(
    (job: Job) => {
      if (api.USE_MOCKS) {
        setLocalSaved((list) => (list.some((j) => j.id === job.id) ? list : [job, ...list]));
        bumpLists();
        return;
      }
      changeIds('saved', job.id, true);
      api.saveJob(job.id).then(bumpLists, (err) => {
        changeIds('saved', job.id, false);
        setError(message(err, 'Could not save the job'));
      });
    },
    [setLocalSaved, bumpLists, changeIds],
  );

  const unsaveJob = useCallback(
    (id: string) => {
      if (api.USE_MOCKS) {
        setLocalSaved((list) => list.filter((j) => j.id !== id));
        bumpLists();
        return;
      }
      changeIds('saved', id, false);
      api.unsaveJob(id).then(bumpLists, (err) => {
        changeIds('saved', id, true);
        setError(message(err, 'Could not remove the job from saved jobs'));
      });
    },
    [setLocalSaved, bumpLists, changeIds],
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
      if (api.USE_MOCKS) {
        const entry: AppliedJob = { job, documents, appliedAt: new Date().toISOString() };
        setLocalApplied((list) => [entry, ...list.filter((a) => a.job.id !== job.id)]);
        setLocalSaved((list) => list.filter((j) => j.id !== job.id));
      } else {
        await api.markApplied(job.id);
        changeIds('applied', job.id, true);
        changeIds('saved', job.id, false);
      }
      setApplicationTabs((tabs) => tabs.filter((j) => j.id !== job.id));
      bumpLists();
    },
    [setLocalApplied, setLocalSaved, setApplicationTabs, bumpLists, changeIds],
  );

  const loadAppliedSummary = useCallback(async (): Promise<AppliedSummary> => {
    if (!api.USE_MOCKS) return api.getAppliedSummary();
    const list = mockLists.current.localApplied;
    const counts = Object.fromEntries(APPLIED_STATUSES.map((s) => [s, 0])) as AppliedSummary['counts'];
    for (const a of list) counts[(a.job.applicationStatus ?? 'APPLIED') as AppliedStatus] += 1;
    const today = localDay(new Date());
    const upcomingInterviews = list
      .map((a) => a.job)
      .filter((j) => j.applicationStatus === 'INTERVIEWING' && j.interviewDate && j.interviewDate >= today)
      .sort((a, b) => a.interviewDate!.localeCompare(b.interviewDate!));
    return { counts, total: list.length, upcomingInterviews: upcomingInterviews.slice(0, 10), upcomingCount: upcomingInterviews.length };
  }, []);

  const changeStatus = useCallback(
    async (jobId: string, change: StatusChangeRequest, idempotencyKey: string) => {
      let entry: AppliedJob;
      if (api.USE_MOCKS) {
        const current = mockLists.current.localApplied.find((a) => a.job.id === jobId);
        if (!current) throw new api.ApiError(404, 'Job not found');
        const { status, notes: _notes, ...dates } = change;
        // Like the backend: moving into a status sets its date or clears it; other statuses' dates stay as history.
        const cleared = status === current.job.applicationStatus ? {} : { interviewDate: null, offerDate: null, rejectionDate: null, startDate: null };
        entry = { ...current, job: { ...current.job, applicationStatus: status, ...cleared, ...dates } };
        setLocalApplied((list) => list.map((a) => (a.job.id === jobId ? entry : a)));
      } else {
        entry = await api.changeApplicationStatus(jobId, change, idempotencyKey);
      }
      // The job may move in a filtered or sorted list: reload the page.
      bumpLists();
      return entry;
    },
    [setLocalApplied, bumpLists],
  );

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(
    () => ({
      savedCount, appliedCount, loadSavedPage, loadAppliedPage, changeStatus, loadAppliedSummary, listsVersion, idsReady,
      applicationTabs, isSaved, isApplied, saveJob, unsaveJob,
      openApplicationTab, closeApplicationTab, markApplied, error, clearError, search, setSearch, resetSearch,
    }),
    [savedCount, appliedCount, loadSavedPage, loadAppliedPage, changeStatus, loadAppliedSummary, listsVersion, idsReady,
      applicationTabs, isSaved, isApplied, saveJob, unsaveJob,
      openApplicationTab, closeApplicationTab, markApplied, error, clearError, search, resetSearch],
  );
  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>;
}

export function useJobs() {
  const ctx = useContext(JobsContext);
  if (!ctx) throw new Error('useJobs must be used inside JobsProvider');
  return ctx;
}
