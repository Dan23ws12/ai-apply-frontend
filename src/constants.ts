import type { DatePostedRange, JobLocationType, JobType } from './types';

export const APP_NAME = 'AI Job Apply';

/**
 * How long the Job Search page keeps its last results for a page reload, counted from when the
 * search ran. Leaving the page drops them sooner; ratings are refreshed from the backend on reload.
 */
export const SEARCH_RESULTS_CACHE_TTL_MINUTES = 60;

export interface Option<T extends string> {
  value: T;
  label: string;
}

// Job sites aren't listed here: they come from the backend (context/JobSitesContext.tsx).

export const DATE_POSTED_OPTIONS: (Option<DatePostedRange> & { days: number | null })[] = [
  { value: 'PAST_WEEK', label: 'Past week', days: 7 },
  { value: 'PAST_2_WEEKS', label: 'Past 2 weeks', days: 14 },
  { value: 'PAST_MONTH', label: 'Past month', days: 30 },
  { value: 'ALL_TIME', label: 'All time', days: null },
];

export const WORK_MODEL_OPTIONS: Option<JobLocationType>[] = [
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'REMOTE', label: 'Remote' },
  { value: 'ON_SITE', label: 'On-site' },
];

export const EMPLOYMENT_TYPE_OPTIONS: Option<JobType>[] = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PERMANENT', label: 'Permanent' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'TEMPORARY', label: 'Temporary' },
  { value: 'INTERNSHIP', label: 'Internship' },
];

/**
 * Rating colour bands.
 * Fraud: the backend skips jobs rated 80+, so 80+ is red.
 * Match: 65+ is a strong match (the backend's example minMatchRating).
 */
export const FRAUD_BANDS = { greenMax: 35, yellowMax: 79 };
export const MATCH_BANDS = { greenMin: 65, yellowMin: 40 };

/** Labels for values the backend can return that aren't filter options. */
const EXTRA_LABELS: Record<string, string> = {
  UNKNOWN: 'Not specified',
  OTHER: 'Other',
};

export function labelFor<T extends string>(options: Option<T>[], value: string): string {
  return options.find((o) => o.value === value)?.label ?? EXTRA_LABELS[value] ?? value;
}

/**
 * Suggestions while typing a skill (the chip input's datalist), so names stay consistent
 * ("PostgreSQL", not "postgress"). Anything else can still be typed.
 */
export const SKILL_SUGGESTIONS = [
  'Python', 'JavaScript', 'TypeScript', 'Java', 'C#', 'C++', 'Go', 'Ruby', 'PHP', 'Kotlin', 'Swift', 'R', 'SQL',
  'HTML', 'CSS', 'React (React.js, ReactJS)', 'Angular', 'Vue.js', 'Next.js', 'Node.js', 'Express', 'Django', 'Flask',
  'FastAPI', 'Spring Boot', '.NET', 'REST APIs', 'GraphQL', 'PostgreSQL', 'MySQL', 'SQL Server', 'MongoDB', 'Redis',
  'Docker', 'Kubernetes', 'AWS', 'Azure', 'Google Cloud', 'Terraform', 'CI/CD', 'GitHub Actions', 'Git', 'GitHub',
  'Jira', 'Confluence', 'Agile', 'Scrum', 'Linux', 'Bash', 'Excel', 'Power BI', 'Tableau', 'Looker', 'pandas',
  'NumPy', 'scikit-learn', 'Apache Spark', 'Airflow', 'dbt', 'Snowflake', 'BigQuery', 'ETL', 'Data modelling',
  'Statistics', 'A/B testing', 'Requirements gathering', 'User stories', 'Process mapping', 'BPMN', 'UML', 'Visio',
  'Stakeholder management', 'Microsoft Office', 'Word', 'Outlook', 'PowerPoint', 'Google Workspace', 'QuickBooks',
  'Salesforce', 'HubSpot', 'Customer service', 'Data entry', 'Scheduling', 'Bookkeeping', 'Cash handling',
];
