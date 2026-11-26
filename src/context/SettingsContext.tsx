import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getProfile, getSearchSettings } from '../api/client';
import type { UserProfile, UserSettings } from '../types';
import { useAuth } from './AuthContext';
import { usePersistentState } from './usePersistentState';

export const DEFAULT_SETTINGS: UserSettings = {
  jobsPerSearch: 10,
  pagesPerSearch: 1,
  minMatchRating: 60,
  maxFraudRating: 40,
  theme: 'system',
  usdToCad: 1.4,
};

export const EMPTY_PROFILE: UserProfile = {
  phone: '', addressLine: '', city: '', region: '', country: '', postalCode: '',
  linkedinUrl: '', githubUrl: '', portfolioUrl: '', workAuthorization: '',
  requiresSponsorship: false, yearsOfExperience: '', desiredSalary: '', noticePeriod: '',
};

interface SettingsContextValue {
  settings: UserSettings;
  setSettings: (s: UserSettings) => void;
  profile: UserProfile;
  setProfile: (p: UserProfile) => void;
  /** True while the profile and search settings are being loaded from the backend. */
  loading: boolean;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [stored, setSettings] = usePersistentState<UserSettings>('aja.settings', DEFAULT_SETTINGS);
  // Settings saved by an older version may be missing newer fields.
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...stored }), [stored]);
  const [profile, setProfile] = usePersistentState<UserProfile>('aja.profile', EMPTY_PROFILE);
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);

  // After sign-in, the backend's copy of the profile and search settings wins over this browser's.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([getProfile(), getSearchSettings()])
      .then(([serverProfile, serverSettings]) => {
        if (cancelled) return;
        if (serverProfile) setProfile({ ...EMPTY_PROFILE, ...serverProfile });
        if (serverSettings) setSettings((s) => ({ ...DEFAULT_SETTINGS, ...s, ...serverSettings }));
      })
      .catch(() => {
        /* keep the local copy; pages show their own errors when saving */
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [user?.id, setProfile, setSettings]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const value = useMemo(
    () => ({ settings, setSettings, profile, setProfile, loading }),
    [settings, setSettings, profile, setProfile, loading],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
