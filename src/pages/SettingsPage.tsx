import { useState, type FormEvent } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { SETTINGS_LIMITS, USE_MOCKS, saveSettings } from '../api/client';
import { SavedNote, SectionCard } from '../components/FormBits';
import { DEFAULT_SETTINGS, useSettings } from '../context/SettingsContext';
import type { UserSettings } from '../types';

export function SettingsPage() {
  const { loading } = useSettings();
  // Wait for the backend's copy of the search settings before showing the form.
  if (loading) return <div className="page center"><Loader2 className="spin" /> <span className="muted">Loading settings…</span></div>;
  return <SettingsForm />;
}

function SettingsForm() {
  const { settings, setSettings } = useSettings();
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    setSaved(false);
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveSettings(draft);
      setSettings(draft);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="page page-narrow" onSubmit={onSubmit}>
      <header className="page-header">
        <h1>Settings</h1>
        <p className="page-subtitle">Control how searches run and how the app looks.</p>
      </header>

      <SectionCard title="Search" description="How many new jobs a search saves, and how many result pages (about 10 jobs each) it asks the job search API for. More pages use more API credits.">
        <div className="form-grid">
          <NumberField label="Jobs per search" min={SETTINGS_LIMITS.jobsPerSearch.min} max={SETTINGS_LIMITS.jobsPerSearch.max} value={draft.jobsPerSearch} onChange={(v) => set('jobsPerSearch', v)} />
          <NumberField label="Pages per search" min={SETTINGS_LIMITS.pagesPerSearch.min} max={SETTINGS_LIMITS.pagesPerSearch.max} value={draft.pagesPerSearch} onChange={(v) => set('pagesPerSearch', v)} />
        </div>
      </SectionCard>

      <SectionCard
        title="Ratings"
        description="Limits for jobs found by Job Search: jobs above the fraud limit are skipped, and no resume or cover letter is created for them. Past Jobs only lists jobs rated below the fraud limit. Saved searches keep their own limits."
      >
        <div className="form-grid">
          <RangeField label="Highest fraud likelihood allowed" value={draft.maxFraudRating} onChange={(v) => set('maxFraudRating', v)} />
          <RangeField label="Lowest resume match allowed" value={draft.minMatchRating} onChange={(v) => set('minMatchRating', v)} />
        </div>
      </SectionCard>

      <SectionCard title="Currency" description="Spending is shown in Canadian dollars. US-dollar costs are converted with this rate.">
        <div className="form-grid">
          <label className="field">
            <span className="field-label">1 USD = ? CAD</span>
            <input
              type="number"
              min={0.5}
              max={3}
              step={0.01}
              value={draft.usdToCad}
              onChange={(e) => set('usdToCad', Number(e.target.value) || DEFAULT_SETTINGS.usdToCad)}
            />
          </label>
        </div>
      </SectionCard>

      <SectionCard title="Appearance">
        <div className="segmented" role="radiogroup" aria-label="Theme">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <label key={t} className={draft.theme === t ? 'active' : ''}>
              <input type="radio" name="theme" value={t} checked={draft.theme === t} onChange={() => set('theme', t)} />
              {t[0]!.toUpperCase() + t.slice(1)}
            </label>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="About">
        <p className="muted">
          Data source: {USE_MOCKS ? 'mock data (set VITE_USE_MOCKS=false to use the backend)' : import.meta.env.VITE_API_URL ?? 'http://localhost:4000'}
        </p>
      </SectionCard>

      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      <div className="form-actions">
        <SavedNote show={saved} />
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <Loader2 size={16} className="spin" />} Save settings
        </button>
      </div>
    </form>
  );
}

function NumberField({ label, value, onChange, min, max }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))} />
    </label>
  );
}

function RangeField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span className="field-label">{label}: <strong>{value}%</strong></span>
      <input type="range" min={0} max={100} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
