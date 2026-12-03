import type {
  AppliedJob,
  ApplicationDocuments,
  BaseResumeStatus,
  CheckReport,
  DocumentKind,
  FormattingChoices,
  FormattingReview,
  PlacementException,
  PlacementOptions,
  PlacementOverview,
  PlacementRule,
  PositionType,
  SkillCategory,
  SkillsLists,
  GeneratedDocument,
  Job,
  JobSearchRequest,
  JobSitesInfo,
  PastJobsFilters,
  PastJobsResponse,
  PastJobsSort,
  SearchRun,
  SearchWebsite,
  AppliedListQuery,
  AppliedSummary,
  StatusChangeRequest,
  StatusHistoryItem,
  StatusOptions,
  User,
  UserProfile,
  UserSettings,
} from '../types';
import { MOCK_JOBS, MOCK_JOB_SITES, MOCK_STATUS_OPTIONS, mockDocumentsFor } from './mockData';
import { JOBS_PAGE_SIZE, pageOf, type Paged } from '../utils/pagination';

/**
 * API layer. Every page talks to the backend only through this file.
 *
 * VITE_USE_MOCKS (default "true") serves in-browser mock data. Set it to "false" and
 * VITE_API_URL to the ai-job-apply-backend URL to use the real API.
 */
export const USE_MOCKS = (import.meta.env.VITE_USE_MOCKS ?? 'true') !== 'false';
export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const TOKEN_KEY = 'aja.token';

/** Fired when the backend rejects the saved login (expired or signed out elsewhere). */
export const UNAUTHORIZED_EVENT = 'aja:unauthorized';

export class ApiError extends Error {
  /**
   * @param retryAfterSeconds From the Retry-After header on 429 (rate limited): seconds until
   * the request can be tried again. The message already says how long to wait.
   * @param reason The API's `details.reason`, when it gives one (e.g. "documents_in_progress").
   * @param details The API's whole `details` object (e.g. { code: "FORMATTING_ISSUES", positionType }
   * or { report } for a rejected base resume).
   */
  constructor(
    public status: number,
    message: string,
    public retryAfterSeconds?: number,
    public reason?: string,
    /** Per-field messages of a 400 (e.g. { rejectionDate: "Must be …" }). */
    public fields?: Record<string, string>,
    /** The backend's request id, to quote when reporting a failure. */
    public requestId?: string,
    /** The API's whole `details` object (e.g. { code: "FORMATTING_ISSUES", positionType } or { report }). */
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }

