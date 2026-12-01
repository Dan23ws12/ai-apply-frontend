import type { AppliedJob, AppliedListQuery, AppliedStatus, JobLocationType, JobType } from '../types';
import { APPLIED_STATUSES, addDays, formatDay, isIsoDate, localDay } from './applicationStatus';

/**
 * Filters, sorting and URL state of the "Applied jobs" table. Filtering happens in the browser:
 * GET /api/jobs/applied already returns every applied job (up to 500).
 */

export interface ApplicationFilters {
  /** Part of the company name (any case). */
  company: string;
  /** Part of the position title (any case). */
  position: string;
  location: string;
  /** Empty = any website. */
  websites: string[];
  /** Empty = any. */
  workModels: JobLocationType[];
  /** Empty = any. */
  employmentTypes: JobType[];
  /** Applied on or after this day (YYYY-MM-DD), '' = no start. */
  appliedFrom: string;
  /** Applied on or before this day (YYYY-MM-DD), '' = no end. */
  appliedTo: string;
  /** '' = all statuses. */
  status: AppliedStatus | '';
}

export const EMPTY_APPLICATION_FILTERS: ApplicationFilters = {
  company: '',
  position: '',
  location: '',
  websites: [],
  workModels: [],
  employmentTypes: [],
  appliedFrom: '',
  appliedTo: '',
  status: '',
};

export type ApplicationSortKey = 'company' | 'position' | 'appliedAt' | 'match' | 'status';
export interface ApplicationSort {
  key: ApplicationSortKey;
  dir: 'asc' | 'desc';
}
export const DEFAULT_SORT: ApplicationSort = { key: 'appliedAt', dir: 'desc' };

// ───────────────────────────── Date range ─────────────────────────────

export interface DateRangeCheck {
  /** The days used for filtering: null when empty or invalid (an invalid day is ignored, not applied). */
  from: string | null;
  to: string | null;
  fromError: string | null;
  toError: string | null;
}

/**
 * Checks the "Applied from / to" boxes: each must be a real date and not after today, and
 * from can't be after to. A day with a problem gets a message and is left out of the filter.
 */
export function checkDateRange(fromRaw: string, toRaw: string, today: string): DateRangeCheck {
  const one = (v: string): { day: string | null; error: string | null } => {
    if (!v) return { day: null, error: null };
    if (!isIsoDate(v)) return { day: null, error: 'Enter a real date' };
    if (v > today) return { day: null, error: 'Must not be after today' };
    return { day: v, error: null };
  };
  const f = one(fromRaw);
  const t = one(toRaw);
  if (f.day && t.day && f.day > t.day) {
    return { from: f.day, to: null, fromError: null, toError: 'Must be on or after the start date' };
  }
  return { from: f.day, to: t.day, fromError: f.error, toError: t.error };
}

/** The line above the filters: "Applied 1 Nov 2026 – 30 Nov 2026", "Applied since …", "All dates". */
export function rangeSummary(range: Pick<DateRangeCheck, 'from' | 'to'>): string {
  const { from, to } = range;
  if (from && to) return from === to ? `Applied on ${formatDay(from)}` : `Applied ${formatDay(from)} – ${formatDay(to)}`;
  if (from) return `Applied since ${formatDay(from)}`;
  if (to) return `Applied up to ${formatDay(to)}`;
  return 'All dates';
}

export type QuickRange = 'last7' | 'last30' | 'thisMonth' | 'all';
export const QUICK_RANGES: { value: QuickRange; label: string }[] = [
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'all', label: 'All time' },
];

/** The from / to days a quick range button fills in. */
export function quickRange(range: QuickRange, today: string): { appliedFrom: string; appliedTo: string } {
  switch (range) {
    case 'last7':
      return { appliedFrom: addDays(today, -6), appliedTo: today };
    case 'last30':
      return { appliedFrom: addDays(today, -29), appliedTo: today };
    case 'thisMonth':
      return { appliedFrom: `${today.slice(0, 8)}01`, appliedTo: today };
    case 'all':
      return { appliedFrom: '', appliedTo: '' };
  }
}

// ───────────────────────────── Filtering ─────────────────────────────

const norm = (s: string | null | undefined) => (s ?? '').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
const contains = (value: string | null | undefined, part: string) => !norm(part) || norm(value).includes(norm(part));

export function filterApplications(list: AppliedJob[], f: ApplicationFilters, range: Pick<DateRangeCheck, 'from' | 'to'>): AppliedJob[] {
  return list.filter(({ job, appliedAt }) => {
    if (!contains(job.companyName, f.company)) return false;
    if (!contains(job.positionName, f.position)) return false;
    if (!contains(job.location, f.location)) return false;
    if (f.websites.length && !f.websites.includes(job.website)) return false;
    if (f.workModels.length && !f.workModels.includes(job.workModel as JobLocationType)) return false;
    if (f.employmentTypes.length && !f.employmentTypes.includes(job.employmentType as JobType)) return false;
    if (f.status && (job.applicationStatus ?? 'APPLIED') !== f.status) return false;
    const day = localDay(appliedAt);
    if (range.from && day < range.from) return false;
    if (range.to && day > range.to) return false;
    return true;
  });
}

const STATUS_ORDER: Record<string, number> = Object.fromEntries(APPLIED_STATUSES.map((s, i) => [s, i]));

