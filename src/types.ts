import type { Paged } from './utils/pagination';
// Shared types. Enum values mirror the backend Prisma enums (ai-job-apply-backend/prisma/schema.prisma)
// so search requests can be sent to the API without translation.

/**
 * A job site value (LINKEDIN, ZIPRECRUITER, COMPANY_SITE, ATS, ...). The list of sites and their
 * labels comes from the backend (GET /api/job-sites, see context/JobSitesContext.tsx), so the
 * frontend keeps no copy of it.
 */
export type SearchWebsite = string;

/** One supported job site, as GET /api/job-sites returns it. */
export interface JobSite {
  value: SearchWebsite;
  label: string;
  /** board = job board; company = the employer's careers site or its job portal (ATS). */
  kind: 'board' | 'company';
  description?: string;
}

export interface JobSitesInfo {
  /** Every site a search can be limited to, in display order. */
  sites: JobSite[];
  /** Sites a login can be saved for. */
  loginSites: SearchWebsite[];
  /** Label for jobs from a site not in `sites`. */
  otherLabel: string;
}
export type JobLocationType = 'HYBRID' | 'REMOTE' | 'ON_SITE';
export type JobType = 'FULL_TIME' | 'PERMANENT' | 'PART_TIME' | 'CONTRACT' | 'TEMPORARY' | 'INTERNSHIP';
export type DatePostedRange = 'PAST_WEEK' | 'PAST_2_WEEKS' | 'PAST_MONTH' | 'ALL_TIME';

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface UserProfile {
  phone: string;
  addressLine: string;
  city: string;
  region: string;
  country: string;
  postalCode: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  workAuthorization: string;
  requiresSponsorship: boolean;
  yearsOfExperience: string;
  desiredSalary: string;
  noticePeriod: string;
}

export interface UserSettings {
  jobsPerSearch: number;
  pagesPerSearch: number;
  minMatchRating: number;
  maxFraudRating: number;
  theme: 'system' | 'light' | 'dark';
  /** Canadian dollars per US dollar, used to show spending in CAD. */
  usdToCad: number;
}

export interface JobSearchFilters {
  location: string;
  datePosted: DatePostedRange;
  /**
   * Chosen sites when "All websites" isn't ticked (empty = none, which is invalid). While "All
   * websites" is ticked, requests leave the list out and the backend uses every site it supports.
   */
  websites: SearchWebsite[];
  /** Empty array means "any". */
  workModels: JobLocationType[];
  /** Empty array means "any". */
  employmentTypes: JobType[];
}

export interface JobSearchRequest extends Omit<JobSearchFilters, 'websites'> {
  /** Left out = every supported site. */
  websites?: SearchWebsite[];
  /** Always lower case. */
  query: string;
  /** ISO date of the oldest post to include, or null for all time. */
  postedAfter: string | null;
}

export interface Job {
  id: string;
  companyName: string;
  companyLogoUrl?: string;
  positionName: string;
  location: string;
  /** UNKNOWN when the post doesn't say. */
  workModel: JobLocationType | 'UNKNOWN';
  employmentType: JobType | 'OTHER' | 'UNKNOWN';
  /** COMPANY_SITE / OTHER when the job wasn't found on a supported job board. */
  /** The site the job was found on (OTHER for a site the app doesn't list). */
  website: SearchWebsite;
  postedAt: string; // ISO date
  salary?: string;
  description: string;
  applyUrl: string;
  /** 1-100, higher = more likely fraudulent. null = skipped / not rated. */
  fraudRating: number | null;
  /** 1-100, higher = better match. null = skipped / not rated. */
  matchRating: number | null;
  /** Set by the backend: the user's status for this job. */
  applicationStatus?: string;
  savedAt?: string | null;
  appliedAt?: string | null;
  /** When your search found the job. */
  foundAt?: string;
  /** When you marked it "Not interested" on Past Jobs. */
  dismissedAt?: string | null;
  /** The search that first found the job (null for jobs found before searches were recorded). */
  foundBy?: SearchRunRef | null;
  /** "Rate now" is refused until this time (rating failed twice in 24 hours). */
  ratingBlockedUntil?: string | null;
  /** True while a rating of this job is running; "Rate now" waits for it to finish. */
  ratingInProgress?: boolean;
  /** True while the resume and cover letter are being created. */
  documentsInProgress?: boolean;
  /** What kind of job this is (from the title, else the match rating); null when unknown. */
  positionType?: PositionType | null;
  /** "Don't ask again for this job" was chosen in the "no base resume for this type" warning. */
  skipResumeTypeWarning?: boolean;
  /** Status dates (YYYY-MM-DD) set on the Job Applications page. */
  interviewDate?: string | null;
  offerDate?: string | null;
  rejectionDate?: string | null;
  startDate?: string | null;
}