  /** details.code, e.g. NO_BASE_RESUME, NAME_MISMATCH, FORMATTING_ISSUES, STALE_REVIEW. */
  get code(): string | undefined {
    const c = this.details?.code;
    return typeof c === 'string' ? c : undefined;
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** Turns the backend's { error, details } into one readable message. */
function errorMessage(body: { error?: string; message?: string; details?: unknown }, status: number): string {
  const base = body.error ?? body.message ?? `Request failed (${status})`;
  // Validation errors: details = { field: ["message", ...] }. Show the first one. Other details
  // (e.g. { service: "ai", reason }) aren't messages, so only list values count.
  if (body.details && typeof body.details === 'object' && !Array.isArray(body.details)) {
    const first = Object.values(body.details as Record<string, unknown>).filter(Array.isArray).flat().find((m) => typeof m === 'string');
    if (first) return first as string;
    // Some routes send one message per field: { field: "message" }.
    const fields = fieldMessages(body.details, status);
    if (fields) return Object.values(fields)[0]!;
  }
  return base;
}

/** { field: "message" } details of a 400, or undefined. */
function fieldMessages(details: unknown, status: number): Record<string, string> | undefined {
  if (status !== 400 || !details || typeof details !== 'object' || Array.isArray(details)) return undefined;
  const entries = Object.entries(details as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string');
  return entries.length ? Object.fromEntries(entries) : undefined;
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const token = tokenStore.get();
  const isForm = init.body instanceof FormData;
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body && !isForm ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // A rejected token means the session is over: sign out locally (login itself returns 401 too).
    if (res.status === 401 && token && !path.startsWith('/api/auth/login')) {
      tokenStore.clear();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    const retryAfter = Number(res.headers.get('retry-after'));
    const details = (body as { details?: unknown })?.details;
    const detailsObj = details && typeof details === 'object' && !Array.isArray(details) ? (details as Record<string, unknown>) : undefined;
    const reason = detailsObj?.reason;
    const requestId = (body as { requestId?: unknown })?.requestId;
    throw new ApiError(res.status, errorMessage(body, res.status), retryAfter > 0 ? retryAfter : undefined,
      typeof reason === 'string' ? reason : undefined, fieldMessages(details, res.status),
      typeof requestId === 'string' ? requestId : undefined, detailsObj);
  }
  return res;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await send(path, init);
  const text = res.status === 204 ? '' : await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
const delay = (ms = 400) => new Promise<void>((r) => setTimeout(r, ms));

// ---------- Auth ----------

interface AuthResponse {
  user: User;
  token: string;
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  if (USE_MOCKS) {
    await delay();
    if (!email || !password) throw new ApiError(400, 'Email and password are required');
    const name = email.split('@')[0]!.split(/[._-]/);
    return {
      token: 'mock-token',
      user: { id: 'mock-user', firstName: capitalize(name[0] ?? 'Jane'), lastName: capitalize(name[1] ?? 'Doe'), email },
    };
  }
  return request('/api/auth/login', json('POST', { email, password }));
}

export async function register(data: { firstName: string; lastName: string; email: string; password: string }): Promise<AuthResponse> {
  if (USE_MOCKS) {
    await delay();
    return { token: 'mock-token', user: { id: 'mock-user', firstName: data.firstName, lastName: data.lastName, email: data.email } };
  }
  return request('/api/auth/register', json('POST', data));
}

/** Ends this session on the server. Other devices stay signed in. */
export async function logout(): Promise<void> {
  if (USE_MOCKS) return;
  await request('/api/auth/logout', json('POST'));
}

/** Ends every session of this account, on all devices. */
export async function logoutAll(): Promise<void> {
  if (USE_MOCKS) return delay();
  await request('/api/auth/logout-all', json('POST'));
}

/** Always succeeds, whether or not the email has an account. */
export async function requestPasswordReset(email: string): Promise<void> {
  if (USE_MOCKS) return delay();
  await request('/api/auth/password-reset/request', json('POST', { email }));
}

/** Sets a new password from the emailed link's token. Signs the account out everywhere. */
export async function resetPassword(token: string, newPassword: string): Promise<void> {
  if (USE_MOCKS) return delay();
  await request('/api/auth/password-reset/confirm', json('POST', { token, newPassword }));
}

/** Changes the password. Other sessions are signed out; this one stays signed in. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    if (!currentPassword) throw new ApiError(400, 'Current password is required');
    return;
  }
  await request('/api/auth/change-password', json('POST', { currentPassword, newPassword }));
}

// ---------- Users ----------

/** Only the name can be changed; the backend doesn't support changing the email yet. */
export async function updateUser(data: Pick<User, 'firstName' | 'lastName'>): Promise<Partial<User>> {
  if (USE_MOCKS) {
    await delay();
    return data;
  }
  const res = await request<{ user: User }>('/api/users/me', json('PATCH', data));
  return res.user;
}

type ServerProfile = { [K in keyof UserProfile]?: UserProfile[K] | number | null };

/** Backend profile (nulls, number) -> form profile (strings). */
function fromServerProfile(p: ServerProfile): Partial<UserProfile> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'requiresSponsorship') out[k] = Boolean(v);
    else if (typeof v === 'string' || typeof v === 'number') out[k] = String(v);
  }
  return out as Partial<UserProfile>;
}

export async function getProfile(): Promise<Partial<UserProfile> | null> {
  if (USE_MOCKS) return null;
  const res = await request<{ profile: ServerProfile }>('/api/users/me/profile');
  return fromServerProfile(res.profile);
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    return;
  }
  // The backend rejects empty strings for URLs: send null for every empty field.
  const body = Object.fromEntries(
    Object.entries(profile).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v]),
  ) as Record<string, unknown>;
  body.yearsOfExperience = profile.yearsOfExperience.trim() === '' ? null : Number(profile.yearsOfExperience);
  await request('/api/users/me/profile', json('PUT', body));
}

/** Limits enforced by the backend for the search settings it stores. */
export const SETTINGS_LIMITS = {
  jobsPerSearch: { min: 1, max: 50 },
  pagesPerSearch: { min: 1, max: 5 },
  maxFraudRating: { min: 0, max: 100 },
  minMatchRating: { min: 0, max: 100 },
};

type ServerSettings = Pick<UserSettings, 'jobsPerSearch' | 'pagesPerSearch' | 'maxFraudRating' | 'minMatchRating'>;

export async function getSearchSettings(): Promise<ServerSettings | null> {
  if (USE_MOCKS) return null;
  const { settings: s } = await request<{ settings: ServerSettings }>('/api/users/me/settings');
  return { jobsPerSearch: s.jobsPerSearch, pagesPerSearch: s.pagesPerSearch, maxFraudRating: s.maxFraudRating, minMatchRating: s.minMatchRating };
}

/** The backend stores the search settings and the fraud / match limits; theme and currency stay in this browser. */
export async function saveSettings(settings: UserSettings): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    return;
  }
  const { jobsPerSearch, pagesPerSearch, maxFraudRating, minMatchRating } = settings;
  await request('/api/users/me/settings', json('PATCH', { jobsPerSearch, pagesPerSearch, maxFraudRating, minMatchRating }));
}

// ---------- Job sites ----------

/** The job sites the backend supports (the only list of them). Public: no login needed. */
export async function getJobSites(): Promise<JobSitesInfo> {
  if (USE_MOCKS) return MOCK_JOB_SITES;
  const res = await request<JobSitesInfo & { boards?: string[] }>('/api/job-sites');
  return { sites: res.sites, loginSites: res.loginSites, otherLabel: res.otherLabel };
}

// ---------- Job site logins ----------

/** Sites with a saved login and the email saved for each. The API never returns passwords. */
export async function getSiteCredentials(): Promise<Partial<Record<SearchWebsite, string>>> {
  if (USE_MOCKS) {
    await delay(200);
    return JSON.parse(localStorage.getItem('aja.mock.connectedSites.v2') ?? '{}');
  }
  const res = await request<Record<string, { email: string } | undefined>>('/api/users/me/credentials');
  return Object.fromEntries(
    Object.entries(res).filter(([, v]) => v).map(([k, v]) => [k.toUpperCase(), v!.email]),
  ) as Partial<Record<SearchWebsite, string>>;
}

