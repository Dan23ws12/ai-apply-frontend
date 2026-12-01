import { useNavigate } from 'react-router-dom';
import { Bookmark, BookmarkCheck, BookmarkX, CheckCircle2, Eye, EyeOff, Send } from 'lucide-react';
import { useJobs } from '../context/JobsContext';
import type { Job } from '../types';

/**
 * Hide job / Unhide, used on Past Jobs and the job detail page. A visible job shows "Hide job"
 * (eye with a line). A hidden job shows "Unhide" (open eye), highlighted so it reads as "this job
 * is hidden". Hiding takes effect on the next visit: a job hidden on Past Jobs stays listed (with
 * Unhide) until the page is reloaded or left; after that it only appears while "Include hidden
 * jobs" is ticked.
 */
export function HideJobButton({
  job,
  hidden,
  busy = false,
  onToggle,
}: {
  job: Pick<Job, 'positionName'>;
  hidden: boolean;
  busy?: boolean;
  onToggle: () => void;
}) {
  return hidden ? (
    <button
      type="button"
      className="btn btn-icon btn-hidden-job"
      title="This job is hidden from Past Jobs. Click to unhide it."
      aria-label={`Unhide ${job.positionName}`}
      aria-pressed="true"
      disabled={busy}
      onClick={onToggle}
    >
      <Eye size={16} />
    </button>
  ) : (
    <button
      type="button"
      className="btn btn-secondary btn-icon"
      title="Hide job: not interested, remove it from Past Jobs"
      aria-label={`Hide ${job.positionName}`}
      disabled={busy}
      onClick={onToggle}
    >
      <EyeOff size={16} />
    </button>
  );
}

export function SaveJobButton({ job }: { job: Job }) {
  const { isSaved, saveJob, unsaveJob, isApplied } = useJobs();
  if (isApplied(job.id)) return null;
  const saved = isSaved(job.id);
  return (
    <button
      type="button"
      className={`btn ${saved ? 'btn-secondary is-active' : 'btn-secondary'}`}
      aria-pressed={saved}
      onClick={() => (saved ? unsaveJob(job.id) : saveJob(job))}
    >
      {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
      {saved ? 'Saved' : 'Save Job'}
    </button>
  );
}

export function RemoveSavedJobButton({ job }: { job: Job }) {
  const { unsaveJob } = useJobs();
  return (
    <button type="button" className="btn btn-secondary btn-danger-text" onClick={() => unsaveJob(job.id)}>
      <BookmarkX size={16} /> Remove
    </button>
  );
}

/** Opens the job's tab on the Job applications page. */
export function ApplyButton({ job }: { job: Job }) {
  const { openApplicationTab, isApplied } = useJobs();
  const navigate = useNavigate();
  if (isApplied(job.id)) {
    return (
      <button type="button" className="btn btn-secondary" disabled>
        <CheckCircle2 size={16} /> Applied
      </button>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-primary"
      onClick={() => {
        openApplicationTab(job);
        navigate(`/applications/${job.id}`);
      }}
    >
      <Send size={16} /> Apply
    </button>
  );
}
