# Frontend (`dashboard/`)

A Next.js **16.3.6** / React **19.2.8** app deployed on Vercel with root directory `dashboard`. It has no CSS framework (plain CSS in `app/styles/`) and no client-side data store. Every piece of data comes from n8n through the server routes in `app/api/`.

> Next.js 16 is newer than many tutorials. Before changing framework APIs, read `dashboard/node_modules/next/dist/docs/`.

## Commands

```bash
cd dashboard
npm ci
npm run dev         # http://localhost:3000, binds 0.0.0.0
npm run typecheck   # tsc --noEmit; run after every edit
npm run build       # typecheck + next build
node --test tests/*.test.cjs   # from repo root: node --test dashboard/tests/*.test.cjs
```

Result on 2026-11-12: install, typecheck and build passed. 53/53 server-lib tests passed.

## Pages

| URL | File | What it is |
| --- | --- | --- |
| `/` | `app/page.tsx` → `components/landing/Landing.tsx` | Public product page. Its interactive examples (fit simulator, deck carousel) are illustrative and call no API. `robots: noindex` |
| `/workspace` | `app/workspace/page.tsx` → `components/Dashboard.tsx` | The team workspace, behind the team password |
| `/proposals` | `app/proposals/page.tsx` → `components/ProposalWorkspace.tsx` | The separate proposal studio. It renders "unavailable" unless the three studio flags are set |
| anything else | `app/not-found.tsx` | Branded 404 |

## Workspace components

`Dashboard.tsx` (403 lines) owns sign-in, polling, the selected lead and actions. Views live in `components/workspace/`:

| Component | Shows |
| --- | --- |
| `Shell.tsx` | Sidebar, top bar, `LockScreen` (password form) |
| `OverviewView.tsx`, `TrendChart.tsx` | Summary cards and chart, computed from the returned leads |
| `../Discovery.tsx` | Opportunities list (saved candidates), complete-details form, add to pipeline |
| `PipelineView.tsx`, `LeadTable.tsx` | Search, sort and filter of pipeline leads |
| `LeadView.tsx` | Lead detail: overview, requirement matrix, evidence, research (`../ProspectResearchPanel.tsx`) |
| `../AcceptanceDialog.tsx` | Accept with comments, priorities and exclusions |
| `ProposalsView.tsx`, `ProposalRail.tsx`, `LiveProposalPanel.tsx` | Proposal status, PDF preview, downloads, retry |
| `FieldsToComplete.tsx` | Bracket fields the team must fill in; exports `a_completer.md` |
| `CanvaActions.tsx` | Open, check and sync with Canva (only when `OLIVESOFT_N8N_CANVA=1`) |
| `../Knowledge.tsx` | Knowledge library: upload by family, list, search |
| `ActivityView.tsx` | Saved jobs timeline |
| `NewTenderModal.tsx` | Add an opportunity by form or by file |
| `ThemeToggle.tsx` | Light/dark, saved in `localStorage` key `olivesoft-theme` |

The studio uses `ProposalWorkspace.tsx` and `ProposalReviewPanel.tsx`.

## How authentication works

1. The user types the team password into `LockScreen` (workspace) or the studio form.
2. The browser POSTs it to `/api/proposals/session`. The server compares it with `OLIVESOFT_UPLOAD_TEAM_PASSWORD` using `timingSafeEqual`.
3. On success the server sets the cookie `olivesoft_proposal_session`:
   - HMAC-SHA256 of the expiry time, keyed with the password
   - `HttpOnly; SameSite=Strict; Path=/api; Max-Age=43200` (12 h)
   - `Secure` in production
4. Every other API route calls `authorized()` (`lib/n8n-server.ts`) or `withProposalSession()` (`lib/proposal-session.ts`). Both check the cookie. Any method other than GET or HEAD also needs a same-origin `Origin` header.
5. Brute-force throttle: 10 failed attempts per client IP per 15 minutes. The counter is held in memory on each Vercel instance, so the limit is not global.

Nothing in the browser holds a secret. `grep NEXT_PUBLIC` finds nothing. The n8n key is added on the server (`lib/n8n-server.ts:28`).

Older docs say the workspace sends an `x-olivesoft-upload-password` header. That is out of date: since commit `a0341b4` only the cookie is accepted.

