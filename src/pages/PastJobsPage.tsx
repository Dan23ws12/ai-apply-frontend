import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Clock, EyeOff, History, Loader2, RefreshCw, RotateCcw, Search, SearchX, Sparkles } from 'lucide-react';
import * as api from '../api/client';
import { ApplyButton, HideJobButton, SaveJobButton } from '../components/JobActions';
import { JobCard } from '../components/JobCard';
import { JobFilters } from '../components/JobFilters';
import { DATE_POSTED_OPTIONS, EMPLOYMENT_TYPE_OPTIONS, WORK_MODEL_OPTIONS } from '../constants';
import { useJobSites } from '../context/JobSitesContext';
import { DEFAULT_FILTERS, useJobs } from '../context/JobsContext';
import { useSettings } from '../context/SettingsContext';
import type {
  DatePostedRange, Job, JobLocationType, JobType, PastJobsFilters, PastJobsResponse, PastJobsSort, SearchRun, SearchWebsite,
} from '../types';
import { formatDate, formatRelative } from '../utils/format';
import { Pagination } from '../components/Pagination';
import { JOBS_PAGE_SIZE, parsePage, rangeText } from '../utils/pagination';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Most jobs hidden in one visit that stay listed until the page is left (the backend's limit). */
const MAX_KEEP = 200;
/** Show "Leaves this list in N days" this close to the cutoff. */
const LEAVING_SOON_DAYS = 7;

const SORT_OPTIONS: { value: PastJobsSort; label: string }[] = [
  { value: 'match', label: 'Best match' },
  { value: 'found', label: 'Recently found' },
  { value: 'posted', label: 'Recently posted' },
];

const DEFAULT_PAST_FILTERS: PastJobsFilters = {
  ...DEFAULT_FILTERS,
  datePosted: 'ALL_TIME',
  query: '',
  searchRunId: '',
  unratedOnly: false,
  includeHidden: false,
};

// ---------- URL <-> filters (so reload, Back and bookmarks keep them) ----------

function pick<T extends string>(value: string | null, allowed: readonly T[]): T[] {
  return (value ?? '').split(',').filter((v): v is T => (allowed as readonly string[]).includes(v));
}

/** No "websites" in the URL = "All websites" (the backend's full list, so the URL never needs it). */
function readUrl(sp: URLSearchParams): { filters: PastJobsFilters; sort: PastJobsSort; allWebsites: boolean; page: number } {
  const datePosted = sp.get('datePosted');
  const sort = sp.get('sort');
  return {
    filters: {
      query: sp.get('q') ?? '',
      location: sp.get('location') ?? '',
      datePosted: DATE_POSTED_OPTIONS.some((o) => o.value === datePosted) ? (datePosted as DatePostedRange) : DEFAULT_PAST_FILTERS.datePosted,
      // Any value is kept; the backend checks them against its list.
      websites: (sp.get('websites') ?? '').split(',').filter(Boolean) as SearchWebsite[],
      workModels: pick<JobLocationType>(sp.get('workModels'), WORK_MODEL_OPTIONS.map((o) => o.value)),
      employmentTypes: pick<JobType>(sp.get('employmentTypes'), EMPLOYMENT_TYPE_OPTIONS.map((o) => o.value)),
      searchRunId: sp.get('run') ?? '',
      unratedOnly: sp.get('unrated') === 'true',
      includeHidden: sp.get('hidden') === 'true',
    },
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as PastJobsSort) : 'match',
    allWebsites: !sp.has('websites'),
    page: parsePage(sp.get('page')),
  };
}

function toUrl(f: PastJobsFilters, sort: PastJobsSort, allWebsites: boolean): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.query) sp.set('q', f.query);
  if (f.location) sp.set('location', f.location);
  if (f.datePosted !== DEFAULT_PAST_FILTERS.datePosted) sp.set('datePosted', f.datePosted);
  if (!allWebsites) sp.set('websites', f.websites.join(','));
  if (f.workModels.length) sp.set('workModels', f.workModels.join(','));
  if (f.employmentTypes.length) sp.set('employmentTypes', f.employmentTypes.join(','));
  if (f.searchRunId) sp.set('run', f.searchRunId);
  if (f.unratedOnly) sp.set('unrated', 'true');
  if (f.includeHidden) sp.set('hidden', 'true');
  if (sort !== 'match') sp.set('sort', sort);
  return sp;
}

