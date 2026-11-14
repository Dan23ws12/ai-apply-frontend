import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2, Download, ExternalLink, FileText, Loader2, Send, Sparkles, Upload, X, FileCheck2,
} from 'lucide-react';
import { getDocuments } from '../api/client';
import { DocumentLink, downloadDocument } from '../components/DocumentLink';
import { CompanyLogo, RatingBadge } from '../components/JobBits';
import { WEBSITE_OPTIONS, labelFor } from '../constants';
import { useJobs } from '../context/JobsContext';
import type { ApplicationDocuments, GeneratedDocument, Job } from '../types';
import { formatDate } from '../utils/format';
import { useJob } from './JobDetailPage';

/**
 * Job applications page.
 * - "Applied jobs" tab: table of every job applied to.
 * - One tab per job the user clicked "Apply" on (/applications/:jobId): document previews,
 *   downloads, uploads and the final Apply button.
 */
export function JobApplicationsPage() {
  const { jobId } = useParams();
  const { applicationTabs, closeApplicationTab, openApplicationTab, isApplied } = useJobs();
  const navigate = useNavigate();
  const { job: routeJob, loading } = useJob(jobId);

  // Opening /applications/:jobId directly (e.g. after a reload) restores the tab.
  useEffect(() => {
    if (routeJob && !isApplied(routeJob.id) && !applicationTabs.some((t) => t.id === routeJob.id)) {
      openApplicationTab(routeJob);
    }
  }, [routeJob, applicationTabs, openApplicationTab, isApplied]);

  const closeTab = (id: string) => {
    const index = applicationTabs.findIndex((t) => t.id === id);
    closeApplicationTab(id);
    if (id === jobId) {
      const next = applicationTabs[index + 1] ?? applicationTabs[index - 1];
      navigate(next && next.id !== id ? `/applications/${next.id}` : '/applications');
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <h1>Job Applications</h1>
        <p className="page-subtitle">Review your AI-generated documents, apply, and track every job you’ve applied to.</p>
      </header>

      <div className="tabs" role="tablist">
        <NavLink to="/applications" end className="tab" role="tab">
          <FileCheck2 size={16} /> Applied jobs
        </NavLink>
        {applicationTabs.map((t) => (
          <div key={t.id} className={`tab tab-closable ${t.id === jobId ? 'active' : ''}`} role="tab" aria-selected={t.id === jobId}>
            <Link to={`/applications/${t.id}`} className="tab-link">
              <Send size={14} />
              <span className="tab-text">{t.positionName} · {t.companyName}</span>
            </Link>
            <button type="button" className="tab-close" aria-label={`Close ${t.positionName} tab`} onClick={() => closeTab(t.id)}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      {!jobId ? (
        <AppliedJobsTable />
      ) : loading ? (
        <div className="center"><Loader2 className="spin" /></div>
      ) : !routeJob ? (
        <div className="empty-state"><h2>Job not found</h2></div>
      ) : isApplied(routeJob.id) ? (
        <div className="empty-state">
          <CheckCircle2 size={36} />
          <h2>You’ve already applied to this job</h2>
          <Link to="/applications" className="btn btn-secondary">See applied jobs</Link>
        </div>
      ) : (
        <ApplicationWorkspace key={routeJob.id} job={routeJob} />
      )}
    </div>
  );
}

function AppliedJobsTable() {
  const { appliedJobs } = useJobs();

  if (appliedJobs.length === 0) {
    return (
      <div className="empty-state">
        <FileCheck2 size={36} />
        <h2>No applications yet</h2>
        <p>Jobs you apply to will appear here with the resume and cover letter you used.</p>
        <Link to="/" className="btn btn-secondary">Search jobs</Link>
      </div>
    );
  }

  return (
    <div className="card table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Company</th>
            <th>Position</th>
            <th>Location</th>
            <th>Website</th>
            <th>Applied on</th>
            <th>Fraud</th>
            <th>Match</th>
            <th>Resume</th>
            <th>Cover letter</th>
            <th>Job post</th>
          </tr>
        </thead>
        <tbody>
          {appliedJobs.map(({ job, appliedAt, documents }) => (
            <tr key={job.id}>
              <td>
                <div className="table-company">
                  <CompanyLogo name={job.companyName} url={job.companyLogoUrl} size={28} />
                  {job.companyName}
                </div>
              </td>
              <td><Link to={`/jobs/${job.id}`} className="link">{job.positionName}</Link></td>
              <td>{job.location}</td>
              <td>{labelFor(WEBSITE_OPTIONS, job.website)}</td>
              <td>{formatDate(appliedAt)}</td>
              <td><RatingBadge kind="fraud" value={job.fraudRating} /></td>
              <td><RatingBadge kind="match" value={job.matchRating} /></td>
              <td><DocumentLink doc={documents.resume}><FileText size={14} /> Resume</DocumentLink></td>
              <td><DocumentLink doc={documents.coverLetter}><FileText size={14} /> Cover letter</DocumentLink></td>
              <td>
                <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="link">
                  Open <ExternalLink size={12} />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ApplicationWorkspace({ job }: { job: Job }) {
  const { markApplied } = useJobs();
  const navigate = useNavigate();
  const [docs, setDocs] = useState<ApplicationDocuments | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getDocuments(job).then(
      (d) => !cancelled && setDocs(d),
      (e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not load documents'),
    );
    return () => {
      cancelled = true;
    };
  }, [job]);

  const replace = (kind: keyof ApplicationDocuments, doc: GeneratedDocument) =>
    setDocs((d) => (d ? { ...d, [kind]: doc } : d));

  const apply = () => {
    // TODO: once auto-fill is wired up, call POST /api/jobs/:id/autofill so the form opens pre-filled.
    window.open(job.applyUrl, '_blank', 'noopener,noreferrer');
    setConfirming(true);
  };

  return (
    <div className="workspace">
      <div className="card workspace-header">
        <CompanyLogo name={job.companyName} url={job.companyLogoUrl} />
        <div className="workspace-title">
          <h2>{job.positionName}</h2>
          <p className="muted">{job.companyName} · {job.location} · via {labelFor(WEBSITE_OPTIONS, job.website)}</p>
        </div>
        <div className="job-ratings">
          <RatingBadge kind="fraud" value={job.fraudRating} />
          <RatingBadge kind="match" value={job.matchRating} />
        </div>
        <Link to={`/jobs/${job.id}`} className="btn btn-secondary">View job</Link>
        <button type="button" className="btn btn-primary btn-lg" onClick={apply} disabled={!docs}>
          <Send size={18} /> Apply <ExternalLink size={14} />
        </button>
      </div>

      {confirming && docs && (
        <div className="banner banner-info" role="status">
          <span>
            The job post opened in a new tab. Once you’ve submitted your application on{' '}
            {labelFor(WEBSITE_OPTIONS, job.website)}, mark it as applied.
          </span>
          <div className="banner-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)}>Not yet</button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                markApplied(job, docs);
                navigate('/applications');
              }}
            >
              <CheckCircle2 size={16} /> I applied
            </button>
          </div>
        </div>
      )}

      {error && <p className="banner banner-error">{error}</p>}

      <div className="doc-grid">
        <DocumentPanel title="Resume" doc={docs?.resume} onReplace={(d) => replace('resume', d)} />
        <DocumentPanel title="Cover letter" doc={docs?.coverLetter} onReplace={(d) => replace('coverLetter', d)} />
      </div>
    </div>
  );
}

function DocumentPanel({
  title, doc, onReplace,
}: { title: string; doc?: GeneratedDocument; onReplace: (doc: GeneratedDocument) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File) => {
    const isText = file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name);
    onReplace({
      fileName: file.name,
      source: 'UPLOADED',
      mimeType: file.type,
      url: URL.createObjectURL(file),
      previewText: isText ? await file.text() : '',
    });
    // TODO(backend): upload the file and link it to the job (PATCH /api/jobs/:id/files).
  };

  return (
    <section className="card doc-panel">
      <header className="doc-panel-header">
        <div>
          <h3>{title}</h3>
          {doc && (
            <p className="muted doc-file">
              {doc.source === 'AI' ? <Sparkles size={14} /> : <Upload size={14} />}
              {doc.source === 'AI' ? 'AI generated' : 'Uploaded'} · {doc.fileName}
            </p>
          )}
        </div>
        <div className="doc-panel-actions">
          <button type="button" className="btn btn-secondary" disabled={!doc} onClick={() => doc && downloadDocument(doc)}>
            <Download size={16} /> Download
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => inputRef.current?.click()}>
            <Upload size={16} /> Upload new
          </button>
          <input
            ref={inputRef}
            type="file"
            hidden
            accept=".pdf,.doc,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      <div className="doc-preview">
        {!doc ? (
          <div className="center"><Loader2 className="spin" /> <span className="muted">Generating {title.toLowerCase()}…</span></div>
        ) : doc.mimeType === 'application/pdf' && doc.url ? (
          <iframe src={doc.url} title={`${title} preview`} />
        ) : doc.previewText ? (
          <pre>{doc.previewText}</pre>
        ) : (
          <div className="center muted">No preview for this file type. Use Download to open it.</div>
        )}
      </div>
    </section>
  );
}
