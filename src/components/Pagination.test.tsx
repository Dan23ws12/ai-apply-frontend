// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Pagination } from './Pagination';

/** The pager's buttons and gaps, in order, as { label, disabled, current }. */
function render(page: number, totalPages: number, disabled = false) {
  const html = renderToStaticMarkup(<Pagination page={page} totalPages={totalPages} onPageChange={() => undefined} disabled={disabled} />);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nav = doc.querySelector('nav');
  const items = [...(nav?.querySelectorAll('button, li.pagination-gap') ?? [])].map((el) => ({
    label: el.getAttribute('aria-label') ?? el.textContent,
    disabled: el.getAttribute('aria-disabled') === 'true',
    current: el.getAttribute('aria-current') === 'page',
  }));
  return { nav, items };
}

describe('Pagination', () => {
  it('renders nothing without pages', () => {
    expect(render(1, 0).nav).toBeNull();
  });

  it('orders Previous, page buttons, Next', () => {
    expect(render(2, 3).items.map((i) => i.label)).toEqual(['Previous page', 'Page 1', 'Page 2', 'Page 3', 'Next page']);
    expect(render(2, 3).nav?.getAttribute('aria-label')).toBe('Pagination');
  });

  it('greys out Previous on the first page and Next on the last (aria-disabled, so focus stays)', () => {
    const first = render(1, 3).items;
    expect(first[0]).toMatchObject({ label: 'Previous page', disabled: true });
    expect(first.at(-1)).toMatchObject({ label: 'Next page', disabled: false });
    const last = render(3, 3).items;
    expect(last[0]).toMatchObject({ label: 'Previous page', disabled: false });
    expect(last.at(-1)).toMatchObject({ label: 'Next page', disabled: true });
    const middle = render(2, 3).items;
    expect(middle[0]!.disabled || middle.at(-1)!.disabled).toBe(false);
  });

  it('greys out both arrows when there is one page', () => {
    const { items } = render(1, 1);
    expect(items.map((i) => [i.label, i.disabled])).toEqual([['Previous page', true], ['Page 1', false], ['Next page', true]]);
  });

  it('marks only the current page', () => {
    const current = render(2, 3).items.filter((i) => i.current);
    expect(current.map((i) => i.label)).toEqual(['Page 2']);
  });

  it('shows gaps as … with many pages', () => {
    expect(render(5, 12).items.map((i) => i.label)).toEqual([
      'Previous page', 'Page 1', '…', 'Page 4', 'Page 5', 'Page 6', '…', 'Page 12', 'Next page',
    ]);
  });

  it('disables every button but the current page while loading', () => {
    const { items } = render(2, 3, true);
    expect(items.filter((i) => !i.disabled).map((i) => i.label)).toEqual(['Page 2']);
  });

  it('never uses the disabled attribute (it would drop keyboard focus)', () => {
    const html = renderToStaticMarkup(<Pagination page={1} totalPages={1} onPageChange={() => undefined} disabled />);
    expect(html).not.toMatch(/\sdisabled[\s=>]/);
  });

  it('calls onPageChange with the page clicked, and ignores the current page and disabled arrows', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const calls: number[] = [];
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const click = (label: string) => act(() => host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());
    await act(() => root.render(<Pagination page={1} totalPages={3} onPageChange={(p) => calls.push(p)} />));
    await click('Previous page'); // disabled on page 1
    await click('Page 1'); // current page
    await click('Next page');
    await click('Page 3');
    expect(calls).toEqual([2, 3]);
    await act(() => root.render(<Pagination page={3} totalPages={3} onPageChange={(p) => calls.push(p)} />));
    await click('Next page'); // disabled on the last page
    await click('Previous page');
    expect(calls).toEqual([2, 3, 2]);
    // While loading, nothing reacts.
    await act(() => root.render(<Pagination page={2} totalPages={3} onPageChange={(p) => calls.push(p)} disabled />));
    await click('Next page');
    await click('Page 1');
    expect(calls).toEqual([2, 3, 2]);
    await act(() => root.unmount());
  });
});
