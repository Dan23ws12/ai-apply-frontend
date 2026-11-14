import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { UserProfile, UserSettings } from '../types';
import { usePersistentState } from './usePersistentState';

export const DEFAULT_SETTINGS: UserSettings = {
  jobsPerSearch: 10,
  pagesPerSearch: 1,
  minMatchRating: 60,
  maxFraudRating: 40,
  theme: 'system',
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
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = usePersistentState<UserSettings>('aja.settings', DEFAULT_SETTINGS);
  const [profile, setProfile] = usePersistentState<UserProfile>('aja.profile', EMPTY_PROFILE);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const value = useMemo(
    () => ({ settings, setSettings, profile, setProfile }),
    [settings, setSettings, profile, setProfile],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
