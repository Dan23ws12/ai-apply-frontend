import type { ReactNode } from 'react';
import { MultiSelectDropdown } from './MultiSelectDropdown';
import { DATE_POSTED_OPTIONS, EMPLOYMENT_TYPE_OPTIONS, WORK_MODEL_OPTIONS } from '../constants';
import { useJobSites } from '../context/JobSitesContext';
import type { DatePostedRange, JobSearchFilters } from '../types';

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
  // The sites come from the backend; nothing in the frontend lists them.
  const { sites, loading: sitesLoading } = useJobSites();
  const siteOptions = sites.map((s) => ({ value: s.value, label: s.label }));
  return (
    <div className="filters">
      <label className="field">
        <span className="field-label">Location</span>
        <input
          type="text"
          placeholder="e.g. Toronto, ON"
          value={filters.location}
          onChange={(e) => onChange({ location: e.target.value })}
        />
      </label>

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

      <MultiSelectDropdown
        label="Work model"
        options={WORK_MODEL_OPTIONS}
        selected={filters.workModels}
        onChange={(workModels) => onChange({ workModels })}
      />

      <MultiSelectDropdown
        label="Employment type"
        options={EMPLOYMENT_TYPE_OPTIONS}
        selected={filters.employmentTypes}
        onChange={(employmentTypes) => onChange({ employmentTypes })}
      />

      {children}
    </div>
  );
}
