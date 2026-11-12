# Security

## What we protect

| Asset | Where | Why it matters |
| --- | --- | --- |
| CVs and project references (personal data) | Storage `olivesoft-knowledge`, Qdrant payload `text`, `knowledge_documents` | GDPR; employees' data |
| Proposals and pricing guidance | Storage `olivesoft-proposal-private`, `proposal_private.*` | Commercially sensitive |
| Service keys | n8n credentials, Vercel env vars | Give full access to data and paid APIs |
| Provider budgets | DeepSeek, Tavily, Gemini, SerpApi accounts | Direct cost |
| Tender and buyer research | `leads`, `prospects`, `opportunity_*` | Low sensitivity; may hold contact names |

## Threat model (short)

| Threat | Entry point | Controls in place | Gaps (finding) |
| --- | --- | --- | --- |
| Outsider guesses the team password | `/api/proposals/session` | `timingSafeEqual`; 10 failures per IP per 15 min; HttpOnly, SameSite=Strict, Secure cookie; 12 h expiry | Throttle is per instance; one shared password; no MFA (S-H2, F-L3) |
| Outsider calls n8n directly | `<n8n>/webhook/*` | Header Auth on every webhook (n8n audit 2026-11-04: no unauthenticated webhook) | One key for everything (S-H1) |
| Insider or ex-staff keeps access | Password or cookie | Rotating the password invalidates all sessions | No per-user revocation or audit (S-H2) |
| CSRF from another site | State-changing routes | SameSite=Strict, and a same-origin `Origin` check on non-GET | – |
| XSS | Dashboard | React escaping; CSP `default-src 'self'`; only https links are rendered (LeadView) | `'unsafe-inline'` scripts (F-L2) |
| Clickjacking | Dashboard | `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'` | – |
| Malicious upload | Knowledge and tender uploads | Size caps; MIME, extension and magic-byte checks; DOCX zip-bomb bounds (`lib/zip-bounds.ts`); file-name sanitising; private buckets | No antivirus scan |
| Path traversal / SSRF | Download proxies | Fixed Storage origin, exact path regex, `redirect: "error"`, UUID-only IDs, no caller-supplied URLs | Supabase origin hard-coded (N-M2) |
| SQL injection | n8n Postgres nodes | 83 of 91 nodes use `$1` parameters; the other 8 take no input; dashboard sends UUIDs only | – |
| Prompt injection | Tender text, web pages, user guidance | "Untrusted data" prompts; verbatim-quote checks on requirements, research and judgments; output screening for contacts and injection-like claims | Agent 02 can still be steered within its 6 steps (A-M1) |
| Cost abuse | Accept, research and retry routes | Idempotency keys; one generation claim per lead | No rate limit on those routes (S-M1); no per-run cap in scan (E-M1) |
| Vulnerable dependencies | Next.js | Lockfiles; CI | `next@16.3.6` advisories (F-H1) |
| Secret leakage in Git | Repo | `.gitignore` covers `.env*`, `.vercel/`, `.next/`; exports are credential-free; scan of tree + 238 commits found nothing | Untracked personal files in repo root (G-L5) |

## Secret handling

| Secret | Lives in | Never in |
| --- | --- | --- |
| Team password | Vercel `OLIVESOFT_UPLOAD_TEAM_PASSWORD` | Browser code, docs, chat |
| n8n webhook key | Vercel `OLIVESOFT_N8N_UPLOAD_API_KEY` + n8n credential `OLIVESOFT_N8N_UPLOAD_API_KEY` | `NEXT_PUBLIC_*`, exports |
| Supabase secret key | n8n credential `OliveSoft Supabase Storage` | Dashboard |
| Postgres password | n8n credential `Postgres account` | Anywhere else |
| DeepSeek, Gemini, Qdrant, Tavily, SerpApi keys | n8n credentials | Exports, URLs (SerpApi is the exception: query parameter by design) |
| Renderer token | Vercel `renderer` `OLIVESOFT_RENDERER_TOKEN` + n8n `OliveSoft Proposal Renderer` | – |
| Canva OAuth | n8n credential `canva` | – |
| n8n encryption key | Azure App Service setting `N8N_ENCRYPTION_KEY` | Must be backed up separately: without it, exported credentials cannot be decrypted |

`n8n/.env` (ignored) holds local copies used during development. Delete it, or keep it outside the repo folder.

### Rotation procedure (do this at handover)

1. **Team password:** change it in Vercel (`dashboard` project), then redeploy. All sessions end. Share the new password through a password manager.
2. **n8n webhook key:** generate 32+ random bytes. Update the n8n credential `OLIVESOFT_N8N_UPLOAD_API_KEY` and the Vercel variable, then redeploy the dashboard. Requests fail in the short gap between the two changes.
3. **Renderer token:** update Vercel `renderer` → redeploy → update the n8n credential.
4. **Provider keys:** create the new key in the provider console → update the n8n credential → revoke the old key.
5. **Supabase:** create a new secret key → update `OliveSoft Supabase Storage` → revoke the old one. Change the database password → update `Postgres account`.
6. Record the date of each rotation (not the values) in the operations log.

## Database access

On a database built from the repo: RLS is on for all 32 tables, no function is `SECURITY DEFINER`, every function's `search_path` is pinned, and `anon` and `authenticated` cannot execute any function or read any `public` table (migrations 030, 036, 037). **In production, check** that n8n logs in as a member of `olivesoft_n8n` and not as `postgres` (D-M2). Run the Supabase security advisor after every migration.

## Data protection (GDPR)

| Question | Current answer |
| --- | --- |
| What personal data? | CVs (names, experience, sometimes contact details); buyer contact names in notices; team guidance text |
| Where stored? | Supabase (region chosen when the project was created; **confirm it is in the EU**), Qdrant Cloud `europe-west3` (Frankfurt), n8n on Azure Sweden Central |
| Who can read it? | Anyone with the team password (through the UI), and anyone with the n8n key or the Supabase or Qdrant keys |
| Sent to third parties? | **Google Gemini** (chunk text for embeddings); **DeepSeek** (requirement judgments include CV excerpts; proposal content includes team and project evidence); **Tavily** (buyer names only) |
| Signed URL lifetime | 60 seconds (`expiresIn:60`) |
| Retention | None defined. Old knowledge versions, prospects, errors and generated files are kept indefinitely |
| Erasure | Manual only: delete Qdrant points by `document_id`, Storage objects of every version, `knowledge_documents` rows, and any proposal that quotes the person |

**The client must decide** (S-H3):

1. Is DeepSeek (a non-EU provider) acceptable for CV-derived text? If not, switch the n8n OpenAI-compatible credential and model names to an EU-hosted provider.
2. Sign or record DPAs with Supabase, Qdrant, Google, DeepSeek and Tavily.
3. Set retention periods (for example: superseded CV versions 90 days, rejected opportunities 1 year) and schedule the clean-up.
4. Tell employees their CVs are processed this way. Write the erasure procedure into the operations runbook.

## Deferred security work

Already listed in `docs/future-features.md` and `docs/security-remediation-plan.md`: individual accounts and roles, per-purpose keys, a global rate limiter (for example Upstash or Vercel KV), CSP nonces, alerting, and n8n editor access restrictions with SMTP account recovery.