export function sortApplications(list: AppliedJob[], sort: ApplicationSort): AppliedJob[] {
  const value = (a: AppliedJob): string | number => {
    switch (sort.key) {
      case 'company':
        return norm(a.job.companyName);
      case 'position':
        return norm(a.job.positionName);
      case 'appliedAt':
        return new Date(a.appliedAt).getTime();
      case 'match':
        // Unrated jobs go last in both directions.
        return a.job.matchRating ?? (sort.dir === 'desc' ? -1 : 101);
      case 'status':
        return STATUS_ORDER[a.job.applicationStatus ?? 'APPLIED'] ?? 99;
    }
  };
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va < vb) return -dir;
    if (va > vb) return dir;
    return new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime();
  });
}

export const hasFilters = (f: ApplicationFilters) =>
  Object.entries(f).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== ''));

// ─────────────────────── URL <-> filters (reload, Back, bookmarks) ───────────────────────

const list = (v: string | null) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const pick = <T extends string>(v: string | null, allowed: readonly T[]) => list(v).filter((x): x is T => (allowed as readonly string[]).includes(x));
const WORK_MODELS: JobLocationType[] = ['HYBRID', 'REMOTE', 'ON_SITE'];
const EMPLOYMENT_TYPES: JobType[] = ['FULL_TIME', 'PERMANENT', 'PART_TIME', 'CONTRACT', 'TEMPORARY', 'INTERNSHIP'];
const SORT_KEYS: ApplicationSortKey[] = ['company', 'position', 'appliedAt', 'match', 'status'];

export function readFiltersFromUrl(sp: URLSearchParams): { filters: ApplicationFilters; sort: ApplicationSort } {
  const status = sp.get('status') ?? '';
  const sortKey = sp.get('sort') as ApplicationSortKey | null;
  return {
    filters: {
      company: sp.get('company') ?? '',
      position: sp.get('position') ?? '',
      location: sp.get('location') ?? '',
      websites: list(sp.get('websites')),
      workModels: pick(sp.get('workModels'), WORK_MODELS),
      employmentTypes: pick(sp.get('employmentTypes'), EMPLOYMENT_TYPES),
      // Kept as typed so a bad date shows its message instead of vanishing.
      appliedFrom: sp.get('from') ?? '',
      appliedTo: sp.get('to') ?? '',
      status: (APPLIED_STATUSES as string[]).includes(status) ? (status as AppliedStatus) : '',
    },
    sort: {
      key: sortKey && SORT_KEYS.includes(sortKey) ? sortKey : DEFAULT_SORT.key,
      dir: sp.get('dir') === 'asc' ? 'asc' : sp.get('dir') === 'desc' ? 'desc' : DEFAULT_SORT.dir,
    },
  };
}

export function filtersToUrl(f: ApplicationFilters, sort: ApplicationSort): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.company) sp.set('company', f.company);
  if (f.position) sp.set('position', f.position);
  if (f.location) sp.set('location', f.location);
  if (f.websites.length) sp.set('websites', f.websites.join(','));
  if (f.workModels.length) sp.set('workModels', f.workModels.join(','));
  if (f.employmentTypes.length) sp.set('employmentTypes', f.employmentTypes.join(','));
  if (f.appliedFrom) sp.set('from', f.appliedFrom);
  if (f.appliedTo) sp.set('to', f.appliedTo);
  if (f.status) sp.set('status', f.status);
  if (sort.key !== DEFAULT_SORT.key || sort.dir !== DEFAULT_SORT.dir) {
    sp.set('sort', sort.key);
    sp.set('dir', sort.dir);
  }
  return sp;
}

/** The filters and sort as GET /api/jobs/applied parameters (invalid dates are left out). */
export function toApiQuery(f: ApplicationFilters, range: Pick<DateRangeCheck, 'from' | 'to'>, sort: ApplicationSort): AppliedListQuery {
  return {
    company: f.company.trim() || undefined,
    position: f.position.trim() || undefined,
    location: f.location.trim() || undefined,
    websites: f.websites.length ? f.websites : undefined,
    workModels: f.workModels.length ? f.workModels : undefined,
    employmentTypes: f.employmentTypes.length ? f.employmentTypes : undefined,
    appliedFrom: range.from ?? undefined,
    appliedTo: range.to ?? undefined,
    status: f.status || undefined,
    sort: sort.key,
    dir: sort.dir,
  };
}

/** Mock mode: the same filters and sort, done in the browser on the stored list. */
export function applyQueryLocally(list: AppliedJob[], q: AppliedListQuery): AppliedJob[] {
  const filters: ApplicationFilters = {
    company: q.company ?? '',
    position: q.position ?? '',
    location: q.location ?? '',
    websites: q.websites ?? [],
    workModels: (q.workModels ?? []) as JobLocationType[],
    employmentTypes: (q.employmentTypes ?? []) as JobType[],
    appliedFrom: q.appliedFrom ?? '',
    appliedTo: q.appliedTo ?? '',
    status: q.status ?? '',
  };
  return sortApplications(
    filterApplications(list, filters, { from: q.appliedFrom ?? null, to: q.appliedTo ?? null }),
    { key: q.sort ?? DEFAULT_SORT.key, dir: q.dir ?? DEFAULT_SORT.dir },
  );
}
