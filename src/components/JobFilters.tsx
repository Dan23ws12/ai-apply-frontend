import type { ReactNode } from 'react';
import { MultiSelectDropdown } from './MultiSelectDropdown';
import { DATE_POSTED_OPTIONS, EMPLOYMENT_TYPE_OPTIONS, WORK_MODEL_OPTIONS } from '../constants';
import { useJobSites } from '../context/JobSitesContext';
import type { DatePostedRange, JobLocationType, JobSearchFilters, JobType } from '../types';

// Filter fields shared by Job Search, Past Jobs (through JobFilters) and Job Applications.

export function LocationFilter({ value, onChange, maxLength }: { value: string; onChange: (v: string) => void; maxLength?: number }) {
  return (
    <label className="field">
      <span className="field-label">Location</span>
      <input type="text" placeholder="e.g. Toronto, ON" maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function WorkModelFilter({ selected, onChange }: { selected: JobLocationType[]; onChange: (v: JobLocationType[]) => void }) {
  return <MultiSelectDropdown label="Work model" options={WORK_MODEL_OPTIONS} selected={selected} onChange={onChange} />;
}

export function EmploymentTypeFilter({ selected, onChange }: { selected: JobType[]; onChange: (v: JobType[]) => void }) {
  return <MultiSelectDropdown label="Employment type" options={EMPLOYMENT_TYPE_OPTIONS} selected={selected} onChange={onChange} />;
}

/** The job sites as dropdown options (they come from the backend; nothing in the frontend lists them). */
export function useSiteOptions() {
  const { sites, loading } = useJobSites();
  return { options: sites.map((s) => ({ value: s.value, label: s.label })), loading };
}

/**
 * The job filter row shared by Job Search and Past Jobs: location, date posted,
 * job search websites (with "All websites"), work model and employment type.
 * `children` adds page-specific filters at the end of the row.
 */
export function JobFilters({
  filters,
  onChange,
  allWebsites,
  onAllWebsitesChange,
  children,
}: {
  filters: JobSearchFilters;
  onChange: (patch: Partial<JobSearchFilters>) => void;
  allWebsites: boolean;
  onAllWebsitesChange: (all: boolean) => void;
  children?: ReactNode;
}) {
  const { options: siteOptions, loading: sitesLoading } = useSiteOptions();
  return (
    <div className="filters">
      <LocationFilter value={filters.location} onChange={(location) => onChange({ location })} />

      <label className="field">
        <span className="field-label">Date posted</span>
        <select value={filters.datePosted} onChange={(e) => onChange({ datePosted: e.target.value as DatePostedRange })}>
          {DATE_POSTED_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>

      <MultiSelectDropdown
        label="Job search website"
        options={siteOptions}
        selected={allWebsites ? siteOptions.map((o) => o.value) : filters.websites}
        onChange={(websites) => onChange({ websites })}
        allLabel="All websites"
        allSelected={allWebsites}
        onAllChange={onAllWebsitesChange}
        placeholder={sitesLoading ? 'Loading…' : 'None selected'}
        invalid={!allWebsites && filters.websites.length === 0}
      />

      <WorkModelFilter selected={filters.workModels} onChange={(workModels) => onChange({ workModels })} />
      <EmploymentTypeFilter selected={filters.employmentTypes} onChange={(employmentTypes) => onChange({ employmentTypes })} />

      {children}
    </div>
  );
}
