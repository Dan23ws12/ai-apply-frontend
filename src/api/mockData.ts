import type { ApplicationDocuments, Job, JobSitesInfo, StatusOptions } from '../types';

/** Mock mode only: stands in for GET /api/job-sites (the real list lives in the backend). */
export const MOCK_JOB_SITES: JobSitesInfo = {
  sites: [
    { value: 'LINKEDIN', label: 'LinkedIn', kind: 'board' },
    { value: 'INDEED', label: 'Indeed', kind: 'board' },
    { value: 'GLASSDOOR', label: 'Glassdoor', kind: 'board' },
    { value: 'COMPANY_SITE', label: 'Company career site', kind: 'company' },
  ],
  loginSites: ['LINKEDIN', 'GLASSDOOR', 'INDEED'],
  otherLabel: 'Other site',
};

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000 - 3 * 60 * 60 * 1000).toISOString();

const loremDescription = (role: string, company: string, extra: string) => `About the role
${company} is looking for a ${role} to join a growing team. ${extra}

What you'll do
• Design, build and maintain features used by thousands of customers
• Work closely with product, design and QA in two-week sprints
• Write clean, tested code and take part in code reviews
• Help investigate and fix production issues

What we're looking for
• A degree in Computer Science, Engineering or a related field, or equivalent experience
• Experience with at least one modern language (TypeScript, Python, Java or C#)
• Familiarity with Git, REST APIs and SQL databases
• Clear written and spoken communication

Nice to have
• Cloud experience (AWS, Azure or GCP)
• Exposure to CI/CD and containers

Benefits
• Health and dental coverage from day one
• Learning budget and mentorship program
• Flexible hours`;

/** Mock mode only: the same statuses and rules the backend's GET /api/jobs/status-options sends. */
export const MOCK_STATUS_OPTIONS: StatusOptions = {
  notesMaxLength: 1000,
  statuses: [
    { value: 'APPLIED', label: 'Applied', dateField: null, dateRequired: false, dateRule: null, dateLabel: null, dateHint: null },
    { value: 'INTERVIEWING', label: 'Interviewing', dateField: 'interviewDate', dateRequired: true, dateRule: 'future', dateLabel: 'Interview date', dateHint: 'An approximate date is fine. It must be after today.' },
    { value: 'OFFER', label: 'Offer', dateField: 'offerDate', dateRequired: false, dateRule: 'appliedToToday', dateLabel: 'Offer date (optional)', dateHint: 'After the day you applied, and not later than today.' },
    { value: 'REJECTED', label: 'Rejected', dateField: 'rejectionDate', dateRequired: true, dateRule: 'appliedToToday', dateLabel: 'Rejection date', dateHint: 'After the day you applied, and not later than today.' },
    { value: 'WITHDRAWN', label: 'Withdrawn', dateField: null, dateRequired: false, dateRule: null, dateLabel: null, dateHint: null },
    { value: 'ATTAINED', label: 'Got the job', dateField: 'startDate', dateRequired: false, dateRule: 'afterApplied', dateLabel: 'Start date (optional)', dateHint: 'After the day you applied. It can be in the future.' },
  ],
};

