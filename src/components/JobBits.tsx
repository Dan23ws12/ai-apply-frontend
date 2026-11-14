import { useState } from 'react';
import { fraudColor, initials, matchColor } from '../utils/format';

/** Company logo, falling back to the company's initials when there is no logo or it fails to load. */
export function CompanyLogo({ name, url, size = 48 }: { name: string; url?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <div className="company-logo" style={{ width: size, height: size, ['--logo-hue' as string]: hue }}>
      {url && !failed ? (
        <img src={url} alt={`${name} logo`} onError={() => setFailed(true)} />
      ) : (
        <span aria-label={`${name} logo`}>{initials(name)}</span>
      )}
    </div>
  );
}

/**
 * Coloured rating pill. Fraud: low = green. Match: high = green.
 * Shows a dash when the rating was skipped or doesn't exist.
 */
export function RatingBadge({ kind, value }: { kind: 'fraud' | 'match'; value: number | null }) {
  const color = kind === 'fraud' ? fraudColor(value) : matchColor(value);
  const label = kind === 'fraud' ? 'Fraud likelihood' : 'Resume match';
  const meaning =
    value === null
      ? 'not rated'
      : kind === 'fraud'
        ? { green: 'unlikely to be fake', yellow: 'some warning signs', red: 'likely fraudulent', none: '' }[color]
        : { green: 'strong match', yellow: 'partial match', red: 'weak match', none: '' }[color];
  return (
    <div className="rating" title={`${label}: ${value ?? '—'} (${meaning})`}>
      <span className="rating-label">{label}</span>
      <span className={`rating-pill rating-${color}`}>{value === null ? '—' : `${value}%`}</span>
    </div>
  );
}
