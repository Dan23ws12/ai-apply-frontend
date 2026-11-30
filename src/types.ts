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

export interface PastJobsResponse {
  items: Job[];
  total: number;
  page: number;
  pageSize: number;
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
