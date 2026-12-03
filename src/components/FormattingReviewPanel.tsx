import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { ApiError, applyFormatting, getFormattingReview } from '../api/client';
import type { FormattingChoices, FormattingIssue, FormattingReview, PositionType } from '../types';

/**
 * The formatting review (docs/base-resume-uploads-plan.md §7): one row per issue with what was found
 * and a suggested value the user can change before applying. Every setting is a fixed control
 * (font menu, 0.5pt steppers, small menus, checkboxes), never free text. The rules between sizes
 * (name > headings ≥ text + 0.5pt) are checked here for convenience and again on the server.
 */
type Values = {
  font: string;
  nameSize: number;
  headingSize: number;
  textSize: number;
  bulletStyle: 'round' | 'dash' | 'square';
  dateStyle: 'short' | 'long';
  experienceOrder: boolean;
  renameCareerHistory: boolean;
  splitBullets: number[];
};

const FIELD_OF: Record<FormattingIssue['id'], keyof Values> = {
  font: 'font', name_size: 'nameSize', heading_size: 'headingSize', text_size: 'textSize', bullet_style: 'bulletStyle',
  date_style: 'dateStyle', experience_order: 'experienceOrder', rename_career_history: 'renameCareerHistory',
  split_bullets: 'splitBullets',
};
const SERVER_FIELD: Record<string, keyof Values> = {
  font: 'font', name_size: 'nameSize', heading_size: 'headingSize', text_size: 'textSize', bullet_style: 'bulletStyle', date_style: 'dateStyle',
};
const GLYPH = { round: '•', dash: '–', square: '▪' } as const;

function suggested(review: FormattingReview): Values {
  const pick = <T,>(id: FormattingIssue['id'], fallback: T): T =>
    (review.issues.find((i) => i.id === id)?.suggested as T | undefined) ?? fallback;
  // Rows without an issue start at the document's real sizes, so the size rules compare real values.
  const cur = review.current_sizes;
  return {
    font: pick('font', review.current_font ?? review.font_choices[0] ?? 'Calibri'),
    nameSize: pick('name_size', cur?.name_size ?? 18),
    headingSize: pick('heading_size', cur?.heading_size ?? 12),
    textSize: pick('text_size', cur?.text_size ?? 10.5),
    bulletStyle: pick('bullet_style', 'round'),
    dateStyle: pick('date_style', 'short'),
    experienceOrder: pick('experience_order', true),
    renameCareerHistory: pick('rename_career_history', true),
    splitBullets: pick('split_bullets', [] as number[]),
  };
}

function found(issue: FormattingIssue): string {
  const f = issue.found;
  if (issue.id.endsWith('_size') && Array.isArray(f)) {
    const sizes = (f as number[]).map((n) => `${n}pt`).join(', ');
    return f.length > 1 ? `${f.length} sizes found: ${sizes}` : sizes;
  }
  if (issue.id === 'font' && Array.isArray(f)) return (f as string[]).join(', ');
  if (issue.id === 'split_bullets' && Array.isArray(f)) return `${f.length} bullet${f.length === 1 ? '' : 's'} hold several lines`;
  if (issue.message) return issue.message;
  if (Array.isArray(f)) return (f as unknown[]).map(String).join(', ');
  return String(f ?? '');
}

function Stepper({
  value, onChange, min, max, label, invalid, disabled,
}: { value: number; onChange: (v: number) => void; min: number; max: number; label: string; invalid: boolean; disabled?: boolean }) {
  const [text, setText] = useState(String(value));
  // When the value changes from outside (the − / + buttons, Undo), show it: adjusted while rendering,
  // not in an effect, so there's no extra render with the old text.
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setText(String(value));
  }
  const commit = (raw: string) => {
    // An empty box or something that isn't a number goes back to the last value; "10,5" means 10.5.
    const n = Number(raw.trim().replace(',', '.'));
    if (!raw.trim() || !Number.isFinite(n)) return setText(String(value));
    // Rounded to the nearest 0.5 and kept in range: Word stores sizes in half points.
    const v = Math.min(max, Math.max(min, Math.round(n * 2) / 2));
    onChange(v);
    setText(String(v));
  };
  return (
    <span className={`stepper${invalid ? ' is-invalid' : ''}`}>
      <button type="button" aria-label={`Decrease ${label}`} disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - 0.5))}>−</button>
      <input aria-label={`${label} in points`} inputMode="decimal" value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit((e.target as HTMLInputElement).value); } }} />
      <button type="button" aria-label={`Increase ${label}`} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 0.5))}>+</button>
    </span>
  );
}

