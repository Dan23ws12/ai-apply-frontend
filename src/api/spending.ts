import { USE_MOCKS, tokenStore } from './client';

/**
 * Spending data. Mirrors the backend's /api/spending routes
 * (ai-job-apply-backend/src/routes/spending.routes.ts): raw AI token usage rows,
 * raw search API usage rows and the monthly summary (budgets). The page aggregates
 * the raw rows itself so it can break every chart down by usage type.
 */

export type AiAction = 'FRAUD_RATING' | 'MATCH_RATING' | 'RESUME_TAILORING' | 'COVER_LETTER' | 'FORM_ANSWERS' | 'OTHER';
export type SearchProvider = 'JSEARCH' | 'SERPAPI';

export interface TokenUsageRow {
  id: string;
  applicationId: string | null;
  action: AiAction;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  webSearchRequests: number;
  estimatedCostUsd: number | null;
  usedAt: string;
}

export interface SearchUsageRow {
  id: string;
  provider: SearchProvider;
  credits: number;
  resultCount: number | null;
  usedAt: string;
}

export interface BudgetStatus {
  id: string;
  name: string;
  limitUsd: number;
  spentUsd: number;
  percentUsed: number | null;
  warning: boolean;
  overLimit: boolean;
}

export interface SearchQuota {
  provider: SearchProvider;
  service: string | null;
  creditsUsed: number;
  includedUnits: number | null;
  percentOfQuota: number | null;
}

export interface SpendingData {
  tokenUsage: TokenUsageRow[];
  searchUsage: SearchUsageRow[];
  budgets: BudgetStatus[];
  searchQuotas: SearchQuota[];
}

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

