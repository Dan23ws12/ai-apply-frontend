import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { requestPasswordReset, resetPassword } from '../api/client';
import { PasswordField } from '../components/FormBits';
import { useAuth } from '../context/AuthContext';
import { validatePassword } from '../utils/validation';

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function ErrorText({ error }: { error: string | null }) {
  return error ? <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p> : null;
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useSubmit();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    });
  };

  return (
    <form onSubmit={onSubmit} className="auth-form">
      <h1>Log in</h1>
      <p className="muted">Welcome back. Log in to continue your job search.</p>
      <label className="field">
        <span className="field-label">Email</span>
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <PasswordField label="Password" autoComplete="current-password" value={password} onChange={setPassword} />
      <div className="auth-row">
        <Link to="/reset-password" className="link">Forgot password?</Link>
      </div>
      <ErrorText error={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy && <Loader2 size={16} className="spin" />} Log in
      </button>
      <p className="auth-switch">New here? <Link to="/signup" className="link">Create an account</Link></p>
    </form>
  );
}

export function SignUpPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirm: '' });
  const { busy, error, setError, run } = useSubmit();
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const pwError = validatePassword(form.password);
    if (pwError) return setError(pwError);
    if (form.password !== form.confirm) return setError('Passwords do not match');
    void run(async () => {
      await register({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), password: form.password });
      navigate('/', { replace: true });
    });
  };

  return (
    <form onSubmit={onSubmit} className="auth-form">
      <h1>Create your account</h1>
      <p className="muted">Let AI find, rate and prepare job applications for you.</p>
      <div className="form-row">
        <label className="field">
          <span className="field-label">First name</span>
          <input autoComplete="given-name" required value={form.firstName} onChange={(e) => set('firstName')(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Last name</span>
          <input autoComplete="family-name" required value={form.lastName} onChange={(e) => set('lastName')(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span className="field-label">Email</span>
        <input type="email" autoComplete="email" required value={form.email} onChange={(e) => set('email')(e.target.value)} />
      </label>
      <PasswordField label="Password" autoComplete="new-password" value={form.password} onChange={set('password')} hint="At least 8 characters, with a letter and a number." />
      <PasswordField label="Confirm password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
      <ErrorText error={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy && <Loader2 size={16} className="spin" />} Sign up
      </button>
      <p className="auth-switch">Already have an account? <Link to="/login" className="link">Log in</Link></p>
    </form>
  );
}

/**
 * Reset password. Without a token: asks for the email to send a reset link to.
 * With ?token=… (from the emailed link): asks for the new password.
 */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, setError, run } = useSubmit();

  if (done) {
    return (
      <div className="auth-form">
        <CheckCircle2 size={40} className="text-green" />
        <h1>{token ? 'Password updated' : 'Check your email'}</h1>
        <p className="muted">
          {token
            ? 'Your password has been changed. You can now log in with your new password.'
            : `If an account exists for ${email}, we’ve sent a link to reset your password.`}
        </p>
        <Link to="/login" className="btn btn-primary btn-block">Back to log in</Link>
      </div>
    );
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (token) {
      const pwError = validatePassword(password);
      if (pwError) return setError(pwError);
      if (password !== confirm) return setError('Passwords do not match');
      void run(async () => {
        await resetPassword(token, password);
        setDone(true);
      });
    } else {
      void run(async () => {
        await requestPasswordReset(email.trim());
        setDone(true);
      });
    }
  };

  return (
    <form onSubmit={onSubmit} className="auth-form">
      <h1>Reset your password</h1>
      {token ? (
        <>
          <p className="muted">Choose a new password.</p>
          <PasswordField label="New password" autoComplete="new-password" value={password} onChange={setPassword} hint="At least 8 characters, with a letter and a number." />
          <PasswordField label="Confirm new password" autoComplete="new-password" value={confirm} onChange={setConfirm} />
        </>
      ) : (
        <>
          <p className="muted">Enter your account email and we’ll send you a link to reset your password.</p>
          <label className="field">
            <span className="field-label">Email</span>
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        </>
      )}
      <ErrorText error={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy && <Loader2 size={16} className="spin" />} {token ? 'Update password' : 'Send reset link'}
      </button>
      <p className="auth-switch"><Link to="/login" className="link">Back to log in</Link></p>
    </form>
  );
}
