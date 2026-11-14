import { BarChart3, CalendarCheck, Construction, PhoneCall, Send, TrendingUp, Users } from 'lucide-react';

const METRICS = [
  { label: 'Applications sent', icon: Send },
  { label: 'Application frequency', icon: TrendingUp },
  { label: 'Call-back rate', icon: PhoneCall },
  { label: 'Interview rate', icon: Users },
  { label: 'Interviews scheduled', icon: CalendarCheck },
  { label: 'Applications by website', icon: BarChart3 },
];

export function DashboardPage() {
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

      <div className="metric-grid">
        {METRICS.map(({ label, icon: Icon }) => (
          <div key={label} className="card metric-card">
            <span className="metric-icon"><Icon size={20} /></span>
            <span className="metric-label">{label}</span>
            <span className="metric-value">—</span>
          </div>
        ))}
      </div>

      <div className="card chart-placeholder">
        <BarChart3 size={40} />
        <p>Charts will appear here.</p>
      </div>
    </div>
  );
}