export async function saveSiteCredentials(site: SearchWebsite, email: string, password: string): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    // Only the email is kept in mock mode — never the password.
    const current = await getSiteCredentials();
    localStorage.setItem('aja.mock.connectedSites.v2', JSON.stringify({ ...current, [site]: email }));
    return;
  }
  await request(`/api/users/me/credentials/${site.toLowerCase()}`, json('PUT', { email, password }));
}

export async function removeSiteCredentials(site: SearchWebsite): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    const { [site]: _removed, ...rest } = await getSiteCredentials();
    localStorage.setItem('aja.mock.connectedSites.v2', JSON.stringify(rest));
    return;
  }
  await request(`/api/users/me/credentials/${site.toLowerCase()}`, json('DELETE'));
}

// ---------- Jobs ----------

export interface SearchResult {
  jobs: Job[];
  /** Something the user should know, e.g. the backup provider was used. */
  warning?: string;
  /** The backend's search run, for loading these results again (real mode only). */
  runId?: string;
}

/** Runs a search now. New results are rated (fraud, then match) in the background. */
export async function searchJobs(req: JobSearchRequest): Promise<SearchResult> {
  if (!USE_MOCKS) {
    const res = await send('/api/jobs/search', json('POST', req));
    return {
      jobs: await res.json(),
      warning: res.headers.get('X-Search-Warning') ?? undefined,
      runId: res.headers.get('X-Search-Run-Id') ?? undefined,
    };
  }
  await delay(600);
  const words = req.query
    .split(/\s+/)
    .map((w) => w.replace(/s$/, ''))
    .filter((w) => w.length > 2 && !['and', 'the', 'for', 'with'].includes(w));
  const location = req.location.trim().toLowerCase();
  const after = req.postedAfter ? new Date(req.postedAfter).getTime() : null;

  const jobs = MOCK_JOBS.filter((job) => {
    const text = `${job.positionName} ${job.description}`.toLowerCase();
    if (words.length && !words.some((w) => text.includes(w))) return false;
    if (location && !job.location.toLowerCase().includes(location) && job.workModel !== 'REMOTE') return false;
    if (after !== null && new Date(job.postedAt).getTime() < after) return false;
    if (req.websites?.length && !req.websites.includes(job.website)) return false;
    if (req.workModels.length && !req.workModels.includes(job.workModel as never)) return false;
    if (req.employmentTypes.length && !req.employmentTypes.includes(job.employmentType as never)) return false;
    return true;
  });
  return { jobs };
}

/**
 * The jobs a search run returned, in the same order, with their current ratings and status.
 * Null when the run is gone or isn't yours. Real mode only.
 */
export async function getSearchRunResults(runId: string): Promise<Job[] | null> {
  try {
    const res = await request<{ jobs: Job[] }>(`/api/jobs/search-runs/${encodeURIComponent(runId)}/results`);
    return res.jobs;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return null;
    throw err;
  }
}

/** GET /api/jobs/:id returns the backend's full job view; this maps it to the frontend Job. */
interface JobView {
  id: string;
  companyName: string;
  company?: { name: string } | null;
  positionName: string;
  description?: string | null;
  location: string | null;
  jobType: Job['employmentType'];
  locationType: Job['workModel'];
  searchWebsite: string;
  /** The site to show (the backend picks it). */
  website?: string;
  applicationLink: string;
  applyOptions?: { website: string }[];
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  postedAt: string | null;
  fraudRating: number | null;
  matchRating: number | null;
  applicationStatus: string;
  applicationDate: string | null;
  ratingBlockedUntil?: string | null;
  ratingInProgress?: boolean;
  dismissedAt?: string | null;
  positionType?: PositionType | null;
  skipResumeTypeWarning?: boolean;
  createdAt: string;
}

const SALARY_PERIOD: Record<string, string> = { YEAR: 'a year', MONTH: 'a month', WEEK: 'a week', DAY: 'a day', HOUR: 'an hour' };

function salaryText(v: JobView): string | undefined {
  const { salaryMin: min, salaryMax: max, salaryCurrency: cur, salaryPeriod: period } = v;
  if (min == null && max == null) return undefined;
  const symbol = !cur || /USD|CAD|AUD|NZD|\$/.test(cur) ? '$' : `${cur} `;
  const fmt = (n: number) => `${symbol}${Math.round(n).toLocaleString('en-CA')}`;
  const range = min != null && max != null && min !== max ? `${fmt(min)} – ${fmt(max)}` : fmt((min ?? max)!);
  const per = period ? SALARY_PERIOD[period.toUpperCase()] : undefined;
  return per ? `${range} ${per}` : range;
}

function fromJobView(v: JobView): Job {
  return {
    id: v.id,
    companyName: v.company?.name ?? v.companyName,
    positionName: v.positionName,
    location: v.location ?? '',
    workModel: v.locationType,
    employmentType: v.jobType,
    website: v.website ?? v.searchWebsite,
    postedAt: v.postedAt ?? v.createdAt,
    salary: salaryText(v),
    description: v.description ?? '',
    applyUrl: v.applicationLink,
    fraudRating: v.fraudRating,
    matchRating: v.matchRating,
    applicationStatus: v.applicationStatus,
    appliedAt: APPLIED_STATUS_VALUES.includes(v.applicationStatus) ? v.applicationDate : null,
    ratingBlockedUntil: v.ratingBlockedUntil ?? null,
    ratingInProgress: v.ratingInProgress ?? false,
    dismissedAt: v.dismissedAt ?? null,
    positionType: v.positionType ?? null,
    skipResumeTypeWarning: v.skipResumeTypeWarning ?? false,
  };
}

