import type { PlacementRule, PositionType } from '../types';

/**
 * Unsaved skill placement rules (docs/base-resume-uploads-plan.md §17b, "Keeping unsaved placement
 * input"). One draft per list: each position type's rules, and the general rules.
 *
 * - Kept in sessionStorage: per browser tab, survives a refresh, gone when the tab or browser closes.
 * - Expire 30 minutes after the last edit.
 * - Removed when the user leaves the page (after confirming) or signs out.
 */

export type DraftScope = PositionType | 'general';
export interface Draft { rules: PlacementRule[]; editedAt: number }
export type Drafts = Partial<Record<DraftScope, Draft>>;

export const DRAFT_TTL_MS = 30 * 60 * 1000;
const PREFIX = 'aja.placementDrafts.';

const keyFor = (userId: string) => PREFIX + userId;

/** Drafts for this user that haven't expired, and the scopes of those that had. */
export function loadDrafts(userId: string, now = Date.now()): { drafts: Drafts; expired: DraftScope[] } {
  let raw: Drafts = {};
  try {
    raw = JSON.parse(sessionStorage.getItem(keyFor(userId)) ?? '{}') as Drafts;
  } catch {
    raw = {};
  }
  const drafts: Drafts = {};
  const expired: DraftScope[] = [];
  for (const [scope, d] of Object.entries(raw) as [DraftScope, Draft][]) {
    if (!d || !Array.isArray(d.rules) || typeof d.editedAt !== 'number') continue;
    if (now - d.editedAt > DRAFT_TTL_MS) expired.push(scope);
    else drafts[scope] = d;
  }
  if (expired.length) storeDrafts(userId, drafts);
  return { drafts, expired };
}

export function storeDrafts(userId: string, drafts: Drafts): void {
  try {
    if (Object.keys(drafts).length) sessionStorage.setItem(keyFor(userId), JSON.stringify(drafts));
    else sessionStorage.removeItem(keyFor(userId));
  } catch {
    // Storage blocked or full: drafts then only last while the page is open.
  }
}

/** Removes every user's drafts in this tab (on sign-out: another person may sign in here). */
export function clearAllDrafts(): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    // nothing stored
  }
}

export function expiresAt(d: Draft): Date {
  return new Date(d.editedAt + DRAFT_TTL_MS);
}
