import { describe, expect, it } from 'vitest';
import type { AppliedJob } from '../types';
import {
  EMPTY_APPLICATION_FILTERS, applyQueryLocally, checkDateRange, filterApplications, filtersToUrl, quickRange, rangeSummary,
  readFiltersFromUrl, sortApplications, toApiQuery,
} from './applicationFilters';

const TODAY = '2026-12-01';

function entry(id: string, over: Partial<AppliedJob['job']> & { appliedAt?: string } = {}): AppliedJob {
  const { appliedAt = '2026-11-20T15:00:00', ...job } = over;
  return {
    appliedAt,
    documents: { resume: null, coverLetter: null },
    job: {
      id, companyName: 'Acme Inc', positionName: 'Data Analyst', location: 'Toronto, ON', workModel: 'REMOTE',
      employmentType: 'FULL_TIME', website: 'LINKEDIN', postedAt: appliedAt, description: '', applyUrl: '',
      fraudRating: 10, matchRating: 70, applicationStatus: 'APPLIED', ...job,
    },
  };
}

describe('checkDateRange', () => {
  it('accepts valid days up to today', () => {
    expect(checkDateRange('2026-11-01', '2026-12-01', TODAY)).toEqual({ from: '2026-11-01', to: '2026-12-01', fromError: null, toError: null });
  });
  it('refuses future and impossible days, and leaves them out of the filter', () => {
    expect(checkDateRange('2026-12-02', '', TODAY)).toMatchObject({ from: null, fromError: 'Must not be after today' });
    expect(checkDateRange('', '2026-02-30', TODAY)).toMatchObject({ to: null, toError: 'Enter a real date' });
  });
  it('refuses an end before the start', () => {
    expect(checkDateRange('2026-11-20', '2026-11-10', TODAY)).toMatchObject({ from: '2026-11-20', to: null, toError: expect.any(String) });
  });
  it('allows the same start and end day', () => {
    expect(checkDateRange('2026-11-20', '2026-11-20', TODAY)).toMatchObject({ from: '2026-11-20', to: '2026-11-20', toError: null });
  });
});

describe('rangeSummary and quick ranges', () => {
  it('describes the range above the filters', () => {
    expect(rangeSummary({ from: null, to: null })).toBe('All dates');
    expect(rangeSummary({ from: '2026-11-01', to: null })).toMatch(/^Applied since /);
    expect(rangeSummary({ from: null, to: '2026-11-30' })).toMatch(/^Applied up to /);
    expect(rangeSummary({ from: '2026-11-01', to: '2026-11-30' })).toMatch(/^Applied .+ – .+/);
  });
  it('fills in the days', () => {
    expect(quickRange('last7', TODAY)).toEqual({ appliedFrom: '2026-11-25', appliedTo: TODAY });
    expect(quickRange('last30', TODAY)).toEqual({ appliedFrom: '2026-11-02', appliedTo: TODAY });
    expect(quickRange('thisMonth', '2026-11-17')).toEqual({ appliedFrom: '2026-11-01', appliedTo: '2026-11-17' });
    expect(quickRange('all', TODAY)).toEqual({ appliedFrom: '', appliedTo: '' });
  });
});

describe('filterApplications', () => {
  const list = [
    entry('a', { companyName: 'Shopify', appliedAt: '2026-11-05T09:00:00', applicationStatus: 'INTERVIEWING' }),
    entry('b', { companyName: 'Acme Inc', positionName: 'Business Analyst', appliedAt: '2026-11-25T23:30:00', website: 'INDEED' }),
    entry('c', { companyName: 'ACME Labs', appliedAt: '2026-11-30T08:00:00', applicationStatus: 'REJECTED', workModel: 'HYBRID' }),
  ];
  const ids = (f: Partial<typeof EMPTY_APPLICATION_FILTERS>, range = { from: null as string | null, to: null as string | null }) =>
    filterApplications(list, { ...EMPTY_APPLICATION_FILTERS, ...f }, range).map((a) => a.job.id);

  it('matches part of the company name in any case', () => {
    expect(ids({ company: 'acme' })).toEqual(['b', 'c']);
    expect(ids({ company: '  SHOP ' })).toEqual(['a']);
  });
  it('filters by status, position, website and work model', () => {
    expect(ids({ status: 'REJECTED' })).toEqual(['c']);
    expect(ids({ position: 'business' })).toEqual(['b']);
    expect(ids({ websites: ['INDEED'] })).toEqual(['b']);
    expect(ids({ workModels: ['HYBRID'] })).toEqual(['c']);
  });
  it('filters by the local day applied, both ends included', () => {
    expect(ids({}, { from: '2026-11-25', to: '2026-11-30' })).toEqual(['b', 'c']);
    expect(ids({}, { from: null, to: '2026-11-25' })).toEqual(['a', 'b']);
  });
});