export async function getJob(id: string): Promise<Job | null> {
  if (USE_MOCKS) {
    await delay(200);
    const job = MOCK_JOBS.find((j) => j.id === id);
    return job ? { ...job, dismissedAt: mockDismissed().includes(id) ? job.postedAt : null } : null;
  }
  try {
    const res = await request<{ item: JobView }>(`/api/jobs/${encodeURIComponent(id)}`);
    return fromJobView(res.item);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return null;
    throw err;
  }
}

// ---------- Saved / applied ----------
// In mock mode these lists live in the browser (see JobsContext); these calls are real-mode only.

const pageParams = (page: number, pageSize: number) => `page=${page}&pageSize=${pageSize}`;
/** One page (jobs) of your saved jobs, newest first. A page past the end returns the last page. */
export const getSavedJobs = (page: number, pageSize = JOBS_PAGE_SIZE) =>
  request<Paged<Job>>(`/api/jobs/saved?${pageParams(page, pageSize)}`);
/** Ids of every saved job (for the Saved state of the Save buttons). */
export const getSavedJobIds = () => request<string[]>('/api/jobs/saved/ids');
export const saveJob = (id: string) => request<Job>(`/api/jobs/${id}/saved`, json('PUT'));
export const unsaveJob = (id: string) => request<void>(`/api/jobs/${id}/saved`, json('DELETE'));
/**
 * One page (jobs) of the jobs you applied to, with fresh document links, filtered and sorted on
 * the server (default: newest applied first). Dates are your own days (time zone header).
 */
export const getAppliedJobs = (page: number, pageSize = JOBS_PAGE_SIZE, query: AppliedListQuery = {}) => {
  const qs = new URLSearchParams(pageParams(page, pageSize));
  for (const [k, v] of Object.entries(query)) {
    const value = Array.isArray(v) ? v.join(',') : v;
    if (value) qs.set(k, value);
  }
  return request<Paged<AppliedJob>>(`/api/jobs/applied?${qs}`, { headers: timeZoneHeader() });
};

/** Counts per status and the next interviews, for the dashboard. */
export const getAppliedSummary = () => request<AppliedSummary>('/api/jobs/applied/summary', { headers: timeZoneHeader() });
/** Ids of every job you applied to. */
export const getAppliedJobIds = () => request<string[]>('/api/jobs/applied/ids');
export const markApplied = (id: string) => request<AppliedJob>(`/api/jobs/${id}/applied`, json('POST', {}));

// ---------- Status after applying ----------

/** The backend's statuses of a job you applied to. */
const APPLIED_STATUS_VALUES: string[] = ['APPLIED', 'INTERVIEWING', 'OFFER', 'REJECTED', 'WITHDRAWN', 'ATTAINED'];

/** The user's time zone, so the backend's "today" is the user's today. */
function timeZoneHeader(): Record<string, string> {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? { 'x-time-zone': tz } : {};
  } catch {
    return {};
  }
}

/** Statuses, their date rules and the notes limit. Mock mode: the same rules as the backend's defaults. */
export async function getStatusOptions(): Promise<StatusOptions> {
  if (USE_MOCKS) {
    await delay(100);
    return MOCK_STATUS_OPTIONS;
  }
  return request<StatusOptions>('/api/jobs/status-options');
}

/**
 * Changes the status of a job you applied to and returns its updated row. The idempotency key
 * makes a retry of the same change (e.g. after a timeout) apply once. Real mode only; mock mode
 * changes the browser's list in JobsContext.
 */
export const changeApplicationStatus = (id: string, change: StatusChangeRequest, idempotencyKey: string) =>
  request<AppliedJob>(`/api/jobs/${id}/status`, {
    ...json('PATCH', change),
    headers: { ...timeZoneHeader(), 'idempotency-key': idempotencyKey },
  });

export async function getStatusHistory(id: string): Promise<StatusHistoryItem[]> {
  if (USE_MOCKS) return [];
  return (await request<{ items: StatusHistoryItem[] }>(`/api/jobs/${id}/history`)).items;
}

/** Edits the notes of one history entry and returns the updated history. */
export async function editStatusNotes(id: string, eventId: string, notes: string): Promise<StatusHistoryItem[]> {
  return (await request<{ items: StatusHistoryItem[] }>(`/api/jobs/${id}/history/${eventId}`, json('PATCH', { notes }))).items;
}

// ---------- Past jobs ----------

/** Unrated jobs rank just below this match rating (above "very low" matches). Same as the backend. */
export const VERY_LOW_MATCH_RATING = 40;
export const PAST_JOBS_WINDOW_MONTHS = 2;
const MOCK_DISMISSED_KEY = 'aja.mockDismissed';

function pastJobsParams(f: PastJobsFilters, sort: PastJobsSort, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams({ sort, datePosted: f.datePosted, ...extra });
  // No list = every site (the backend's default).
  if (f.websites.length) p.set('websites', f.websites.join(','));
  if (f.query.trim()) p.set('q', f.query.trim());
  if (f.location.trim()) p.set('location', f.location.trim());
  if (f.workModels.length) p.set('workModels', f.workModels.join(','));
  if (f.employmentTypes.length) p.set('employmentTypes', f.employmentTypes.join(','));
  if (f.searchRunId) p.set('searchRunId', f.searchRunId);
  if (f.unratedOnly) p.set('unratedOnly', 'true');
  if (f.includeHidden) p.set('includeHidden', 'true');
  return p.toString();
}