export interface SearchRunRef {
  id: string;
  query: string;
  location: string | null;
  createdAt: string;
}

/** One past search, with its request so it can be run again. */
export interface SearchRun extends SearchRunRef {
  params: Partial<JobSearchRequest>;
  resultCount: number;
  newJobCount: number;
}

export type PastJobsSort = 'match' | 'found' | 'posted';

/** Past Jobs filters: the Job Search filters, the keywords, and two extras. */
export interface PastJobsFilters extends JobSearchFilters {
  query: string;
  /** Only jobs first found by this search run. '' = any. */
  searchRunId: string;
  unratedOnly: boolean;
  /** Also list jobs you hid; they come back with dismissedAt set. */
  includeHidden: boolean;
}

export interface PastJobsResponse extends Paged<Job> {
  /** Jobs found before this date aren't listed. */
  since: string;
  windowMonths: number;
  /** Fraud limit used: jobs rated at or above it are hidden. */
  maxFraudRating: number;
  /** Jobs on this filter missing a match or fraud rating. */
  unratedCount: number;
}

export interface GeneratedDocument {
  fileName: string;
  /** Plain-text preview of the document. */
  previewText: string;
  /** Where the file can be downloaded from (backend URL or object URL for uploads). */
  url?: string;
  source: 'AI' | 'UPLOADED';
  /** MIME type of an uploaded file, used to pick a previewer. */
  mimeType?: string;
}

/** null = no document yet (not generated, or the job was skipped). */
export interface ApplicationDocuments {
  resume: GeneratedDocument | null;
  coverLetter: GeneratedDocument | null;
  /** Set while the AI is creating the resume and cover letter (from the page or a search run). */
  generation?: DocumentGeneration | null;
}

export interface DocumentGeneration {
  /** When creation started (ISO). */
  startedAt: string;
  /** When the backend stops it if it hasn't finished (ISO). */
  deadline: string;
  /** How long it usually takes, for "usually about …". */
  typicalSeconds: number;
}

export type DocumentKind = 'resume' | 'cover-letter';

export interface AppliedJob {
  job: Job;
  appliedAt: string;
  documents: ApplicationDocuments;
}

// ---------- Base resumes and skills lists (docs/base-resume-uploads-plan.md) ----------

export type PositionType = 'software_developer' | 'data_analyst' | 'business_analyst' | 'non_it';
export const POSITION_TYPES: PositionType[] = ['software_developer', 'data_analyst', 'business_analyst', 'non_it'];
export const POSITION_LABELS: Record<PositionType, string> = {
  software_developer: 'Software developer',
  data_analyst: 'Data analyst',
  business_analyst: 'Business analyst',
  non_it: 'Non-IT',
};

export type FormattingStatus = 'OK' | 'HAS_ISSUES' | 'KEPT_AS_IS' | 'UNKNOWN';

export interface PreviousBaseResume {
  id: string;
  file_name?: string | null;
  original_type?: string | null;
  uploaded_at?: string | null;
  /** replaced | deleted */
  reason?: string | null;
  removed_at?: string | null;
  restorable_until?: string | null;
}

export interface BaseResumeStatus {
  position_type: PositionType;
  label: string;
  uploaded: boolean;
  file_name?: string;
  original_type?: 'pdf' | 'docx' | null;
  uploaded_at?: string | null;
  sha256?: string;
  formatting_status?: FormattingStatus | null;
  name_mismatch?: boolean;
  notes?: string[];
  auto_fixes?: string[];
  previous: PreviousBaseResume[];
}

export interface CheckStage {
  id: 'file' | 'text' | 'layout' | 'name' | 'contact' | 'sections';
  label: string;
  status: 'passed' | 'failed' | 'not_checked';
  errors: { message: string; section?: string; line?: string }[];
}

export interface CheckReport {
  accepted: boolean;
  failed_stage: CheckStage['id'] | null;
  stages: CheckStage[];
  auto_fixes: string[];
  notes: string[];
  original_type?: 'pdf' | 'docx' | null;
}

export interface FormattingIssue {
  id: 'text_size' | 'heading_size' | 'name_size' | 'font' | 'bullet_style' | 'experience_order' | 'date_style'
    | 'rename_career_history' | 'split_bullets';
  label: string;
  found: unknown;
  suggested: unknown;
  severity?: 'strong' | 'normal';
  message?: string | null;
  not_bold?: string[];
}

export interface FormattingReview {
  has_issues: boolean;
  issues: FormattingIssue[];
  notes: string[];
  current_font: string | null;
  /** The document's sizes as they are (pt), for rows that aren't being changed. */
  current_sizes?: { name_size: number | null; heading_size: number | null; text_size: number | null };
  font_choices: string[];
  limits: { name: [number, number]; heading: [number, number]; text: [number, number]; min_heading_gap: number; step: number };
}

