import { Link } from 'react-router-dom';
import { AlertCircle, Bookmark } from 'lucide-react';
import { ApplyButton, RemoveSavedJobButton } from '../components/JobActions';
import { JobCard } from '../components/JobCard';
import { Pagination, usePageParam } from '../components/Pagination';
import { useJobs } from '../context/JobsContext';
import { usePagedList } from '../hooks/usePagedList';
import { rangeText } from '../utils/pagination';

export function SavedJobsPage() {
  const { loadSavedPage, listsVersion, isSaved, idsReady } = useJobs();
  const [page, setPage] = usePageParam();
  // Reloads after a job is removed or applied to, so the page refills with the next saved job.
  const { data, loading, error } = usePagedList(loadSavedPage, page, listsVersion, (p) => setPage(p, { replace: true }));
  // A job just removed (or applied to) leaves the list at once, before the reload arrives.
  const jobs = (data?.items ?? []).filter((j) => !idsReady || isSaved(j.id));

  return (
    <div className="page">
      <header className="page-header">
        <h1>Saved Jobs</h1>
        <p className="page-subtitle">Jobs you saved for later. Jobs leave this list once you apply.</p>
      </header>

      {error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>}

      <section aria-live="polite" aria-busy={loading}>
        {!data && loading ? (
          <div className="job-list">
            {[0, 1, 2].map((i) => <div key={i} className="job-card skeleton" />)}
          </div>
        ) : !data || data.total === 0 ? (
          !error && (
            <div className="empty-state">
              <Bookmark size={36} />
              <h2>No saved jobs</h2>
              <p>Use “Save Job” on a search result to keep it here.</p>
              <Link to="/" className="btn btn-secondary">Search jobs</Link>
            </div>
          )
        ) : (
          <>
            {/* Jobs just removed are already gone from the page; leave them out of the total too. */}
            <p className="result-count">{rangeText(data.page, data.pageSize, data.total - (data.items.length - jobs.length))}</p>
            <div className="job-list">
              {jobs.map((job) => (
                <JobCard key={job.id} job={job} actions={<><RemoveSavedJobButton job={job} /><ApplyButton job={job} /></>} />
              ))}
            </div>
            <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} disabled={loading} />
          </>
        )}
      </section>
    </div>
  );
}
