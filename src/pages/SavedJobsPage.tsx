import { Link } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import { ApplyButton, RemoveSavedJobButton } from '../components/JobActions';
import { JobCard } from '../components/JobCard';
import { useJobs } from '../context/JobsContext';

export function SavedJobsPage() {
  const { savedJobs, isApplied } = useJobs();
  // Jobs that have been applied to are removed from saved jobs.
  const jobs = savedJobs.filter((j) => !isApplied(j.id));

  return (
    <div className="page">
      <header className="page-header">
        <h1>Saved Jobs</h1>
        <p className="page-subtitle">Jobs you saved for later. Jobs leave this list once you apply.</p>
      </header>

      {jobs.length === 0 ? (
        <div className="empty-state">
          <Bookmark size={36} />
          <h2>No saved jobs</h2>
          <p>Use “Save Job” on a search result to keep it here.</p>
          <Link to="/" className="btn btn-secondary">Search jobs</Link>
        </div>
      ) : (
        <div className="job-list">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} actions={<><RemoveSavedJobButton job={job} /><ApplyButton job={job} /></>} />
          ))}
        </div>
      )}
    </div>
  );
}
