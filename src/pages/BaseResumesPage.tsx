import { useEffect, useRef, useState, type DragEvent } from 'react';
import { AlertCircle, CheckCircle2, Download, FileUp, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import {
  ApiError, BASE_RESUME_ACCEPT, BASE_RESUME_MAX_BYTES, addSkills, deleteBaseResume, downloadBaseResume, getSkills,
  removeSkill, restoreBaseResume, uploadBaseResume,
} from '../api/client';
import { ChipInput } from '../components/ChipInput';
import { CheckReportView } from '../components/CheckReportView';
import { Dialog } from '../components/Dialog';
import { FormattingReviewPanel } from '../components/FormattingReviewPanel';
import { SectionCard } from '../components/FormBits';
import { useBaseResumes } from '../context/BaseResumesContext';
import { POSITION_LABELS, POSITION_TYPES, type BaseResumeStatus, type CheckReport, type PositionType, type SkillsLists } from '../types';
import { formatDate } from '../utils/format';

/**
 * Base resumes (one per position type) and skills lists (docs/base-resume-uploads-plan.md).
 * The AI tailors a copy of the base resume for each job, so a position type needs one before the
 * app can create resumes for jobs of that type.
 */
export function BaseResumesPage() {
  const { resumes, loading, error } = useBaseResumes();
  return (
    <div className="page page-narrow">
      <header className="page-header">
        <h1>Base resumes</h1>
        <p className="page-subtitle">
          Upload your own resume for each kind of job you apply for. The AI tailors a copy of it for each job, so it
          can only create resumes for position types you’ve uploaded one for. Only English resumes are supported for now.
        </p>
      </header>
      <div className="banner banner-info" style={{ marginBottom: 16 }}>
        <AlertCircle size={18} />
        <span>
          PDF uploads are rebuilt as a plain Word layout, so your PDF’s fonts and layout are not kept. Upload a Word
          document (.docx) to keep your own layout. From Google Docs, use File → Download → Microsoft Word (.docx).
        </span>
      </div>
      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      {loading && !resumes.length ? (
        <div className="center"><Loader2 className="spin" /> <span className="muted">Loading your base resumes…</span></div>
      ) : (
        <div className="resume-types">
          {POSITION_TYPES.map((t) => <BaseResumeCard key={t} type={t} status={resumes.find((r) => r.position_type === t)} />)}
        </div>
      )}
      <SkillsSection />
    </div>
  );
}

function statusPill(s: BaseResumeStatus | undefined) {
  if (!s?.uploaded) return <span className="status-pill status-muted">Not uploaded</span>;
  if (s.name_mismatch) return <span className="status-pill status-bad">Name doesn’t match profile</span>;
  if (s.formatting_status === 'HAS_ISSUES') return <span className="status-pill status-warn">Formatting issues</span>;
  if (s.formatting_status === 'KEPT_AS_IS') return <span className="status-pill status-ok">Ready (kept as is)</span>;
  return <span className="status-pill status-ok"><CheckCircle2 size={12} /> Ready</span>;
}

function BaseResumeCard({ type, status }: { type: PositionType; status?: BaseResumeStatus }) {
  const { refresh } = useBaseResumes();
  const label = POSITION_LABELS[type];
  const fileInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [report, setReport] = useState<CheckReport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.details?.report) setReport(e.details.report as CheckReport);
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  const upload = (file: File | undefined) => {
    if (!file || busy) return; // one upload at a time per card
    setReport(null);
    setMessage(null);
    setError(null);
    if (!/\.(pdf|docx)$/i.test(file.name)) {
      setError('Choose a PDF or a Word document (.docx).');
      return;
    }
    if (file.size > BASE_RESUME_MAX_BYTES) {
      setError('The file is larger than 10 MB.');
      return;
    }
    void run('upload', async () => {
      const res = await uploadBaseResume(type, file);
      if (res.unchanged) {
        setMessage(res.message ?? 'This is the same file as your current base resume.');
        return;
      }
      if (res.report) setReport(res.report);
      setMessage(`Accepted${status?.uploaded ? ': it replaced your previous one (you can restore that for 7 days)' : ''}.`);
      if (res.formatting?.has_issues) setReviewing(true);
    });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    upload(e.dataTransfer.files[0]);
  };

  return (
    <section className="card section-card" aria-labelledby={`resume-${type}`}>
      <div className="resume-type-head">
        <h2 id={`resume-${type}`} className="section-title">{label}</h2>
        {statusPill(status)}
      </div>

      {status?.uploaded && (
        <>
          <div className="resume-file">
            <strong>{status.file_name}</strong>
            <span>· {status.original_type?.toUpperCase()} · uploaded {status.uploaded_at ? formatDate(status.uploaded_at) : ''}</span>
          </div>
          {status.name_mismatch && (
            <div className="banner banner-error" role="alert">
              <AlertCircle size={18} />
              <span>This resume shows a different name from your profile. Upload a corrected resume, or change your profile name back. Until then you can’t create resumes from it.</span>
            </div>
          )}
          {status.formatting_status === 'HAS_ISSUES' && !reviewing && (
            <div className="banner banner-warning">
              <AlertCircle size={18} />
              <span>This resume has formatting issues. They’ll appear in every resume made from it.</span>
              <div className="banner-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setReviewing(true)}>Review formatting</button>
              </div>
            </div>
          )}
          <div className="resume-actions">
            <button type="button" className="btn btn-secondary" onClick={() => void run('download', () => downloadBaseResume(type))} disabled={!!busy}>
              <Download size={16} /> Download
            </button>
            {status.original_type === 'pdf' && (
              <button type="button" className="btn btn-secondary" onClick={() => void run('download', () => downloadBaseResume(type, true))} disabled={!!busy}>
                <Download size={16} /> Original PDF
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => setReviewing((r) => !r)} disabled={!!busy}>Review formatting</button>
            <button type="button" className="btn btn-secondary btn-danger-text" onClick={() => setConfirmDelete(true)} disabled={!!busy}>
              <Trash2 size={16} /> Delete
            </button>
          </div>
        </>
      )}

      {reviewing && status?.uploaded && (
        <FormattingReviewPanel
          key={status.sha256 /* a new upload, restore or fix loads a fresh review */}
          type={type}
          onClose={() => setReviewing(false)}
          onDone={(m) => { setReviewing(false); setMessage(m); void refresh(); }}
        />
      )}

      <div
        className={`dropzone${over ? ' is-over' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`${status?.uploaded ? 'Replace' : 'Upload'} your ${label} base resume`}
        aria-disabled={!!busy}
        onClick={() => { if (!busy) fileInput.current?.click(); }}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !busy) { e.preventDefault(); fileInput.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {busy === 'upload' ? <Loader2 className="spin" /> : <FileUp size={20} />}
        <span>{busy === 'upload' ? 'Checking your resume…' : `${status?.uploaded ? 'Replace' : 'Upload'}: drop a .docx or .pdf here, or click to choose (max 10 MB)`}</span>
        <input ref={fileInput} type="file" accept={BASE_RESUME_ACCEPT} hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {message && <p className="saved-note" role="status">{message}</p>}
      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      {report && <CheckReportView report={report} />}

      {status && status.previous.length > 0 && (
        <div>
          <p className="field-label">Previous versions (restorable for 7 days)</p>
          <ul className="previous-list">
            {status.previous.map((p) => (
              <li key={p.id}>
                <span><strong>{p.file_name ?? 'resume'}</strong> · uploaded {p.uploaded_at ? formatDate(p.uploaded_at) : '?'} · {p.reason === 'deleted' ? 'deleted' : 'replaced'}</span>
                <span className="muted">until {p.restorable_until ? formatDate(p.restorable_until) : '?'}</span>
                <button type="button" className="btn btn-secondary" disabled={!!busy}
                  onClick={() => void run('restore', async () => {
                    await restoreBaseResume(type, p.id);
                    setMessage(`Restored ${p.file_name ?? 'that version'}.`);
                  })}>
                  <RotateCcw size={14} /> Restore
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog
        open={confirmDelete}
        title={`Delete your ${label} base resume?`}
        onClose={() => setConfirmDelete(false)}
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => {
              setConfirmDelete(false);
              void run('delete', async () => {
                await deleteBaseResume(type);
                setMessage('Deleted. You can restore it for 7 days.');
              });
            }}>Delete</button>
          </>
        )}
      >
        <p>You can restore it for 7 days. Until you upload or restore one, you can’t create AI resumes for {label} jobs.</p>
      </Dialog>
    </section>
  );
}

function SkillsSection() {
  const [lists, setLists] = useState<SkillsLists | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSkills().then(setLists, (e) => setError(e instanceof Error ? e.message : 'Could not load your skills lists'));
  }, []);

  const setList = (type: PositionType | null, items: string[]) =>
    setLists((cur) => (cur
      ? type ? { ...cur, by_position_type: { ...cur.by_position_type, [type]: items } } : { ...cur, all_positions: items }
      : cur));

  return (
    <SectionCard
      title="Skills and tools"
      description="Skills and tools you can use at work that may not be on your resume. The AI can add them when a posting asks for them, and they count towards your match rating. Only list what you can actually use at work."
    >
      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      {!lists ? (
        !error && <div className="center"><Loader2 className="spin" /></div>
      ) : (
        <>
          <ChipInput
            label="All position types"
            items={lists.all_positions}
            placeholder="Type a skill and press Enter, or paste a list"
            hint="Enter or a comma adds a skill. Pasting a list adds each item. Write other names in brackets: React (React.js)."
            onAdd={async (items) => setList(null, await addSkills(null, items))}
            onRemove={async (item) => setList(null, await removeSkill(null, item))}
          />
          {POSITION_TYPES.map((t) => (
            <ChipInput
              key={t}
              label={`Extra for ${POSITION_LABELS[t]}`}
              items={lists.by_position_type[t] ?? []}
              placeholder="Optional: skills that only fit this kind of job"
              onAdd={async (items) => setList(t, await addSkills(t, items))}
              onRemove={async (item) => setList(t, await removeSkill(t, item))}
            />
          ))}
        </>
      )}
    </SectionCard>
  );
}
