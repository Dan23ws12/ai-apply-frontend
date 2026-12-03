import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Search, SearchX } from 'lucide-react';
import { USE_MOCKS, getSearchRunResults, searchJobs } from '../api/client';
import { ApplyButton, SaveJobButton } from '../components/JobActions';
import { JobCard } from '../components/JobCard';
import { JobFilters } from '../components/JobFilters';
import { useAuth } from '../context/AuthContext';
import { EMPTY_SEARCH, useJobs } from '../context/JobsContext';
import type { JobSearchRequest } from '../types';
import { postedAfterDate } from '../utils/format';
import { clearSearchCache, readSearchCache, updateCachedResults, writeSearchCache } from '../utils/searchCache';
import { Pagination, usePageParam } from '../components/Pagination';
import { pageOf, rangeText } from '../utils/pagination';

const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function JobSearchPage() {
  const { user } = useAuth();
  const { search, setSearch } = useJobs();
  const { query, filters, allWebsites, results } = search;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A search returns at most jobsPerSearch (≤ 50) jobs, all already here, so they are paged in the
  // browser. The page (jobs) is in the URL, so "Back" from a job returns to it.
  const [page, setPage] = usePageParam();
  const shown = results ? pageOf(results, page) : null;
  // A page past the end (e.g. URL edited, or a refresh returned fewer jobs): show the last page.
  useEffect(() => {
    if (shown && shown.total > 0 && shown.page !== page) setPage(shown.page, { replace: true });
  }, [shown?.page, shown?.total, page]); // eslint-disable-line react-hooks/exhaustive-deps

  // Results shown again (after a reload, or back from a job's page): ask the backend for their
  // current ratings and saved / applied status. The cached copy stays on screen meanwhile.
  const { runId } = search;
  useEffect(() => {
    if (USE_MOCKS || !runId || !user) return;
    let cancelled = false;
    getSearchRunResults(runId).then(
      (fresh) => {
        if (cancelled) return;
        if (fresh === null) {
          // The run is gone: stop showing it, unless a newer search has replaced it meanwhile.
          setSearch((s) => (s.runId === runId ? EMPTY_SEARCH : s));
          if (readSearchCache(user.id)?.runId === runId) clearSearchCache();
          return;
        }
        setSearch((s) => (s.runId === runId ? { ...s, results: fresh } : s));
        updateCachedResults(user.id, runId, fresh);
      },
      () => {
        /* keep the cached results */
      },
    );
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per visit to the page

  const noWebsite = !allWebsites && filters.websites.length === 0;
  const [queryError, setQueryError] = useState<string | null>(null);

  const update = (patch: Partial<typeof filters>) => setSearch((s) => ({ ...s, filters: { ...s.filters, ...patch } }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (noWebsite) return;
    if (query.trim().length < 2) {
      setQueryError('Enter at least 2 characters to search.');
      return;
    }
    setQueryError(null);
    const request: JobSearchRequest = {
      ...filters,
      // "All websites": leave the list out, so the backend searches every site it supports.
      websites: allWebsites ? undefined : filters.websites,
      query: query.trim().toLowerCase(),
      location: filters.location.trim(),
      postedAfter: postedAfterDate(filters.datePosted)?.toISOString() ?? null,
    };
    // A new search replaces the cached one; until it succeeds a reload shows an empty page.
    clearSearchCache();
    // New results start at page (jobs) 1.
    setPage(1, { replace: true });
    const submitted = { query, filters, allWebsites };
    setLoading(true);
    setError(null);
    try {
      const { jobs, warning, runId: newRunId } = await searchJobs(request);
      const savedAt = new Date().toISOString();
      setSearch((s) => ({ ...s, results: jobs, warning, runId: newRunId, savedAt }));
      if (user) writeSearchCache({ userId: user.id, runId: newRunId, savedAt, ...submitted, results: jobs, warning });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <h1>Job Search</h1>
        <p className="page-subtitle">Find jobs, check how likely they are to be real, and see how well your resume matches.</p>
      </header>

      <form className="card search-form" onSubmit={onSubmit} noValidate>
        <div className="search-row">
          <label className="search-input">
            <Search size={18} />
            <input
              type="search"
              placeholder='What job are you looking for? e.g. "Entry level software engineers"'
              aria-label="Job search criteria"
              value={query}
              onChange={(e) => setSearch((s) => ({ ...s, query: e.target.value }))}
            />
          </label>
          <button type="submit" className="btn btn-primary btn-lg" disabled={loading || noWebsite}>
            {loading ? <Loader2 size={18} className="spin" /> : <Search size={18} />}
            Search
          </button>
        </div>

        <JobFilters
          filters={filters}
          onChange={update}
          allWebsites={allWebsites}
          onAllWebsitesChange={(all) => setSearch((s) => ({ ...s, allWebsites: all }))}
        />

        {queryError && (
          <p className="form-error" role="alert"><AlertCircle size={16} /> {queryError}</p>
        )}
        {noWebsite && (
          <p className="form-error" role="alert">
            <AlertCircle size={16} /> At least one job search website must be chosen for the search.
          </p>
        )}
      </form>

      {error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      {!loading && search.warning && <p className="banner banner-warning" role="status"><AlertCircle size={16} /> {search.warning}</p>}

      <section aria-live="polite" aria-busy={loading}>
        {loading ? (
          <div className="job-list">
            {[0, 1, 2].map((i) => <div key={i} className="job-card skeleton" />)}
          </div>
        ) : results === null ? (
          <div className="empty-state">
            <Search size={36} />
            <h2>Start a search</h2>
            <p>Enter the kind of job you want and pick your filters, then press Search.</p>
          </div>
        ) : !shown || shown.total === 0 ? (
          <div className="empty-state">
            <SearchX size={36} />
            <h2>No jobs found</h2>
            <p>Try a broader search, a longer date range or fewer filters.</p>
          </div>
        ) : (
          <>
            <p className="result-count">
              {rangeText(shown.page, shown.pageSize, shown.total)} found
              {search.savedAt && <> · Results from {timeOfDay(search.savedAt)}</>}
            </p>
            <div className="job-list">
              {shown.items.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  actions={<><SaveJobButton job={job} /><ApplyButton job={job} /></>}
                />
              ))}
            </div>
            <Pagination page={shown.page} totalPages={shown.totalPages} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