export const MOCK_JOBS: Job[] = [
  {
    id: 'job-1', companyName: 'Northwind Labs', positionName: 'Junior Software Engineer', location: 'Toronto, ON',
    workModel: 'HYBRID', employmentType: 'FULL_TIME', website: 'LINKEDIN', postedAt: daysAgo(1), salary: '$70,000 – $85,000',
    description: loremDescription('Junior Software Engineer', 'Northwind Labs', 'You will work on our customer-facing web platform built with React and Node.js.'),
    applyUrl: 'https://www.linkedin.com/jobs/', fraudRating: 8, matchRating: 86,
  },
  {
    id: 'job-2', companyName: 'Maple Fintech', positionName: 'Entry Level Software Developer', location: 'Toronto, ON',
    workModel: 'ON_SITE', employmentType: 'FULL_TIME', website: 'GLASSDOOR', postedAt: daysAgo(3), salary: '$65,000 – $78,000',
    description: loremDescription('Entry Level Software Developer', 'Maple Fintech', 'Our payments team builds secure services in Java and Spring Boot.'),
    applyUrl: 'https://www.glassdoor.ca/Job/', fraudRating: 22, matchRating: 71,
  },
  {
    id: 'job-3', companyName: 'QuickHire Global', positionName: 'Remote Software Engineer – Immediate Start', location: 'Anywhere',
    workModel: 'REMOTE', employmentType: 'CONTRACT', website: 'INDEED', postedAt: daysAgo(2), salary: '$95/hour',
    description: loremDescription('Software Engineer', 'QuickHire Global', 'No interview needed. Send your banking details to get started today.'),
    applyUrl: 'https://ca.indeed.com/', fraudRating: 91, matchRating: null,
  },
  {
    id: 'job-4', companyName: 'Aurora Health', positionName: 'Software Engineer I', location: 'Mississauga, ON',
    workModel: 'HYBRID', employmentType: 'FULL_TIME', website: 'LINKEDIN', postedAt: daysAgo(9),
    description: loremDescription('Software Engineer I', 'Aurora Health', 'You will build clinical scheduling tools with C# and .NET.'),
    applyUrl: 'https://www.linkedin.com/jobs/', fraudRating: 12, matchRating: 54,
  },
  {
    id: 'job-5', companyName: 'Pixel & Pine', positionName: 'Frontend Developer (New Grad)', location: 'Remote (Canada)',
    workModel: 'REMOTE', employmentType: 'FULL_TIME', website: 'GLASSDOOR', postedAt: daysAgo(5), salary: '$68,000 – $80,000',
    description: loremDescription('Frontend Developer', 'Pixel & Pine', 'Our design-led studio builds React and TypeScript apps for retail clients.'),
    applyUrl: 'https://www.glassdoor.ca/Job/', fraudRating: 41, matchRating: 78,
  },
  {
    id: 'job-6', companyName: 'Cobalt Systems', positionName: 'Software Engineering Intern', location: 'Waterloo, ON',
    workModel: 'ON_SITE', employmentType: 'INTERNSHIP', website: 'LINKEDIN', postedAt: daysAgo(12),
    description: loremDescription('Software Engineering Intern', 'Cobalt Systems', 'A 4-month co-op on our embedded systems team (C++ and Python).'),
    applyUrl: 'https://www.linkedin.com/jobs/', fraudRating: 5, matchRating: 33,
  },
  {
    id: 'job-7', companyName: 'Harbour Logistics', positionName: 'Associate Software Engineer', location: 'Vancouver, BC',
    workModel: 'HYBRID', employmentType: 'TEMPORARY', website: 'INDEED', postedAt: daysAgo(20), salary: '$72,000',
    description: loremDescription('Associate Software Engineer', 'Harbour Logistics', 'A 12-month maternity-leave cover on our fleet tracking platform.'),
    applyUrl: 'https://ca.indeed.com/', fraudRating: null, matchRating: null,
  },
  {
    id: 'job-8', companyName: 'Lumen Analytics', positionName: 'Data Engineer – Entry Level', location: 'Toronto, ON',
    workModel: 'REMOTE', employmentType: 'FULL_TIME', website: 'LINKEDIN', postedAt: daysAgo(26),
    description: loremDescription('Data Engineer', 'Lumen Analytics', 'Build data pipelines with Python, Airflow and Snowflake.'),
    applyUrl: 'https://www.linkedin.com/jobs/', fraudRating: 18, matchRating: 62,
  },
  {
    id: 'job-9', companyName: 'Trillium Software', positionName: 'Part-time Software Developer', location: 'Ottawa, ON',
    workModel: 'REMOTE', employmentType: 'PART_TIME', website: 'GLASSDOOR', postedAt: daysAgo(45),
    description: loremDescription('Software Developer', 'Trillium Software', 'Help maintain our open-source accessibility toolkit 20 hours a week.'),
    applyUrl: 'https://www.glassdoor.ca/Job/', fraudRating: 27, matchRating: 69,
  },
  {
    id: 'job-10', companyName: 'Granite Cloud', positionName: 'Junior DevOps Engineer', location: 'Calgary, AB',
    workModel: 'ON_SITE', employmentType: 'CONTRACT', website: 'INDEED', postedAt: daysAgo(6), salary: '$45/hour',
    description: loremDescription('Junior DevOps Engineer', 'Granite Cloud', 'Automate infrastructure with Terraform, Kubernetes and GitHub Actions.'),
    applyUrl: 'https://ca.indeed.com/', fraudRating: 63, matchRating: 47,
  },
];

export function mockDocumentsFor(job: Job): ApplicationDocuments {
  const base = `${job.positionName}-${job.companyName}`.replace(/[\\/:*?"<>|]/g, ' ');
  return {
    resume: {
      fileName: `${base}.docx`,
      source: 'AI',
      previewText: `JANE DOE
Toronto, ON · jane.doe@example.com · linkedin.com/in/janedoe

SUMMARY
Entry-level software engineer tailored for the ${job.positionName} role at ${job.companyName}. Builds reliable, well-tested web applications and enjoys working in small, collaborative teams.

SKILLS
TypeScript · React · Node.js · Python · SQL · Git · REST APIs · Docker

EXPERIENCE
Software Developer Intern — Acme Corp (May 2025 – Aug 2025)
• Built 6 React components used across 3 internal tools, cutting page load time by 30%
• Wrote REST endpoints in Node.js/Express with 90% unit-test coverage

EDUCATION
B.Sc. Computer Science — University of Toronto (2025)`,
    },
    coverLetter: {
      fileName: `${base}.docx`,
      source: 'AI',
      previewText: `Dear Hiring Manager,

I am excited to apply for the ${job.positionName} position at ${job.companyName}. As a recent Computer Science graduate with hands-on experience building full-stack web applications, I am confident I can contribute to your team from day one.

During my internship at Acme Corp I built React components and Node.js services used by hundreds of employees every day. I enjoy turning unclear requirements into simple, dependable software, and I would bring that same care to ${job.companyName}.

Thank you for considering my application. I look forward to discussing how I can help.

Sincerely,
Jane Doe`,
    },
  };
}
