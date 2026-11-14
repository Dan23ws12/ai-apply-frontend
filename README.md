# AI Job Apply — Frontend

React + TypeScript + Vite frontend for the AI Job Apply project. It talks to `../ai-job-apply-backend`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
```

Copy `.env.example` to `.env` to configure:

| Variable | Default | Meaning |
|---|---|---|
| `VITE_USE_MOCKS` | `true` | Use in-browser mock data. Set to `false` to call the backend. |
| `VITE_API_URL` | `http://localhost:4000` | Backend URL. |

In mock mode any email and password logs you in, and saved/applied jobs are kept in `localStorage`.

## Pages

| Route | Page |
|---|---|
| `/` | Job search (home): search criteria (sent lower case), location, date posted, websites, work model, employment type |
| `/jobs/:jobId` | Job detail with full description, Save and Apply |
| `/applications` | Job applications: table of applied jobs with resume / cover letter links |
| `/applications/:jobId` | Application tab: AI resume + cover letter preview, download, upload, Apply |
| `/saved-jobs` | Saved jobs (applied jobs are removed automatically) |
| `/dashboard` | Analytics (under construction) |
| `/job-site-accounts` | Log in to supported job sites (LinkedIn, Glassdoor, Indeed) |
| `/profile` | Profile info and password change |
| `/settings` | Search size, rating limits, theme |
| `/login`, `/signup`, `/reset-password` | Auth pages (`/reset-password?token=…` sets a new password) |

## Behaviour notes

- **Job search website filter:** "All websites" is ticked by default and selects every site. Ticking any single site while "All websites" is ticked cancels "All" and keeps only that site. If no site is ticked, an error is shown and Search is disabled.
- **Date posted:** counted in calendar days including weekends — past week = 7, past 2 weeks = 14, past month = 30 days. Sent as `datePosted` plus a computed `postedAfter` ISO date (`null` for all time).
- **Ratings** (`src/constants.ts`): fraud likelihood 0–35 green, 36–79 yellow, 80+ red (the backend skips 80+). Resume match 65+ green, 40–64 yellow, under 40 red. A skipped/missing rating shows a dash.
- **Apply:** opens the job post in a new browser tab, then asks you to confirm you applied. Confirming moves the job to the applied table and removes it from saved jobs. Form pre-filling is not wired up yet.

## Code layout

```
src/
  api/client.ts        all backend calls (mock or real); TODO(backend) marks missing endpoints
  api/mockData.ts      mock jobs and generated documents
  context/             auth, saved/applied jobs, settings + profile state
  components/          layout, sidebar, job card, rating badge, multi-select dropdown, form helpers
  pages/               one file per page
  constants.ts         websites, filter options, rating colour bands
  types.ts             shared types (enum values match the backend Prisma enums)
```

## Backend endpoints still needed

- On-demand job search returning results (`POST /api/jobs/search` is assumed in `searchJobs`).
- Password reset (request + confirm) and change password.
- Document previews and uploads per job, and removing one job site's credentials.
- Saved / applied job lists (currently kept in the browser).
