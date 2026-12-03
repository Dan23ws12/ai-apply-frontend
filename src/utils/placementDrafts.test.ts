// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { PlacementRule } from '../types';
import { clearAllDrafts, DRAFT_TTL_MS, expiresAt, loadDrafts, storeDrafts } from './placementDrafts';

const rule: PlacementRule = { id: 'ab12cd34', kind: 'only', skills: ['Claude'], categories: [], targets: [{ type: 'section', value: 'work' }] };
const NOW = 1_800_000_000_000;

describe('placement drafts', () => {
  beforeEach(() => sessionStorage.clear());

  it('keeps a draft for 30 minutes after the last edit, per user', () => {
    storeDrafts('u1', { general: { rules: [rule], editedAt: NOW } });
    expect(loadDrafts('u1', NOW + DRAFT_TTL_MS).drafts.general?.rules).toEqual([rule]);
    expect(loadDrafts('u2', NOW).drafts).toEqual({}); // another user on this tab sees nothing
    expect(expiresAt({ rules: [rule], editedAt: NOW }).getTime()).toBe(NOW + DRAFT_TTL_MS);
  });

  it('drops expired drafts, says which, and stores what is left', () => {
    storeDrafts('u1', {
      general: { rules: [rule], editedAt: NOW - DRAFT_TTL_MS - 1 },
      data_analyst: { rules: [rule], editedAt: NOW - 1000 },
    });
    const { drafts, expired } = loadDrafts('u1', NOW);
    expect(expired).toEqual(['general']);
    expect(Object.keys(drafts)).toEqual(['data_analyst']);
    expect(Object.keys(JSON.parse(sessionStorage.getItem('aja.placementDrafts.u1')!))).toEqual(['data_analyst']);
  });

  it('removes the key when no drafts are left', () => {
    storeDrafts('u1', { general: { rules: [rule], editedAt: NOW } });
    storeDrafts('u1', {});
    expect(sessionStorage.getItem('aja.placementDrafts.u1')).toBeNull();
  });

  it('ignores broken or tampered storage', () => {
    sessionStorage.setItem('aja.placementDrafts.u1', '{not json');
    expect(loadDrafts('u1', NOW)).toEqual({ drafts: {}, expired: [] });
    sessionStorage.setItem('aja.placementDrafts.u1', JSON.stringify({ general: { rules: 'x', editedAt: NOW }, non_it: null }));
    expect(loadDrafts('u1', NOW).drafts).toEqual({});
  });

  it('sign-out clears every user\'s drafts and nothing else', () => {
    storeDrafts('u1', { general: { rules: [rule], editedAt: NOW } });
    storeDrafts('u2', { general: { rules: [rule], editedAt: NOW } });
    sessionStorage.setItem('other.key', 'kept');
    clearAllDrafts();
    expect(Object.keys(sessionStorage)).toEqual(['other.key']);
  });
});
