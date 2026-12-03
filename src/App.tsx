import { lazy, Suspense } from 'react';
import { createBrowserRouter, createRoutesFromElements, Navigate, Route, RouterProvider } from 'react-router-dom';
import { AppLayout, AuthLayout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { JobsProvider } from './context/JobsContext';
import { JobSitesProvider } from './context/JobSitesContext';
import { SettingsProvider } from './context/SettingsContext';
import { LoginPage, ResetPasswordPage, SignUpPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { JobApplicationsPage } from './pages/JobApplicationsPage';
import { JobDetailPage } from './pages/JobDetailPage';
import { JobSearchPage } from './pages/JobSearchPage';
import { JobSiteAccountsPage } from './pages/JobSiteAccountsPage';
import { PastJobsPage } from './pages/PastJobsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SavedJobsPage } from './pages/SavedJobsPage';
import { SettingsPage } from './pages/SettingsPage';
import { BaseResumesPage } from './pages/BaseResumesPage';
import { BaseResumesProvider } from './context/BaseResumesContext';

// Chart.js is only needed here, so this page is loaded on demand.
const SpendingPage = lazy(() => import('./pages/SpendingPage').then((m) => ({ default: m.SpendingPage })));

// A data router, so a page can ask before you leave it with unsaved changes (useBlocker), e.g. the
// Base Resumes page's unsaved skill placement rules.
const router = createBrowserRouter(createRoutesFromElements(
  <>
    <Route element={<AuthLayout />}>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignUpPage />} />
    </Route>
    {/* Reachable whether or not the user is signed in (e.g. from an emailed link). */}
    <Route path="/reset-password" element={<ResetPasswordShell />} />

    <Route element={<AppLayout />}>
      <Route index element={<JobSearchPage />} />
      <Route path="/jobs/:jobId" element={<JobDetailPage />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/spending" element={<Suspense fallback={null}><SpendingPage /></Suspense>} />
      <Route path="/saved-jobs" element={<SavedJobsPage />} />
      <Route path="/past-jobs" element={<PastJobsPage />} />
      <Route path="/applications" element={<JobApplicationsPage />} />
      <Route path="/applications/:jobId" element={<JobApplicationsPage />} />
      <Route path="/job-site-accounts" element={<JobSiteAccountsPage />} />
      <Route path="/base-resumes" element={<BaseResumesPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/settings" element={<SettingsPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </>,
));

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <JobsProvider>
          <JobSitesProvider>
          <BaseResumesProvider>
            <RouterProvider router={router} />
          </BaseResumesProvider>
          </JobSitesProvider>
        </JobsProvider>
      </SettingsProvider>
    </AuthProvider>
  );
}

function ResetPasswordShell() {
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <ResetPasswordPage />
      </div>
    </div>
  );
}
