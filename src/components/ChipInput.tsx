import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { SKILL_SUGGESTIONS } from '../constants';

export const MAX_CHIP_LENGTH = 60;
export const MAX_CHIPS = 200;

/** Splits typed or pasted text into items: commas, semicolons and new lines separate them. */
export function splitItems(text: string): string[] {
  return text.split(/[,;\n\r]+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/**
 * Workday-style list: each item is a chip with an × button (docs/base-resume-uploads-plan.md §13).
 *
 * - Enter or a comma turns the typed text into a chip; pasting adds one chip per item and never
 *   replaces the list, so Ctrl+A, Ctrl+V can't wipe it.
 * - Backspace in the empty input first highlights the last chip; a second Backspace removes it.
 * - Every removal shows an Undo button for a few seconds. "Clear all" asks first.
 * - Each change is saved on its own (onAdd / onRemove), never as a whole-list replace.
 */
export function ChipInput({
  label, items, onAdd, onRemove, placeholder, hint, max = MAX_CHIPS,
}: {
  label: string;
  items: string[];
  onAdd: (items: string[]) => Promise<void>;
  onRemove: (item: string) => Promise<void>;
  placeholder?: string;
  hint?: string;
  /** Most items the list can hold. */
  max?: number;
}) {
  const [text, setText] = useState('');
  const [armed, setArmed] = useState(false); // the last chip is highlighted for removal
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const undoTimer = useRef<number | undefined>(undefined);
  const inputId = useId();
  const listId = useId();

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false); // a second Enter while a save is in flight is ignored

  const add = async (raw: string[]) => {
    if (busyRef.current) return;
    const seen = new Set(items.map((i) => i.toLowerCase()));
    const fresh: string[] = [];
    for (const item of raw) {
      if (item.length > MAX_CHIP_LENGTH) {
        setError(`"${item.slice(0, 20)}…" is longer than ${MAX_CHIP_LENGTH} characters.`);
        return;
      }
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        fresh.push(item);
      }
    }
    if (!fresh.length) {
      setText('');
      return;
    }
    if (items.length + fresh.length > max) {
      setError(`A list can have at most ${max} items.`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await onAdd(fresh);
      setText('');
      setAnnounce(`${fresh.join(', ')} added`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const remove = async (item: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await onRemove(item);
      setAnnounce(`${item} removed`);
      setUndo(item);
      window.clearTimeout(undoTimer.current);
      undoTimer.current = window.setTimeout(() => setUndo(null), 6000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that');
    } finally {
      busyRef.current = false;
      setBusy(false);
      setArmed(false);
      inputRef.current?.focus(); // keyboard users stay in the list (the × they used is gone)
    }
  };

  const clearAll = async () => {
    if (!items.length || !window.confirm(`Remove all ${items.length} items from "${label}"?`)) return;
    setBusy(true);
    try {
      for (const i of items) await onRemove(i);
      setAnnounce(`All items removed from ${label}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not clear the list');
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (text.trim()) void add(splitItems(text));
      return;
    }
    if (e.key === 'Backspace' && !text && items.length) {
      e.preventDefault();
      if (armed) void remove(items[items.length - 1]!);
      else {
        setArmed(true);
        setAnnounce(`${items[items.length - 1]} selected. Press Backspace again to remove it.`);
      }
      return;
    }
    if (armed) setArmed(false);
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (/[,;\n\r]/.test(pasted)) {
      e.preventDefault();
      void add(splitItems(text + pasted));
    }
  };

  return (
    <div className="field chip-field">
      <label className="field-label" htmlFor={inputId}>{label}</label>
      <div className={`chip-input${busy ? ' is-busy' : ''}`} onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
        <ul className="chip-list" aria-label={label}>
          {items.map((item, i) => (
            <li key={item} className={`skill-chip${armed && i === items.length - 1 ? ' is-armed' : ''}`}>
              <span>{item}</span>
              <button type="button" className="chip-remove" aria-label={`Remove ${item}`} disabled={busy} onClick={() => void remove(item)}>
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
        <input
          ref={inputRef}
          id={inputId}
          list={listId}
          value={text}
          maxLength={MAX_CHIP_LENGTH * 20}
          placeholder={items.length ? '' : placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setArmed(false);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => setArmed(false)}
          readOnly={busy} /* not disabled: disabling the focused input would drop keyboard focus */
          aria-busy={busy}
          aria-describedby={hint ? `${inputId}-hint` : undefined}
        />
        <datalist id={listId}>
          {SKILL_SUGGESTIONS.filter((s) => !items.some((i) => i.toLowerCase() === s.toLowerCase())).map((s) => <option key={s} value={s} />)}
        </datalist>
      </div>
      <div className="chip-footer">
        {hint && <span id={`${inputId}-hint`} className="field-hint">{hint}</span>}
        <span className="field-hint">{items.length} / {max}</span>
        {items.length > 0 && (
          <button type="button" className="link-btn btn-danger-text" onClick={() => void clearAll()} disabled={busy}>Clear all</button>
        )}
      </div>
      {undo && (
        <div className="banner banner-info chip-undo" role="status">
          <span>Removed “{undo}”.</span>
          <div className="banner-actions">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { const u = undo; setUndo(null); void add([u]); }}>Undo</button>
          </div>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <span className="visually-hidden" aria-live="polite">{announce}</span>
    </div>
  );
}
