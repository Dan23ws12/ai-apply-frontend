import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Info, Link2, Loader2, Unlink } from 'lucide-react';
import { getSiteCredentials, removeSiteCredentials, saveSiteCredentials } from '../api/client';
import { PasswordField } from '../components/FormBits';
import { WEBSITE_OPTIONS } from '../constants';
import type { SearchWebsite } from '../types';

/** Log in to the job search websites the app supports, so it can fill in application forms. */
export function JobSiteAccountsPage() {
  const [connected, setConnected] = useState<SearchWebsite[] | null>(null);

  useEffect(() => {
    getSiteCredentials().then(setConnected, () => setConnected([]));
  }, []);

  return (
    <div className="page page-narrow">
      <header className="page-header">
        <h1>Job Site Accounts</h1>
        <p className="page-subtitle">Connect your job site accounts so application forms can be filled in for you.</p>
      </header>

      <div className="banner banner-info">
        <Info size={18} />
        <span>
          Your logins are encrypted before they’re stored and are never shown again. The app fills in the sign-in form;
          you click <strong>Sign in</strong> and complete any 2-step verification yourself. You can also skip this and
          log in by hand the first time the application browser opens.
        </span>
      </div>

      {connected === null ? (
        <div className="center"><Loader2 className="spin" /></div>
      ) : (
        <div className="site-list">
          {WEBSITE_OPTIONS.map((site) => (
            <SiteCard
              key={site.value}
              site={site.value}
              label={site.label}
              connected={connected.includes(site.value)}
              onChange={(isConnected) =>
                setConnected((c) => {
                  const rest = (c ?? []).filter((s) => s !== site.value);
                  return isConnected ? [...rest, site.value] : rest;
                })
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SiteCard({
  site, label, connected, onChange,
}: { site: SearchWebsite; label: string; connected: boolean; onChange: (connected: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveSiteCredentials(site, email.trim(), password);
      setPassword('');
      setEditing(false);
      onChange(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save login');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await removeSiteCredentials(site);
      onChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card site-card">
      <div className="site-card-header">
        <div>
          <h2>{label}</h2>
          {connected ? (
            <span className="status status-ok"><CheckCircle2 size={14} /> Connected</span>
          ) : (
            <span className="status">Not connected</span>
          )}
        </div>
        {!editing && (
          connected ? (
            <div className="site-card-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>Update login</button>
              <button type="button" className="btn btn-secondary btn-danger-text" onClick={disconnect} disabled={busy}>
                <Unlink size={16} /> Disconnect
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>
              <Link2 size={16} /> Connect
            </button>
          )
        )}
      </div>

      {editing && (
        <form className="site-form" onSubmit={onSubmit}>
          <label className="field">
            <span className="field-label">{label} email</span>
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <PasswordField label={`${label} password`} autoComplete="current-password" value={password} onChange={setPassword} />
          {error && <p className="form-error"><AlertCircle size={16} /> {error}</p>}
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy && <Loader2 size={16} className="spin" />} Save login
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
