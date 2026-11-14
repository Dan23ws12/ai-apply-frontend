import type {
  ApplicationDocuments,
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
 * VITE_USE_MOCKS (default "true") serves in-browser mock data so the UI can be
 * built before the backend endpoints exist. Set it to "false" and VITE_API_URL to
 * the ai-job-apply-backend URL to use the real API. Functions marked TODO have no
 * matching backend endpoint yet.
 */
export const USE_MOCKS = (import.meta.env.VITE_USE_MOCKS ?? 'true') !== 'false';
const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const TOKEN_KEY = 'aja.token';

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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.message ?? body.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const delay = (ms = 400) => new Promise((r) => setTimeout(r, ms));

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
      user: {
        id: 'mock-user',
        firstName: capitalize(name[0] ?? 'Jane'),
        lastName: capitalize(name[1] ?? 'Doe'),
        email,
      },
    };
  }
  return request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}

export async function register(data: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  if (USE_MOCKS) {
    await delay();
    return { token: 'mock-token', user: { id: 'mock-user', firstName: data.firstName, lastName: data.lastName, email: data.email } };
  }
  return request('/api/auth/register', { method: 'POST', body: JSON.stringify(data) });
}

/** TODO(backend): no password-reset endpoints exist yet. */
export async function requestPasswordReset(email: string): Promise<void> {
  await delay();
  void email;
}

/** TODO(backend): no password-reset endpoints exist yet. */
export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await delay();
  void token;
  void newPassword;
}

/** TODO(backend): no change-password endpoint exists yet. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await delay();
  if (!currentPassword) throw new ApiError(400, 'Current password is required');
  void newPassword;
}

// ---------- Users ----------

export async function updateUser(data: Pick<User, 'firstName' | 'lastName' | 'email'>): Promise<User> {
  if (USE_MOCKS) {
    await delay();
    return { id: 'mock-user', ...data };
  }
  const res = await request<{ user: User }>('/api/users/me', { method: 'PATCH', body: JSON.stringify(data) });
  return res.user;
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    return;
  }
  await request('/api/users/me/profile', {
    method: 'PUT',
    body: JSON.stringify({
      ...profile,
      yearsOfExperience: profile.yearsOfExperience ? Number(profile.yearsOfExperience) : undefined,
    }),
  });
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    return;
  }
  const { jobsPerSearch, pagesPerSearch } = settings;
  await request('/api/users/me/settings', { method: 'PATCH', body: JSON.stringify({ jobsPerSearch, pagesPerSearch }) });
}

/** Which job sites have a saved login. The API never returns passwords. */
export async function getSiteCredentials(): Promise<SearchWebsite[]> {
  if (USE_MOCKS) {
    await delay(200);
    return JSON.parse(localStorage.getItem('aja.mock.connectedSites') ?? '[]');
  }
  const res = await request<Record<string, unknown>>('/api/users/me/credentials');
  return Object.keys(res).filter((k) => res[k]).map((k) => k.toUpperCase() as SearchWebsite);
}

export async function saveSiteCredentials(site: SearchWebsite, email: string, password: string): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    // Only the connected flag is kept in mock mode — never the password.
    const current = new Set(await getSiteCredentials());
    current.add(site);
    localStorage.setItem('aja.mock.connectedSites', JSON.stringify([...current]));
    return;
  }
  await request('/api/users/me/credentials', {
    method: 'PUT',
    body: JSON.stringify({ [site.toLowerCase()]: { email, password } }),
  });
}

export async function removeSiteCredentials(site: SearchWebsite): Promise<void> {
  if (USE_MOCKS) {
    await delay();
    const remaining = (await getSiteCredentials()).filter((s) => s !== site);
    localStorage.setItem('aja.mock.connectedSites', JSON.stringify(remaining));
    return;
  }
  // TODO(backend): DELETE /api/users/me/credentials currently removes all sites.
  await request('/api/users/me/credentials', { method: 'DELETE' });
}

// ---------- Jobs ----------

/**
 * Runs a job search. TODO(backend): the API runs saved search criteria
 * (POST /api/search-criteria/:id/run) asynchronously; an on-demand search
 * endpoint that returns results is needed for this page.
 */
export async function searchJobs(req: JobSearchRequest): Promise<Job[]> {
  if (!USE_MOCKS) {
    return request('/api/jobs/search', { method: 'POST', body: JSON.stringify(req) });
  }
  await delay(600);
  const words = req.query
    .split(/\s+/)
    .map((w) => w.replace(/s$/, ''))
    .filter((w) => w.length > 2 && !['and', 'the', 'for', 'with'].includes(w));
  const location = req.location.trim().toLowerCase();
  const after = req.postedAfter ? new Date(req.postedAfter).getTime() : null;

  return MOCK_JOBS.filter((job) => {
    const text = `${job.positionName} ${job.description}`.toLowerCase();
    if (words.length && !words.some((w) => text.includes(w))) return false;
    if (location && !job.location.toLowerCase().includes(location) && job.workModel !== 'REMOTE') return false;
    if (after !== null && new Date(job.postedAt).getTime() < after) return false;
    if (!req.websites.includes(job.website)) return false;
    if (req.workModels.length && !req.workModels.includes(job.workModel)) return false;
    if (req.employmentTypes.length && !req.employmentTypes.includes(job.employmentType)) return false;
    return true;
  });
}

export async function getJob(id: string): Promise<Job | null> {
  if (USE_MOCKS) {
    await delay(200);
    return MOCK_JOBS.find((j) => j.id === id) ?? null;
  }
  return request(`/api/jobs/${encodeURIComponent(id)}`);
}

/** AI-generated resume and cover letter for a job. */
export async function getDocuments(job: Job): Promise<ApplicationDocuments> {
  if (USE_MOCKS) {
    await delay(500);
    return mockDocumentsFor(job);
  }
  // TODO(backend): map GET /api/jobs/:id/files to previews + download URLs.
  const docs = mockDocumentsFor(job);
  docs.resume.url = `${API_URL}/api/jobs/${job.id}/files/resume`;
  docs.coverLetter.url = `${API_URL}/api/jobs/${job.id}/files/cover-letter`;
  return docs;
}

function capitalize(s: string) {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}
