import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pageItems, parsePage } from '../utils/pagination';

interface PaginationProps {
  /** Current page (jobs), from 1. */
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  /** Disables every button, e.g. while a page is loading. */
  disabled?: boolean;
}

/**
 * Pager under a job list: Previous, a button per page (jobs), Next.
 * Previous is greyed out on the first page and Next on the last.
 * Unavailable buttons use aria-disabled rather than `disabled`, so a button that becomes
 * unavailable after being pressed (Next on reaching the last page, any button while the page
 * loads) keeps keyboard focus instead of dropping it to the top of the page.
 */
export function Pagination({ page, totalPages, onPageChange, disabled = false }: PaginationProps) {
  if (totalPages < 1) return null;
  const go = (p: number) => {
    if (!disabled && p !== page && p >= 1 && p <= totalPages) onPageChange(p);
  };
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="pagination-arrow"
        aria-label="Previous page"
        aria-disabled={disabled || page <= 1 || undefined}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft size={20} />
      </button>
      <ul className="pagination-pages">
        {pageItems(page, totalPages).map((item, i) =>
          item === 'gap' ? (
            <li key={`gap-${i}`} className="pagination-gap" aria-hidden="true">…</li>
          ) : (
            <li key={item}>
              <button
                type="button"
                className={`pagination-page${item === page ? ' is-current' : ''}`}
                aria-label={`Page ${item}`}
                aria-current={item === page ? 'page' : undefined}
                aria-disabled={(disabled && item !== page) || undefined}
                onClick={() => go(item)}
              >
                {item}
              </button>
            </li>
          ),
        )}
      </ul>
      <button
        type="button"
        className="pagination-arrow"
        aria-label="Next page"
        aria-disabled={disabled || page >= totalPages || undefined}
        onClick={() => go(page + 1)}
      >
        <ChevronRight size={20} />
      </button>
    </nav>
  );
}

/**
 * The page (jobs) kept in the URL as ?page= (left out for page 1), so a reload or "Back" from a
 * job's page shows the same page. Changing page adds a history entry and scrolls to the top.
 * `setPage(p, { replace: true })` corrects the URL without a history entry or scrolling.
 */
export function usePageParam(): [number, (page: number, opts?: { replace?: boolean }) => void] {
  const [params, setParams] = useSearchParams();
  const page = parsePage(params.get('page'));
  const setPage = useCallback(
    (next: number, opts: { replace?: boolean } = {}) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next <= 1) p.delete('page');
          else p.set('page', String(next));
          return p;
        },
        { replace: opts.replace },
      );
      if (!opts.replace) window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setParams],
  );
  return [page, setPage];
}