export interface FormattingChoices {
  font?: string;
  nameSize?: number;
  headingSize?: number;
  textSize?: number;
  bulletStyle?: 'round' | 'dash' | 'square';
  dateStyle?: 'short' | 'long';
  experienceOrder?: boolean;
  renameCareerHistory?: boolean;
  splitBullets?: number[];
}

export interface SkillsLists {
  all_positions: string[];
  by_position_type: Record<PositionType, string[]>;
}

// ---------- Skill placement rules (docs/base-resume-uploads-plan.md §17a, §17b) ----------

export type PlacementTargetType = 'section' | 'name' | 'entry';

export interface PlacementTarget {
  type: PlacementTargetType;
  /** An option's value from PlacementOptions (never typed by the user). */
  value: string;
  /** Filled in by the server when reading rules. */
  label?: string;
  /** True when the place is no longer in the resume (the rule needs review). */
  missing?: boolean;
}

export interface PlacementRule {
  id?: string;
  /** only: the skills may be added under these places and nowhere else. never: not under these places. */
  kind: 'only' | 'never';
  skills: string[];
  categories: string[];
  targets: PlacementTarget[];
  needs_review?: boolean;
}

export interface PlacementOption { value: string; label: string; section?: string; kind?: string }

/** The places a resume (or all resumes, for general rules) offers. */
export interface PlacementOptions {
  sections: PlacementOption[];
  names: PlacementOption[];
  entries: PlacementOption[];
}

export interface SkillCategory { id: string; label: string; skills: string[] }

export interface PlacementOverview {
  rules: { general: PlacementRule[]; by_position_type: Record<PositionType, PlacementRule[]> };
  options: { general: PlacementOptions; by_position_type: Partial<Record<PositionType, PlacementOptions>> };
  categories: SkillCategory[];
  limits: { rules: number; skills_per_rule: number; targets_per_rule: number };
}

export interface PlacementProblem { message: string; rules?: string[]; skill?: string }
export interface PlacementException { message: string; skill: string; winner: string; loser: string }

/** Statuses of a job you applied to (the backend's APPLIED_STATUSES). */
export type AppliedStatus = 'APPLIED' | 'INTERVIEWING' | 'OFFER' | 'REJECTED' | 'WITHDRAWN' | 'ATTAINED';
export type StatusDateField = 'interviewDate' | 'offerDate' | 'rejectionDate' | 'startDate';
/**
 * When a status's date may be: future = after today; afterApplied = after the day you applied;
 * appliedToToday = after the day you applied and not later than today.
 */
export type StatusDateRule = 'future' | 'afterApplied' | 'appliedToToday';

/** One status as GET /api/jobs/status-options describes it. */
export interface StatusOption {
  value: AppliedStatus;
  label: string;
  dateField: StatusDateField | null;
  dateRequired: boolean;
  dateRule: StatusDateRule | null;
  dateLabel: string | null;
  dateHint: string | null;
}

export interface StatusOptions {
  statuses: StatusOption[];
  /** Most characters a change's notes may have (the backend's STATUS_NOTES_MAX_LENGTH). */
  notesMaxLength: number;
}

/** PATCH /api/jobs/:id/status body: the status, its own date field (if any) and notes. */
export interface StatusChangeRequest {
  status: AppliedStatus;
  interviewDate?: string;
  offerDate?: string;
  rejectionDate?: string;
  startDate?: string;
  notes?: string;
}

export interface StatusHistoryItem {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  message: string | null;
  eventDate: string | null;
  notes: string;
  /** The notes as first written, when they were edited later. */
  originalNotes: string | null;
  notesEditedAt: string | null;
  source: 'USER' | 'AUTOFILL' | 'SYSTEM';
  createdAt: string;
}

/** GET /api/jobs/applied filters and sort (all optional; empty = no filter). */
export interface AppliedListQuery {
  company?: string;
  position?: string;
  location?: string;
  websites?: string[];
  workModels?: string[];
  employmentTypes?: string[];
  /** YYYY-MM-DD, the user's own days. */
  appliedFrom?: string;
  appliedTo?: string;
  status?: AppliedStatus;
  sort?: 'company' | 'position' | 'appliedAt' | 'match' | 'status';
  dir?: 'asc' | 'desc';
}

/** GET /api/jobs/applied/summary, for the dashboard. */
export interface AppliedSummary {
  counts: Record<AppliedStatus, number>;
  total: number;
  /** The next interviews (up to 10), soonest first. */
  upcomingInterviews: Job[];
  /** How many interviews are coming up in all. */
  upcomingCount: number;
}
