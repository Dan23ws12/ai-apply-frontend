import { useId, useMemo, useState } from 'react';
import { AlertCircle, Loader2, Plus, Trash2 } from 'lucide-react';
import { ApiError, savePlacement } from '../api/client';
import type {
  PlacementException, PlacementOptions, PlacementProblem, PlacementRule, PlacementTarget, PositionType, SkillCategory,
} from '../types';
import { ChipInput } from './ChipInput';
import { Dialog } from './Dialog';

const TARGET_GROUPS: { type: PlacementTarget['type']; label: string; key: keyof PlacementOptions }[] = [
  { type: 'section', label: 'Whole sections', key: 'sections' },
  { type: 'name', label: 'Every entry that shares a name', key: 'names' },
  { type: 'entry', label: 'One position, project or volunteer role', key: 'entries' },
];

/** A rule's id (8 hex characters, the format the server keeps), so a new rule keeps its place while edited. */
function newRuleId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
}

const ruleKey = (r: PlacementRule) => JSON.stringify([
  r.kind,
  [...r.skills.map((s) => s.toLowerCase())].sort(),
  [...r.categories].sort(),
  r.targets.map((t) => `${t.type}:${t.value}`).sort(),
]);

/** What's wrong with a rule before it can be saved (the server checks everything again). */
function localProblem(r: PlacementRule, maxSkills: number): string | null {
  if (!r.skills.length && !r.categories.length) return 'Add at least one skill or category.';
  if (!r.targets.length) return 'Pick at least one place.';
  if (r.skills.length > maxSkills) return `A rule can name at most ${maxSkills} skills.`;
  if (r.targets.some((t) => t.missing)) return 'A place in this rule is no longer in your resume. Remove it or pick another.';
  return null;
}

/**
 * One list of skill placement rules: one base resume's own rules, or the general rules
 * (docs/base-resume-uploads-plan.md §17a, §17b). Edits become a draft (kept by the page); Save sends
 * the whole list, and the server refuses conflicts and repeats or asks to confirm exceptions.
 */