async function get<T>(path: string): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`${API_URL}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`Could not load spending data (${res.status})`);
  return res.json();
}

/** Fetches every page of a paged spending list. */
async function getAll<T>(path: string, from: string, to: string): Promise<T[]> {
  const pageSize = 500;
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const res = await get<{ items: T[]; total: number }>(`${path}?from=${from}&to=${to}&page=${page}&pageSize=${pageSize}`);
    all.push(...res.items);
    if (all.length >= res.total || res.items.length === 0) return all;
  }
}

/** `from` and `to` are inclusive "YYYY-MM-DD" dates. */
export async function getSpendingData(from: string, to: string): Promise<SpendingData> {
  if (USE_MOCKS) {
    await new Promise((r) => setTimeout(r, 400));
    return mockSpending(from, to);
  }
  const [tokenUsage, searchUsage, summary] = await Promise.all([
    getAll<TokenUsageRow>('/api/spending/token-usage', from, to),
    getAll<SearchUsageRow>('/api/spending/search-usage', from, to),
    get<{ budgets: BudgetStatus[]; search: SearchQuota[] }>('/api/spending/summary'),
  ]);
  return {
    tokenUsage: tokenUsage.map((r) => ({ ...r, id: String(r.id), estimatedCostUsd: r.estimatedCostUsd == null ? null : Number(r.estimatedCostUsd) })),
    searchUsage: searchUsage.map((r) => ({ ...r, id: String(r.id) })),
    budgets: summary.budgets,
    searchQuotas: summary.search,
  };
}

// ---------- Mock data ----------

/** Deterministic pseudo-random numbers so the mock charts don't change on every load. */
function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Roughly what each step costs per call (input, output tokens) and its $/MTok (Opus-class pricing).
const MOCK_PROFILE: Record<Exclude<AiAction, 'OTHER'>, { input: number; output: number; search?: number }> = {
  FRAUD_RATING: { input: 6500, output: 900, search: 2 },
  MATCH_RATING: { input: 9000, output: 1100 },
  RESUME_TAILORING: { input: 14000, output: 3800 },
  COVER_LETTER: { input: 11000, output: 2200 },
  FORM_ANSWERS: { input: 7000, output: 1500 },
};
const PRICE = { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25, searchPer1k: 10 };

function cost(r: Omit<TokenUsageRow, 'estimatedCostUsd' | 'id' | 'usedAt' | 'applicationId' | 'action' | 'model'>) {
  return (
    (r.inputTokens * PRICE.input + r.outputTokens * PRICE.output + r.cacheReadTokens * PRICE.cacheRead + r.cacheWriteTokens * PRICE.cacheWrite) / 1e6 +
    (r.webSearchRequests * PRICE.searchPer1k) / 1000
  );
}

const MOCK_DAYS = 400; // covers the whole year to date
let mockCache: { tokenUsage: TokenUsageRow[]; searchUsage: SearchUsageRow[] } | null = null;

/** Generates the same mock usage every time (cached), so all ranges agree with each other. */
function mockRows() {
  if (mockCache) return mockCache;
  const rand = seeded(20261114);
  const tokenUsage: TokenUsageRow[] = [];
  const searchUsage: SearchUsageRow[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let id = 0;

  for (let d = MOCK_DAYS - 1; d >= 0; d--) {
    const day = new Date(today.getTime() - d * 86400000);
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    const ramp = 0.4 + (MOCK_DAYS - d) / 500; // usage grows over time
    const at = (h: number) => new Date(day.getTime() + h * 3600000 + Math.floor(rand() * 3600000)).toISOString();

    // Job searches: JSearch first, SerpApi as backup.
    const searches = Math.round((weekend ? 1 : 3 + rand() * 4) * ramp);
    for (let i = 0; i < searches; i++) {
      const provider: SearchProvider = rand() < 0.82 ? 'JSEARCH' : 'SERPAPI';
      searchUsage.push({ id: `s${id++}`, provider, credits: 1 + Math.floor(rand() * 2), resultCount: 10, usedAt: at(8 + i) });
    }

    // Jobs found are rated; good matches get documents; some are applied to (form answers).
    const jobs = Math.round(searches * (1.2 + rand() * 1.6));
    for (let j = 0; j < jobs; j++) {
      const appId = `app-${d}-${j}`;
      const steps: Exclude<AiAction, 'OTHER'>[] = ['FRAUD_RATING'];
      if (rand() > 0.12) steps.push('MATCH_RATING');
      if (steps.length === 2 && rand() > 0.55) steps.push('RESUME_TAILORING', 'COVER_LETTER');
      if (steps.length === 4 && rand() > 0.4) steps.push('FORM_ANSWERS');
      for (const action of steps) {
        const p = MOCK_PROFILE[action];
        const jitter = 0.75 + rand() * 0.5;
        const cached = Math.round(p.input * 0.45 * jitter);
        const row = {
          inputTokens: Math.round(p.input * 0.55 * jitter),
          outputTokens: Math.round(p.output * jitter),
          cacheReadTokens: cached,
          cacheWriteTokens: rand() < 0.1 ? Math.round(p.input * 0.3) : 0,
          webSearchRequests: p.search ?? 0,
        };
        tokenUsage.push({
          id: `t${id++}`,
          applicationId: appId,
          action,
          model: action === 'FRAUD_RATING' || action === 'MATCH_RATING' ? 'claude-sonnet-5-5' : 'claude-opus-5-5',
          ...row,
          estimatedCostUsd: Number(cost(row).toFixed(6)),
          usedAt: at(9 + (j % 10)),
        });
      }
    }
  }

  mockCache = { tokenUsage, searchUsage };
  return mockCache;
}

function mockSpending(from: string, to: string): SpendingData {
  const { tokenUsage, searchUsage } = mockRows();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(`${from}T00:00:00`).getTime();
  const end = new Date(`${to}T00:00:00`).getTime() + 86400000;
  const inRange = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= start && t < end;
  };

  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).getTime();
  const monthAi = tokenUsage.filter((r) => new Date(r.usedAt).getTime() >= monthStart).reduce((s, r) => s + (r.estimatedCostUsd ?? 0), 0);
  const monthCredits = (p: SearchProvider) =>
    searchUsage.filter((r) => r.provider === p && new Date(r.usedAt).getTime() >= monthStart).reduce((s, r) => s + r.credits, 0);
  const budget = (id: string, name: string, limitUsd: number, spentUsd: number): BudgetStatus => {
    const percentUsed = Math.round((spentUsd / limitUsd) * 100);
    return { id, name, limitUsd, spentUsd: Number(spentUsd.toFixed(2)), percentUsed, warning: percentUsed >= 80, overLimit: percentUsed >= 100 };
  };
  const quota = (provider: SearchProvider, service: string, includedUnits: number): SearchQuota => {
    const creditsUsed = monthCredits(provider);
    return { provider, service, creditsUsed, includedUnits, percentOfQuota: Math.round((creditsUsed / includedUnits) * 100) };
  };

  return {
    tokenUsage: tokenUsage.filter((r) => inRange(r.usedAt)),
    searchUsage: searchUsage.filter((r) => inRange(r.usedAt)),
    budgets: [budget('b-ai', 'Anthropic API', 60, monthAi), budget('b-all', 'All APIs', 100, monthAi + 25)],
    searchQuotas: [quota('JSEARCH', 'JSearch (RapidAPI)', 500), quota('SERPAPI', 'SerpApi', 100)],
  };
}

// ---------- Monthly API spending ----------

export interface Money {
  amount: number;
  currency: string;
}

/** What the APIs cost in one calendar month. */
export interface ApiSpendMonth {
  /** "YYYY-MM" */
  month: string;
  /** Estimated cost of the Claude API calls made that month (USD, from token usage). */
  claudeUsd: number;
  /** Payments for job search APIs (JSearch, SerpApi, ...) covering that month, in their own currency. */
  jobSearch: Money[];
}

interface PaymentRow {
  amount: number;
  currency: string;
  periodStart: string | null;
  datePaid: string | null;
  createdAt: string;
  service: { name: string; category: 'AI' | 'JOB_SEARCH' | 'OTHER' };
}

const monthOf = (iso: string) => iso.slice(0, 7);

/** API spending per month from January of `year` up to the current month. */
export async function getApiSpendByMonth(year: number): Promise<ApiSpendMonth[]> {
  const now = new Date();
  const lastMonth = year === now.getFullYear() ? now.getMonth() : 11;
  const months = Array.from({ length: lastMonth + 1 }, (_, m) => `${year}-${String(m + 1).padStart(2, '0')}`);
  const result = new Map(months.map((m) => [m, { month: m, claudeUsd: 0, jobSearch: [] as Money[] }]));

  if (USE_MOCKS) {
    await new Promise((r) => setTimeout(r, 300));
    for (const r of mockRows().tokenUsage) {
      const entry = result.get(monthOf(localIso(r.usedAt)));
      if (entry) entry.claudeUsd += r.estimatedCostUsd ?? 0;
    }
    // Mock plan: JSearch Pro billed monthly in USD; one SerpApi top-up paid in CAD.
    for (const entry of result.values()) entry.jobSearch.push({ amount: 25, currency: 'USD' });
    result.get(months[Math.max(0, months.length - 3)]!)?.jobSearch.push({ amount: 20, currency: 'CAD' });
    return [...result.values()];
  }

  const [totals, payments] = await Promise.all([
    get<{ items: { period: string; estimatedCostUsd: number }[] }>(
      `/api/spending/token-usage/totals?by=month&from=${year}-01-01&to=${year}-12-31`,
    ),
    get<{ items: PaymentRow[] }>('/api/spending/payments'),
  ]);
  for (const t of totals.items) {
    const entry = result.get(t.period);
    if (entry) entry.claudeUsd += Number(t.estimatedCostUsd) || 0;
  }
  // A payment counts in the month its covered period starts (or, without a period, the month it was paid).
  for (const p of payments.items) {
    if (p.service.category !== 'JOB_SEARCH') continue;
    const entry = result.get(monthOf(p.periodStart ?? p.datePaid ?? p.createdAt));
    if (entry) entry.jobSearch.push({ amount: Number(p.amount), currency: p.currency });
  }
  return [...result.values()];
}

/** "YYYY-MM-DD..." in local time for an ISO timestamp. */
function localIso(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