## API routes

All routes run on the Node.js runtime. "Session" means the signed cookie check described above. n8n paths are relative to `<n8n origin>/webhook/`.

| Route | Methods | Session | Feature flag | n8n path (workflow) | Validation | Errors returned |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/proposals/session` | GET, POST, DELETE | Issues it | – | none | JSON with only `password`, ≤4 KiB | 401 `INVALID_SIGN_IN`, 429 `TOO_MANY_ATTEMPTS`, 503 |
| `/api/overview` | GET `?id=` | Yes | – | `olivesoft/v1/pipeline` (25), `lead` and `jobs` (08) | `id` is a UUID | 401, 404, 502 with a cause hint |
| `/api/opportunities` | GET | Yes | – | `olivesoft/v1/opportunities` (15), `olivesoft/v1/pipeline` (25) | – | 502 |
| `/api/opportunities/review` | POST | Yes | `ASYNC_INTAKE` | `olivesoft/v1/opportunities/review` (15) | UUID; title 4–100; org 2–80; summary 12–700; real ISO date; 1–50 requirements of 4–500 chars | 400, 409, 502 |
| `/api/opportunities/pipeline` | POST | Yes | – | `olivesoft/v1/opportunities/pipeline` (25) | Body exactly `{candidateId}` (UUID) | 400, 404, 409, 502 |
| `/api/opportunities/accept` | POST | Yes | – | `olivesoft/v1/opportunities/accept` (15 → 24) | UUID; comments ≤4000, priorities and exclusions ≤2000 | 400, 404, 409 with code, 502 |
| `/api/tenders` | POST (JSON or multipart) | Yes | `ASYNC_INTAKE` picks 00 or legacy 01 | `olivesoft/v1/intake` (00) or `tenders` (01) | As review, plus `source` enum and https `sourceUrl` ≤1000 chars. Rate limit 60 per 10 min | 400, 409, 429, 502 |
| `/api/tenders/uploads` | POST | Yes | – | `olivesoft/v1/tenders/uploads/initiate` (27) | `lib/tender-upload.ts` | 4xx, 502 |
| `/api/tenders/uploads/complete` | POST | Yes | – | `olivesoft/v1/tenders/uploads/complete` (27) | Upload ID only | 4xx, 502 |
| `/api/knowledge/status` | GET | **No** | – | none | – | Returns only `{configured: bool}` |
| `/api/knowledge/documents` | GET | Yes | – | `knowledge/documents` (08) | – | 502 |
| `/api/knowledge/upload` | POST multipart | Yes | – | full `OLIVESOFT_N8N_UPLOAD_URL` (12) | ≤4 MiB; pdf, docx or txt with matching MIME; `%PDF-` / `PK` magic bytes; DOCX zip bounds; sanitised file name | 400, 413, 415, 502, 504 |
| `/api/leads/[id]/research` | POST | Yes | – | `olivesoft/v1/actions/research` (09) | UUID, key `[A-Za-z0-9_-]{8,200}` | 400, 409, 502 |
| `/api/leads/[id]/draft` | POST | Yes | – | `olivesoft/v1/actions/draft/retry` (09) | Same | 409, 502 |
| `/api/leads/[id]/proposal` | GET `?kind=pdf\|pptx&variant=draft&disposition=inline` | Yes | – | `lead` (08) then `olivesoft/v1/proposals/workflow` download (22) | UUIDs; path, MIME, size, magic bytes and SHA-256 | 400, 404, 502 |
| `/api/leads/[id]/proposal` | POST | Yes | – | `olivesoft/v1/opportunities/proposal/retry` (15) | UUID | 409, 502 |
| `/api/leads/[id]/canva` | GET (`?check=1`), POST `{operation: open\|sync}` | Yes | `CANVA` | `olivesoft/v1/proposals/canva` (28) | UUID; proposal must be `ready` | 409 `PROPOSAL_NOT_READY`, 502, 503 |
| `/api/actions/retry` | POST | Yes | `ASYNC_INTAKE` | `olivesoft/v1/actions/retry` (09) | UUID; key 8–200 | 409, 502 |
| `/api/actions/generate` | POST | No | – | none | – | Always 410 `MOVED_TO_ACCEPT` |
| `/api/artifacts/[id]` | GET | Yes | – | `artifact/download` (08) | UUID; legacy bucket `olivesoft-proposals`; size ≤25 MiB; magic bytes. No SHA-256 check | 404, 502 |
| `/api/discovery` | GET `?source=ted\|tavily` | Yes | – | `tenders/discover/{source}` (13) | Rate limit 30 per 10 min | 429, 502. **No UI calls it** |
| `/api/proposals` | GET, POST | Cookie | `PROPOSAL_FOUNDATION` | `olivesoft/v1/proposals` (16) | `lib/proposal-proxy.ts` | 4xx, 503 |
| `/api/proposals/rfp` | POST | Cookie | `RFP_INGESTION` | `olivesoft/v1/proposals/rfp` (17) | UTF-8 TXT ≤256 KiB (`lib/rfp-proxy.ts`) | 4xx, 503 |
| `/api/proposals/workflow` | GET, POST | Cookie | `PROPOSAL_DELIVERY` | `olivesoft/v1/proposals/workflow` (22) | Operation `generate` or `retry`, UUID, body ≤16 KiB | 4xx, 502 `WORKFLOW_UNAVAILABLE_REFRESH_STATUS` |
| `/api/proposals/download` | GET | Cookie | `PROPOSAL_DELIVERY` | same, download | As lead download | 502 `ARTIFACT_UNAVAILABLE` |
| `/api/proposals/review` | GET, POST | Cookie | `PROPOSAL_REVIEW` | `olivesoft/v1/proposals/review` (23) | Operation `revise` | 4xx, 502 |

**When n8n is down:** every proxy has a timeout (20 s by default, 55 s for proposal workflow calls, 30 s for Storage fetches). It returns 502 with a generic message and logs the cause on the server. Without the three core env vars, routes return 503 and the workspace shows an "unavailable" screen with a Retry button. **There is no demo or fallback data.** `dashboard/tests/live-only.browser.cjs` enforces this.

## Environment variables (Vercel project `dashboard`, server-only)

| Variable | Required | Purpose |
| --- | --- | --- |
| `OLIVESOFT_UPLOAD_TEAM_PASSWORD` | Yes | Team password. Also the session HMAC key |
| `OLIVESOFT_N8N_UPLOAD_URL` | Yes | Must be `https://…/webhook/olivesoft/v1/knowledge/upload`. Its origin is reused for every other n8n call |
| `OLIVESOFT_N8N_UPLOAD_API_KEY` | Yes | Value of the n8n Header Auth credential, sent as header `api-key` |
| `OLIVESOFT_N8N_ASYNC_INTAKE` | Set to `1` | Durable intake (00), review and retry. Production uses `1` |
| `OLIVESOFT_N8N_PROPOSAL_FOUNDATION` | For studio | Studio create, list and get |
| `OLIVESOFT_N8N_RFP_INGESTION` | For studio | Studio TXT analysis |
| `OLIVESOFT_N8N_PROPOSAL_DELIVERY` | For studio | Studio generate and download |
| `OLIVESOFT_N8N_PROPOSAL_REVIEW` | Optional | Studio review panel |
| `OLIVESOFT_N8N_CANVA` | Optional | Canva buttons |

`OLIVESOFT_N8N_PROPOSALS`, `OLIVESOFT_SUPABASE_URL` and `OLIVESOFT_SUPABASE_ANON_KEY` appear in `.env.example` but **no runtime file reads them**. Leave them unset.

A flag only exposes a feature. It does not deploy the workflow behind it.

## Security headers

`next.config.ts` sets on every path:

- CSP: `default-src 'self'`, inline scripts allowed, `connect-src` including `https://*.supabase.co` for direct tender uploads
- HSTS: 2 years
- `X-Frame-Options: SAMEORIGIN`
- `nosniff`
- Referrer-Policy
- Permissions-Policy

## Known frontend issues

See [REVIEW_FINDINGS.md](REVIEW_FINDINGS.md): F-H1 (Next.js upgrade), F-L1 to F-L4, S-M1 (missing rate limits) and N-M2 (hard-coded Supabase origin in `app/api/artifacts/[id]/route.ts` and `lib/proposal-workflow-proxy.ts`).
