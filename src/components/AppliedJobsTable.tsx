import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, ArrowDown, ArrowUp, CalendarRange, ExternalLink, FileCheck2, FileText, FilterX, History, Loader2, SearchX,
} from 'lucide-react';
import { DocumentLink } from './DocumentLink';
import { CompanyLogo, RatingBadge } from './JobBits';
import { EmploymentTypeFilter, LocationFilter, WorkModelFilter, useSiteOptions } from './JobFilters';
import { MultiSelectDropdown } from './MultiSelectDropdown';
import { Pagination, usePageParam } from './Pagination';
import { StatusBadge, StatusDialog, StatusHistoryDialog, useStatusOptions } from './ApplicationStatus';
import { useJobSites } from '../context/JobSitesContext';
import { useJobs } from '../context/JobsContext';
import { usePagedList } from '../hooks/usePagedList';
import type { AppliedJob, AppliedStatus } from '../types';
import {
  EMPTY_APPLICATION_FILTERS, QUICK_RANGES, checkDateRange, filtersToUrl, hasFilters, quickRange, rangeSummary,
  readFiltersFromUrl, toApiQuery, type ApplicationFilters, type ApplicationSort, type ApplicationSortKey,
} from '../utils/applicationFilters';
import { localDay } from '../utils/applicationStatus';
import { formatDate } from '../utils/format';
import { rangeText } from '../utils/pagination';

/** Returns `value` once it has stopped changing for `ms` (so typing doesn't send a request per key). */
function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * "Applied jobs" tab of the Job Applications page: filters (company, position, location, date
 * applied range, status, website, work model, employment type), sortable columns, a status control
 * per row, and paging. Filtering, sorting and paging happen on the server (GET /api/jobs/applied);
 * they live in the URL, so reload, Back and bookmarks keep them. Changing a filter or the sort
 * goes back to page 1.
 */