export function PlacementRulesEditor({
  scope, title, description, rules, draft, draftExpires, options, disabledMessage, categories, maxRules, maxSkills,
  maxTargets, onChange, onDiscard, onSaved,
}: {
  scope: PositionType | null;
  title: string;
  description: string;
  /** The saved rules. */
  rules: PlacementRule[];
  /** Unsaved edits, when there are any. */
  draft: PlacementRule[] | null;
  draftExpires: Date | null;
  options: PlacementOptions | null;
  disabledMessage?: string;
  categories: SkillCategory[];
  maxRules: number;
  maxSkills: number;
  maxTargets: number;
  onChange: (rules: PlacementRule[]) => void;
  onDiscard: () => void;
  onSaved: (notes: string[]) => void;
}) {
  const shown = draft ?? rules;
  const prefix = scope ? 'rule ' : 'general rule ';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<PlacementProblem[]>([]);
  const [exceptions, setExceptions] = useState<PlacementException[] | null>(null);
  const headingId = useId();

  const dupes = useMemo(() => {
    const seen = new Map<string, number>();
    const out = new Set<number>();
    shown.forEach((r, i) => {
      const k = ruleKey(r);
      if (seen.has(k)) { out.add(i); out.add(seen.get(k)!); } else seen.set(k, i);
    });
    return out;
  }, [shown]);
  const flagged = useMemo(() => {
    const out = new Set<number>();
    for (const p of problems) for (const ref of p.rules ?? []) {
      const m = ref.match(/^(general rule |rule )(\d+)$/);
      if (m && m[1] === prefix) out.add(Number(m[2]) - 1);
    }
    return out;
  }, [problems, prefix]);

  const local = shown.map((r) => localProblem(r, maxSkills));
  const canSave = !!draft && !saving && local.every((p) => !p) && dupes.size === 0;

  const edit = (i: number, patch: Partial<PlacementRule>) => {
    setProblems([]);
    onChange(shown.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const save = async (confirm: boolean) => {
    setSaving(true);
    setError(null);
    setProblems([]);
    try {
      const res = await savePlacement(scope, shown, confirm);
      setExceptions(null);
      onSaved(res.notes ?? []);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONFIRM_EXCEPTIONS') {
        setExceptions((e.details?.exceptions as PlacementException[]) ?? []);
      } else if (e instanceof ApiError && Array.isArray(e.details?.problems)) {
        setProblems(e.details.problems as PlacementProblem[]);
        setError(e.message);
      } else {
        setError(e instanceof Error ? e.message : 'Could not save the rules');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!options) {
    return (
      <div className="placement" aria-labelledby={headingId}>
        <h3 id={headingId} className="subsection-title">{title}</h3>
        <p className="muted">{disabledMessage}</p>
      </div>
    );
  }

  return (
    <div className="placement" aria-labelledby={headingId}>
      <h3 id={headingId} className="subsection-title">{title}</h3>
      <p className="muted">{description}</p>

      {shown.length === 0 && <p className="muted placement-empty">No rules. The AI may add your skills to any job, project or volunteer role.</p>}

      <ol className="placement-rules">
        {shown.map((r, i) => (
          <RuleRow
            key={r.id ?? i}
            index={i}
            rule={r}
            options={options}
            categories={categories}
            maxSkills={maxSkills}
            maxTargets={maxTargets}
            problem={local[i] ?? (dupes.has(i) ? 'This rule is the same as another one.' : null)}
            flagged={flagged.has(i)}
            onChange={(patch) => edit(i, patch)}
            onRemove={() => { setProblems([]); onChange(shown.filter((_, j) => j !== i)); }}
          />
        ))}
      </ol>

      <div className="placement-actions">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={shown.length >= maxRules}
          onClick={() => onChange([...shown, { id: newRuleId(), kind: 'only', skills: [], categories: [], targets: [] }])}
        >
          <Plus size={16} /> Add rule
        </button>
        <span className="muted">{shown.length} of {maxRules} rules</span>
        <span className="spacer" />
        {draft && (
          <>
            {draftExpires && (
              <span className="muted" role="status">
                Unsaved. Kept until {draftExpires.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.
              </span>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => { setProblems([]); setError(null); onDiscard(); }} disabled={saving}>
              Discard changes
            </button>
          </>
        )}
        <button type="button" className="btn btn-primary" disabled={!canSave} onClick={() => void save(false)}>
          {saving && <Loader2 className="spin" size={16} />} Save placement
        </button>
      </div>

      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      {problems.length > 0 && (
        <ul className="placement-problems" role="alert">
          {problems.map((p, i) => <li key={i}>{p.message}</li>)}
        </ul>
      )}

      <Dialog
        open={exceptions !== null}
        title="Keep these exceptions?"
        onClose={() => setExceptions(null)}
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setExceptions(null)}>Change the rules</button>
            <button type="button" className="btn btn-primary" onClick={() => void save(true)} disabled={saving}>
              Keep exceptions and save
            </button>
          </>
        )}
      >
        <p>Some rules disagree, and in each case the more specific rule wins:</p>
        <ul className="placement-problems placement-exceptions">
          {(exceptions ?? []).map((x, i) => <li key={i}>{x.message}</li>)}
        </ul>
      </Dialog>
    </div>
  );
}

function RuleRow({
  index, rule, options, categories, maxSkills, maxTargets, problem, flagged, onChange, onRemove,
}: {
  index: number;
  rule: PlacementRule;
  options: PlacementOptions;
  categories: SkillCategory[];
  maxSkills: number;
  maxTargets: number;
  problem: string | null;
  flagged: boolean;
  onChange: (patch: Partial<PlacementRule>) => void;
  onRemove: () => void;
}) {
  const kindId = useId();
  const whereId = useId();
  const chosen = new Set(rule.targets.map((t) => `${t.type}|${t.value}`));
  const labelOf = (t: PlacementTarget) => {
    if (t.missing) return `${t.label ?? t.value} (no longer in your resume)`;
    const group = TARGET_GROUPS.find((g) => g.type === t.type)!;
    return options[group.key].find((o) => o.value === t.value)?.label ?? t.label ?? t.value;
  };
  const addTarget = (raw: string) => {
    const [type, ...rest] = raw.split('|');
    const value = rest.join('|');
    if (!value || chosen.has(raw)) return;
    onChange({ targets: [...rule.targets, { type: type as PlacementTarget['type'], value }] });
  };

  return (
    <li className={`placement-rule${problem || flagged ? ' is-bad' : ''}${rule.needs_review ? ' needs-review' : ''}`}>
      <div className="placement-rule-head">
        <strong>Rule {index + 1}</strong>
        <label className="visually-hidden" htmlFor={kindId}>Rule {index + 1}: only or never</label>
        <select id={kindId} value={rule.kind} onChange={(e) => onChange({ kind: e.target.value as PlacementRule['kind'] })}>
          <option value="only">Only add these skills under…</option>
          <option value="never">Never add these skills under…</option>
        </select>
        {rule.needs_review && <span className="status-pill status-warn">Needs review</span>}
        <span className="spacer" />
        <button type="button" className="link-btn btn-danger-text" onClick={onRemove} aria-label={`Remove rule ${index + 1}`}>
          <Trash2 size={14} /> Remove
        </button>
      </div>

      <ChipInput
        label="Skills"
        items={rule.skills}
        max={maxSkills}
        placeholder="Type a skill and press Enter"
        onAdd={async (items) => onChange({ skills: [...rule.skills, ...items] })}
        onRemove={async (item) => onChange({ skills: rule.skills.filter((s) => s.toLowerCase() !== item.toLowerCase()) })}
      />

      <fieldset className="placement-categories">
        <legend className="field-label">Or whole categories</legend>
        {categories.map((c) => {
          const on = rule.categories.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              className={`toggle-chip${on ? ' is-on' : ''}`}
              aria-pressed={on}
              title={`${c.skills.slice(0, 12).join(', ')}${c.skills.length > 12 ? ', …' : ''}`}
              onClick={() => onChange({ categories: on ? rule.categories.filter((x) => x !== c.id) : [...rule.categories, c.id] })}
            >
              {c.label}
            </button>
          );
        })}
      </fieldset>

      <div className="placement-where">
        <label className="field-label" htmlFor={whereId}>Where</label>
        <ul className="placement-targets">
          {rule.targets.map((t) => (
            <li key={`${t.type}|${t.value}`} className={t.missing ? 'is-missing' : ''}>
              <span>{labelOf(t)}</span>
              <button type="button" className="chip-x" aria-label={`Remove ${labelOf(t)}`}
                onClick={() => onChange({ targets: rule.targets.filter((x) => !(x.type === t.type && x.value === t.value)) })}>×</button>
            </li>
          ))}
        </ul>
        <select
          id={whereId}
          value=""
          disabled={rule.targets.length >= maxTargets}
          onChange={(e) => { addTarget(e.target.value); e.target.value = ''; }}
        >
          <option value="">{rule.targets.length ? 'Add another place…' : 'Pick a place…'}</option>
          {TARGET_GROUPS.map((g) => options[g.key].length > 0 && (
            <optgroup key={g.type} label={g.label}>
              {options[g.key].map((o) => (
                <option key={o.value} value={`${g.type}|${o.value}`} disabled={chosen.has(`${g.type}|${o.value}`)}>
                  {o.label}{g.type === 'entry' && o.section ? ` (${o.section.toLowerCase()})` : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {problem && <p className="form-error"><AlertCircle size={14} /> {problem}</p>}
    </li>
  );
}