const mockDismissed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(MOCK_DISMISSED_KEY) ?? '[]');
  } catch {
    return [];
  }
};

/** Same order as the backend: best match (unrated just below 40), lower fraud, newest found. */
export function comparePastJobs(sort: PastJobsSort) {
  const match = (j: Job) => j.matchRating ?? VERY_LOW_MATCH_RATING - 0.5;
  const fraud = (j: Job) => j.fraudRating ?? 101;
  const time = (s?: string | null) => (s ? new Date(s).getTime() : -Infinity);
  return (a: Job, b: Job) => {
    let d = 0;
    if (sort === 'match') d = match(b) - match(a);
    else if (sort === 'posted') d = time(b.postedAt) - time(a.postedAt);
    else d = time(b.foundAt) - time(a.foundAt); // found: newest first
    if (Number.isNaN(d)) d = 0;
    if (d === 0) d = fraud(a) - fraud(b);
    if (d === 0) d = time(b.foundAt) - time(a.foundAt);
    if (Number.isNaN(d)) d = 0;
    if (d === 0) d = a.id.localeCompare(b.id);
    return d;
  };
}

/**
 * Jobs earlier searches found that you haven't saved or applied to, found in the past 2 months,
 * with no fraud rating or one below your limit. `mock` is used in mock mode only (the backend
 * reads your limit itself and knows what you saved).
 */
export async function getPastJobs(
  filters: PastJobsFilters,
  sort: PastJobsSort,
  page: number,
  pageSize: number,
  mock: { maxFraud: number; exclude: (id: string) => boolean },
  /** Hidden jobs to list anyway (hidden since the page was opened; they stay until a reload). */
  keep: string[] = [],
): Promise<PastJobsResponse> {
  if (!USE_MOCKS) {
    const extra: Record<string, string> = { page: String(page), pageSize: String(pageSize) };
    if (keep.length) extra.keep = keep.join(',');
    return request<PastJobsResponse>(`/api/jobs/past?${pastJobsParams(filters, sort, extra)}`);
  }
  await delay(300);
  const since = new Date();
  since.setMonth(since.getMonth() - PAST_JOBS_WINDOW_MONTHS);
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  const location = filters.location.trim().toLowerCase();
  const days = { PAST_WEEK: 7, PAST_2_WEEKS: 14, PAST_MONTH: 30, ALL_TIME: null }[filters.datePosted];
  const postedAfter = days === null ? null : Date.now() - days * 86_400_000;
  const dismissed = new Set(mockDismissed());
  const all = MOCK_JOBS.map((j) => ({ ...j, foundAt: j.foundAt ?? j.postedAt, dismissedAt: dismissed.has(j.id) ? j.postedAt : null }))
    .filter((j) => !mock.exclude(j.id) && (filters.includeHidden || !dismissed.has(j.id) || keep.includes(j.id)))
    .filter((j) => new Date(j.foundAt).getTime() >= since.getTime())
    .filter((j) => j.fraudRating === null || j.fraudRating < mock.maxFraud)
    .filter((j) => words.every((w) => `${j.positionName} ${j.companyName} ${j.description}`.toLowerCase().includes(w)))
    .filter((j) => !location || j.location.toLowerCase().includes(location))
    .filter((j) => postedAfter === null || new Date(j.postedAt).getTime() >= postedAfter)
    .filter((j) => !filters.websites.length || filters.websites.includes(j.website))
    .filter((j) => !filters.workModels.length || filters.workModels.includes(j.workModel as never))
    .filter((j) => !filters.employmentTypes.length || filters.employmentTypes.includes(j.employmentType as never))
    .filter((j) => !filters.unratedOnly || j.matchRating === null)
    .sort(comparePastJobs(sort));
  return {
    ...pageOf(all, page, pageSize),
    since: since.toISOString(),
    windowMonths: PAST_JOBS_WINDOW_MONTHS,
    maxFraudRating: mock.maxFraud,
    unratedCount: all.filter((j) => j.matchRating === null || j.fraudRating === null).length,
  };
}

/** "Not interested": hides the job from Past Jobs (nothing is deleted). */
export async function dismissJob(id: string): Promise<void> {
  if (USE_MOCKS) {
    localStorage.setItem(MOCK_DISMISSED_KEY, JSON.stringify([...new Set([...mockDismissed(), id])]));
    return;
  }
  await request(`/api/jobs/${id}/dismissed`, json('PUT'));
}

export async function undismissJob(id: string): Promise<void> {
  if (USE_MOCKS) {
    localStorage.setItem(MOCK_DISMISSED_KEY, JSON.stringify(mockDismissed().filter((x) => x !== id)));
    return;
  }
  await request(`/api/jobs/${id}/dismissed`, json('DELETE'));
}

/** Your searches from the Past Jobs window that found jobs, newest first. */
export async function getSearchRuns(): Promise<SearchRun[]> {
  if (USE_MOCKS) return [];
  return request<SearchRun[]>('/api/jobs/search-runs');
}

/** Rates one job now (fraud, then match). Cached ratings are reused. */
export async function rateJob(id: string): Promise<void> {
  if (USE_MOCKS) {
    await delay(800);
    return;
  }
  await request(`/api/jobs/${id}/evaluate`, json('POST'));
}

