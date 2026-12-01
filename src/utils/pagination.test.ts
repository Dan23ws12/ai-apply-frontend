import { describe, expect, it } from 'vitest';
import { clampPage, pageItems, pageOf, parsePage, rangeText, totalPagesFor } from './pagination';

describe('pageItems', () => {
  it('shows nothing without pages', () => {
    expect(pageItems(1, 0)).toEqual([]);
  });

  it('shows every page up to 7 pages', () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(1, 2)).toEqual([1, 2]);
    expect(pageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('shortens with gaps above 7 pages, like "1 2 3 … 8"', () => {
    expect(pageItems(1, 8)).toEqual([1, 2, 3, 'gap', 8]);
    expect(pageItems(2, 8)).toEqual([1, 2, 3, 'gap', 8]);
    expect(pageItems(8, 8)).toEqual([1, 'gap', 6, 7, 8]);
    expect(pageItems(7, 8)).toEqual([1, 'gap', 6, 7, 8]);
  });

  it('shows the current page with its neighbours in the middle', () => {
    expect(pageItems(5, 12)).toEqual([1, 'gap', 4, 5, 6, 'gap', 12]);
    expect(pageItems(10, 20)).toEqual([1, 'gap', 9, 10, 11, 'gap', 20]);
  });

  it('never hides a single page behind a gap', () => {
    expect(pageItems(4, 8)).toEqual([1, 2, 3, 4, 5, 'gap', 8]);
    expect(pageItems(5, 8)).toEqual([1, 'gap', 4, 5, 6, 7, 8]);
  });

  it('always includes first, last and current page, in order, without duplicates', () => {
    for (let total = 1; total <= 30; total++) {
      for (let page = 1; page <= total; page++) {
        const items = pageItems(page, total);
        const numbers = items.filter((i): i is number => i !== 'gap');
        expect(numbers).toContain(1);
        expect(numbers).toContain(total);
        expect(numbers).toContain(page);
        expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
        expect(new Set(numbers).size).toBe(numbers.length);
        expect(items.length).toBeLessThanOrEqual(7);
      }
    }
  });
});

describe('paging helpers', () => {
  it('counts pages of 10', () => {
    expect(totalPagesFor(0)).toBe(0);
    expect(totalPagesFor(10)).toBe(1);
    expect(totalPagesFor(11)).toBe(2);
  });

  it('clamps pages', () => {
    expect(clampPage(0, 3)).toBe(1);
    expect(clampPage(9, 3)).toBe(3);
    expect(clampPage(2, 0)).toBe(1);
  });

  it('reads ?page= safely', () => {
    expect(parsePage(null)).toBe(1);
    expect(parsePage('3')).toBe(3);
    expect(parsePage('0')).toBe(1);
    expect(parsePage('-2')).toBe(1);
    expect(parsePage('2.5')).toBe(1);
    expect(parsePage('abc')).toBe(1);
  });

  it('pages a list in memory, 10 per page', () => {
    const list = Array.from({ length: 25 }, (_, i) => i + 1);
    expect(pageOf(list, 1).items).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(pageOf(list, 3)).toEqual({ items: [21, 22, 23, 24, 25], total: 25, page: 3, pageSize: 10, totalPages: 3 });
    expect(pageOf(list, 99).page).toBe(3);
    expect(pageOf([], 2)).toEqual({ items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 });
  });

  it('describes the range shown', () => {
    expect(rangeText(2, 10, 74)).toBe('Showing 11–20 of 74 jobs');
    expect(rangeText(8, 10, 74)).toBe('Showing 71–74 of 74 jobs');
    expect(rangeText(1, 10, 1)).toBe('Showing 1–1 of 1 job');
    expect(rangeText(1, 10, 0)).toBe('0 jobs');
  });
});