/** Returns `value` once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const runLabel =(r: { query: string; location: string | null }) => (r.location ? `${r.query} · ${r.location}` : r.query);

export function PastJobsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = useMemo(() => readUrl(searchParams), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [filters, setFilters] = useState<PastJobsFilters>(initial.filters);
  const [sort, setSort] = useState<PastJobsSort>(initial.sort);
  const [allWebsites, setAllWebsites] = useState(initial.allWebsites);
  const { sites } = useJobSites();

  const { isSaved, isApplied, setSearch, listsVersion } = useJobs();
  const { settings } = useSettings();
  const navigate = useNavigate();

  const [items, setItems] = useState<Job[]>([]);
  const [meta, setMeta] = useState<Omit<PastJobsResponse, 'items'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [runs, setRuns] = useState<SearchRun[]>([]);
  const [rating, setRating] = useState<Set<string>>(new Set());
  const [ratingAll, setRatingAll] = useState(false);
  /**
   * Jobs hidden while this page has been open. They stay listed (marked hidden, with Unhide) until
   * the page is reloaded or left: this state is lost then, so the next load leaves them out.
   * Sent with every load, so paging and filtering keep them in their place meanwhile.
   */
  const keepRef = useRef<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  // Text inputs wait until typing pauses; everything else applies at once.
  const query = useDebounced(filters.query);
  const location = useDebounced(filters.location);
  // "All websites" sends no list: the backend uses every site it supports.
  const effective = useMemo(
    () => ({ ...filters, query, location, websites: allWebsites ? [] : filters.websites }),
    [filters, query, location, allWebsites],
  );
  const noWebsite = !allWebsites && filters.websites.length === 0;

  // The page (jobs) is kept with the filters and sort it was chosen for: new filters or sort
  // start again at page 1 in the same render, before any request or URL update. (Reading it back
  // from the URL instead races with the URL update and can bring the old page back.)
  const filterKey = toUrl(effective, sort, allWebsites).toString();
  const [pageState, setPageState] = useState(() => ({ page: initial.page, key: filterKey }));
  // Forget the old page as soon as the filters change, so undoing the change (e.g. ticking and
  // unticking a filter) doesn't bring the old page back. React re-renders at once with page 1.
  if (pageState.key !== filterKey) setPageState({ page: 1, key: filterKey });
  const requestedPage = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (next: number, opts: { scroll?: boolean } = {}) => {
    setPageState({ page: next, key: filterKey });
    if (opts.scroll !== false) window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  /** Filters and page of the jobs on screen. A reload of the same view (a refill) keeps them shown. */
  const [loadedView, setLoadedView] = useState<string | null>(null);
  const newView = loadedView !== `${filterKey}|${requestedPage}`;

  // Mirror filters, sort and page in the URL (replace, so typing doesn't fill the history), so a
  // reload or "Back" from a job's page shows the same jobs.
  useEffect(() => {
    const next = new URLSearchParams(filterKey);
    if (requestedPage > 1) next.set('page', String(requestedPage));
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
  }, [filterKey, requestedPage]); // eslint-disable-line react-hooks/exhaustive-deps

  const mockOptions = useMemo(
    () => ({ maxFraud: settings.maxFraudRating, exclude: (id: string) => isSaved(id) || isApplied(id) }),
    [settings.maxFraudRating, isSaved, isApplied],
  );
  const mockRef = useRef(mockOptions);
  mockRef.current = mockOptions;

  // Load the page (jobs) whenever it, the filters or the sort change, and after a job is saved or
  // applied to (so the page refills). Hiding a job doesn't reload: it stays until the page is
  // reloaded or left. A newer request wins over an older one.
  const requestId = useRef(0);
  useEffect(() => {
    if (noWebsite) {
      setItems([]);
      setMeta(null);
      setLoading(false);
      return;
    }
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    api.getPastJobs(effective, sort, requestedPage, JOBS_PAGE_SIZE, mockRef.current, keepRef.current).then(
      ({ items: jobs, ...rest }) => {
        if (id !== requestId.current) return;
        setItems(jobs);
        setMeta(rest);
        setLoadedView(`${filterKey}|${rest.page}`);
        // A page past the end (e.g. its last job was just saved) came back as the last page.
        if (rest.page !== requestedPage) setPage(rest.page, { scroll: false });
      },
      (err) => id === requestId.current && setError(err instanceof Error ? err.message : 'Could not load past jobs'),
    ).finally(() => id === requestId.current && setLoading(false));
  }, [effective, sort, noWebsite, reloadKey, requestedPage, listsVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api.getSearchRuns().then(setRuns, () => setRuns([]));
  }, []);

  const update = (patch: Partial<PastJobsFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const isFiltered = toUrl({ ...filters, query: filters.query.trim(), location: filters.location.trim() }, 'match', allWebsites).toString() !== '';
  const resetFilters = () => {
    setFilters(DEFAULT_PAST_FILTERS);
    setAllWebsites(true);
  };

  // Jobs saved or applied to from this page leave the list straight away (the page then reloads).
  const visible = items.filter((j) => !isSaved(j.id) && !isApplied(j.id));
  const hiddenCount = items.length - visible.length;
  const total = Math.max(0, (meta?.total ?? 0) - hiddenCount);

  /** Marks a job hidden or not in the loaded list (used while hidden jobs are shown). */
  const setHidden = (id: string, dismissedAt: string | null) =>
    setItems((list) => list.map((j) => (j.id === id ? { ...j, dismissedAt } : j)));

  /**
   * "Hide": saved to the backend at once, but the job stays on the list, marked hidden with its
   * icon switched to Unhide, until the page is reloaded or left.
   */
  const dismiss = async (job: Job) => {
    // The backend takes up to MAX_KEEP ids; past that the oldest hides take effect early.
    if (!keepRef.current.includes(job.id)) keepRef.current = [...keepRef.current, job.id].slice(-MAX_KEEP);
    setHidden(job.id, new Date().toISOString());
    try {
      await api.dismissJob(job.id);
    } catch (err) {
      setHidden(job.id, null);
      setError(err instanceof Error ? err.message : 'Could not hide the job');
    }
  };

  /** "Unhide": the job shows on Past Jobs again. */
  const unhide = async (job: Job) => {
    setHidden(job.id, null);
    try {
      await api.undismissJob(job.id);
    } catch (err) {
      setHidden(job.id, job.dismissedAt ?? new Date().toISOString());
      setError(err instanceof Error ? err.message : 'Could not unhide the job');
    }
  };

  // Jobs with a "Rate now" request running. A ref (not only state) so a fast double click can't
  // send a second request before the button re-renders as disabled.
  const ratingRef = useRef(new Set<string>());

  const rateNow = useCallback(
    async (job: Job) => {
      if (ratingRef.current.has(job.id) || job.ratingInProgress) return;
      ratingRef.current.add(job.id);
      setRating((s) => new Set(s).add(job.id));
      try {
        await api.rateJob(job.id);
        const fresh = await api.getJob(job.id);
        if (fresh) {
          // Rated now, so it no longer counts for "Rate all unrated".
          if (fresh.matchRating !== null && fresh.fraudRating !== null) {
            setMeta((m) => (m ? { ...m, unratedCount: Math.max(0, m.unratedCount - 1) } : m));
          }
          setItems((list) =>
            list
              .map((j) => (j.id === job.id ? { ...j, fraudRating: fresh.fraudRating, matchRating: fresh.matchRating } : j))
              // A job now rated at or above the fraud limit (or skipped by it) leaves the list.
              .filter((j) => j.id !== job.id || ((fresh.fraudRating ?? 0) < (meta?.maxFraudRating ?? 100) && fresh.applicationStatus !== 'SKIPPED'))
              .sort(api.comparePastJobs(sort)),
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not rate the job');
        // A failure can pause rating for this job (2 failures in 24 hours): show it on the card.
        const fresh = await api.getJob(job.id).catch(() => null);
        if (fresh) {
          setItems((list) =>
            list.map((j) =>
              j.id === job.id ? { ...j, ratingBlockedUntil: fresh.ratingBlockedUntil ?? null, ratingInProgress: fresh.ratingInProgress ?? false } : j,
            ),
          );
          // A paused job is left out of "Rate all unrated".
          if (fresh.ratingBlockedUntil && !job.ratingBlockedUntil) {
            setMeta((m) => (m ? { ...m, unratedCount: Math.max(0, m.unratedCount - 1) } : m));
          }
        }
      } finally {
        ratingRef.current.delete(job.id);
        setRating((s) => {
          const next = new Set(s);
          next.delete(job.id);
          return next;
        });
      }
    },
    [meta?.maxFraudRating, sort],
  );

  const rateAll = async () => {
    if (!meta) return;
    const n = Math.min(meta.unratedCount, 25);
    const ok = window.confirm(
      `Rate ${n} unrated job${n === 1 ? '' : 's'} now?\n\nEach job is tried up to 2 times if rating fails (only once if it already failed once today). Each try can use up to two AI calls (fraud check, then resume match), unless it was rated before. They are rated in the background.`,
    );
    if (!ok) return;
    setRatingAll(true);
    try {
      const ids = await api.rateUnratedPastJobs(effective, sort);
      const queued = new Set(ids);
      // Show the queued jobs as being rated, and leave them out of the count until the next refresh.
      setItems((list) => list.map((j) => (queued.has(j.id) ? { ...j, ratingInProgress: true } : j)));
      setMeta((m) => (m ? { ...m, unratedCount: Math.max(0, m.unratedCount - ids.length) } : m));
      setNotice(
        ids.length
          ? `Rating ${ids.length} job${ids.length === 1 ? '' : 's'} in the background. Refresh in a minute or two to see the ratings.`
          : 'There were no unrated jobs that can be rated now.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start rating');
    } finally {
      setRatingAll(false);
    }
  };

  /** Puts a past search back into the Job Search form. */
  const runAgain = (ref: NonNullable<Job['foundBy']>) => {
    const run = runs.find((r) => r.id === ref.id);
    const p = run?.params ?? {};
    const websites = (p.websites ?? []) as SearchWebsite[];
    // A run that searched every site (or listed none) goes back as "All websites".
    const all = !websites.length || sites.every((s) => websites.includes(s.value));
    setSearch((s) => ({
      ...s,
      query: p.query ?? ref.query,
      filters: {
        location: p.location ?? ref.location ?? '',
        datePosted: p.datePosted ?? DEFAULT_FILTERS.datePosted,
        websites: all ? [] : websites,
        workModels: p.workModels ?? [],
        employmentTypes: p.employmentTypes ?? [],
      },
      allWebsites: all,
      results: null,
      warning: undefined,
    }));
    navigate('/');
  };

  const cardMeta = (job: Job) => {
    const foundAt = job.foundAt ?? job.postedAt;
    const leavesAt = new Date(foundAt);
    leavesAt.setMonth(leavesAt.getMonth() + (meta?.windowMonths ?? api.PAST_JOBS_WINDOW_MONTHS));
    const daysLeft = Math.ceil((leavesAt.getTime() - Date.now()) / DAY_MS);
    const unrated = job.matchRating === null || job.fraudRating === null;
    const busy = rating.has(job.id) || !!job.ratingInProgress;
    const blockedUntil = job.ratingBlockedUntil && new Date(job.ratingBlockedUntil).getTime() > Date.now() ? job.ratingBlockedUntil : null;
    return (
      <>
        {job.dismissedAt && (
          <span
            className="job-note-hidden"
            title={
              filters.includeHidden
                ? `Hidden on ${formatDate(job.dismissedAt)}`
                : `Hidden on ${formatDate(job.dismissedAt)}. It leaves this list when you reload or leave the page.`
            }
          >
            <EyeOff size={13} /> Hidden
          </span>
        )}
        <span title={formatDate(foundAt)}>
          <History size={13} /> Found {formatRelative(foundAt).toLowerCase()}
          {job.foundBy && <> by “{runLabel(job.foundBy)}”</>}
        </span>
        {job.foundBy && (
          <button type="button" className="link-btn" onClick={() => runAgain(job.foundBy!)}>
            <RotateCcw size={12} /> Run again
          </button>
        )}
        {daysLeft <= LEAVING_SOON_DAYS && (
          <span className="job-note-warn">
            <Clock size={13} /> Leaves this list {daysLeft <= 1 ? 'tomorrow' : `in ${daysLeft} days`}
          </span>
        )}
        {unrated && blockedUntil && (
          <span className="job-note-warn" title="Rating this job failed twice in 24 hours">
            <Clock size={13} /> Rating paused until {formatDateTime(blockedUntil)}
          </span>
        )}
        {unrated && !blockedUntil && (
          <button
            type="button"
            className="link-btn"
            disabled={busy}
            title={busy ? 'A rating of this job is running. You can try again if it fails.' : undefined}
            onClick={() => rateNow(job)}
          >
            {busy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
            {busy ? 'Rating…' : 'Rate now'}
          </button>
        )}
      </>
    );
  };

  const subtitle = meta
    ? `Jobs your searches found since ${formatDate(meta.since)} that you haven't saved or applied to, with a fraud likelihood below ${meta.maxFraudRating}%. Best matches first; unrated jobs come before very weak matches.`
    : `Jobs your searches found in the past ${api.PAST_JOBS_WINDOW_MONTHS} months that you haven't saved or applied to.`;

  return (
    <div className="page">
      <header className="page-header">
        <h1>Past Jobs</h1>
        <p className="page-subtitle">{subtitle}</p>
      </header>

      <div className="card search-form">
        <label className="search-input">
          <Search size={18} />
          <input
            type="search"
            placeholder="Filter by title, company or words in the description"
            aria-label="Filter past jobs"
            value={filters.query}
            onChange={(e) => update({ query: e.target.value })}
          />
        </label>

        <JobFilters filters={filters} onChange={update} allWebsites={allWebsites} onAllWebsitesChange={setAllWebsites}>
          {runs.length > 0 && (
            <label className="field">
              <span className="field-label">Found by search</span>
              <select value={filters.searchRunId} onChange={(e) => update({ searchRunId: e.target.value })}>
                <option value="">Any search</option>
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>{runLabel(r)} ({formatDate(r.createdAt)})</option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span className="field-label">Sort by</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as PastJobsSort)}>
              {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="checkbox-field">
            <input type="checkbox" checked={filters.unratedOnly} onChange={(e) => update({ unratedOnly: e.target.checked })} />
            Unrated only
          </label>
          <label className="checkbox-field">
            <input type="checkbox" checked={filters.includeHidden} onChange={(e) => update({ includeHidden: e.target.checked })} />
            Include hidden jobs
          </label>
        </JobFilters>

        {noWebsite && (
          <p className="form-error" role="alert">
            <AlertCircle size={16} /> Choose at least one job search website.
          </p>
        )}
      </div>

      {error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      {notice && (
        <div className="banner banner-info" role="status">
          <Sparkles size={16} /> <span>{notice}</span>
          <div className="banner-actions">
            <button type="button" className="btn btn-secondary" onClick={() => { setNotice(null); setReloadKey((k) => k + 1); }}>
              <RefreshCw size={16} /> Refresh
            </button>
          </div>
        </div>
      )}

      <section aria-live="polite" aria-busy={loading}>
        {loading && newView ? (
          <div className="job-list">
            {[0, 1, 2].map((i) => <div key={i} className="job-card skeleton" />)}
          </div>
        ) : noWebsite ? null : visible.length === 0 ? (
          isFiltered ? (
            <div className="empty-state">
              <SearchX size={36} />
              <h2>No past jobs match these filters</h2>
              <p>Try fewer filters or a longer date range.</p>
              <button type="button" className="btn btn-secondary" onClick={resetFilters}>Reset filters</button>
            </div>
          ) : (
            <div className="empty-state">
              <History size={36} />
              <h2>No past jobs</h2>
              <p>Jobs your searches find that you don't save or apply to show up here for {api.PAST_JOBS_WINDOW_MONTHS} months.</p>
              <Link to="/" className="btn btn-secondary">Search jobs</Link>
            </div>
          )
        ) : (
          <>
            <div className="list-toolbar">
              <p className="result-count">{meta ? rangeText(meta.page, meta.pageSize, total) : `${total} jobs`}</p>
              {isFiltered && <button type="button" className="link-btn" onClick={resetFilters}>Reset filters</button>}
              <span className="spacer" />
              {meta && !api.USE_MOCKS && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={ratingAll || meta.unratedCount === 0}
                  title={
                    meta.unratedCount === 0
                      ? 'No unrated jobs can be rated now (jobs being rated, or paused after 2 failed ratings, are left out).'
                      : 'Rate the unrated jobs on this list, up to 25 at a time.'
                  }
                  onClick={rateAll}
                >
                  {ratingAll ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
                  Rate all unrated ({Math.min(meta.unratedCount, 25)})
                </button>
              )}
            </div>
            <div className="job-list">
              {visible.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  meta={cardMeta(job)}
                  actions={
                    <>
                      <HideJobButton job={job} hidden={!!job.dismissedAt} onToggle={() => (job.dismissedAt ? unhide(job) : dismiss(job))} />
                      <SaveJobButton job={job} />
                      <ApplyButton job={job} />
                    </>
                  }
                />
              ))}
            </div>
          </>
        )}
        {/* Outside the branches above, so it stays mounted (and keeps keyboard focus) while the
            next page loads. */}
        {meta && !noWebsite && meta.total > 0 && (
          <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} disabled={loading} />
        )}
      </section>
    </div>
  );
}
