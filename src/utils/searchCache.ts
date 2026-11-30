import { SEARCH_RESULTS_CACHE_TTL_MINUTES } from '../constants';
import type { Job, JobSearchFilters } from '../types';

/**
 * The last Job Search results, kept in sessionStorage so they survive a page reload.
 * sessionStorage belongs to one browser tab and is gone when the tab closes, so each tab keeps
 * its own search. The entry is dropped when a new search starts, when the user leaves the Job
 * Search page (job detail pages excepted, see Layout.tsx), on sign-out and after the TTL.
 * Every storage call is wrapped: without storage the page simply doesn't restore.
 */

const KEY = 'aja.searchCache';
const VERSION = 1;

export interface CachedSearch {
  /** Bump VERSION to discard entries saved in an older shape. */
  v: typeof VERSION;
  userId: string;
  /** Backend search run (real mode), used to reload the results with current ratings. */
  runId?: string;
  /** When the search ran (ISO). */
  savedAt: string;
  /** savedAt + SEARCH_RESULTS_CACHE_TTL_MINUTES (ISO). A reload never extends it. */
  expiresAt: string;
  /** The query and filters the results came from (as submitted, not later edits). */
  query: string;
  filters: JobSearchFilters;
  allWebsites: boolean;
  results: Job[];
  warning?: string;
}

export type NewCachedSearch = Omit<CachedSearch, 'v' | 'expiresAt'>;

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function clearSearchCache(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

/** The cached search for this user, or null. Removes entries that are expired, old or someone else's. */
export function readSearchCache(userId: string | undefined, now = Date.now()): CachedSearch | null {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as CachedSearch;
    const valid =
      entry?.v === VERSION &&
      !!userId &&
      entry.userId === userId &&
      Array.isArray(entry.results) &&
      new Date(entry.expiresAt).getTime() > now;
    if (valid) return entry;
  } catch {
    /* corrupt entry */
  }
  clearSearchCache();
  return null;
}

function write(entry: CachedSearch): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(entry));
  } catch {
    // Quota exceeded or storage unavailable: the results just won't survive a reload.
    clearSearchCache();
  }
}

/** Stores a new search; it expires SEARCH_RESULTS_CACHE_TTL_MINUTES after it ran. */
export function writeSearchCache(entry: NewCachedSearch): void {
  const expiresAt = new Date(new Date(entry.savedAt).getTime() + SEARCH_RESULTS_CACHE_TTL_MINUTES * 60_000).toISOString();
  write({ ...entry, v: VERSION, expiresAt });
}

/** Replaces the cached results (e.g. with fresh ratings), keeping the original expiry. */
export function updateCachedResults(userId: string, runId: string | undefined, results: Job[]): void {
  const entry = readSearchCache(userId);
  if (!entry || entry.runId !== runId) return;
  write({ ...entry, results });
}
