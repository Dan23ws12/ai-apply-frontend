import type { AiAction, SearchProvider, SearchUsageRow, TokenUsageRow } from '../api/spending';

export const ACTION_LABELS: Record<AiAction, string> = {
  FRAUD_RATING: 'Fraud rating',
  MATCH_RATING: 'Match rating',
  RESUME_TAILORING: 'Resume tailoring',
  COVER_LETTER: 'Cover letter',
  FORM_ANSWERS: 'Form answers',
  OTHER: 'Other',
};
/** Fixed order = fixed colour slot. "Other" is always last. */
export const ACTION_ORDER: AiAction[] = ['FRAUD_RATING', 'MATCH_RATING', 'RESUME_TAILORING', 'COVER_LETTER', 'FORM_ANSWERS', 'OTHER'];

export const PROVIDER_LABELS: Record<SearchProvider, string> = { JSEARCH: 'JSearch', SERPAPI: 'SerpApi' };
export const PROVIDER_ORDER: SearchProvider[] = ['JSEARCH', 'SERPAPI'];

export type RangeKey = '7d' | '30d' | '90d' | 'mtd';
export const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'mtd', label: 'Month to date' },
];

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function rangeDates(range: RangeKey, now = new Date()): { from: Date; to: Date } {
  const to = new Date(now);
  to.setHours(0, 0, 0, 0);
  if (range === 'mtd') return { from: new Date(to.getFullYear(), to.getMonth(), 1), to };
  const days = { '7d': 7, '30d': 30, '90d': 90 }[range];
  return { from: new Date(to.getTime() - (days - 1) * DAY), to };
}

export type BucketSize = 'day' | 'week';

export interface Buckets {
  size: BucketSize;
  keys: string[];
  labels: string[];
  keyOf: (iso: string) => string;
}

/** Daily buckets up to 31 days, weekly (starting Monday) beyond that. */
export function makeBuckets(from: Date, to: Date): Buckets {
  const days = Math.round((to.getTime() - from.getTime()) / DAY) + 1;
  const size: BucketSize = days > 31 ? 'week' : 'day';
  const startOf = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    if (size === 'week') x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  };
  const keys: string[] = [];
  const labels: string[] = [];
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  for (let d = startOf(from); d <= to; d = new Date(d.getTime() + (size === 'week' ? 7 : 1) * DAY)) {
    // Re-normalise in case of daylight-saving shifts.
    const k = isoDay(startOf(d));
    if (keys.includes(k)) continue;
    keys.push(k);
    labels.push(size === 'week' ? `Wk of ${fmt(startOf(d))}` : fmt(d));
  }
  return { size, keys, labels, keyOf: (iso) => isoDay(startOf(new Date(iso))) };
}

export const totalTokens = (r: TokenUsageRow) => r.inputTokens + r.outputTokens + r.cacheReadTokens + r.cacheWriteTokens;

/** Sum of fn(row) per bucket, per group. Returns group -> values aligned with bucket keys. */
export function sumByBucket<R extends { usedAt: string }, G extends string>(
  rows: R[], buckets: Buckets, groupOf: (r: R) => G, value: (r: R) => number,
): Map<G, number[]> {
  const index = new Map(buckets.keys.map((k, i) => [k, i]));
  const out = new Map<G, number[]>();
  for (const r of rows) {
    const i = index.get(buckets.keyOf(r.usedAt));
    if (i === undefined) continue;
    const g = groupOf(r);
    if (!out.has(g)) out.set(g, buckets.keys.map(() => 0));
    out.get(g)![i]! += value(r);
  }
  return out;
}

/**
 * Average tokens per application in each bucket, split by usage type: for every bucket,
 * the tokens of each type divided by the number of distinct applications that used tokens.
 * Rows without an applicationId are left out.
 */
export function avgPerApplicationByBucket(rows: TokenUsageRow[], buckets: Buckets): Map<AiAction, number[]> {
  const withApp = rows.filter((r) => r.applicationId);
  const sums = sumByBucket(withApp, buckets, (r) => r.action, totalTokens);
  const apps = buckets.keys.map(() => new Set<string>());
  const index = new Map(buckets.keys.map((k, i) => [k, i]));
  for (const r of withApp) {
    const i = index.get(buckets.keyOf(r.usedAt));
    if (i !== undefined) apps[i]!.add(r.applicationId!);
  }
  const out = new Map<AiAction, number[]>();
  for (const [action, values] of sums) out.set(action, values.map((v, i) => (apps[i]!.size ? v / apps[i]!.size : 0)));
  return out;
}

export function distinctApplications(rows: TokenUsageRow[]) {
  return new Set(rows.map((r) => r.applicationId).filter(Boolean)).size;
}

export function groupTotals<R, K extends string>(rows: R[], key: (r: R) => K, value: (r: R) => number) {
  const m = new Map<K, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + value(r));
  return m;
}

export const searchCredits = (rows: SearchUsageRow[]) => rows.reduce((s, r) => s + r.credits, 0);

// ---------- Formatting ----------

export function compact(n: number): string {
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K`;
  return Math.round(n).toLocaleString();
}

export function usd(n: number, digits = 2): string {
  // en-CA renders USD as "US$", so it can't be mistaken for the CAD totals.
  return n.toLocaleString('en-CA', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });
}