/**
 * Starts rating (in the background) up to 25 unrated past jobs on these filters. Each job gets as
 * many tries as it has attempts left today (up to 2). Returns the ids of the jobs queued.
 */
export async function rateUnratedPastJobs(filters: PastJobsFilters, sort: PastJobsSort): Promise<string[]> {
  if (USE_MOCKS) {
    await delay();
    return [];
  }
  const res = await request<{ queued: number; jobIds: string[] }>(`/api/jobs/past/rate?${pastJobsParams(filters, sort)}`, json('POST'));
  return res.jobIds;
}

// ---------- Documents ----------

/** The resume and cover letter for a job. Each is null until it has been generated. */
export async function getDocuments(job: Job): Promise<ApplicationDocuments> {
  if (USE_MOCKS) {
    await delay(500);
    return mockDocumentsFor(job);
  }
  return request(`/api/jobs/${job.id}/documents`);
}

/**
 * Asks the AI to write the resume and cover letter now (takes a little while). A 409 ApiError with
 * code NO_BASE_RESUME / NAME_MISMATCH / FORMATTING_ISSUES means the base resume can't be used yet:
 * the page asks the user and may retry with `resumeCategory` or `acknowledgeFormatting`.
 */
export async function generateDocuments(
  jobId: string,
  opts: { resumeCategory?: PositionType; acknowledgeFormatting?: boolean } = {},
): Promise<void> {
  if (USE_MOCKS) return delay(1200);
  try {
    await request(`/api/jobs/${jobId}/documents`, json('POST', opts));
  } catch (err) {
    // The API answers 500 "Internal server error" when its AI service can't be reached.
    // A 504 is the creation time limit; its message says so.
    if (err instanceof ApiError && err.status >= 500 && err.status !== 504) {
      throw new ApiError(err.status, 'The documents couldn’t be created: the AI service isn’t responding. Try again later, or upload your own.');
    }
    throw err;
  }
}

/** File types the backend accepts for uploads (it also checks the file contents). */
export const UPLOAD_ACCEPT = '.pdf,.docx,.txt';

/** Uploads the user's own resume / cover letter for a job. */
export async function uploadDocument(jobId: string, kind: DocumentKind, file: File): Promise<GeneratedDocument> {
  if (USE_MOCKS) {
    await delay(300);
    const isText = file.type.startsWith('text/') || /\.txt$/i.test(file.name);
    return {
      fileName: file.name,
      source: 'UPLOADED',
      mimeType: file.type,
      url: URL.createObjectURL(file),
      previewText: isText ? await file.text() : '',
    };
  }
  const form = new FormData();
  form.append('file', file);
  return request(`/api/jobs/${jobId}/documents/${kind}`, { method: 'POST', body: form });
}

/** Removes an uploaded file; the job goes back to its AI-generated document. */
export async function removeUploadedDocument(jobId: string, kind: DocumentKind): Promise<void> {
  if (USE_MOCKS) return delay(300);
  await request(`/api/jobs/${jobId}/documents/${kind}`, json('DELETE'));
}

function capitalize(s: string) {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

// ---------- Base resumes (docs/base-resume-uploads-plan.md) ----------

/** What the upload accepts; the backend checks the contents too. */
export const BASE_RESUME_ACCEPT = '.pdf,.docx';
export const BASE_RESUME_MAX_BYTES = 10 * 1024 * 1024;

// Mock mode keeps uploads in memory for this tab, accepted as they are.
const mockBaseResumes: Partial<Record<PositionType, BaseResumeStatus>> = {};
const mockSkills: SkillsLists = {
  all_positions: [],
  by_position_type: { software_developer: [], data_analyst: [], business_analyst: [], non_it: [] },
};
const MOCK_LABELS: Record<PositionType, string> = {
  software_developer: 'Software developer', data_analyst: 'Data analyst', business_analyst: 'Business analyst', non_it: 'Non-IT',
};

function mockStatus(): BaseResumeStatus[] {
  return (Object.keys(MOCK_LABELS) as PositionType[]).map(
    (t) => mockBaseResumes[t] ?? { position_type: t, label: MOCK_LABELS[t], uploaded: false, previous: [] },
  );
}

export async function getBaseResumes(): Promise<BaseResumeStatus[]> {
  if (USE_MOCKS) return mockStatus();
  return (await request<{ baseResumes: BaseResumeStatus[] }>('/api/base-resumes')).baseResumes;
}

export interface UploadResult {
  /** false with unchanged=true: the same file as the current one, nothing saved. */
  saved?: boolean;
  unchanged?: boolean;
  message?: string;
  report?: CheckReport;
  formatting?: FormattingReview;
  base_resume?: BaseResumeStatus;
}

/**
 * Uploads a base resume for a position type. Throws ApiError 422 with details.report when the
 * file isn't accepted (the failed stage and what to fix).
 */
export async function uploadBaseResume(type: PositionType, file: File): Promise<UploadResult> {
  if (USE_MOCKS) {
    await delay(600);
    const isPdf = /\.pdf$/i.test(file.name);
    const item: BaseResumeStatus = {
      position_type: type, label: MOCK_LABELS[type], uploaded: true, file_name: file.name,
      original_type: isPdf ? 'pdf' : 'docx', uploaded_at: new Date().toISOString(),
      // Mock mode: a file named "...messy..." gets sample formatting issues, to try the review.
      formatting_status: /messy/i.test(file.name) ? 'HAS_ISSUES' : 'OK',
      notes: isPdf ? ['Your PDF was rebuilt as a plain Word layout, so its fonts and layout were not kept.'] : [],
      auto_fixes: [], previous: mockBaseResumes[type]?.uploaded
        ? [{ id: `${Date.now()}`, file_name: mockBaseResumes[type]!.file_name, reason: 'replaced', restorable_until: new Date(Date.now() + 7 * 864e5).toISOString() }]
        : [],
    };
    mockBaseResumes[type] = item;
    return { saved: true, base_resume: item, report: { accepted: true, failed_stage: null, stages: [], auto_fixes: [], notes: item.notes ?? [] } };
  }
  const form = new FormData();
  form.append('file', file);
  return request(`/api/base-resumes/${type}`, { method: 'PUT', body: form });
}

export async function deleteBaseResume(type: PositionType): Promise<void> {
  if (USE_MOCKS) {
    delete mockBaseResumes[type];
    return delay(200);
  }
  await request(`/api/base-resumes/${type}`, json('DELETE'));
}

export async function restoreBaseResume(type: PositionType, versionId: string): Promise<UploadResult> {
  if (USE_MOCKS) return delay(300).then(() => ({}));
  return request(`/api/base-resumes/${type}/previous/${encodeURIComponent(versionId)}/restore`, json('POST'));
}

/**
 * The download name from Content-Disposition: filename*=UTF-8''… first (non-ASCII names), then
 * filename="…" or filename=…; a generic name otherwise.
 */
function fileNameFrom(header: string, type: PositionType, original: boolean): string {
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header)?.[1];
  if (star) {
    try {
      return decodeURIComponent(star.trim());
    } catch {
      /* fall through */
    }
  }
  const plain = /filename\s*=\s*"([^"]+)"/.exec(header)?.[1] ?? /filename\s*=\s*([^;]+)/.exec(header)?.[1]?.trim();
  return plain || `${type} base resume${original ? '' : '.docx'}`;
}

