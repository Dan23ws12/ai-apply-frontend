import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { AlertCircle, BriefcaseBusiness, Menu, X } from 'lucide-react';
import { APP_NAME } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useJobs } from '../context/JobsContext';
import { Sidebar } from './Sidebar';

/** Pages that keep the Job Search results: the search page itself and job detail pages. */
const KEEPS_SEARCH = /^\/(?:jobs\/[^/]+\/?)?$/;

/** Shell for signed-in pages: left sidebar + page content. Redirects to /login when signed out. */
export function AppLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { error, clearError, resetSearch } = useJobs();

  // The Job Search results (and their reload cache) are kept on the search page and on job
  // detail pages opened from it; any other page drops them.
  useEffect(() => {
    if (!KEEPS_SEARCH.test(location.pathname)) resetSearch();
  }, [location.pathname, resetSearch]);

  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;

  return (
    <div className={`app-shell ${mobileOpen ? 'nav-open' : ''}`}>
      <header className="mobile-bar">
        <button type="button" className="icon-btn" aria-label="Open menu" onClick={() => setMobileOpen(true)}>
          <Menu size={20} />
        </button>
        <span className="mobile-brand"><BriefcaseBusiness size={16} /> {APP_NAME}</span>
      </header>
      <div className="scrim" onClick={() => setMobileOpen(false)} />
      <Sidebar onNavigate={() => setMobileOpen(false)} />
      <main className="main">
        {error && (
          <div className="page-banner">
            <p className="banner banner-error" role="alert">
              <AlertCircle size={16} /> <span>{error}</span>
              <button type="button" className="icon-btn banner-close" aria-label="Dismiss" onClick={clearError}><X size={16} /></button>
            </p>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}

/** Centered card layout for login / sign up / reset password. Redirects home when signed in. */
export function AuthLayout() {
  const { user } = useAuth();
  if (user) return <Navigate to="/" replace />;
  return (
    <div className="auth-shell">
      <div className="auth-brand">
        <span className="brand-mark"><BriefcaseBusiness size={20} /></span>
        <span>{APP_NAME}</span>
      </div>
      <div className="auth-card">
        <Outlet />
      </div>
    </div>
  );
}
