/**
 * Page-number paging helpers (pure, no React), shared by the job lists and the Pagination component.
 * "Page (jobs)" here means one group of JOBS_PAGE_SIZE jobs, not a page of the website.
 */

/** Jobs shown per page (jobs) on every job list. Same as the backend's default pageSize. */
export const JOBS_PAGE_SIZE = 10;

/** Up to this many pages (jobs), every page gets a button; above it, gaps are shown as "…". */
export const MAX_PAGE_BUTTONS = 7;

/** A paged list as the backend returns it. */
export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Pages (jobs) needed for `total` jobs (0 when there are none). */
export function totalPagesFor(total: number, pageSize = JOBS_PAGE_SIZE): number {
  return Math.ceil(Math.max(0, total) / pageSize);
}

/** `page` kept within 1..totalPages (1 when there are no pages). */
export function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(1, Math.floor(page) || 1), Math.max(1, totalPages));
}

/** Reads ?page=: a whole number of 1 or more, else 1. */
export function parsePage(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** The jobs of one page (jobs) of a list held in memory. */
export function pageSlice<T>(list: T[], page: number, pageSize = JOBS_PAGE_SIZE): T[] {
  return list.slice((page - 1) * pageSize, page * pageSize);
}

/** Paged<T> for a list held in memory (mock mode, Job Search results). */
export function pageOf<T>(list: T[], page: number, pageSize = JOBS_PAGE_SIZE): Paged<T> {
  const totalPages = totalPagesFor(list.length, pageSize);
  const p = clampPage(page, totalPages);
  return { items: pageSlice(list, p, pageSize), total: list.length, page: p, pageSize, totalPages };
}

/**
 * The page buttons to show, in order; 'gap' is an "…".
 * Up to MAX_PAGE_BUTTONS pages: every page. More: first, last, the current page and its
 * neighbours, with at least 3 numbers at either end (1 2 3 … 8 on page 1 or 2, like most shops).
 * A gap that would hide only one page shows that page instead.
 */
export function pageItems(page: number, totalPages: number): (number | 'gap')[] {
  if (totalPages <= 0) return [];
  const current = clampPage(page, totalPages);
  if (totalPages <= MAX_PAGE_BUTTONS) return Array.from({ length: totalPages }, (_, i) => i + 1);

  let start = Math.max(2, current - 1);
  let end = Math.min(totalPages - 1, current + 1);
  if (current <= 3) end = Math.max(end, 3);
  if (current >= totalPages - 2) start = Math.min(start, totalPages - 2);

  const items: (number | 'gap')[] = [1];
  if (start === 3) items.push(2);
  else if (start > 3) items.push('gap');
  for (let p = start; p <= end; p++) items.push(p);
  if (end === totalPages - 2) items.push(totalPages - 1);
  else if (end < totalPages - 2) items.push('gap');
  items.push(totalPages);
  return items;
}

/** "Showing 11–20 of 74 jobs". */
export function rangeText(page: number, pageSize: number, total: number, noun = 'job'): string {
  const plural = total === 1 ? noun : `${noun}s`;
  if (total === 0) return `0 ${plural}`;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return `Showing ${first}–${last} of ${total} ${plural}`;
}
