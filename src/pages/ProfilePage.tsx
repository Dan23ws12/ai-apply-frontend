import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, LogOut } from 'lucide-react';
import { baseResumeNamePreview, changePassword, saveProfile } from '../api/client';
import { useBaseResumes } from '../context/BaseResumesContext';
import { POSITION_LABELS } from '../types';
import { PasswordField, SavedNote, SectionCard, TextField } from '../components/FormBits';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { UserProfile } from '../types';
import { PASSWORD_HINT, validatePassword } from '../utils/validation';

export function ProfilePage() {
  return (
    <div className="page page-narrow">
      <header className="page-header">
        <h1>Profile</h1>
        <p className="page-subtitle">This information is used to fill in job application forms for you.</p>
      </header>
      <ProfileForms />
      <ChangePasswordForm />
      <SignOutEverywhere />
    </div>
  );
}

/** Waits for the backend's copy of the profile before showing the form. */
function ProfileForms() {
  const { loading } = useSettings();
  if (loading) return <div className="center"><Loader2 className="spin" /> <span className="muted">Loading profile…</span></div>;
  return <PersonalInfoForm />;
}

function PersonalInfoForm() {
  const { user, updateUser } = useAuth();
  const { refresh: refreshBaseResumes } = useBaseResumes();
  const { profile, setProfile } = useSettings();
  const [account, setAccount] = useState({ firstName: user?.firstName ?? '', lastName: user?.lastName ?? '' });
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const p = <K extends keyof UserProfile>(key: K) => (value: UserProfile[K]) => {
    setSaved(false);
    setDraft((d) => ({ ...d, [key]: value }));
  };
  const a = (key: keyof typeof account) => (value: string) => {
    setSaved(false);
    setAccount((d) => ({ ...d, [key]: value }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // A new name: warn first when base resumes still show the old one (plan §17).
      const renamed = account.firstName.trim() !== (user?.firstName ?? '') || account.lastName.trim() !== (user?.lastName ?? '');
      if (renamed && account.firstName.trim() && account.lastName.trim()) {
        const affected = await baseResumeNamePreview(account.firstName.trim(), account.lastName.trim()).catch(() => []);
        if (affected.length && !window.confirm(
          `${affected.length} of your base resumes (${affected.map((t) => POSITION_LABELS[t]).join(', ')}) show ` +
          `"${user?.firstName} ${user?.lastName}". You'll need to upload corrected versions before creating resumes from them. Save the new name?`,
        )) {
          return;
        }
      }
      await Promise.all([updateUser(account), saveProfile(draft)]);
      if (renamed) void refreshBaseResumes();
      setProfile(draft);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit}>
      <SectionCard title="Personal information">
        <div className="form-grid">
          <TextField label="First name" value={account.firstName} onChange={a('firstName')} autoComplete="given-name" />
          <TextField label="Last name" value={account.lastName} onChange={a('lastName')} autoComplete="family-name" />
          <label className="field">
            <span className="field-label">Email</span>
            <input type="email" value={user?.email ?? ''} disabled readOnly />
            <span className="field-hint">Your sign-in email can't be changed yet.</span>
          </label>
          <TextField label="Phone" type="tel" value={draft.phone} onChange={p('phone')} autoComplete="tel" />
        </div>
      </SectionCard>

      <SectionCard title="Address">
        <div className="form-grid">
          <TextField label="Street address" value={draft.addressLine} onChange={p('addressLine')} autoComplete="street-address" />
          <TextField label="City" value={draft.city} onChange={p('city')} autoComplete="address-level2" />
          <TextField label="Province / state" value={draft.region} onChange={p('region')} autoComplete="address-level1" />
          <TextField label="Postal code" value={draft.postalCode} onChange={p('postalCode')} autoComplete="postal-code" />
          <TextField label="Country" value={draft.country} onChange={p('country')} autoComplete="country-name" />
        </div>
      </SectionCard>

      <SectionCard title="Links">
        <div className="form-grid">
          <TextField label="LinkedIn URL" type="url" value={draft.linkedinUrl} onChange={p('linkedinUrl')} placeholder="https://linkedin.com/in/…" />
          <TextField label="GitHub URL" type="url" value={draft.githubUrl} onChange={p('githubUrl')} placeholder="https://github.com/…" />
          <TextField label="Portfolio URL" type="url" value={draft.portfolioUrl} onChange={p('portfolioUrl')} placeholder="https://…" />
        </div>
      </SectionCard>

      <SectionCard title="Work eligibility & preferences">
        <div className="form-grid">
          <TextField label="Work authorization" value={draft.workAuthorization} onChange={p('workAuthorization')} placeholder="e.g. Canadian citizen" />
          <TextField label="Years of experience" type="number" value={draft.yearsOfExperience} onChange={p('yearsOfExperience')} />
          <TextField label="Desired salary" value={draft.desiredSalary} onChange={p('desiredSalary')} placeholder="e.g. $75,000" />
          <TextField label="Notice period" value={draft.noticePeriod} onChange={p('noticePeriod')} placeholder="e.g. 2 weeks" />
          <label className="checkbox-field">
            <input type="checkbox" checked={draft.requiresSponsorship} onChange={(e) => p('requiresSponsorship')(e.target.checked)} />
            I require visa sponsorship
          </label>
        </div>
      </SectionCard>

      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      <div className="form-actions">
        <SavedNote show={saved} />
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy && <Loader2 size={16} className="spin" />} Save profile
        </button>
      </div>
    </form>
  );
}

function ChangePasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const pwError = validatePassword(next);
    if (pwError) return setError(pwError);
    if (next !== confirm) return setError('New passwords do not match');
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change your password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit}>
      <SectionCard title="Reset password" description="Change the password you use to log in. Your other devices will be signed out.">
        <div className="form-grid">
          <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} />
          <span />
          <PasswordField label="New password" autoComplete="new-password" value={next} onChange={setNext} hint={PASSWORD_HINT} />
          <PasswordField label="Confirm new password" autoComplete="new-password" value={confirm} onChange={setConfirm} />
        </div>
        {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
        <div className="form-actions">
          {saved && <span className="saved-note" role="status">Password updated</span>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy && <Loader2 size={16} className="spin" />} Update password
          </button>
        </div>
      </SectionCard>
    </form>
  );
}

function SignOutEverywhere() {
  const { signOutEverywhere } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onClick = async () => {
    if (!window.confirm('Sign out on every device, including this one?')) return;
    setBusy(true);
    setError(null);
    try {
      await signOutEverywhere();
      navigate('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign out everywhere');
      setBusy(false);
    }
  };

  return (
    <SectionCard title="Signed-in devices" description="Sign out on every browser and device where you're logged in, for example if you lost a device.">
      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary btn-danger-text" onClick={onClick} disabled={busy}>
          {busy ? <Loader2 size={16} className="spin" /> : <LogOut size={16} />} Sign out of all devices
        </button>
      </div>
    </SectionCard>
  );
}
