import { describe, expect, it, vi } from 'vitest';

// localStorage stand-in (the client reads the login token from it).
const store = new Map<string, string>([['aja.token', 'test-token']]);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { dispatchEvent: () => true });

const { ApiError, changeApplicationStatus, editStatusNotes, getAppliedJobs } = await import('./client');

type Call = { url: string; init: RequestInit };
function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  }));
  return calls;
}

async function failure(p: Promise<unknown>): Promise<InstanceType<typeof ApiError>> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected the request to fail');
}


describe('changeApplicationStatus', () => {
  it('sends the change with the time zone, idempotency key and login', async () => {
    const calls = mockFetch(200, { job: { id: 'j1' }, appliedAt: '2026-11-20T00:00:00Z', documents: {} });
    await changeApplicationStatus('j1', { status: 'INTERVIEWING', interviewDate: '2026-12-15', notes: 'Call' }, 'key-12345678');
    const { url, init } = calls[0]!;
    expect(url).toMatch(/\/api\/jobs\/j1\/status$/);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ status: 'INTERVIEWING', interviewDate: '2026-12-15', notes: 'Call' });
    const h = init.headers as Record<string, string>;
    expect(h['idempotency-key']).toBe('key-12345678');
    expect(h['x-time-zone']).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(h.authorization).toBe('Bearer test-token');
    expect(h['content-type']).toBe('application/json');
  });

  it('reads per-field messages from a 400', async () => {
    mockFetch(400, { error: 'Invalid status change', details: { rejectionDate: 'Must be after the day you applied', salary: 'Unknown field' }, requestId: 'r-1' });
    const e = await failure(changeApplicationStatus('j1', { status: 'REJECTED', rejectionDate: '2026-11-20' }, 'key-12345678'));
    expect(e.status).toBe(400);
    expect(e.fields).toEqual({ rejectionDate: 'Must be after the day you applied', salary: 'Unknown field' });
    expect(e.message).toBe('Must be after the day you applied');
    expect(e.requestId).toBe('r-1');
  });

  it('reads the "change pending" reason from a 409', async () => {
    mockFetch(409, { error: 'A status change for this job is still being saved.', details: { reason: 'status_change_pending' } });
    const e = await failure(changeApplicationStatus('j1', { status: 'OFFER' }, 'key-12345678'));
    expect(e.status).toBe(409);
    expect(e.reason).toBe('status_change_pending');
    expect(e.fields).toBeUndefined();
  });

  it('keeps the request id of a failed save for the error message', async () => {
    mockFetch(500, { error: "Your status wasn't changed", details: { reason: 'status_change_failed' }, requestId: 'req-42' });
    const e = await failure(changeApplicationStatus('j1', { status: 'OFFER' }, 'key-12345678'));
    expect(e.reason).toBe('status_change_failed');
    expect(e.requestId).toBe('req-42');
    expect(e.message).toBe("Your status wasn't changed");
    // A 500's details aren't field messages.
    expect(e.fields).toBeUndefined();
  });

  it('reads the wait time of a 429', async () => {
    mockFetch(429, { error: 'Too many status changes. Please try again in 40 s.' }, { 'retry-after': '40' });
    const e = await failure(changeApplicationStatus('j1', { status: 'OFFER' }, 'key-12345678'));
    expect(e.retryAfterSeconds).toBe(40);
  });
});

describe('editStatusNotes', () => {
  it('sends only the notes and returns the history', async () => {
    const calls = mockFetch(200, { items: [{ id: '7', notes: 'New' }] });
    const items = await editStatusNotes('j1', '7', 'New');
    expect(calls[0]!.url).toMatch(/\/api\/jobs\/j1\/history\/7$/);
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ notes: 'New' });
    expect(items).toEqual([{ id: '7', notes: 'New' }]);
  });
});

describe('getAppliedJobs', () => {
  it('sends the page, filters and sort as query parameters with the time zone', async () => {
    const calls = mockFetch(200, { items: [], total: 0, page: 2, pageSize: 10, totalPages: 0 });
    await getAppliedJobs(2, 10, {
      company: 'Acme & Co', websites: ['LINKEDIN', 'INDEED'], workModels: [], appliedFrom: '2026-11-01', status: 'OFFER', sort: 'match', dir: 'asc',
    });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe('/api/jobs/applied');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '2', pageSize: '10', company: 'Acme & Co', websites: 'LINKEDIN,INDEED', appliedFrom: '2026-11-01', status: 'OFFER', sort: 'match', dir: 'asc',
    });
    expect((calls[0]!.init.headers as Record<string, string>)['x-time-zone']).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('sends only the page when there are no filters', async () => {
    const calls = mockFetch(200, { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 });
    await getAppliedJobs(1);
    expect(new URL(calls[0]!.url).search).toBe('?page=1&pageSize=10');
  });
});
