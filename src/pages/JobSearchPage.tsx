import { useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Search, SearchX } from 'lucide-react';
import { searchJobs } from '../api/client';
import { ApplyButton, SaveJobButton } from '../components/JobActions';
import { JobCard } from '../components/JobCard';
import { MultiSelectDropdown } from '../components/MultiSelectDropdown';
import { DATE_POSTED_OPTIONS, EMPLOYMENT_TYPE_OPTIONS, WEBSITE_OPTIONS, WORK_MODEL_OPTIONS } from '../constants';
import { useJobs } from '../context/JobsContext';
import type { DatePostedRange, JobSearchRequest } from '../types';
import { postedAfterDate } from '../utils/format';

export function JobSearchPage() {
  const { search, setSearch } = useJobs();
  const { query, filters, allWebsites, results } = search;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const noWebsite = filters.websites.length === 0;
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
      query: query.trim().toLowerCase(),
      location: filters.location.trim(),
      postedAfter: postedAfterDate(filters.datePosted)?.toISOString() ?? null,
    };
    setLoading(true);
    setError(null);
    try {
      const { jobs, warning } = await searchJobs(request);
      setSearch((s) => ({ ...s, results: jobs, warning }));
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

        <div className="filters">
          <label className="field">
            <span className="field-label">Location</span>
            <input
              type="text"
              placeholder="e.g. Toronto, ON"
              value={filters.location}
              onChange={(e) => update({ location: e.target.value })}
            />
          </label>

          <label className="field">
            <span className="field-label">Date posted</span>
            <select value={filters.datePosted} onChange={(e) => update({ datePosted: e.target.value as DatePostedRange })}>
              {DATE_POSTED_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>

          <MultiSelectDropdown
            label="Job search website"
            options={WEBSITE_OPTIONS}
            selected={filters.websites}
            onChange={(websites) => update({ websites })}
            allLabel="All websites"
            allSelected={allWebsites}
            onAllChange={(all) => setSearch((s) => ({ ...s, allWebsites: all }))}
            placeholder="None selected"
            invalid={noWebsite}
          />

          <MultiSelectDropdown
            label="Work model"
            options={WORK_MODEL_OPTIONS}
            selected={filters.workModels}
            onChange={(workModels) => update({ workModels })}
          />

          <MultiSelectDropdown
            label="Employment type"
            options={EMPLOYMENT_TYPE_OPTIONS}
            selected={filters.employmentTypes}
            onChange={(employmentTypes) => update({ employmentTypes })}
          />
        </div>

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
        ) : results.length === 0 ? (
          <div className="empty-state">
            <SearchX size={36} />
            <h2>No jobs found</h2>
            <p>Try a broader search, a longer date range or fewer filters.</p>
          </div>
        ) : (
          <>
            <p className="result-count">{results.length} job{results.length === 1 ? '' : 's'} found</p>
            <div className="job-list">
              {results.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  actions={<><SaveJobButton job={job} /><ApplyButton job={job} /></>}
                />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
