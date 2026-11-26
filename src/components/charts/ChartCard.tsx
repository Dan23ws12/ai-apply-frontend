import { useState, type ReactNode } from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, OctagonAlert, Table2 } from 'lucide-react';

export interface LegendItem {
  label: string;
  color: string;
}

export interface TableData {
  columns: string[];
  rows: (string | number)[][];
}

/**
 * Card around one chart: title, HTML legend, and a toggle to a table view of the same
 * numbers (so the data is never readable by colour alone).
 */
export function ChartCard({
  title, description, legend, table, height = 280, children, className = '',
}: {
  title: string;
  description?: string;
  legend?: LegendItem[];
  table: TableData;
  height?: number;
  children: ReactNode;
  className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section className={`card chart-card ${className}`}>
      <header className="chart-card-header">
        <div>
          <h2 className="section-title">{title}</h2>
          {description && <p className="muted chart-desc">{description}</p>}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-pressed={showTable}
          aria-label={showTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
          title={showTable ? 'Show chart' : 'Show table'}
          onClick={() => setShowTable((s) => !s)}
        >
          {showTable ? <BarChart3 size={18} /> : <Table2 size={18} />}
        </button>
      </header>

      {legend && legend.length > 1 && !showTable && (
        <ul className="chart-legend">
          {legend.map((l) => (
            <li key={l.label}><span className="legend-swatch" style={{ background: l.color }} />{l.label}</li>
          ))}
        </ul>
      )}

      {showTable ? (
        <div className="chart-table-wrap" style={{ maxHeight: height + 24 }}>
          <table className="table chart-table">
            <thead>
              <tr>{table.columns.map((c) => <th key={c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>{r.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-canvas" style={{ height }}>{children}</div>
      )}
    </section>
  );
}

/** A labelled progress meter for budgets and quotas. Status is shown with an icon + label, never colour alone. */
export function Meter({ label, value, max, detail, status }: {
  label: string;
  value: number;
  max: number;
  detail: string;
  status: 'ok' | 'warning' | 'critical';
}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const statusText = { ok: 'On track', warning: 'Nearing limit', critical: 'Over limit' }[status];
  return (
    <div className="meter">
      <div className="meter-head">
        <span className="meter-label">{label}</span>
        <span className={`meter-status meter-status-${status}`}>
          {status === 'ok' ? <CheckCircle2 size={14} /> : status === 'warning' ? <AlertTriangle size={14} /> : <OctagonAlert size={14} />}
          {statusText}
        </span>
      </div>
      <div className="meter-track" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
        <div className={`meter-fill meter-fill-${status}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="meter-detail">{detail}</span>
    </div>
  );
}
