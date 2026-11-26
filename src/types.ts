// Shared types. Enum values mirror the backend Prisma enums (ai-job-apply-backend/prisma/schema.prisma)
// so search requests can be sent to the API without translation.

export type SearchWebsite = 'LINKEDIN' | 'GLASSDOOR' | 'INDEED';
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
  /** Empty array is invalid: at least one website must be chosen. */
  websites: SearchWebsite[];
  /** Empty array means "any". */
  workModels: JobLocationType[];
  /** Empty array means "any". */
  employmentTypes: JobType[];
}

export interface JobSearchRequest extends JobSearchFilters {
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
  website: SearchWebsite | 'COMPANY_SITE' | 'OTHER';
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
}

export type DocumentKind = 'resume' | 'cover-letter';

export interface AppliedJob {
  job: Job;
  appliedAt: string;
  documents: ApplicationDocuments;
}
