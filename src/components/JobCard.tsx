import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calendar, MapPin } from 'lucide-react';
import { EMPLOYMENT_TYPE_OPTIONS, WORK_MODEL_OPTIONS, labelFor } from '../constants';
import { useJobSites } from '../context/JobSitesContext';
import type { Job } from '../types';
import { formatDate, formatRelative } from '../utils/format';
import { CompanyLogo, RatingBadge } from './JobBits';
import { useBaseResumes } from '../context/BaseResumesContext';
import { POSITION_LABELS } from '../types';

/**
 * "Data analyst job: no data analyst base resume" when the job's position type is known and the
 * user has no base resume for it (worked out on each render, so it disappears after an upload).
 */
export function MissingResumeTag({ job }: { job: Job }) {
  const { resumes, has } = useBaseResumes();
  const type = job.positionType;
  if (!type || !resumes.length || has(type) || job.skipResumeTypeWarning) return null;
  const label = POSITION_LABELS[type];
  return <span className="tag tag-warn">{label} job: no {label.toLowerCase()} base resume</span>;
}

/**
 * One job in a list. Clicking anywhere except the buttons opens the job's detail page.
 * `actions` holds the job-specific buttons (Save / Remove, Apply).
 * `meta` adds a line under the job's details (e.g. "Found 3 days ago by …" on Past Jobs).
 */
export function JobCard({ job, actions, meta }: { job: Job; actions: ReactNode; meta?: ReactNode }) {
  const navigate = useNavigate();
  const { siteLabel } = useJobSites();
  return (
    <article
      className="job-card"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a')) return;
        navigate(`/jobs/${job.id}`, { state: { job } });
      }}
    >
      <div className="job-company">
        <CompanyLogo name={job.companyName} url={job.companyLogoUrl} />
        <span className="job-company-name">{job.companyName}</span>
      </div>

      <div className="job-main">
        <Link to={`/jobs/${job.id}`} state={{ job }} className="job-title">{job.positionName}</Link>
        <div className="job-meta">
          {job.location && <span><MapPin size={14} /> {job.location}</span>}
          <span title={formatDate(job.postedAt)}><Calendar size={14} /> Posted {formatRelative(job.postedAt)}</span>
        </div>
        <div className="job-tags">
          {job.workModel !== 'UNKNOWN' && <span className="tag">{labelFor(WORK_MODEL_OPTIONS, job.workModel)}</span>}
          {!['UNKNOWN', 'OTHER'].includes(job.employmentType) && (
            <span className="tag">{labelFor(EMPLOYMENT_TYPE_OPTIONS, job.employmentType)}</span>
          )}
          <span className="tag tag-muted">{siteLabel(job.website)}</span>
          <MissingResumeTag job={job} />
        </div>
        {meta && <div className="job-note">{meta}</div>}
      </div>

      <div className="job-ratings">
        <RatingBadge kind="fraud" value={job.fraudRating} />
        <RatingBadge kind="match" value={job.matchRating} />
      </div>

      <div className="job-actions">{actions}</div>
    </article>
  );
}
