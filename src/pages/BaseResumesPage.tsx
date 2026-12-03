import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { useBlocker, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download, FileUp, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import {
  ApiError, BASE_RESUME_ACCEPT, BASE_RESUME_MAX_BYTES, addSkills, deleteBaseResume, downloadBaseResume, getSkills,
  getPlacement, removeSkill, restoreBaseResume, uploadBaseResume,
} from '../api/client';
import { ChipInput } from '../components/ChipInput';
import { CheckReportView } from '../components/CheckReportView';
import { Dialog } from '../components/Dialog';
import { FormattingReviewPanel } from '../components/FormattingReviewPanel';
import { PlacementRulesEditor } from '../components/PlacementRulesEditor';
import { SectionCard } from '../components/FormBits';
import { useAuth } from '../context/AuthContext';
import { useBaseResumes } from '../context/BaseResumesContext';
import {
  POSITION_LABELS, POSITION_TYPES, type BaseResumeStatus, type CheckReport, type PlacementOverview, type PlacementRule, type PositionType,
  type SkillsLists,
} from '../types';
import { formatDate } from '../utils/format';
import { expiresAt, loadDrafts, storeDrafts, type DraftScope, type Drafts } from '../utils/placementDrafts';

/**
 * Base resumes (one per position type) and skills lists (docs/base-resume-uploads-plan.md).
 * The AI tailors a copy of the base resume for each job, so a position type needs one before the
 * app can create resumes for jobs of that type.
 */
const typeSlug = (t: PositionType) => t.replace(/_/g, '-');
const typeFromSlug = (s: string | null): PositionType =>
  POSITION_TYPES.find((t) => typeSlug(t) === s) ?? 'software_developer';

const PLACEMENT_HELP = 'Rules only change the bullets under your work experience, projects and volunteer or unpaid '
  + 'experience. “Only add” limits where the AI may add a skill; it never forces it in. Skills already in a bullet stay.';

/**
 * Base resumes and everything that customises them (docs/base-resume-uploads-plan.md §17b):
 *
 *   ┌ container 1 ─ [Software developer | Data analyst | …]  one position type at a time ┐
 *   │  base resume (upload, status, actions) → skills for this type → this resume's placement rules │
 *   └──────────────────────────────────────────────────────────────────────────────────┘
 *   ┌ container 2 ─ skills for every position type → general placement rules ┐
 *
 * The selected type is in the URL (?type=data-analyst). Unsaved placement rules are drafts kept
 * per list in sessionStorage for 30 minutes after the last edit; switching types keeps them, and
 * leaving the page asks first and then discards them.
 */
export function BaseResumesPage() {
  const { resumes, loading, error } = useBaseResumes();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const type = typeFromSlug(params.get('type'));
  const tabRefs = useRef<Partial<Record<PositionType, HTMLButtonElement | null>>>({});

  const [lists, setLists] = useState<SkillsLists | null>(null);
  const [listsError, setListsError] = useState<string | null>(null);
  const [overview, setOverview] = useState<PlacementOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Drafts>(() => (user ? loadDrafts(user.id).drafts : {}));
  const [notice, setNotice] = useState<string | null>(null);
  const [savedNotes, setSavedNotes] = useState<Partial<Record<DraftScope, string[]>>>({});

  useEffect(() => {
    getSkills().then(setLists, (e) => setListsError(e instanceof Error ? e.message : 'Could not load your skills lists'));
  }, []);

  // Places come from the resumes, so reload whenever one is uploaded, replaced, restored or deleted.
  const resumesKey = resumes.map((r) => `${r.position_type}:${r.uploaded}:${r.uploaded_at ?? ''}:${r.sha256 ?? ''}`).join(',');
  const loadOverview = useCallback(() => {
    getPlacement().then(
      (o) => { setOverview(o); setOverviewError(null); },
      (e) => setOverviewError(e instanceof Error ? e.message : 'Could not load your placement rules'),
    );
  }, []);
  useEffect(() => { loadOverview(); }, [loadOverview, resumesKey]);

  // Drafts: stored on every change; expired ones are removed with a notice.
  useEffect(() => { if (user) storeDrafts(user.id, drafts); }, [drafts, user]);
  useEffect(() => {
    if (!user) return;
    const tick = () => {
      const { drafts: live, expired } = loadDrafts(user.id);
      if (!expired.length) return;
      setDrafts(live);
      setNotice(`Unsaved placement rules for ${expired.map(scopeLabel).join(' and ')} were discarded after 30 minutes.`);
    };
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [user]);

  const hasDrafts = Object.keys(drafts).length > 0;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => hasDrafts && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!hasDrafts) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasDrafts]);

  const setDraft = (scope: DraftScope, rules: PlacementRule[] | null) => {
    setDrafts((cur) => {
      const next = { ...cur };
      if (rules) next[scope] = { rules, editedAt: Date.now() };
      else delete next[scope];
      return next;
    });
  };

  const setList = (t: PositionType | null, items: string[]) =>
    setLists((cur) => (cur
      ? t ? { ...cur, by_position_type: { ...cur.by_position_type, [t]: items } } : { ...cur, all_positions: items }
      : cur));

  const select = (t: PositionType) => {
    setParams((p) => { const n = new URLSearchParams(p); n.set('type', typeSlug(t)); return n; }, { replace: true });
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? POSITION_TYPES.length - 1 : (i + step + POSITION_TYPES.length) % POSITION_TYPES.length;
    select(POSITION_TYPES[n]);
    tabRefs.current[POSITION_TYPES[n]]?.focus();
  };

  const status = resumes.find((r) => r.position_type === type);
  const editorProps = overview
    ? { categories: overview.categories, maxRules: overview.limits.rules, maxSkills: overview.limits.skills_per_rule, maxTargets: overview.limits.targets_per_rule }
    : null;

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
      {notice && (
        <div className="banner banner-warning" role="status" style={{ marginBottom: 16 }}>
          <AlertCircle size={18} /><span>{notice}</span>
          <div className="banner-actions"><button type="button" className="btn btn-secondary" onClick={() => setNotice(null)}>OK</button></div>
        </div>
      )}

      <section className="card section-card position-panel" aria-label="One position type">
        <div className="type-picker" role="tablist" aria-label="Position type">
          {POSITION_TYPES.map((t, i) => {
            const s = resumes.find((r) => r.position_type === t);
            const attention = s?.uploaded && (s.name_mismatch || s.formatting_status === 'HAS_ISSUES'
              || overview?.rules.by_position_type[t]?.some((r) => r.needs_review));
            const state = !s?.uploaded ? 'Not uploaded' : attention ? 'Needs attention' : 'Uploaded';
            return (
              <button
                key={t}
                ref={(el) => { tabRefs.current[t] = el; }}
                type="button"
                role="tab"
                id={`tab-${t}`}
                aria-selected={t === type}
                aria-controls="position-panel"
                tabIndex={t === type ? 0 : -1}
                className={`type-tab${t === type ? ' is-selected' : ''}`}
                onClick={() => select(t)}
                onKeyDown={(e) => onTabKey(e, i)}
              >
                <span className={`type-marker ${!s?.uploaded ? 'is-empty' : attention ? 'is-warn' : 'is-ok'}`} aria-hidden="true" />
                {POSITION_LABELS[t]}
                <span className="visually-hidden">, {state}{drafts[t] ? ', unsaved placement rules' : ''}</span>
                {drafts[t] && <span className="unsaved-dot" title="Unsaved placement rules" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div id="position-panel" role="tabpanel" aria-labelledby={`tab-${type}`} className="position-body">
          {loading && !resumes.length ? (
            <div className="center"><Loader2 className="spin" /> <span className="muted">Loading your base resumes…</span></div>
          ) : (
            <BaseResumeCard key={type} type={type} status={status} />
          )}

          <div className="position-block">
            <h3 className="subsection-title">Skills and tools for {POSITION_LABELS[type]}</h3>
            {listsError && <p className="form-error" role="alert"><AlertCircle size={16} /> {listsError}</p>}
            {lists && (
              <ChipInput
                key={type}
                label={`Extra for ${POSITION_LABELS[type]}`}
                items={lists.by_position_type[type] ?? []}
                placeholder="Optional: skills that only fit this kind of job"
                hint="These are added to your skills for every position type when the AI tailors a resume of this type."
                onAdd={async (items) => setList(type, await addSkills(type, items))}
                onRemove={async (item) => setList(type, await removeSkill(type, item))}
              />
            )}
          </div>

          <div className="position-block">
            {overviewError && <p className="form-error" role="alert"><AlertCircle size={16} /> {overviewError}</p>}
            {overview && editorProps && (
              <PlacementRulesEditor
                key={type}
                scope={type}
                title={`Skill placement for your ${POSITION_LABELS[type]} resume`}
                description={`${PLACEMENT_HELP} These rules apply to this resume only and win over general rules for the same skill and place.`}
                rules={overview.rules.by_position_type[type] ?? []}
                draft={drafts[type]?.rules ?? null}
                draftExpires={drafts[type] ? expiresAt(drafts[type]!) : null}
                options={status?.uploaded ? overview.options.by_position_type[type] ?? null : null}
                disabledMessage="Upload a base resume first. Placement rules pick entries from it."
                {...editorProps}
                onChange={(rules) => setDraft(type, rules)}
                onDiscard={() => setDraft(type, null)}
                onSaved={(notes) => { setDraft(type, null); setSavedNotes((n) => ({ ...n, [type]: notes })); loadOverview(); }}
              />
            )}
            <SavedNotes notes={savedNotes[type]} />
          </div>
        </div>
      </section>

      <SectionCard
        title="All position types"
        description="Skills and tools you can use at work that may not be on your resume. The AI can add them when a posting asks for them, and they count towards your match rating. Only list what you can actually use at work."
      >
        {lists && (
          <ChipInput
            label="Skills and tools for every position type"
            items={lists.all_positions}
            placeholder="Type a skill and press Enter, or paste a list"
            hint="Enter or a comma adds a skill. Pasting a list adds each item. Write other names in brackets: React (React.js)."
            onAdd={async (items) => setList(null, await addSkills(null, items))}
            onRemove={async (item) => setList(null, await removeSkill(null, item))}
          />
        )}
        {!lists && !listsError && <div className="center"><Loader2 className="spin" /></div>}
        <div className="position-block">
          {overview && editorProps && (
            <PlacementRulesEditor
              scope={null}
              title="General skill placement"
              description={`${PLACEMENT_HELP} General rules apply to every base resume. A place that isn't in a resume doesn't affect it.`}
              rules={overview.rules.general}
              draft={drafts.general?.rules ?? null}
              draftExpires={drafts.general ? expiresAt(drafts.general) : null}
              options={overview.options.general}
              {...editorProps}
              onChange={(rules) => setDraft('general', rules)}
              onDiscard={() => setDraft('general', null)}
              onSaved={(notes) => { setDraft('general', null); setSavedNotes((n) => ({ ...n, general: notes })); loadOverview(); }}
            />
          )}
          <SavedNotes notes={savedNotes.general} />
        </div>
      </SectionCard>

      <Dialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        onClose={() => blocker.reset?.()}
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => blocker.reset?.()}>Stay</button>
            <button type="button" className="btn btn-primary" onClick={() => {
              if (user) storeDrafts(user.id, {});
              setDrafts({});
              blocker.proceed?.();
            }}>Discard</button>
          </>
        )}
      >
        <p>You have unsaved placement rules for {(Object.keys(drafts) as DraftScope[]).map(scopeLabel).join(' and ')}. Leave and discard them?</p>
      </Dialog>
    </div>
  );
}

function scopeLabel(s: DraftScope): string {
  return s === 'general' ? 'all position types' : POSITION_LABELS[s];
}

function SavedNotes({ notes }: { notes?: string[] }) {
  if (!notes) return null;
  return (
    <div role="status">
      <p className="saved-note">Placement rules saved.</p>
      {notes.map((n, i) => <p key={i} className="muted">{n}</p>)}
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
    <section className="position-block" aria-labelledby={`resume-${type}`}>
      <div className="resume-type-head">
        <h2 id={`resume-${type}`} className="section-title">{label} base resume</h2>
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
