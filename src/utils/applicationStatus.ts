import type { AppliedStatus, StatusChangeRequest, StatusDateRule, StatusOption } from '../types';

/**
 * Status-change helpers for the Job Applications page. The rules themselves (which date each
 * status takes, the notes limit) come from GET /api/jobs/status-options; these functions only
 * apply them, the same way the backend does (ai-job-apply-backend/src/services/statusRules.ts).
 */

export const APPLIED_STATUSES: AppliedStatus[] = ['APPLIED', 'INTERVIEWING', 'OFFER', 'REJECTED', 'WITHDRAWN', 'ATTAINED'];

export const isAppliedStatus = (s: string | null | undefined): s is AppliedStatus =>
  APPLIED_STATUSES.includes((s ?? '') as AppliedStatus);

/** Moving away from these asks for confirmation: they're usually final. */
export const FINAL_STATUSES: AppliedStatus[] = ['ATTAINED', 'REJECTED'];

/** Badge colour per status. */
export const STATUS_TONE: Record<AppliedStatus, 'info' | 'progress' | 'good' | 'bad' | 'neutral'> = {
  APPLIED: 'info',
  INTERVIEWING: 'progress',
  OFFER: 'good',
  ATTAINED: 'good',
  REJECTED: 'bad',
  WITHDRAWN: 'neutral',
};

// ───────────────────────────── Dates ─────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar day of a date, as YYYY-MM-DD. */
export function localDay(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** YYYY-MM-DD `n` days after `day` (negative = before). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return localDay(new Date(y, m - 1, d + n));
}

/** True for a real calendar date written as YYYY-MM-DD (2026-02-30 is not). */
export function isIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return y >= 1900 && date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** "15 Dec 2026" for a YYYY-MM-DD day. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Why `day` breaks the rule, or null when it's fine (the backend's checkDate). */
export function checkDate(rule: StatusDateRule, day: string, ctx: { today: string; appliedOn: string | null }): string | null {
  const applied = ctx.appliedOn;
  const afterApplied = applied ? `after the day you applied (${formatDay(applied)})` : null;
  switch (rule) {
    case 'future':
      return day > ctx.today ? null : 'Must be after today. An approximate date is fine.';
    case 'afterApplied':
      return !applied || day > applied ? null : `Must be ${afterApplied}.`;
    case 'appliedToToday':
      if (day > ctx.today) return applied ? `Must be ${afterApplied} and not later than today.` : 'Must not be later than today.';
      if (applied && day <= applied) return `Must be ${afterApplied} and not later than today.`;
      return null;
  }
}

/** min / max for a status's date box, so the date picker only offers allowed days. */
export function dateBounds(rule: StatusDateRule, ctx: { today: string; appliedOn: string | null }): { min?: string; max?: string } {
  const afterApplied = ctx.appliedOn ? addDays(ctx.appliedOn, 1) : undefined;
  switch (rule) {
    case 'future':
      return { min: addDays(ctx.today, 1) };
    case 'afterApplied':
      return { min: afterApplied };
    case 'appliedToToday':
      return { min: afterApplied, max: ctx.today };
  }
}

// ───────────────────────────── Notes ─────────────────────────────

/** Characters as people count them (and as the backend counts them): an emoji is one. */
export const charCount = (s: string) => Array.from(s).length;

/** `s` cut to at most `max` characters (never splitting an emoji). */
export function limitChars(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max).join('') : s;
}

/** Notes as the backend counts them: "\r\n" is one character, as the browser sends it. */
export const notesLength = (s: string) => charCount(s.replace(/\r\n?/g, '\n'));

/** The live counter's state: "137 / 1000", amber from 90%, red at the limit. */
export function notesCounter(notes: string, max: number): { text: string; level: 'ok' | 'near' | 'full' } {
  const n = notesLength(notes);
  return { text: `${n} / ${max}`, level: n >= max ? 'full' : n >= max * 0.9 ? 'near' : 'ok' };
}

// ─────────────────────────── The request ───────────────────────────

export interface StatusForm {
  status: AppliedStatus;
  date: string;
  notes: string;
}

/**
 * Checks the dialog's form the way the backend will and builds the request body (only the
 * status's own date field is sent). Notes over the limit are refused here: the page never sends them.
 */
export function buildStatusChange(
  form: StatusForm,
  option: StatusOption,
  ctx: { today: string; appliedOn: string | null; notesMaxLength: number },
): { ok: true; body: StatusChangeRequest } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const body: StatusChangeRequest = { status: form.status };
  if (option.dateField) {
    const date = form.date.trim();
    if (!date) {
      if (option.dateRequired) errors.date = `Enter the ${(option.dateLabel ?? 'date').toLowerCase()}`;
    } else if (!isIsoDate(date)) {
      errors.date = 'Enter a real date';
    } else {
      const problem = option.dateRule ? checkDate(option.dateRule, date, ctx) : null;
      if (problem) errors.date = problem;
      else body[option.dateField] = date;
    }
  }
  if (notesLength(form.notes) > ctx.notesMaxLength) {
    errors.notes = `Notes can have at most ${ctx.notesMaxLength} characters.`;
  } else if (form.notes.trim()) {
    body.notes = form.notes;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, body };
}

/** A new idempotency key for one change (reused if the same change is retried). */
export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** The date a job's current status carries, for the Status column ("Interviewing · ~15 Dec 2026"). */
export function statusDateText(job: { applicationStatus?: string; interviewDate?: string | null; offerDate?: string | null; rejectionDate?: string | null; startDate?: string | null }): string | null {
  switch (job.applicationStatus) {
    case 'INTERVIEWING':
      return job.interviewDate ? `~${formatDay(job.interviewDate)}` : null;
    case 'OFFER':
      return job.offerDate ? formatDay(job.offerDate) : null;
    case 'REJECTED':
      return job.rejectionDate ? formatDay(job.rejectionDate) : null;
    case 'ATTAINED':
      return job.startDate ? `starts ${formatDay(job.startDate)}` : null;
    default:
      return null;
  }
}
