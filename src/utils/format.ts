import { DATE_POSTED_OPTIONS, FRAUD_BANDS, MATCH_BANDS } from '../constants';
import type { DatePostedRange } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Oldest date a post may have for the chosen range. Calendar days are counted,
 * weekends included ("Past month" = the past 30 days). Returns null for "All time".
 */
export function postedAfterDate(range: DatePostedRange, now = new Date()): Date | null {
  const days = DATE_POSTED_OPTIONS.find((o) => o.value === range)?.days ?? null;
  if (days === null) return null;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return new Date(start.getTime() - days * DAY_MS);
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatRelative(iso: string, now = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? '1 month ago' : `${months} months ago`;
}

export type RatingColor = 'green' | 'yellow' | 'red' | 'none';

export function fraudColor(rating: number | null): RatingColor {
  if (rating === null) return 'none';
  if (rating <= FRAUD_BANDS.greenMax) return 'green';
  if (rating <= FRAUD_BANDS.yellowMax) return 'yellow';
  return 'red';
}

export function matchColor(rating: number | null): RatingColor {
  if (rating === null) return 'none';
  if (rating >= MATCH_BANDS.greenMin) return 'green';
  if (rating >= MATCH_BANDS.yellowMin) return 'yellow';
  return 'red';
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
