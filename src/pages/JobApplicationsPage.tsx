import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, Download, ExternalLink, FileCheck2, FileText, Loader2, RotateCcw, Send, Sparkles, Upload, X,
} from 'lucide-react';
import { ApiError, UPLOAD_ACCEPT, USE_MOCKS, generateDocuments, getDocuments, removeUploadedDocument, uploadDocument } from '../api/client';
import { DocumentLink, downloadDocument } from '../components/DocumentLink';
import { CompanyLogo, RatingBadge } from '../components/JobBits';
import { useJobSites } from '../context/JobSitesContext';
import { useJobs } from '../context/JobsContext';
import type { ApplicationDocuments, DocumentKind, GeneratedDocument, Job, PositionType } from '../types';
import { useBaseResumes } from '../context/BaseResumesContext';
import { GenerationPrompt, type GenerateOpts, type GenerationPromptState } from '../components/GenerationPrompt';
import { MissingResumeTag } from '../components/JobCard';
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
  const { appliedJobs, refreshApplied } = useJobs();
  const { siteLabel } = useJobSites();
  const [error, setError] = useState<string | null>(null);

  // Document links from the backend expire after a while, so reload the list when the table is shown.
  useEffect(() => {
    refreshApplied().catch((err) => setError(err instanceof Error ? err.message : 'Could not load applied jobs'));
  }, [refreshApplied]);

  const errorBanner = error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>;

  if (appliedJobs.length === 0) {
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
                <td>{job.location || '—'}</td>
                <td>{siteLabel(job.website)}</td>
                <td>{formatDate(appliedAt)}</td>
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
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ApplicationWorkspace({ job }: { job: Job }) {
  const { markApplied } = useJobs();
  const { siteLabel } = useJobSites();
  const navigate = useNavigate();
  const [docs, setDocs] = useState<ApplicationDocuments | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { resumes, has: hasResume } = useBaseResumes();
  const [prompt, setPrompt] = useState<GenerationPromptState | null>(null);
  // "Don't ask again for this job", as saved (the job object passed in isn't refreshed).
  const [skipTypeWarning, setSkipTypeWarning] = useState(!!job.skipResumeTypeWarning);
  const [confirming, setConfirming] = useState(false);
  const [applying, setApplying] = useState(false);
  /** When this page's own "Create with AI" request started; null when it isn't waiting on one. */
  const [requestedAt, setRequestedAt] = useState<number | null>(null);
  const requesting = requestedAt !== null;
  const requestingRef = useRef(false);
  requestingRef.current = requesting;
  const docsRef = useRef(docs);
  docsRef.current = docs;

  const load = () =>
    getDocuments(job).then(setDocs, (e) => setError(e instanceof Error ? e.message : 'Could not load documents'));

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

  // Being created: by this page's request, or (after a reload, or by a search run) on the server.
  const serverGeneration = docs?.generation ?? null;
  const inProgress = requesting || serverGeneration !== null;

  // While creation runs, check back every few seconds so the documents show up when they're
  // ready, even if the page was reloaded and is no longer waiting on the request itself.
  useEffect(() => {
    if (!inProgress) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      getDocuments(job).then(
        (d) => {
          if (cancelled) return;
          // Creation ended without both documents, and no request of ours will report why.
          const ended = docsRef.current?.generation && !d.generation && !requestingRef.current;
          if (ended && (!d.resume || !d.coverLetter)) {
            setError('The resume and cover letter weren’t created. It may have failed or hit the time limit; try again.');
          }
          setDocs(d);
        },
        () => undefined, // a missed check is retried on the next tick
      );
    }, GENERATION_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [inProgress, job]);

  const missing = docs !== null && (!docs.resume || !docs.coverLetter);

  const generate = async (opts: GenerateOpts = {}) => {
    // The job looks like a position type the user has no base resume for: ask first (plan §8).
    const type = job.positionType;
    if (!opts.skipTypeCheck && !opts.resumeCategory && type && resumes.length && !hasResume(type) && !skipTypeWarning) {
      setPrompt({ kind: 'missing_type', type, opts });
      return;
    }
    setRequestedAt(Date.now());
    setError(null);
    try {
      await generateDocuments(job.id, { resumeCategory: opts.resumeCategory, acknowledgeFormatting: opts.acknowledgeFormatting });
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'documents_in_progress') {
        await load(); // already running (another tab or a search run): show its progress instead
      } else if (e instanceof ApiError && e.status === 409 && (e.code === 'NO_BASE_RESUME' || e.code === 'NAME_MISMATCH' || e.code === 'FORMATTING_ISSUES')) {
        // The base resume can't be used yet: ask what to do (upload, use another, fix, or create anyway).
        const refused = (e.details?.positionType as PositionType | undefined) ?? opts.resumeCategory ?? type;
        if (refused) setPrompt({ kind: e.code, type: refused, message: e.message, opts });
        else setError(e.message);
      } else {
        setError(e instanceof Error ? e.message : 'Could not create the documents');
      }
    } finally {
      setRequestedAt(null);
    }
  };

  const apply = () => {
    // TODO: once auto-fill is wired up, call POST /api/jobs/:id/autofill so the form opens pre-filled.
    window.open(job.applyUrl, '_blank', 'noopener,noreferrer');
    setConfirming(true);
  };

  const confirmApplied = async () => {
    if (!docs) return;
    setApplying(true);
    setError(null);
    try {
      await markApplied(job, docs);
      navigate('/applications');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark the job as applied');
      setApplying(false);
    }
  };

  return (
    <div className="workspace">
      <div className="card workspace-header">
        <CompanyLogo name={job.companyName} url={job.companyLogoUrl} />
        <div className="workspace-title">
          <h2>{job.positionName}</h2>
          <p className="muted">{job.companyName}{job.location ? ` · ${job.location}` : ''} · via {siteLabel(job.website)}</p>
          <MissingResumeTag job={{ ...job, skipResumeTypeWarning: skipTypeWarning }} />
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
            {siteLabel(job.website)}, mark it as applied.
          </span>
          <div className="banner-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)}>Not yet</button>
            <button type="button" className="btn btn-primary" onClick={confirmApplied} disabled={applying}>
              {applying ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />} I applied
            </button>
          </div>
        </div>
      )}

      {inProgress ? (
        <GenerationProgress
          startedAt={serverGeneration ? Date.parse(serverGeneration.startedAt) : requestedAt!}
          deadline={serverGeneration ? Date.parse(serverGeneration.deadline) : null}
          typicalSeconds={serverGeneration?.typicalSeconds ?? DEFAULT_TYPICAL_SECONDS}
        />
      ) : missing && (
        <div className="banner banner-info" role="status">
          <Sparkles size={18} />
          <span>
            {docs?.resume || docs?.coverLetter
              ? 'One of the documents hasn’t been created yet.'
              : 'No resume or cover letter has been created for this job yet. Good matches are usually prepared after they’re rated; you can create them now or upload your own.'}
          </span>
          <div className="banner-actions">
            <button type="button" className="btn btn-primary" onClick={() => void generate()}>
              <Sparkles size={16} /> Create with AI
            </button>
          </div>
        </div>
      )}

      <GenerationPrompt
        jobId={job.id}
        prompt={prompt}
        onClose={() => setPrompt(null)}
        onCreate={(opts) => void generate(opts)}
        onSkipSaved={() => setSkipTypeWarning(true)}
      />

      {error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>}

      <div className="doc-grid">
        <DocumentPanel
          title="Resume"
          kind="resume"
          jobId={job.id}
          loading={docs === null && !error}
          locked={inProgress}
          doc={docs?.resume ?? null}
          onChange={(d) => setDocs((cur) => (cur ? { ...cur, resume: d } : cur))}
          onReverted={load}
        />
        <DocumentPanel
          title="Cover letter"
          kind="cover-letter"
          jobId={job.id}
          loading={docs === null && !error}
          locked={inProgress}
          doc={docs?.coverLetter ?? null}
          onChange={(d) => setDocs((cur) => (cur ? { ...cur, coverLetter: d } : cur))}
          onReverted={load}
        />
      </div>
    </div>
  );
}

