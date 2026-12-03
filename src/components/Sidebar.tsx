import { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Bookmark, BriefcaseBusiness, ChevronUp, FileCheck2, FileText, History, KeyRound, LayoutDashboard, LogOut, Search, Settings, UserRound, Wallet,
} from 'lucide-react';
import { APP_NAME } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useJobs } from '../context/JobsContext';

const NAV = [
  { to: '/', label: 'Job Search', icon: Search, end: true },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/spending', label: 'Spending', icon: Wallet },
  { to: '/saved-jobs', label: 'Saved Jobs', icon: Bookmark, count: 'saved' as const },
  { to: '/past-jobs', label: 'Past Jobs', icon: History },
  { to: '/applications', label: 'Job Applications', icon: FileCheck2, count: 'applied' as const },
  { to: '/job-site-accounts', label: 'Job Site Accounts', icon: KeyRound },
  { to: '/base-resumes', label: 'Base Resumes', icon: FileText },
  { to: '/profile', label: 'Profile', icon: UserRound },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useAuth();
  const { savedJobs, appliedJobs } = useJobs();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const counts = { saved: savedJobs.length, applied: appliedJobs.length };

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="brand-mark"><BriefcaseBusiness size={18} /></span>
        <span>{APP_NAME}</span>
      </div>

      <nav className="sidebar-nav" aria-label="Main">
        {NAV.map(({ to, label, icon: Icon, end, count }) => (
          <NavLink key={to} to={to} end={end} className="nav-link" onClick={onNavigate}>
            <Icon size={18} />
            <span>{label}</span>
            {count && counts[count] > 0 && <span className="nav-count">{counts[count]}</span>}
          </NavLink>
        ))}
      </nav>

      {user && (
        <div className="sidebar-user" ref={menuRef}>
          {menuOpen && (
            <div className="user-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="user-menu-item"
                onClick={() => {
                  signOut();
                  navigate('/login');
                }}
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          )}
          <div className="user-name">{user.firstName} {user.lastName}</div>
          <button
            type="button"
            className="user-email"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span>{user.email}</span>
            <ChevronUp size={14} className={menuOpen ? '' : 'rotate-180'} />
          </button>
        </div>
      )}
    </aside>
  );
}
