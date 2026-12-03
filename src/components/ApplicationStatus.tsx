import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, AlertTriangle, Loader2, Pencil, X } from 'lucide-react';
import { ApiError, editStatusNotes, getStatusHistory, getStatusOptions } from '../api/client';
import { useJobs } from '../context/JobsContext';
import type { AppliedJob, AppliedStatus, StatusHistoryItem, StatusOptions } from '../types';
import {
  FINAL_STATUSES, STATUS_TONE, buildStatusChange, dateBounds, formatDay, limitChars, localDay, newIdempotencyKey,
  notesCounter, notesLength, statusDateText,
} from '../utils/applicationStatus';
import { formatDate } from '../utils/format';

// ───────────────────────── Status options (from the backend) ─────────────────────────

let optionsCache: Promise<StatusOptions> | null = null;

/** The statuses, their date rules and the notes limit, loaded once from GET /api/jobs/status-options. */
export function useStatusOptions(): { options: StatusOptions | null; error: string | null } {
  const [options, setOptions] = useState<StatusOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    optionsCache ??= getStatusOptions();
    optionsCache.then(
      (o) => !cancelled && setOptions(o),
      (e) => {
        optionsCache = null; // try again next time
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the statuses');
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return { options, error };
}

export function statusLabel(options: StatusOptions | null, status: string): string {
  const label = options?.statuses.find((s) => s.value === status)?.label;
  if (label) return label;
  const words = status.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ───────────────────────────── Badge ─────────────────────────────

export function StatusBadge({ job, options }: { job: AppliedJob['job']; options: StatusOptions | null }) {
  const status = (job.applicationStatus ?? 'APPLIED') as AppliedStatus;
  const when = statusDateText(job);
  return (
    <span className={`status-badge status-${STATUS_TONE[status] ?? 'neutral'}`}>
      {statusLabel(options, status)}
      {when && <span className="status-badge-date"> · {when}</span>}
    </span>
  );
}

// ───────────────────────────── Modal ─────────────────────────────

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function Modal({ title, onClose, children, closeDisabled }: { title: string; onClose: () => void; children: ReactNode; closeDisabled?: boolean }) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  // Read through refs, so a re-render of the page (a new onClose) never moves the focus.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closeDisabledRef = useRef(closeDisabled);
  closeDisabledRef.current = closeDisabled;
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = ref.current!;
    // Start in the form, not on the Close button.
    (root.querySelector<HTMLElement>(`.modal-body :is(${FOCUSABLE})`) ?? root.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !closeDisabledRef.current) closeRef.current();
      if (e.key !== 'Tab') return;
      // Keep Tab inside the dialog.
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // Back to the button that opened the dialog.
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !closeDisabled && onClose()}>
      <div className="modal card" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <header className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn btn-secondary btn-icon" aria-label="Close" onClick={onClose} disabled={closeDisabled}>
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

// ───────────────────────────── Notes box ─────────────────────────────

/**
 * Notes with a live "n / max" counter. Typing stops at the limit and a longer paste is cut to it,
 * so the page never holds (or sends) notes over the limit.
 */
function NotesField({ value, onChange, max, error, disabled }: {
  value: string; onChange: (v: string) => void; max: number; error?: string; disabled?: boolean;
}) {
  const id = useId();
  const [cut, setCut] = useState(false);
  const counter = notesCounter(value, max);
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>Notes (optional)</label>
      <textarea
        id={id}
        rows={4}
        value={value}
        disabled={disabled}
        placeholder="e.g. Recruiter call, second round with the team lead"
        aria-describedby={`${id}-count`}
        onBeforeInput={(e) => {
          // At the limit, refuse more typing (deleting and replacing a selection still work).
          const el = e.currentTarget;
          const typed = (e.nativeEvent as InputEvent).data ?? '';
          const selected = el.selectionEnd - el.selectionStart;
          if (typed && selected === 0 && notesLength(el.value) >= max) e.preventDefault();
        }}
        onChange={(e) => {
          const next = e.target.value.replace(/\r\n?/g, '\n');
          const limited = limitChars(next, max);
          setCut(limited !== next);
          onChange(limited);
        }}
      />
      <div className="notes-meta">
        <span className="field-hint" role="status">
          {cut ? `Notes are limited to ${max} characters; the rest was cut.` : counter.level === 'full' ? `Limit of ${max} characters reached.` : ''}
        </span>
        <span id={`${id}-count`} className={`notes-counter notes-${counter.level}`}>{counter.text}</span>
      </div>
      {error && <p className="form-error" role="alert"><AlertCircle size={14} /> {error}</p>}
    </div>
  );
}

// ───────────────────────────── Change dialog ─────────────────────────────

/**
 * Dialog to change a job's status: the status, its date box (only when that status takes one,
 * limited to the allowed days) and notes. Checks everything the backend checks before sending.
 */
export function StatusDialog({
  entry, initialStatus, options, onClose, onPendingChange, onReload,
}: {
  entry: AppliedJob;
  initialStatus: AppliedStatus;
  options: StatusOptions;
  onClose: () => void;
  /** Tells the table a change for this job is being saved (or finished). */
  onPendingChange: (pending: boolean) => void;
  /** Reloads the table's page (to show a change made elsewhere). */
  onReload: () => void;
}) {
  const { changeStatus } = useJobs();
  const { job } = entry;
  const current = (job.applicationStatus ?? 'APPLIED') as AppliedStatus;
  const [status, setStatus] = useState<AppliedStatus>(initialStatus);
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<{ message: string; requestId?: string; pending?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  // One key per change: a retry of the same change after a failure reuses it, any edit makes a new one.
  const key = useRef(newIdempotencyKey());
  useEffect(() => {
    key.current = newIdempotencyKey();
  }, [status, date, notes]);

  const option = options.statuses.find((o) => o.value === status)!;
  const today = localDay(new Date());
  const appliedOn = localDay(entry.appliedAt);
  const ctx = { today, appliedOn, notesMaxLength: options.notesMaxLength };
  const bounds = option.dateRule ? dateBounds(option.dateRule, ctx) : {};
  const leavingFinal = FINAL_STATUSES.includes(current) && status !== current;
  const sameStatusNoChange = status === current && !date && !notes.trim();

  const save = async () => {
    const built = buildStatusChange({ status, date, notes }, option, ctx);
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }
    setErrors({});
    setFailure(null);
    setSaving(true);
    onPendingChange(true);
    try {
      await changeStatus(job.id, built.body, key.current);
      onPendingChange(false);
      onClose();
    } catch (e) {
      onPendingChange(false);
      if (e instanceof ApiError && e.fields) {
        const { [option.dateField ?? '']: dateError, notes: notesError, ...rest } = e.fields;
        setErrors({ ...(dateError ? { date: dateError } : {}), ...(notesError ? { notes: notesError } : {}) });
        if (Object.keys(rest).length) setFailure({ message: Object.values(rest)[0]!, requestId: e.requestId });
      } else if (e instanceof ApiError && e.reason === 'status_change_pending') {
        setFailure({ message: 'A status change for this job is still being saved. Wait for it to finish, then try again.', pending: true });
        // Show the other change once it's done.
        window.setTimeout(onReload, 1500);
      } else if (e instanceof ApiError) {
        setFailure({ message: e.message, requestId: e.requestId });
      } else {
        setFailure({ message: 'Could not reach the server. Your status wasn’t changed; try again.' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Change status · ${job.positionName}`} onClose={onClose} closeDisabled={saving}>
      <p className="muted modal-sub">{job.companyName} · applied {formatDate(entry.appliedAt)}</p>
      <form
        className="modal-body"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span className="field-label">Status</span>
          <select
            value={status}
            disabled={saving}
            onChange={(e) => {
              setStatus(e.target.value as AppliedStatus);
              setDate('');
              setErrors({});
            }}
          >
            {options.statuses.map((o) => (
              <option key={o.value} value={o.value}>{o.label}{o.value === current ? ' (current)' : ''}</option>
            ))}
          </select>
        </label>

        {option.dateField && (
          <label className="field">
            <span className="field-label">{option.dateLabel}</span>
            <input type="date" value={date} min={bounds.min} max={bounds.max} required={option.dateRequired} disabled={saving}
              onChange={(e) => setDate(e.target.value)} aria-invalid={!!errors.date} />
            {option.dateHint && <span className="field-hint">{option.dateHint}</span>}
            {errors.date && <span className="form-error" role="alert"><AlertCircle size={14} /> {errors.date}</span>}
          </label>
        )}

        <NotesField value={notes} onChange={setNotes} max={options.notesMaxLength} error={errors.notes} disabled={saving} />

        {leavingFinal && (
          <p className="banner banner-warning" role="status">
            <AlertTriangle size={16} />
            <span>This job is marked <strong>{statusLabel(options, current)}</strong>. Change it to {option.label} anyway?</span>
          </p>
        )}
        {saving && (
          <p className="banner banner-info" role="status"><Loader2 size={16} className="spin" /> Status change pending…</p>
        )}
        {failure && (
          <p className={`banner ${failure.pending ? 'banner-warning' : 'banner-error'}`} role="alert">
            <AlertCircle size={16} />
            <span>
              {failure.message}
              {failure.requestId && <span className="muted"> (Reference: {failure.requestId})</span>}
            </span>
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving || sameStatusNoChange}>
            {saving && <Loader2 size={16} className="spin" />} {leavingFinal ? 'Change anyway' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ───────────────────────────── History dialog ─────────────────────────────

const EVENT_DATE_LABEL: Record<string, string> = {
  INTERVIEWING: 'Interview around',
  OFFER: 'Offer on',
  REJECTED: 'Rejected on',
  ATTAINED: 'Starts',
};
const SOURCE_LABEL: Record<StatusHistoryItem['source'], string> = { USER: 'You', AUTOFILL: 'Auto-fill', SYSTEM: 'Automatic' };

/** The job's status changes, oldest first, with dates and notes; notes can be edited. */
export function StatusHistoryDialog({ entry, options, onClose }: { entry: AppliedJob; options: StatusOptions; onClose: () => void }) {
  const [items, setItems] = useState<StatusHistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; notes: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getStatusHistory(entry.job.id).then(
      (h) => !cancelled && setItems(h),
      (e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not load the history'),
    );
    return () => {
      cancelled = true;
    };
  }, [entry.job.id]);

  const saveNotes = async () => {
    if (!editing || notesLength(editing.notes) > options.notesMaxLength) return;
    setSaving(true);
    setError(null);
    try {
      setItems(await editStatusNotes(entry.job.id, editing.id, editing.notes));
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the notes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Status history · ${entry.job.positionName}`} onClose={onClose} closeDisabled={saving}>
      <p className="muted modal-sub">{entry.job.companyName}</p>
      <div className="modal-body">
        {error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>}
        {!items && !error && <div className="center"><Loader2 className="spin" /></div>}
        {items?.length === 0 && <p className="muted">No status changes recorded yet.</p>}
        <ol className="history">
          {items?.map((h) => (
            <li key={h.id} className="history-item">
              <div className="history-head">
                <strong>{h.fromStatus ? `${statusLabel(options, h.fromStatus)} → ` : ''}{statusLabel(options, h.toStatus)}</strong>
                <span className="muted">{formatDate(h.createdAt)} · {SOURCE_LABEL[h.source]}</span>
              </div>
              {h.eventDate && <div className="muted">{EVENT_DATE_LABEL[h.toStatus] ?? 'Date'}: {formatDay(h.eventDate)}</div>}
              {editing?.id === h.id ? (
                <div className="history-edit">
                  <NotesField value={editing.notes} onChange={(notes) => setEditing({ id: h.id, notes })} max={options.notesMaxLength} disabled={saving} />
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
                    <button type="button" className="btn btn-primary" onClick={() => void saveNotes()} disabled={saving}>
                      {saving && <Loader2 size={16} className="spin" />} Save notes
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {h.notes && <p className="history-notes">{h.notes}</p>}
                  {h.originalNotes !== null && (
                    <details className="muted">
                      <summary>Edited{h.notesEditedAt ? ` ${formatDate(h.notesEditedAt)}` : ''}: show original</summary>
                      <p className="history-notes">{h.originalNotes || '(no notes)'}</p>
                    </details>
                  )}
                  {h.source === 'USER' && (
                    <button type="button" className="link-btn" onClick={() => setEditing({ id: h.id, notes: h.notes })}>
                      <Pencil size={12} /> {h.notes ? 'Edit notes' : 'Add notes'}
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ol>
      </div>
    </Modal>
  );
}

