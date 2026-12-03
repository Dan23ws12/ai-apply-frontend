import { describe, expect, it } from 'vitest';
import type { StatusOption } from '../types';
import { buildStatusChange, charCount, checkDate, dateBounds, isIsoDate, limitChars, notesCounter } from './applicationStatus';

const option = (o: Partial<StatusOption> & Pick<StatusOption, 'value'>): StatusOption => ({
  label: o.value, dateField: null, dateRequired: false, dateRule: null, dateLabel: null, dateHint: null, ...o,
});
const INTERVIEWING = option({ value: 'INTERVIEWING', dateField: 'interviewDate', dateRequired: true, dateRule: 'future', dateLabel: 'Interview date' });
const REJECTED = option({ value: 'REJECTED', dateField: 'rejectionDate', dateRequired: true, dateRule: 'appliedToToday', dateLabel: 'Rejection date' });
const OFFER = option({ value: 'OFFER', dateField: 'offerDate', dateRule: 'appliedToToday', dateLabel: 'Offer date' });
const WITHDRAWN = option({ value: 'WITHDRAWN' });
const ctx = { today: '2026-12-01', appliedOn: '2026-11-20', notesMaxLength: 10 };

describe('dates', () => {
  it('only accepts real dates', () => {
    expect(isIsoDate('2026-12-01')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('12/01/2026')).toBe(false);
  });

  it('follows the backend rules', () => {
    expect(checkDate('future', '2026-12-02', ctx)).toBeNull();
    expect(checkDate('future', '2026-12-01', ctx)).not.toBeNull();
    expect(checkDate('appliedToToday', '2026-11-20', ctx)).not.toBeNull();
    expect(checkDate('appliedToToday', '2026-11-21', ctx)).toBeNull();
    expect(checkDate('appliedToToday', '2026-12-01', ctx)).toBeNull();
    expect(checkDate('appliedToToday', '2026-12-02', ctx)).not.toBeNull();
    expect(checkDate('afterApplied', '2027-03-01', ctx)).toBeNull();
  });

  it('limits the date picker to allowed days', () => {
    expect(dateBounds('future', ctx)).toEqual({ min: '2026-12-02' });
    expect(dateBounds('appliedToToday', ctx)).toEqual({ min: '2026-11-21', max: '2026-12-01' });
    expect(dateBounds('afterApplied', ctx)).toEqual({ min: '2026-11-21' });
    // Month and year ends roll over.
    expect(dateBounds('future', { ...ctx, today: '2026-12-31' })).toEqual({ min: '2027-01-01' });
  });
});

describe('notes', () => {
  it('counts an emoji as one character and never splits it', () => {
    expect(charCount('👍🏽')).toBe(2);
    expect(limitChars('ab😀cd', 3)).toBe('ab😀');
  });

  it('shows a live counter that warns near the limit', () => {
    expect(notesCounter('abc', 10)).toEqual({ text: '3 / 10', level: 'ok' });
    expect(notesCounter('123456789', 10).level).toBe('near');
    expect(notesCounter('1234567890', 10).level).toBe('full');
  });
});

describe('buildStatusChange', () => {
  it('sends only the status’s own date field', () => {
    expect(buildStatusChange({ status: 'INTERVIEWING', date: '2026-12-15', notes: '' }, INTERVIEWING, ctx)).toEqual({
      ok: true,
      body: { status: 'INTERVIEWING', interviewDate: '2026-12-15' },
    });
    expect(buildStatusChange({ status: 'WITHDRAWN', date: '2026-12-15', notes: '' }, WITHDRAWN, ctx)).toEqual({
      ok: true,
      body: { status: 'WITHDRAWN' },
    });
  });

  it('requires the interview and rejection dates and checks them', () => {
    expect(buildStatusChange({ status: 'INTERVIEWING', date: '', notes: '' }, INTERVIEWING, ctx).ok).toBe(false);
    expect(buildStatusChange({ status: 'REJECTED', date: '2026-11-20', notes: '' }, REJECTED, ctx).ok).toBe(false);
    expect(buildStatusChange({ status: 'REJECTED', date: '2026-11-25', notes: '' }, REJECTED, ctx).ok).toBe(true);
    expect(buildStatusChange({ status: 'OFFER', date: '', notes: '' }, OFFER, ctx).ok).toBe(true);
  });

  it('refuses to send notes over the limit', () => {
    const r = buildStatusChange({ status: 'WITHDRAWN', date: '', notes: 'x'.repeat(11) }, WITHDRAWN, ctx);
    expect(r).toMatchObject({ ok: false, errors: { notes: expect.stringContaining('10') } });
    expect(buildStatusChange({ status: 'WITHDRAWN', date: '', notes: 'x'.repeat(10) }, WITHDRAWN, ctx).ok).toBe(true);
  });

  it('leaves blank notes out of the request', () => {
    expect(buildStatusChange({ status: 'WITHDRAWN', date: '', notes: '   ' }, WITHDRAWN, ctx)).toEqual({ ok: true, body: { status: 'WITHDRAWN' } });
  });
});
