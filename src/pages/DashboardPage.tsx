import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BarChart3, CalendarCheck, Construction, PhoneCall, Send, TrendingUp, Users } from 'lucide-react';
import { StatusBadge, statusLabel, useStatusOptions } from '../components/ApplicationStatus';
import { useJobs } from '../context/JobsContext';
import type { AppliedSummary } from '../types';
import { APPLIED_STATUSES, formatDay } from '../utils/applicationStatus';

export function DashboardPage() {
  const { loadAppliedSummary, listsVersion } = useJobs();
  const { options } = useStatusOptions();
  const [summary, setSummary] = useState<AppliedSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAppliedSummary().then(
      (s) => !cancelled && setSummary(s),
      (e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not load your applications'),
    );
    return () => {
      cancelled = true;
    };
  }, [loadAppliedSummary, listsVersion]);

  const upcoming = summary?.upcomingInterviews ?? [];
  const metrics = [
    { label: 'Applications sent', icon: Send, value: summary ? String(summary.total) : '—' },
    { label: 'Application frequency', icon: TrendingUp, value: '—' },
    { label: 'Call-back rate', icon: PhoneCall, value: '—' },
    { label: 'Interview rate', icon: Users, value: '—' },
    { label: 'Interviews scheduled', icon: CalendarCheck, value: summary ? String(upcoming.length) : '—' },
    { label: 'Applications by website', icon: BarChart3, value: '—' },
  ];

  return (
    <div className="page">
      <header className="page-header">
        <h1>Dashboard</h1>
        <p className="page-subtitle">Analytics about your job search.</p>
      </header>

      <div className="banner banner-warning" role="status">
        <Construction size={18} />
        <span><strong>Under construction.</strong> Analytics for application frequency, call-back rate, interview rate and more are coming soon.</span>
      </div>
      {error && <p className="banner banner-error" role="alert"><AlertCircle size={16} /> {error}</p>}

      <div className="metric-grid">
        {metrics.map(({ label, icon: Icon, value }) => (
          <div key={label} className="card metric-card">
            <span className="metric-icon"><Icon size={20} /></span>
            <span className="metric-label">{label}</span>
            <span className="metric-value">{value}</span>
          </div>
        ))}
      </div>

      <section className="card">
        <h2 className="card-title">Applications by status</h2>
        <div className="status-counts">
          {APPLIED_STATUSES.map((s) => (
            <Link key={s} to={`/applications?status=${s}`} className="status-count">
              <span className="muted">{statusLabel(options, s)}</span>
              <strong>{summary ? summary.counts[s] : '—'}</strong>
            </Link>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">Upcoming interviews</h2>
        {upcoming.length === 0 ? (
          <p className="muted">No interviews coming up. Set a job to Interviewing on the Job Applications page to see it here.</p>
        ) : (
          <ul className="upcoming">
            {upcoming.map((job) => (
              <li key={job.id}>
                <span><Link to={`/jobs/${job.id}`} className="link">{job.positionName}</Link> · {job.companyName}</span>
                <span><StatusBadge job={job} options={options} /> <span className="muted">around {formatDay(job.interviewDate!)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