export function FormattingReviewPanel({
  type, onDone, onClose,
}: { type: PositionType; onDone: (message: string) => void; onClose: () => void }) {
  const [review, setReview] = useState<FormattingReview | null>(null);
  const [sha, setSha] = useState('');
  const [values, setValues] = useState<Values | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: keyof Values; message: string } | null>(null);

  const show = useCallback((r: Awaited<ReturnType<typeof getFormattingReview>>, message: string | null) => {
    setError(message);
    setReview(r.formatting);
    setSha(r.sha256);
    setValues(suggested(r.formatting));
    setSkip(new Set());
  }, []);
  const failed = (e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the formatting review');

  /** Reloads the review. `message` is shown after the reload, e.g. why it was reloaded. */
  const load = async (message: string | null = null) => {
    try {
      show(await getFormattingReview(type), message);
    } catch (e) {
      failed(e);
    }
  };
  // The first load, and again when the position type changes (a late answer for another type is ignored).
  useEffect(() => {
    let cancelled = false;
    getFormattingReview(type).then(
      (r) => { if (!cancelled) show(r, null); },
      (e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the formatting review'); },
    );
    return () => { cancelled = true; };
  }, [type, show]);

  const active = (id: FormattingIssue['id']) => !!review?.issues.some((i) => i.id === id) && !skip.has(id);

  // The rules between sizes, for the rows being changed (the server checks them again).
  const ruleError = useMemo((): { field: keyof Values; message: string } | null => {
    if (!values || !review) return null;
    const gap = review.limits.min_heading_gap;
    // Rows not being changed keep the document's real size.
    const cur = review.current_sizes;
    const size = (id: 'name_size' | 'heading_size' | 'text_size', k: 'nameSize' | 'headingSize' | 'textSize') =>
      active(id) ? values[k] : (cur?.[id] ?? values[k]);
    const name = size('name_size', 'nameSize'), heading = size('heading_size', 'headingSize'), text = size('text_size', 'textSize');
    if ((active('heading_size') || active('text_size')) && heading < text + gap) {
      return { field: active('heading_size') ? 'headingSize' : 'textSize', message: `Section headings must be at least ${gap}pt larger than the section text.` };
    }
    if ((active('name_size') || active('heading_size')) && name <= heading) {
      return { field: active('name_size') ? 'nameSize' : 'headingSize', message: 'Your name must be larger than the section headings.' };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, review, skip]);

  const set = <K extends keyof Values>(k: K, v: Values[K]) => {
    setFieldError(null);
    setValues((cur) => (cur ? { ...cur, [k]: v } : cur));
  };

  const submit = async (extra: { keepAsIs?: boolean; undo?: boolean } = {}) => {
    if (!values || !review) return;
    const choices: FormattingChoices = {};
    if (!extra.keepAsIs && !extra.undo) {
      for (const issue of review.issues) {
        if (skip.has(issue.id)) continue;
        const k = FIELD_OF[issue.id];
        (choices as Record<string, unknown>)[k] = values[k];
      }
    }
    setBusy(true);
    setError(null);
    try {
      const res = await applyFormatting(type, sha, { ...choices, ...extra });
      onDone(extra.keepAsIs ? 'Kept as is: you won’t be warned before creating resumes from it.'
        : extra.undo ? 'Undid the formatting fixes.'
        : res.applied?.length ? res.applied.join('. ') + '.' : 'Nothing was changed.');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'STALE_REVIEW') {
        await load(e.message); // reload, and say why the values changed
      } else if (e instanceof ApiError && typeof e.details?.field === 'string' && SERVER_FIELD[e.details.field]) {
        setFieldError({ field: SERVER_FIELD[e.details.field]!, message: e.message });
      } else {
        setError(e instanceof Error ? e.message : 'Could not apply the changes');
      }
    } finally {
      setBusy(false);
    }
  };

  if (error && !review) return <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>;
  if (!review || !values) return <div className="center"><Loader2 className="spin" /> <span className="muted">Checking formatting…</span></div>;

  const shownError = fieldError ?? ruleError;
  const rowError = (k: keyof Values) => (shownError?.field === k ? shownError.message : null);

  const control = (issue: FormattingIssue) => {
    const k = FIELD_OF[issue.id];
    const disabled = skip.has(issue.id);
    const lim = review.limits;
    switch (issue.id) {
      case 'font':
        return (
          <select aria-label="Font for the whole document" value={values.font} disabled={disabled} onChange={(e) => set('font', e.target.value)}>
            {review.font_choices.map((f) => <option key={f} value={f}>{f}{f === review.current_font ? ' (current)' : ''}</option>)}
          </select>
        );
      case 'name_size':
        return <Stepper label="Name size" value={values.nameSize} min={lim.name[0]} max={lim.name[1]} invalid={!!rowError(k)} disabled={disabled} onChange={(v) => set('nameSize', v)} />;
      case 'heading_size':
        return <Stepper label="Section heading size" value={values.headingSize} min={lim.heading[0]} max={lim.heading[1]} invalid={!!rowError(k)} disabled={disabled} onChange={(v) => set('headingSize', v)} />;
      case 'text_size':
        return <Stepper label="Section text size" value={values.textSize} min={lim.text[0]} max={lim.text[1]} invalid={!!rowError(k)} disabled={disabled} onChange={(v) => set('textSize', v)} />;
      case 'bullet_style':
        return (
          <select aria-label="Bullet style" value={values.bulletStyle} disabled={disabled} onChange={(e) => set('bulletStyle', e.target.value as Values['bulletStyle'])}>
            <option value="round">• Round</option><option value="dash">– Dash</option><option value="square">▪ Square</option>
          </select>
        );
      case 'date_style':
        return (
          <select aria-label="Date style" value={values.dateStyle} disabled={disabled} onChange={(e) => set('dateStyle', e.target.value as Values['dateStyle'])}>
            <option value="short">Jun 2019</option><option value="long">June 2019</option>
          </select>
        );
      case 'experience_order':
        return <span>Put entries newest first</span>;
      case 'rename_career_history':
        return <span>Rename CAREER HISTORY to WORK EXPERIENCE</span>;
      case 'split_bullets':
        return <span>Split into separate bullets</span>;
    }
  };

  return (
    <div className="stack-sm">
      {!review.has_issues ? (
        <p className="muted">No formatting issues found.</p>
      ) : (
        <div className="format-rows">
          {review.issues.map((issue) => {
            const k = FIELD_OF[issue.id];
            return (
              <div key={issue.id} className="format-row">
                <input type="checkbox" aria-label={`Change ${issue.label}`} checked={!skip.has(issue.id)}
                  onChange={(e) => setSkip((s) => { const n = new Set(s); if (e.target.checked) n.delete(issue.id); else n.add(issue.id); return n; })} />
                <strong>{issue.label}</strong>
                <span className="found">{found(issue)}{issue.severity === 'strong' && issue.message ? ` ${issue.message}` : ''}</span>
                <span className="format-control">{control(issue)}</span>
                {rowError(k) && !skip.has(issue.id) && <p className="form-error" role="alert"><AlertCircle size={14} /> {rowError(k)}</p>}
              </div>
            );
          })}
        </div>
      )}

      {review.has_issues && (active('font') || active('name_size') || active('heading_size') || active('text_size') || active('bullet_style')) && (
        <div>
          <p className="field-label">Preview (approximate)</p>
          <div className="format-preview" style={{ fontFamily: values.font }} aria-hidden>
            <p style={{ fontSize: `${values.nameSize}pt`, fontWeight: 700 }}>Your Name</p>
            <p style={{ fontSize: `${values.headingSize}pt`, fontWeight: 700 }}>WORK EXPERIENCE</p>
            <p style={{ fontSize: `${values.textSize}pt` }}>Software Developer, Acme Corp · Jun 2019 – Present</p>
            <p style={{ fontSize: `${values.textSize}pt` }}>{GLYPH[values.bulletStyle]}&nbsp;&nbsp;Built and tested REST APIs in Python</p>
          </div>
        </div>
      )}

      {review.notes.length > 0 && <ul className="plain-list muted">{review.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}

      <div className="form-actions">
        <button type="button" className="link-btn" onClick={() => void submit({ undo: true })} disabled={busy}>Undo formatting fixes</button>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Close</button>
        {review.has_issues && (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => { setValues(suggested(review)); setSkip(new Set()); setFieldError(null); }} disabled={busy}>Reset to suggested</button>
            <button type="button" className="btn btn-secondary" onClick={() => void submit({ keepAsIs: true })} disabled={busy}>Keep as is</button>
            <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={busy || !!ruleError || skip.size === review.issues.length}>
              {busy && <Loader2 size={16} className="spin" />} Apply and use
            </button>
          </>
        )}
      </div>
    </div>
  );
}