describe('sortApplications', () => {
  const list = [
    entry('a', { companyName: 'b co', matchRating: 50, appliedAt: '2026-11-02T00:00:00' }),
    entry('b', { companyName: 'A co', matchRating: null, appliedAt: '2026-11-03T00:00:00' }),
    entry('c', { companyName: 'c co', matchRating: 90, appliedAt: '2026-11-01T00:00:00' }),
  ];
  const order = (key: 'company' | 'match' | 'appliedAt', dir: 'asc' | 'desc') => sortApplications(list, { key, dir }).map((a) => a.job.id);
  it('sorts by the chosen column', () => {
    expect(order('company', 'asc')).toEqual(['b', 'a', 'c']);
    expect(order('appliedAt', 'desc')).toEqual(['b', 'a', 'c']);
  });
  it('keeps unrated jobs last', () => {
    expect(order('match', 'desc')).toEqual(['c', 'a', 'b']);
    expect(order('match', 'asc')).toEqual(['a', 'c', 'b']);
  });
});

describe('URL', () => {
  it('round-trips the filters and sort', () => {
    const filters = { ...EMPTY_APPLICATION_FILTERS, company: 'Acme', appliedFrom: '2026-11-01', status: 'OFFER' as const, workModels: ['REMOTE' as const] };
    const sort = { key: 'match' as const, dir: 'asc' as const };
    expect(readFiltersFromUrl(filtersToUrl(filters, sort))).toEqual({ filters, sort });
  });
  it('ignores unknown statuses and options', () => {
    const { filters } = readFiltersFromUrl(new URLSearchParams('status=HIRED&workModels=REMOTE,MOON'));
    expect(filters.status).toBe('');
    expect(filters.workModels).toEqual(['REMOTE']);
  });
  it('keeps the default sort out of the URL', () => {
    expect(filtersToUrl(EMPTY_APPLICATION_FILTERS, { key: 'appliedAt', dir: 'desc' }).toString()).toBe('');
  });
});

describe('toApiQuery', () => {
  it('sends trimmed text, non-empty lists, valid dates and the sort', () => {
    const f = { ...EMPTY_APPLICATION_FILTERS, company: '  Acme ', websites: ['LINKEDIN'], appliedFrom: '2026-11-01', appliedTo: '2026-13-01', status: 'REJECTED' as const };
    const range = checkDateRange(f.appliedFrom, f.appliedTo, TODAY);
    expect(toApiQuery(f, range, { key: 'company', dir: 'asc' })).toEqual({
      company: 'Acme', position: undefined, location: undefined, websites: ['LINKEDIN'], workModels: undefined, employmentTypes: undefined,
      appliedFrom: '2026-11-01', appliedTo: undefined, status: 'REJECTED', sort: 'company', dir: 'asc',
    });
  });
});

describe('applyQueryLocally (mock mode)', () => {
  it('filters and sorts like the server', () => {
    const list = [
      entry('a', { companyName: 'Acme', matchRating: 30, appliedAt: '2026-11-02T10:00:00' }),
      entry('b', { companyName: 'Acme Labs', matchRating: 80, appliedAt: '2026-11-03T10:00:00', applicationStatus: 'OFFER' }),
      entry('c', { companyName: 'Other', matchRating: 90, appliedAt: '2026-11-04T10:00:00' }),
    ];
    expect(applyQueryLocally(list, { company: 'acme', sort: 'match', dir: 'desc' }).map((a) => a.job.id)).toEqual(['b', 'a']);
    expect(applyQueryLocally(list, { status: 'OFFER' }).map((a) => a.job.id)).toEqual(['b']);
    expect(applyQueryLocally(list, {}).map((a) => a.job.id)).toEqual(['c', 'b', 'a']);
  });
});
