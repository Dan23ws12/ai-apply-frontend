import type {
  AppliedJob,
  ApplicationDocuments,
  DocumentKind,
  GeneratedDocument,
  Job,
  JobSearchRequest,
  SearchWebsite,
  User,
  UserProfile,
  UserSettings,
} from '../types';
import { MOCK_JOBS, mockDocumentsFor } from './mockData';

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
  constructor(public status: number, message: string) {
    super(message);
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
  // Validation errors: details = { field: ["message", ...] }. Show the first one.
  if (body.details && typeof body.details === 'object' && !Array.isArray(body.details)) {
    const first = Object.values(body.details as Record<string, unknown>).flat().find((m) => typeof m === 'string');
    if (first) return first as string;
  }
  return base;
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
    throw new ApiError(res.status, errorMessage(body, res.status));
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
export const SETTINGS_LIMITS = { jobsPerSearch: { min: 1, max: 50 }, pagesPerSearch: { min: 1, max: 5 } };

export async function getSearchSettings(): Promise<Pick<UserSettings, 'jobsPerSearch' | 'pagesPerSearch'> | null> {
  if (USE_MOCKS) return null;
  const res = await request<{ settings: { jobsPerSearch: number; pagesPerSearch: number } }>('/api/users/me/settings');
  return { jobsPerSearch: res.settings.jobsPerSearch, pagesPerSearch: res.settings.pagesPerSearch };
}

/** Only jobsPerSearch / pagesPerSearch are stored by the backend; the rest stays in this browser. */
export async function saveSettings(settings: UserSettings): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    return;
  }
  const { jobsPerSearch, pagesPerSearch } = settings;
  await request('/api/users/me/settings', json('PATCH', { jobsPerSearch, pagesPerSearch }));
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
}

/** Runs a search now. New results are rated (fraud, then match) in the background. */
export async function searchJobs(req: JobSearchRequest): Promise<SearchResult> {
  if (!USE_MOCKS) {
    const res = await send('/api/jobs/search', json('POST', req));
    return { jobs: await res.json(), warning: res.headers.get('X-Search-Warning') ?? undefined };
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
    if (!req.websites.includes(job.website as SearchWebsite)) return false;
    if (req.workModels.length && !req.workModels.includes(job.workModel as never)) return false;
    if (req.employmentTypes.length && !req.employmentTypes.includes(job.employmentType as never)) return false;
    return true;
  });
  return { jobs };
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
  createdAt: string;
}

const BOARDS = ['LINKEDIN', 'GLASSDOOR', 'INDEED'];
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
  const website = BOARDS.includes(v.searchWebsite)
    ? v.searchWebsite
    : (v.applyOptions?.find((o) => BOARDS.includes(o.website))?.website ?? v.searchWebsite);
  return {
    id: v.id,
    companyName: v.company?.name ?? v.companyName,
    positionName: v.positionName,
    location: v.location ?? '',
    workModel: v.locationType,
    employmentType: v.jobType,
    website: website as Job['website'],
    postedAt: v.postedAt ?? v.createdAt,
    salary: salaryText(v),
    description: v.description ?? '',
    applyUrl: v.applicationLink,
    fraudRating: v.fraudRating,
    matchRating: v.matchRating,
    applicationStatus: v.applicationStatus,
    appliedAt: v.applicationStatus === 'APPLIED' ? v.applicationDate : null,
  };
}

export async function getJob(id: string): Promise<Job | null> {
  if (USE_MOCKS) {
    await delay(200);
    return MOCK_JOBS.find((j) => j.id === id) ?? null;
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

export const getSavedJobs = () => request<Job[]>('/api/jobs/saved');
export const saveJob = (id: string) => request<Job>(`/api/jobs/${id}/saved`, json('PUT'));
export const unsaveJob = (id: string) => request<void>(`/api/jobs/${id}/saved`, json('DELETE'));
export const getAppliedJobs = () => request<AppliedJob[]>('/api/jobs/applied');
export const markApplied = (id: string) => request<AppliedJob>(`/api/jobs/${id}/applied`, json('POST', {}));

// ---------- Documents ----------

/** The resume and cover letter for a job. Each is null until it has been generated. */
export async function getDocuments(job: Job): Promise<ApplicationDocuments> {
  if (USE_MOCKS) {
    await delay(500);
    return mockDocumentsFor(job);
  }
  return request(`/api/jobs/${job.id}/documents`);
}

/** Asks the AI to write the resume and cover letter now (takes a little while). */
export async function generateDocuments(jobId: string): Promise<void> {
  if (USE_MOCKS) return delay(1200);
  try {
    await request(`/api/jobs/${jobId}/documents`, json('POST'));
  } catch (err) {
    // The API answers 500 "Internal server error" when its AI service can't be reached.
    if (err instanceof ApiError && err.status >= 500) {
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
