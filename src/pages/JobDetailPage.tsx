import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Banknote, Briefcase, Building2, Calendar, ExternalLink, EyeOff, Globe, Loader2, MapPin } from 'lucide-react';
import { dismissJob, getJob, undismissJob } from '../api/client';
import { ApplyButton, HideJobButton, SaveJobButton } from '../components/JobActions';
import { CompanyLogo, RatingBadge } from '../components/JobBits';
import { MissingResumeTag } from '../components/JobCard';
import { EMPLOYMENT_TYPE_OPTIONS, WORK_MODEL_OPTIONS, labelFor } from '../constants';
import { useJobSites } from '../context/JobSitesContext';
import { useJobs } from '../context/JobsContext';
import type { Job } from '../types';
import { formatDate, formatRelative } from '../utils/format';

/** Finds a job from navigation state, local lists or the API. */
export function useJob(jobId: string | undefined) {
  const location = useLocation();
  const { search, savedJobs, appliedJobs, applicationTabs } = useJobs();
  const fromState = (location.state as { job?: Job } | null)?.job;
  const local =
    (fromState?.id === jobId ? fromState : undefined) ??
    search.results?.find((j) => j.id === jobId) ??
    savedJobs.find((j) => j.id === jobId) ??
    applicationTabs.find((j) => j.id === jobId) ??
    appliedJobs.find((a) => a.job.id === jobId)?.job;

  const [fetched, setFetched] = useState<{ id: string; job: Job | null } | null>(null);

  useEffect(() => {
    if (local || !jobId) return;
    let cancelled = false;
    getJob(jobId).then((job) => !cancelled && setFetched({ id: jobId, job }), () => !cancelled && setFetched({ id: jobId, job: null }));
    return () => {
      cancelled = true;
    };
  }, [jobId, local]);

  if (local) return { job: local, loading: false };
  if (fetched && fetched.id === jobId) return { job: fetched.job, loading: false };
  return { job: null, loading: true };
}

/**
 * Whether the job is hidden from Past Jobs, and a toggle that saves it to the backend (so Past Jobs
 * shows or hides it next time it loads). The job may come from an older list (search results,
 * saved jobs), so the current state is read from the backend once.
 */
function useHiddenState(job: Job | null) {
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = job?.id;

  useEffect(() => {
    if (!job) return;
    setHidden(!!job.dismissedAt);
    setError(null);
    let cancelled = false;
    getJob(job.id).then(
      (fresh) => !cancelled && fresh && setHidden(!!fresh.dismissedAt),
      () => undefined, // keep what the list said
    );
    return () => {
      cancelled = true;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleHidden = async () => {
    if (!job || busy) return;
    const next = !hidden;
    setHidden(next);
    setBusy(true);
    setError(null);
    try {
      await (next ? dismissJob(job.id) : undismissJob(job.id));
    } catch (err) {
      setHidden(!next);
      setError(err instanceof Error ? err.message : next ? 'Could not hide the job' : 'Could not unhide the job');
    } finally {
      setBusy(false);
    }
  };

  return { hidden, toggleHidden, busy, error };
}

export function JobDetailPage() {
  const { jobId } = useParams();
  const { job, loading } = useJob(jobId);
  const navigate = useNavigate();
  const { siteLabel } = useJobSites();
  const { hidden, toggleHidden, busy: hideBusy, error: hideError } = useHiddenState(job);

  if (loading) return <div className="page center"><Loader2 className="spin" /></div>;
  if (!job) {
    return (
      <div className="page">
        <div className="empty-state">
          <h2>Job not found</h2>
          <p>This job may have been removed.</p>
          <Link to="/" className="btn btn-secondary">Back to Job Search</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <button type="button" className="back-link" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Back</button>

      <div className="card job-detail-header">
        <div className="job-company">
          <CompanyLogo name={job.companyName} url={job.companyLogoUrl} size={64} />
        </div>
        <div className="job-detail-title">
          <h1>{job.positionName}</h1>
          <p className="job-detail-company"><Building2 size={16} /> {job.companyName}</p>
          <div className="job-meta">
            {job.location && <span><MapPin size={14} /> {job.location}</span>}
            <span><Calendar size={14} /> Posted {formatDate(job.postedAt)} ({formatRelative(job.postedAt)})</span>
            {hidden && <span className="job-note-hidden"><EyeOff size={14} /> Hidden from Past Jobs</span>}
          </div>
          <MissingResumeTag job={job} />
        </div>
        <div className="job-actions">
          <HideJobButton job={job} hidden={hidden} busy={hideBusy} onToggle={toggleHidden} />
          <SaveJobButton job={job} />
          <ApplyButton job={job} />
        </div>
      </div>

      {hideError && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {hideError}</p>}

      <div className="job-detail-grid">
        <section className="card">
          <h2 className="section-title">Job description</h2>
          <div className="job-description">{job.description}</div>
        </section>

        <aside className="card job-facts">
          <h2 className="section-title">Ratings</h2>
          <RatingBadge kind="fraud" value={job.fraudRating} />
          <RatingBadge kind="match" value={job.matchRating} />

          <h2 className="section-title">Details</h2>
          <dl className="facts">
            <dt><Briefcase size={14} /> Work model</dt><dd>{labelFor(WORK_MODEL_OPTIONS, job.workModel)}</dd>
            <dt><Briefcase size={14} /> Employment type</dt><dd>{labelFor(EMPLOYMENT_TYPE_OPTIONS, job.employmentType)}</dd>
            <dt><Banknote size={14} /> Salary</dt><dd>{job.salary ?? '—'}</dd>
            <dt><Globe size={14} /> Found on</dt><dd>{siteLabel(job.website)}</dd>
          </dl>
          <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="link">
            View original post <ExternalLink size={14} />
          </a>
        </aside>
      </div>
    </div>
  );
}
