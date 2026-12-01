import { useEffect, useRef, useState } from 'react';
import type { Paged } from '../utils/pagination';

/**
 * Loads one page (jobs) of a server-paged list and reloads it when `page` or `version` changes
 * (version: bump it after jobs join or leave the list, so the page refills to a full page).
 * The backend serves the last page for a page past the end; `onPageCorrected` gets that page
 * so the URL can follow. A newer request wins over an older one.
 */
export function usePagedList<T>(
  load: (page: number) => Promise<Paged<T>>,
  page: number,
  version: unknown,
  onPageCorrected: (page: number) => void,
) {
  const [data, setData] = useState<Paged<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const corrected = useRef(onPageCorrected);
  corrected.current = onPageCorrected;

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    load(page).then(
      (result) => {
        if (id !== requestId.current) return;
        setData(result);
        if (result.page !== page) corrected.current(result.page);
      },
      (err) => id === requestId.current && setError(err instanceof Error ? err.message : 'Could not load the jobs'),
    ).finally(() => id === requestId.current && setLoading(false));
  }, [load, page, version]);

  return { data, loading, error };
}
