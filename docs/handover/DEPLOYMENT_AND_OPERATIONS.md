# Deployment and operations

## Production topology

| Piece | Platform | Identifier (public config) |
| --- | --- | --- |
| Dashboard | Vercel project, root `dashboard`, framework Next.js | `https://olivesoft-lime.vercel.app` |
| Renderer | Vercel project, root `renderer` | `https://olivesoft-og6r.vercel.app/api/render` |
| n8n | Azure App Service (Sweden Central) | `n8n/deploy/production.json` → `n8nOrigin` |
| Database and Storage | Supabase project | `https://okhntgauzbumgidpuyvx.supabase.co` |
| Vectors | Qdrant Cloud (GCP europe-west3) | collection `olivesoft_knowledge` |
| Models | Google Gemini (embeddings), DeepSeek (chat) | – |
| Web search | Tavily; SerpApi (legacy) | – |
| Procurement data | TED, BOAMP, Find a Tender, HAICOP | – |
| Optional | Canva Connect (OAuth) | – |

## Configuration per platform

### Vercel `dashboard`

See [FRONTEND.md](FRONTEND.md#environment-variables-vercel-project-dashboard-server-only). Required: `OLIVESOFT_UPLOAD_TEAM_PASSWORD`, `OLIVESOFT_N8N_UPLOAD_URL`, `OLIVESOFT_N8N_UPLOAD_API_KEY`, `OLIVESOFT_N8N_ASYNC_INTAKE=1`. Studio: `OLIVESOFT_N8N_PROPOSAL_FOUNDATION=1`, `OLIVESOFT_N8N_RFP_INGESTION=1`, `OLIVESOFT_N8N_PROPOSAL_DELIVERY=1`. Optional: `OLIVESOFT_N8N_PROPOSAL_REVIEW=1`, `OLIVESOFT_N8N_CANVA=1`.

### Vercel `renderer`

`OLIVESOFT_RENDERER_TOKEN`: at least 24 random characters, the same value as in the n8n credential.

### n8n (Azure App Service settings)

These are standard n8n settings that this project depends on. Check each one on the instance; this review could not read them.

| Setting | Why |
| --- | --- |
| `N8N_ENCRYPTION_KEY` | Decrypts stored credentials. **Back it up separately** |
| `GENERIC_TIMEZONE=Africa/Tunis` | The 06:00 scan time |
| `WEBHOOK_URL` = public https origin | Correct production webhook URLs |
| Persistent database for n8n itself (not SQLite on ephemeral disk) | Workflows, credentials and execution history survive restarts |
| Execution data pruning (`EXECUTIONS_DATA_PRUNE=true`, `EXECUTIONS_DATA_MAX_AGE`) | Keeps the n8n database small |
| `$env` access is denied on this host | This is why URLs are written into the exports |

Credentials: see the [rebinding checklist](N8N_WORKFLOWS.md#credential-rebinding-checklist-after-import-into-an-n8n-instance).

### Supabase

Database from the migrations ([DATABASE.md](DATABASE.md)). Four **private** buckets. Storage CORS must allow the dashboard origin for `PUT` (direct tender upload, workflow 27).

## Fresh install from zero

Every step below was either run locally on 2026-11-12 (marked ✅) or could not be tested without cloud accounts (marked ☐). The ☐ steps are written from the code and the existing runbooks.

1. ✅ **Prerequisites:** Node 22.8+, npm, Git, PostgreSQL 16+ client tools (or Docker), Python 3 and Poppler for PDF checks.
2. ✅ **Clone and install:**
   ```bash
   npm ci --prefix dashboard
   npm ci --prefix renderer
   ```
3. ✅ **Run local checks:**
   ```bash
   npm run typecheck --prefix dashboard
   npm run build --prefix dashboard
   (cd renderer && npm test)
   node --test n8n/tests/*.test.js
   node --test dashboard/tests/*.test.cjs
   ```
   On Windows, the n8n run rewrites some exports' line endings (G-L3). Run `git checkout -- n8n/workflows/` afterwards.
4. ✅ **Check the database chain on a throwaway cluster** (no Docker needed):
   ```bash
   PG_BIN="/path/to/pg/bin" bash db/tests/run_part1.sh
   ```
5. ☐ **Create the Supabase project** (EU region). In the SQL editor, run every file in `db/migration-manifest.json` order (baseline first) **once**. Supabase already provides `auth`, `storage`, `anon`, `authenticated` and `extensions.pgcrypto`.
6. ☐ **Create the buckets** that the migrations do not create: `olivesoft-knowledge` (private) and, only if old artifacts must be served, `olivesoft-proposals` (private) (O-H2). Add Storage CORS for the dashboard origin.
7. ☐ **Create a database login for n8n** and make it a member of `olivesoft_n8n`:
   ```sql
   create role olivesoft_n8n_login login password '<generated>' in role olivesoft_n8n;
   ```
8. ☐ **Create the Qdrant cluster.** In n8n, run the manual branch of `03_knowledge_ingestion` once to create `olivesoft_knowledge` (768-d, cosine) and its payload indexes.
9. ☐ **Deploy the renderer** to Vercel (root `renderer`), set `OLIVESOFT_RENDERER_TOKEN`, and check that `GET /api/render` returns `{"status":"ok"}`.
10. ☐ **Prepare the exports for this environment:** if the Supabase, Qdrant or renderer URLs differ from production, update the contracts and exporters, then run `node n8n/scripts/<exporter>.js` (N-M2).
11. ☐ **Set up n8n:** set the settings above, create the 10 credentials, and import the workflows (not 06 or 01). Remap Execute Workflow IDs and `errorWorkflow`, then publish in the order given in N8N_WORKFLOWS.md.
12. ☐ **Deploy the dashboard** to Vercel (root `dashboard`) with the env vars. Leave the studio and Canva flags off until their workflows are checked.
13. ☐ **Smoke test:**
    - `curl -i <n8n>/webhook/olivesoft/v1/pipeline` without a key → 401/403
    - sign in to `/workspace`
    - upload a TXT CV → it reaches `indexed` within a minute
    - add a manual opportunity → it moves through `detected` → `researched` → `matched`
    - accept it → PPTX and PDF download
14. ☐ **Validate config files:**
    ```bash
    node scripts/migration-manifest.mjs
    node scripts/validate-deployment.mjs n8n/deploy/production.json
    ```

## Deploying changes

| Change | Steps |
| --- | --- |
| Dashboard | PR into `dev`, then `main`. Vercel builds `main` automatically. Run `npm run typecheck` and `npm run build` first |
| Renderer | `npm test`, deploy, keep the URL stable (otherwise regenerate 21 and 22) |
| Workflow | Edit contract or exporter → run the exporter → tests → commit both. In n8n, compare the live graph, import or patch, rebind credentials, publish. One editor at a time |
| Migration | Test on a throwaway cluster. Read the live state first. Apply once in the Supabase SQL editor. Record it in `Truth.md` (no ledger yet, D-M1). Run the security advisor |

Deploy order when a change spans layers: **database → renderer → n8n → dashboard flags → dashboard**.

## Backups

| What | How | Status |
| --- | --- | --- |
| Postgres | Supabase daily backups; enable **PITR** on a paid plan | **Not verified** (O-H2) |
| Storage files | Not included in DB backups. Use a scheduled copy (`supabase storage cp` or S3-compatible sync) | **Not in place** |
| Qdrant | Collection snapshots (Qdrant Cloud backups) | **Not verified**. Fallback: re-index from Storage |
| n8n workflows | Exports in Git (`n8n/workflows/`); export again after any live edit | In place, but live and repo drift today (O-H1) |
| n8n credentials | `n8n export:credentials --all --encrypted` plus the encryption key, stored apart | **Not verified** |
| Vercel env vars | Kept in a password manager | Unknown |

Rehearse one full restore into a throwaway project at least once. Earlier synthetic dump and restore timings (3–27 s, November 2) are not production RPO or RTO figures.

## Monitoring

What exists today: `pipeline_errors` (from 10), `pipeline_jobs` states, the dashboard Activity view, n8n execution history, and Vercel function logs. **There is no alerting** (O-M1). Minimum to add:

```sql
-- Daily health query (read-only)
select
  (select count(*) from public.pipeline_errors where created_at > now() - interval '24 hours') as errors_24h,
  (select count(*) from public.pipeline_jobs where state='failed' and updated_at > now() - interval '24 hours') as failed_jobs_24h,
  (select count(*) from public.pipeline_jobs where state='running' and lease_until < now()) as stuck_jobs,
  (select max(last_seen_at) from public.opportunity_candidates) as last_scan_seen,
  (select count(*) from public.knowledge_documents where state <> 'indexed' and created_at < now() - interval '1 hour') as stuck_uploads;
```

Alert when `last_scan_seen` is more than 26 h old, `stuck_jobs > 0`, or `errors_24h` jumps.

## Troubleshooting

| Symptom | Likely cause | Check / fix |
| --- | --- | --- |
| Workspace shows "unavailable" | Missing or invalid env var. `OLIVESOFT_N8N_UPLOAD_URL` must be https and end in `/webhook/olivesoft/v1/knowledge/upload` | Vercel env vars; `/api/knowledge/status` shows whether they are set |
| "The team password is incorrect" | Wrong password, or password changed | Vercel variable |
| "Too many attempts" | 10 failures in 15 min from this IP | Wait 15 min |
| 502 "n8n rejected the dashboard API key" | Key mismatch | Compare the Vercel value with the n8n credential |
| 502 "webhook was not found" | Workflow not published, or wrong origin | n8n → workflow → Active |
| Upload stays "indexing" | Ingestion failed: scanned PDF, Gemini or Qdrant error (R-M1) | n8n executions of 03; `pipeline_errors` |
| Lead stuck at `detected` | Runner not running, or job failed 3 times | n8n 07 executions; `select * from pipeline_jobs where lead_id=…`; Retry in the UI |
| No new opportunities in the morning | 14 did not run (restart) or a source was down | n8n executions of 14; run it manually |
| `OCR_REQUIRED` | Scanned PDF | Supply a text PDF, DOCX or TXT |
| File picker fails at upload | Workflow 27 not published, migration 031 missing, or Storage CORS (O-H1) | Publish 27; CORS |
| Template 2.1.0 output looks like the old outline | Live 19 is older than the repo (O-H1) | Import 19 |
| Generation timed out | Long DeepSeek call | Refresh status first; then Retry (idempotent) |
| `TEXT_OVERFLOW` / capacity error | Content too long for the layout | Edit guidance or slide, then regenerate |
| Download fails for a large file | Vercel 4.5 MB response limit (F-L1) | Keep renderer limits; avoid large Canva exports |

## Costs (orders of magnitude; check current provider prices)

| Item | Driver | Note |
| --- | --- | --- |
| Vercel (2 projects) | Hobby or Pro plan | Pro is needed for commercial use and longer function durations |
| Azure App Service for n8n | Instance size | Always on; the scheduler needs it running |
| Supabase | Plan (PITR needs a paid plan) | Storage is small (MB to GB) |
| Qdrant Cloud | Cluster size | Corpus is tiny today (66 points) |
| DeepSeek | Tokens: scan extraction, judgments, content | Largest variable cost. Set a cap |
| Gemini embeddings | Chunks indexed plus queries | Low |
| Tavily | Requests per research | Set a plan limit |
| SerpApi | Only workflow 13 | Can be cancelled if 13 is retired |
| Canva | Connect app | Optional |
