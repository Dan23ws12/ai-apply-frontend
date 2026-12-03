# AI Job Apply — Frontend

React + TypeScript + Vite frontend for the AI Job Apply project. It talks to `../ai-job-apply-backend`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm test           # unit tests (Vitest)
```

Copy `.env.example` to `.env` to configure:

| Variable | Default | Meaning |
|---|---|---|
| `VITE_USE_MOCKS` | `true` | Use in-browser mock data. Set to `false` to call the backend. |
| `VITE_API_URL` | `http://localhost:4000` | Backend URL. |

In mock mode any email and password logs you in, and saved/applied jobs are kept in `localStorage`. With the backend, they're stored on the server.

Job lists (Job Search, Past Jobs, Saved Jobs and the applied jobs table) show 10 jobs per page with a pager underneath. The page is kept in the URL (`?page=2`).

## Pages

| Route | Page |
|---|---|
| `/` | Job search (home): search criteria (sent lower case), location, date posted, websites, work model, employment type |
| `/jobs/:jobId` | Job detail with full description, Save and Apply |
| `/applications` | Job applications: table of applied jobs with resume / cover letter links |
| `/applications/:jobId` | Application tab: AI resume + cover letter preview, download, upload, Apply |
| `/saved-jobs` | Saved jobs (applied jobs are removed automatically) |
| `/dashboard` | Analytics (under construction) |
| `/spending` | AI token usage, job search requests and estimated cost (Chart.js) |
| `/job-site-accounts` | Log in to supported job sites (LinkedIn, Glassdoor, Indeed) |
| `/profile` | Profile info and password change |
| `/settings` | Search size, rating limits, theme |
| `/login`, `/signup`, `/reset-password` | Auth pages (`/reset-password?token=…` sets a new password) |

## Behaviour notes

- **Job search website filter:** "All websites" is ticked by default and selects every site. Ticking any single site while "All websites" is ticked cancels "All" and keeps only that site. If no site is ticked, an error is shown and Search is disabled.
- **Date posted:** counted in calendar days including weekends — past week = 7, past 2 weeks = 14, past month = 30 days. Sent as `datePosted` plus a computed `postedAfter` ISO date (`null` for all time).
- **Ratings** (`src/constants.ts`): fraud likelihood 0–35 green, 36–79 yellow, 80+ red (the backend skips 80+). Resume match 65+ green, 40–64 yellow, under 40 red. A skipped/missing rating shows a dash.
- **Apply:** opens the job post in a new browser tab, then asks you to confirm you applied. Confirming moves the job to the applied table and removes it from saved jobs. Form pre-filling is not wired up yet.

## Spending page

Reads the backend's `/api/spending` routes (`token-usage`, `search-usage`, `summary`) and aggregates the raw rows in the browser, so every chart can be split by usage type (fraud rating, match rating, resume tailoring, cover letter, form answers). Charts: total tokens over time, average tokens per application over time, job requests over time (by provider), cumulative estimated cost, cost by usage type, cost by model, and monthly budget / search-credit meters. Ranges up to 31 days are shown per day, longer ranges per week. Every chart has a table view. Chart colours come from the `--series-*` tokens in `index.css`, which have separate light and dark values.

Two cards at the top show the total spent on API calls in **CAD** for the current month and the current year (2 decimals), split into Claude API (estimated from token usage, `/api/spending/token-usage/totals?by=month`) and job search APIs (payments recorded for `JOB_SEARCH` services, `/api/spending/payments`, counted in the month their period starts). USD is converted with the rate set in Settings (default 1 USD = 1.40 CAD); payments in other currencies are left out and flagged. These cards ignore the date-range filter. All other amounts on the page are in US$.

"Average per application" counts token rows that have an `applicationId`; rows without one are left out of that chart.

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

## Backend connection

With `VITE_USE_MOCKS=false` every page uses the backend (`ai-job-apply-backend`, commit `dc49ee2` or later):

| Frontend | Backend |
|---|---|
| Login, sign up, sign out, sign out of all devices | `POST /api/auth/login`, `/register`, `/logout`, `/logout-all` |
| Reset password page (`/reset-password?token=…`, the link `PASSWORD_RESET_URL` points to) | `POST /api/auth/password-reset/request`, `/password-reset/confirm` |
| Profile: name, details, change password | `PATCH /api/users/me`, `GET`/`PUT /api/users/me/profile`, `POST /api/auth/change-password` |
| Settings: jobs / pages per search | `GET`/`PATCH /api/users/me/settings` |
| Job site accounts | `GET /api/users/me/credentials`, `PUT`/`DELETE /api/users/me/credentials/:site` |
| Job search | `POST /api/jobs/search` (the `X-Search-Warning` header is shown as a banner) |
| Job detail | `GET /api/jobs/:id` |
| Saved jobs | `GET /api/jobs/saved`, `PUT`/`DELETE /api/jobs/:id/saved` |
| Applied jobs, "I applied" | `GET /api/jobs/applied`, `POST /api/jobs/:id/applied` |
| Resume / cover letter previews, create, upload, use AI version | `GET /api/jobs/:id/documents`, `POST /api/jobs/:id/documents`, `POST`/`DELETE /api/jobs/:id/documents/:kind` |
| Spending | `/api/spending/*` |

A 401 from the API (expired session, or signed out from another device) signs the browser out.

Still not supported by the backend, so the frontend doesn't offer them:
- Changing the sign-in email (shown read-only on the Profile page).
- Storing the rating limits and theme on the Settings page (kept in the browser), and the USD→CAD rate.
- Opening the pre-filled application form (`POST /api/jobs/:id/autofill` exists but isn't wired to the Apply button yet).
- Listing signed-in devices (`GET /api/auth/sessions` exists; the Profile page only offers "Sign out of all devices").
