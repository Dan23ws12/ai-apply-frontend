import { useNavigate } from 'react-router-dom';
import { Bookmark, BookmarkCheck, BookmarkX, CheckCircle2, Send } from 'lucide-react';
import { useJobs } from '../context/JobsContext';
import type { Job } from '../types';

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