const GENERATION_POLL_MS = 4000;
/** Used until the server's numbers arrive (DOCUMENTS_TYPICAL_SECONDS on the backend). */
const DEFAULT_TYPICAL_SECONDS = 75;

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** "Creating…" banner with a running timer, the usual duration and the time limit. */
function GenerationProgress({ startedAt, deadline, typicalSeconds }: { startedAt: number; deadline: number | null; typicalSeconds: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const elapsed = now - startedAt;
  const typicalMs = typicalSeconds * 1000;
  const slow = elapsed > typicalMs;
  const typicalText =
    typicalSeconds < 50 ? `${typicalSeconds} seconds`
    : typicalSeconds < 100 ? 'a minute'
    : `${Math.round(typicalSeconds / 60)} minutes`;
  // Fills toward the usual time, then creeps on, never quite reaching the end before it's done.
  const fraction = slow ? Math.min(0.97, 0.85 + 0.12 * (1 - typicalMs / elapsed)) : 0.85 * (elapsed / typicalMs);

  return (
    <div className="banner banner-info generation-progress" role="status" aria-live="polite">
      <Loader2 size={18} className="spin" />
      <div className="generation-body">
        <div className="generation-head">
          <strong>Creating your resume and cover letter…</strong>
          <span className="generation-clock" aria-label={`${clock(elapsed)} elapsed`}>{clock(elapsed)}</span>
        </div>
        <div className="generation-bar" aria-hidden="true"><span style={{ width: `${Math.max(3, fraction * 100)}%` }} /></div>
        <span className="generation-note">
          {slow ? 'Taking longer than usual. ' : `Usually takes about ${typicalText}. `}
          {deadline !== null && `It’s stopped at ${clock(deadline - startedAt)} if it hasn’t finished. `}
          You can leave or reload this page; the documents keep being created and show up here when ready.
        </span>
      </div>
    </div>
  );
}

function DocumentPanel({
  title, kind, jobId, loading, locked, doc, onChange, onReverted,
}: {
  title: string;
  kind: DocumentKind;
  jobId: string;
  loading: boolean;
  /** While the AI is creating documents: uploads would be replaced when it finishes, so they wait. */
  locked: boolean;
  doc: GeneratedDocument | null;
  onChange: (doc: GeneratedDocument) => void;
  /** Called after an upload was removed, to reload the AI version. */
  onReverted: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'revert' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File) => {
    setBusy('upload');
    setError(null);
    try {
      onChange(await uploadDocument(jobId, kind, file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(null);
    }
  };

  const revert = async () => {
    setBusy('revert');
    setError(null);
    try {
      await removeUploadedDocument(jobId, kind);
      onReverted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the upload');
    } finally {
      setBusy(null);
    }
  };

  const lower = title.toLowerCase();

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
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => inputRef.current?.click()}
            disabled={busy !== null || locked}
            title={locked ? 'Wait until the AI has finished creating the documents' : undefined}
          >
            {busy === 'upload' ? <Loader2 size={16} className="spin" /> : <Upload size={16} />} Upload new
          </button>
          {doc?.source === 'UPLOADED' && !USE_MOCKS && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={revert}
              disabled={busy !== null || locked}
              title={locked ? 'Wait until the AI has finished creating the documents' : 'Remove your upload and use the AI version'}
            >
              {busy === 'revert' ? <Loader2 size={16} className="spin" /> : <RotateCcw size={16} />} Use AI version
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            hidden
            accept={UPLOAD_ACCEPT}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}

      <div className="doc-preview">
        {loading ? (
          <div className="center"><Loader2 className="spin" /> <span className="muted">Loading {lower}…</span></div>
        ) : !doc ? (
          <div className="center muted">No {lower} yet. Create one with AI or upload your own (.pdf, .docx or .txt).</div>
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