/** Saves the current base resume (or the original upload) through the browser. */
export async function downloadBaseResume(type: PositionType, original = false): Promise<void> {
  if (USE_MOCKS) return;
  const res = await send(`/api/base-resumes/${type}/file${original ? '?original=1' : ''}`);
  const name = fileNameFrom(res.headers.get('content-disposition') ?? '', type, original);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function getFormattingReview(type: PositionType): Promise<{ formatting: FormattingReview; sha256: string; kept_as_is: boolean }> {
  if (USE_MOCKS) {
    const messy = mockBaseResumes[type]?.formatting_status === 'HAS_ISSUES';
    return {
      formatting: {
        has_issues: messy,
        issues: messy ? [
          { id: 'heading_size', label: 'Section headings', found: [12, 13, 14], suggested: 14 },
          { id: 'text_size', label: 'Section text', found: [10.5, 11], suggested: 11 },
          { id: 'font', label: 'Font', found: ['Calibri', 'Arial'], suggested: 'Calibri' },
          { id: 'experience_order', label: 'Experience order', found: ['WORK EXPERIENCE'], suggested: true, message: "Entries in WORK EXPERIENCE aren't newest first." },
        ] : [],
        notes: [], current_font: 'Calibri',
        font_choices: ['Calibri', 'Aptos', 'Arial', 'Cambria', 'Georgia', 'Garamond', 'Times New Roman', 'Verdana', 'Tahoma'],
        limits: { name: [14, 28], heading: [10.5, 18], text: [9, 12], min_heading_gap: 0.5, step: 0.5 },
      },
      sha256: '0'.repeat(64), kept_as_is: false,
    };
  }
  return request(`/api/base-resumes/${type}/formatting`);
}

/**
 * Applies the chosen values, keeps the resume as is, or undoes the fixes. 422 with details.field
 * when a value breaks a rule; 409 code STALE_REVIEW when the resume changed since the review.
 */
export async function applyFormatting(
  type: PositionType,
  sha256: string,
  choices: FormattingChoices & { keepAsIs?: boolean; undo?: boolean },
): Promise<{ applied?: string[]; formatting?: FormattingReview; base_resume?: BaseResumeStatus }> {
  if (USE_MOCKS) {
    await delay(300);
    const item = mockBaseResumes[type];
    if (item) item.formatting_status = choices.keepAsIs ? 'KEPT_AS_IS' : choices.undo ? 'HAS_ISSUES' : 'OK';
    return { applied: Object.keys(choices).filter((k) => k !== 'keepAsIs' && k !== 'undo').map((k) => `Changed ${k}`) };
  }
  return request(`/api/base-resumes/${type}/formatting`, json('POST', { sha256, ...choices }));
}

/** Position types whose base resume wouldn't match this name (warning before saving a new name). */
export async function baseResumeNamePreview(firstName: string, lastName: string): Promise<PositionType[]> {
  if (USE_MOCKS) return [];
  const q = new URLSearchParams({ firstName, lastName });
  return (await request<{ mismatched: PositionType[] }>(`/api/base-resumes/name-preview?${q}`)).mismatched;
}

/** "Don't ask again for this job" in the "no base resume for this position type" warning. */
export async function setSkipResumeTypeWarning(jobId: string, skip: boolean): Promise<void> {
  if (USE_MOCKS) return;
  await request(`/api/jobs/${jobId}/resume-type-warning`, json('PUT', { skip }));
}

// ---------- Skills lists ----------

export async function getSkills(): Promise<SkillsLists> {
  if (USE_MOCKS) return structuredClone(mockSkills);
  return request('/api/skills');
}

/** Adds items to one list (positionType null = all position types). Returns that list. */
export async function addSkills(positionType: PositionType | null, items: string[]): Promise<string[]> {
  if (USE_MOCKS) {
    const list = positionType ? mockSkills.by_position_type[positionType] : mockSkills.all_positions;
    for (const i of items) if (!list.some((x) => x.toLowerCase() === i.toLowerCase())) list.push(i);
    return [...list];
  }
  return (await request<{ items: string[] }>('/api/skills', json('POST', { positionType, items }))).items;
}

// ---------- Skill placement rules ----------

const EMPTY_OPTIONS: PlacementOptions = { sections: [], names: [], entries: [] };
const MOCK_CATEGORIES: SkillCategory[] = [
  { id: 'ai_tools', label: 'AI tools', skills: ['Claude', 'ChatGPT', 'GitHub Copilot', 'Cursor', 'Gemini'] },
  { id: 'cloud', label: 'Cloud', skills: ['AWS', 'Azure', 'GCP', 'Firebase'] },
  { id: 'devops_cicd', label: 'DevOps and CI/CD', skills: ['Docker', 'Kubernetes', 'Jenkins', 'GitHub Actions', 'Terraform'] },
  { id: 'web_frontend', label: 'Web front end', skills: ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React'] },
  { id: 'bi_reporting', label: 'BI and reporting', skills: ['Power BI', 'Tableau', 'Looker', 'Excel'] },
];
// Mock mode: every uploaded resume offers the same sample entries; saving checks nothing.
const MOCK_PLACES: PlacementOptions = {
  sections: [{ value: 'work', label: 'All work experience' }, { value: 'projects', label: 'All projects' }],
  names: [{ value: 'northwind traders', label: 'Every entry with "Northwind Traders"' }],
  entries: [
    { value: 'work:software developer | northwind traders', label: 'Software Developer | Northwind Traders', kind: 'work', section: 'WORK EXPERIENCE' },
    { value: 'work:data analyst | northwind traders', label: 'Data Analyst | Northwind Traders', kind: 'work', section: 'WORK EXPERIENCE' },
    { value: 'work:support analyst | contoso', label: 'Support Analyst | Contoso', kind: 'work', section: 'WORK EXPERIENCE' },
    { value: 'projects:budget tracker app', label: 'Budget Tracker App', kind: 'projects', section: 'PROJECTS' },
  ],
};
const mockPlacement: PlacementOverview['rules'] = {
  general: [], by_position_type: { software_developer: [], data_analyst: [], business_analyst: [], non_it: [] },
};

export async function getPlacement(): Promise<PlacementOverview> {
  if (USE_MOCKS) {
    const uploaded = (Object.keys(MOCK_LABELS) as PositionType[]).filter((t) => mockBaseResumes[t]?.uploaded);
    return {
      rules: structuredClone(mockPlacement),
      options: {
        general: uploaded.length ? MOCK_PLACES : { ...EMPTY_OPTIONS, sections: MOCK_PLACES.sections },
        by_position_type: Object.fromEntries(uploaded.map((t) => [t, MOCK_PLACES])),
      },
      categories: MOCK_CATEGORIES,
      limits: { rules: 7, skills_per_rule: 20, targets_per_rule: 10 },
    };
  }
  return request('/api/placement-rules');
}

/**
 * Saves one list (positionType null = general rules). Throws ApiError 422 with details.problems when
 * rules conflict or repeat, or 409 (code CONFIRM_EXCEPTIONS, details.exceptions) until confirmed.
 */
export async function savePlacement(
  positionType: PositionType | null, rules: PlacementRule[], confirmExceptions = false,
): Promise<{ rules: PlacementRule[]; exceptions: PlacementException[]; notes: string[] }> {
  const clean = rules.map(({ id, kind, skills, categories, targets }) => ({
    ...(id ? { id } : {}), kind, skills, categories, targets: targets.map(({ type, value }) => ({ type, value })),
  }));
  if (USE_MOCKS) {
    await delay();
    const saved = clean.map((r) => ({ ...r, id: r.id ?? Math.random().toString(16).slice(2, 10) }));
    if (positionType) mockPlacement.by_position_type[positionType] = saved;
    else mockPlacement.general = saved;
    return { rules: saved, exceptions: [], notes: [] };
  }
  return request('/api/placement-rules', json('PUT', { positionType, rules: clean, confirmExceptions }));
}

/** Removes one item from one list. Returns that list. */
export async function removeSkill(positionType: PositionType | null, item: string): Promise<string[]> {
  if (USE_MOCKS) {
    const key = item.toLowerCase();
    if (positionType) mockSkills.by_position_type[positionType] = mockSkills.by_position_type[positionType].filter((x) => x.toLowerCase() !== key);
    else mockSkills.all_positions = mockSkills.all_positions.filter((x) => x.toLowerCase() !== key);
    return positionType ? [...mockSkills.by_position_type[positionType]] : [...mockSkills.all_positions];
  }
  const q = new URLSearchParams({ item, ...(positionType ? { positionType } : {}) });
  return (await request<{ items: string[] }>(`/api/skills?${q}`, json('DELETE'))).items;
}
