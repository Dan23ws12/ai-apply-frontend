import { CheckCircle2, Circle, XCircle } from 'lucide-react';
import type { CheckReport } from '../types';

/**
 * The upload checks as a checklist: each stage passed (✓), failed (✗, with what to fix) or not
 * checked yet (a later stage only runs when the earlier ones passed). Date errors are grouped by
 * the section they were found in.
 */
export function CheckReportView({ report }: { report: CheckReport }) {
  return (
    <div className="stack-sm">
      <ul className="check-stages" aria-label="Upload checks">
        {report.stages.map((s) => {
          const Icon = s.status === 'passed' ? CheckCircle2 : s.status === 'failed' ? XCircle : Circle;
          const bySection = new Map<string, string[]>();
          for (const e of s.errors) {
            const key = e.section ?? '';
            bySection.set(key, [...(bySection.get(key) ?? []), e.message]);
          }
          return (
            <li key={s.id} className={`check-stage ${s.status}`}>
              <Icon size={16} aria-hidden />
              <span>
                {s.label}
                <span className="visually-hidden">: {s.status === 'not_checked' ? 'not checked yet' : s.status}</span>
                {s.status === 'not_checked' && <span className="muted"> · not checked yet</span>}
              </span>
              {s.errors.length > 0 && (
                <ul className="check-errors">
                  {[...bySection.entries()].map(([section, messages]) => messages.map((m, i) => (
                    <li key={`${section}-${i}`}>
                      {section && i === 0 && <span className="check-section-name">{section}: </span>}
                      {m}
                    </li>
                  )))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {report.auto_fixes.length > 0 && (
        <div>
          <p className="field-label">Fixed automatically</p>
          <ul className="plain-list">{report.auto_fixes.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      )}
      {report.accepted && report.notes.length > 0 && (
        <div>
          <p className="field-label">Notes</p>
          <ul className="plain-list">{report.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