export function AppliedJobsTable() {
  const { loadAppliedPage, listsVersion, appliedCount } = useJobs();
  const { siteLabel } = useJobSites();
  const { options: statusOptions, error: statusOptionsError } = useStatusOptions();
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = usePageParam();
  const { filters, sort } = useMemo(() => readFiltersFromUrl(searchParams), [searchParams]);
  const [dialog, setDialog] = useState<{ kind: 'status'; entry: AppliedJob; status: AppliedStatus } | { kind: 'history'; entry: AppliedJob } | null>(null);
  /** Jobs with a status change being saved. */
  const [pending, setPending] = useState<Set<string>>(new Set());
  /** Bumped to reload the page (e.g. after another tab's change finished). */
  const [reloads, setReloads] = useState(0);

  const today = localDay(new Date());
  const range = checkDateRange(filters.appliedFrom, filters.appliedTo, today);
  // Text filters wait until typing pauses; the rest apply straight away.
  const company = useDebounced(filters.company);
  const position = useDebounced(filters.position);
  const location = useDebounced(filters.location);
  const query = toApiQuery({ ...filters, company, position, location }, range, sort);
  const queryKey = JSON.stringify(query);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback((p: number) => loadAppliedPage(p, query), [loadAppliedPage, queryKey]);
  // Loaded each time the table is shown (document links from the backend expire after a while),
  // when the page, filters or sort change, and after a job is applied to or changes status.
  const { data, loading, error } = usePagedList(load, page, `${listsVersion}:${reloads}`, (p) => setPage(p, { replace: true }));

  const update = (patch: Partial<ApplicationFilters>) => setSearchParams(filtersToUrl({ ...filters, ...patch }, sort), { replace: true });
  const clear = () => setSearchParams(filtersToUrl(EMPTY_APPLICATION_FILTERS, sort), { replace: true });
  const setSort = (key: ApplicationSortKey) =>
    setSearchParams(
      filtersToUrl(filters, { key, dir: sort.key === key ? (sort.dir === 'asc' ? 'desc' : 'asc') : key === 'appliedAt' || key === 'match' ? 'desc' : 'asc' }),
      { replace: true },
    );
  const setPendingFor = (id: string, on: boolean) =>
    setPending((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const errorBanner = error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>;
  const filtered = hasFilters(filters);

  if (!data && loading) {
    return (
      <div className="card table-wrap" aria-busy="true">
        <p className="result-count"><Loader2 size={16} className="spin" /> Loading applications…</p>
      </div>
    );
  }

  if (!filtered && (!data || data.total === 0) && appliedCount === 0) {
    return (
      <>
        {errorBanner}
        <div className="empty-state">
          <FileCheck2 size={36} />
          <h2>No applications yet</h2>
          <p>Jobs you apply to will appear here with the resume and cover letter you used.</p>
          <Link to="/" className="btn btn-secondary">Search jobs</Link>
        </div>
      </>
    );
  }

  return (
    <>
      {errorBanner}
      {statusOptionsError && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {statusOptionsError}</p>}

      <section className="card applied-filters" aria-label="Filter applied jobs">
        <div className="range-bar">
          <span className="range-summary" aria-live="polite"><CalendarRange size={16} /> {rangeSummary(range)}</span>
          <div className="quick-ranges" role="group" aria-label="Quick date ranges">
            {QUICK_RANGES.map((q) => (
              <button key={q.value} type="button" className="chip" onClick={() => update(quickRange(q.value, today))}>
                {q.label}
              </button>
            ))}
          </div>
        </div>
        <ApplicationFiltersRow filters={filters} onChange={update} range={range} today={today} statusLabels={statusOptions?.statuses ?? []} />
        <div className="results-bar">
          <span className="muted" aria-live="polite">
            {data ? rangeText(data.page, data.pageSize, data.total, 'application') : ''}
            {data && filtered ? ` (of ${appliedCount} in all)` : ''}
          </span>
          {filtered && (
            <button type="button" className="btn btn-secondary" onClick={clear}>
              <FilterX size={16} /> Clear filters
            </button>
          )}
        </div>
      </section>

      {!data || data.total === 0 ? (
        <div className="empty-state">
          <SearchX size={36} />
          <h2>No applications match these filters</h2>
          <p>Try a longer date range or fewer filters.</p>
          <button type="button" className="btn btn-secondary" onClick={clear}>Clear filters</button>
        </div>
      ) : (
        <>
          <div className="card table-wrap" aria-busy={loading}>
            <table className="table">
              <thead>
                <tr>
                  <SortHeader label="Company" k="company" sort={sort} onSort={setSort} />
                  <SortHeader label="Position" k="position" sort={sort} onSort={setSort} />
                  <th>Location</th>
                  <th>Website</th>
                  <SortHeader label="Applied on" k="appliedAt" sort={sort} onSort={setSort} />
                  <SortHeader label="Status" k="status" sort={sort} onSort={setSort} />
                  <th>Fraud</th>
                  <SortHeader label="Match" k="match" sort={sort} onSort={setSort} />
                  <th>Resume</th>
                  <th>Cover letter</th>
                  <th>Job post</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((entry) => {
                  const { job, appliedAt, documents } = entry;
                  const isPending = pending.has(job.id);
                  return (
                    <tr key={job.id}>
                      <td>
                        <div className="table-company">
                          <CompanyLogo name={job.companyName} url={job.companyLogoUrl} size={28} />
                          {job.companyName}
                        </div>
                      </td>
                      <td><Link to={`/jobs/${job.id}`} state={{ job }} className="link">{job.positionName}</Link></td>
                      <td>{job.location || '—'}</td>
                      <td>{siteLabel(job.website)}</td>
                      <td>{formatDate(appliedAt)}</td>
                      <td>
                        <div className="status-cell">
                          <StatusBadge job={job} options={statusOptions} />
                          {isPending ? (
                            <span className="status pending-note" role="status"><Loader2 size={14} className="spin" /> Status change pending…</span>
                          ) : (
                            <div className="status-actions">
                              <select
                                aria-label={`Change status of ${job.positionName}`}
                                className="status-select"
                                value=""
                                disabled={!statusOptions}
                                onChange={(e) => e.target.value && setDialog({ kind: 'status', entry, status: e.target.value as AppliedStatus })}
                              >
                                <option value="">Change…</option>
                                {statusOptions?.statuses.map((o) => (
                                  <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                              </select>
                              <button type="button" className="btn btn-icon" title="Status history" aria-label={`Status history of ${job.positionName}`}
                                disabled={!statusOptions} onClick={() => setDialog({ kind: 'history', entry })}>
                                <History size={16} />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td><RatingBadge kind="fraud" value={job.fraudRating} /></td>
                      <td><RatingBadge kind="match" value={job.matchRating} /></td>
                      <td>{documents.resume ? <DocumentLink doc={documents.resume}><FileText size={14} /> Resume</DocumentLink> : '—'}</td>
                      <td>{documents.coverLetter ? <DocumentLink doc={documents.coverLetter}><FileText size={14} /> Cover letter</DocumentLink> : '—'}</td>
                      <td>
                        <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="link">
                          Open <ExternalLink size={12} />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} disabled={loading} />
        </>
      )}

      {dialog?.kind === 'status' && statusOptions && (
        <StatusDialog
          entry={dialog.entry}
          initialStatus={dialog.status}
          options={statusOptions}
          onClose={() => setDialog(null)}
          onPendingChange={(on) => setPendingFor(dialog.entry.job.id, on)}
          onReload={() => setReloads((n) => n + 1)}
        />
      )}
      {dialog?.kind === 'history' && statusOptions && (
        <StatusHistoryDialog entry={dialog.entry} options={statusOptions} onClose={() => setDialog(null)} />
      )}
    </>
  );
}

function SortHeader({ label, k, sort, onSort }: { label: string; k: ApplicationSortKey; sort: ApplicationSort; onSort: (k: ApplicationSortKey) => void }) {
  const active = sort.key === k;
  return (
    <th aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sort-btn" onClick={() => onSort(k)}>
        {label}
        {active && (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  );
}

function ApplicationFiltersRow({
  filters, onChange, range, today, statusLabels,
}: {
  filters: ApplicationFilters;
  onChange: (patch: Partial<ApplicationFilters>) => void;
  range: ReturnType<typeof checkDateRange>;
  today: string;
  statusLabels: { value: AppliedStatus; label: string }[];
}) {
  const { options: siteOptions, loading } = useSiteOptions();
  return (
    <div className="filters applied-filter-grid">
      <label className="field">
        <span className="field-label">Company</span>
        <input type="search" placeholder="e.g. Shopify" value={filters.company} onChange={(e) => onChange({ company: e.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">Position</span>
        <input type="search" placeholder="e.g. Data analyst" value={filters.position} onChange={(e) => onChange({ position: e.target.value })} />
      </label>
      <label className="field">
        <span className="field-label">Applied from</span>
        <input type="date" max={filters.appliedTo && !range.toError ? filters.appliedTo : today} value={filters.appliedFrom}
          aria-invalid={!!range.fromError} onChange={(e) => onChange({ appliedFrom: e.target.value })} />
        {range.fromError && <span className="form-error" role="alert"><AlertCircle size={14} /> {range.fromError}</span>}
      </label>
      <label className="field">
        <span className="field-label">Applied to</span>
        <input type="date" min={range.from ?? undefined} max={today} value={filters.appliedTo}
          aria-invalid={!!range.toError} onChange={(e) => onChange({ appliedTo: e.target.value })} />
        {range.toError && <span className="form-error" role="alert"><AlertCircle size={14} /> {range.toError}</span>}
      </label>
      <label className="field">
        <span className="field-label">Application status</span>
        <select value={filters.status} onChange={(e) => onChange({ status: e.target.value as AppliedStatus | '' })}>
          <option value="">All statuses</option>
          {statusLabels.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </label>
      <LocationFilter value={filters.location} onChange={(location) => onChange({ location })} />
      <MultiSelectDropdown
        label="Job search website"
        options={siteOptions}
        selected={filters.websites}
        onChange={(websites) => onChange({ websites })}
        placeholder={loading ? 'Loading…' : 'Any website'}
      />
      <WorkModelFilter selected={filters.workModels} onChange={(workModels) => onChange({ workModels })} />
      <EmploymentTypeFilter selected={filters.employmentTypes} onChange={(employmentTypes) => onChange({ employmentTypes })} />
    </div>
  );
}
