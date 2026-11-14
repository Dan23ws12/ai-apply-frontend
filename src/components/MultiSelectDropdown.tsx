import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Option } from '../constants';

interface Props<T extends string> {
  label: string;
  options: Option<T>[];
  selected: T[];
  onChange: (next: T[]) => void;
  /** Text shown when nothing is selected. */
  placeholder?: string;
  /**
   * Adds an "All …" option at the top.
   * - Ticking it selects every option.
   * - While it is ticked, ticking any other option cancels "All" and keeps only that option.
   */
  allLabel?: string;
  /** Required when allLabel is set: whether the "All" option is currently selected. */
  allSelected?: boolean;
  onAllChange?: (all: boolean) => void;
  invalid?: boolean;
}

/** Dropdown with a checkbox list. */
export function MultiSelectDropdown<T extends string>({
  label, options, selected, onChange, placeholder = 'Any', allLabel, allSelected = false, onAllChange, invalid,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (value: T) => {
    if (allLabel && allSelected) {
      onAllChange?.(false);
      onChange([value]);
      return;
    }
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  };

  let summary: string;
  if (allLabel && allSelected) summary = allLabel;
  else if (selected.length === 0) summary = placeholder;
  else if (selected.length === 1) summary = options.find((o) => o.value === selected[0])?.label ?? '';
  else summary = `${selected.length} selected`;

  return (
    <div className="field dropdown" ref={ref}>
      <span className="field-label" id={`${id}-label`}>{label}</span>
      <button
        type="button"
        className={`dropdown-trigger ${invalid ? 'is-invalid' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={selected.length === 0 && !allSelected ? 'muted' : ''}>{summary}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="dropdown-panel" role="listbox" aria-multiselectable="true">
          {allLabel && (
            <label className="dropdown-option dropdown-option-all">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(e) => {
                  onAllChange?.(e.target.checked);
                  onChange(e.target.checked ? options.map((o) => o.value) : []);
                }}
              />
              {allLabel}
            </label>
          )}
          {options.map((o) => (
            <label key={o.value} className="dropdown-option">
              <input type="checkbox" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
              {o.label}
            </label>
          ))}
          {!allLabel && selected.length > 0 && (
            <button type="button" className="dropdown-clear" onClick={() => onChange([])}>Clear</button>
          )}
        </div>
      )}
    </div>
  );
}
