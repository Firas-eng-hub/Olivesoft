# Security remediation plan (from audit run 1)

Source: source-only security audit of commit `2da7c2a` (branch `dhiya`). Results: `C:\Users\dhiya\security-audit-skill\Olivesoft\run-1\` (REPORT.md, NEEDS-VALIDATION.md, findings.json).

No lead was confirmed as a vulnerability, because nothing could be executed and several depend on deployment facts. So every workstream below starts by validating the lead, then fixes it. The fixes are small and low-risk, so they can ship before validation finishes.

## Ground rules (from the repo's own guidelines)

- Work on branch `dhiya`; open PRs into `dev`; reviewed releases go to `main`. Reviewer rotation: Dhiya is reviewed by Nour.
- Generated workflows (14, 17, 03, 19, and others): edit `n8n/contracts/*.js` or `n8n/scripts/export_*.js`, run `node n8n/scripts/<exporter>.js`, commit source and regenerated JSON together. Never hand-edit the JSON.
- Contracts stay self-contained (no `require`/`import`, no `URL` or `URLSearchParams`).
- Migrations are applied manually; run them against a disposable DB first (`bash db/tests/run_<phase>.sh`). Never reset shared volumes.
- Update `Truth.md` (checklist and session log) only for items with recorded evidence.
- One editor per n8n workflow at a time; export workflow JSON to Git at the end of each session.
- Commit messages: imperative, specific, no attribution lines.

## Workstream 0: Database exposure check (do first; about half a day)

Lead: core public tables and functions have no anon/authenticated revokes or RLS until migration 030 is applied. Unknown: whether 030 is live.

Step 1. Read-only check on the live Supabase project: run `db/maintenance/inventory_access.sql`. Record, for every table in `public`: `relrowsecurity`, privileges held by `anon` and `authenticated`, and for every function the same.
Step 2. Confirm 030 in the migration history and that policies for `olivesoft_n8n` exist.
Step 3. Decision:
  - Clean (RLS on everywhere, no anon/authenticated privileges): write the result and date in `Truth.md` and `docs/live-overview.md`; close the lead; go to Step 11.
  - Not clean: treat as an incident. Go to Step 4.
Step 4. Review Supabase API logs for the anon role hitting `/rest/v1` on the affected tables (check what a normal day looks like first). Rotate the anon key only if there is evidence of access. Note that rotating breaks the dashboard; plan it.
Step 5. Identify the real n8n database login (see `recovery-and-rollout.md`). Make it a member of `olivesoft_n8n`. **Do this before 030 or every workflow breaks.**
Step 6. Dry run: apply the migrations through 030 to a disposable `postgres:16-alpine` (or a Supabase branch) and run the existing `db/tests/run_*.sh` suites.
Step 7. Apply 030 to production inside one transaction, in a quiet window. Keep the rollback script ready.
Step 8. Smoke test: webhooks 00 and 05, the dashboard overview, a knowledge upload, a proposal list.
Step 9. New migration (next free number, 036): `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES, SEQUENCES, FUNCTIONS FROM anon, authenticated` so objects created later start closed. 030's default-privilege line covers only EXECUTE from PUBLIC on functions.
Step 10. Pin `search_path` on `persist_requirement_matrix` in the same migration (matches 008 to 013).
Step 11. Add a test to the DB suite that fails if any `public` object is granted to `anon` or `authenticated`, or any table lacks RLS.

Done when: inventory output is recorded, the test passes in CI, and `Truth.md` is updated.

## Workstream 1: Availability fixes (1 to 2 days; one PR)

### 1A. RFP analysis regex
Step 1. Add a failing test in `n8n/tests/`: a 4000-char line of repeated `http://` must finish under a time bound (for example 200 ms) and existing injection samples must still be flagged.
Step 2. In `n8n/contracts/rfp-analysis.js:32`, replace `https?:\/\/\S+.*(?:send|token)` with `https?:\/\/\S{1,200}.{0,200}(?:send|token)`; skip the heuristic for lines longer than a fixed cap (for example 1000 chars) or test only the first N chars.
Step 3. Run `node n8n/scripts/export_rfp_ingestion.js` (the exporter that inlines `analyzeRfp` into workflow 17; check `n8n/scripts/` for the exact name).
Step 4. `node --test n8n/tests/*.test.js`; commit contract, exporter output and test together.

### 1B. Find a Tender HTML strip
Step 1. Add a test: `'<'.repeat(300000)` through `mapFindTender` finishes quickly; normal HTML is still stripped.
Step 2. In `n8n/contracts/opportunity-sources.js:23,32`, slice each raw field to a bound (for example 20000) before `text()`, and use `/<[^<>]{0,500}>/g`.
Step 3. Run `export_country_sources.js` and `export_opportunity_pipeline.js`; commit.

### 1C. DOCX decompression bounds
Step 1. Add fixture zips (normal DOCX, many-entry zip, high-ratio zip) and tests.
Step 2. Add a central-directory check (entry count, total declared uncompressed size) in `dashboard/lib/tender-file.ts` and the knowledge upload route. Return the same fixed error codes the routes already use.
Step 3. Add a pre-check Code node before the Compression node in workflows 17 and 03 (through their exporters). It reads the zip central directory from the binary and rejects oversized declarations.
Step 4. Cap `word/document.xml` length before the regex and chunking steps.
Step 5. Re-run `node --test dashboard/tests/*.test.cjs` and `npm run typecheck` in `dashboard/`.

### 1D. One deployment check that closes the blockers on all three
Ask the n8n owner to record: Code-node and task-runner timeout, memory limit, `N8N_PAYLOAD_SIZE_MAX`, binary-data mode. Put it in `docs/live-overview.md`.

## Workstream 2: Data-integrity fixes (3 to 5 days; one PR per item)

### 2A. Knowledge doc_id collisions
Step 1. Write the failing test first (mocked Qdrant, using the harness style of `db/tests/run_*.sh`): upload `Ahmed Ben Ali.pdf` (cv) then `Ahmed-Ben-Ali.txt` (project); and two all-non-ASCII names. Assert the first document's points survive. This also settles the lead.
Step 2. Query production `knowledge_documents` for existing `(doc_id)` collisions across `asset_type` (read-only) before changing constraints.
Step 3. `dashboard/app/api/knowledge/upload/route.ts:35`: NFD-normalize before replacing characters, so accents fold instead of becoming `_`.
Step 4. Workflow 12 (exporter): reject an empty slug instead of falling back to `doc`; prefer a content-hash `doc_id` for new uploads; require an explicit "revision of X" signal for same-name uploads so the intended revision behaviour keeps working.
Step 5. Scope "Next version" (`MAX(version)`), "Resolve latest revision" grouping and the Qdrant delete filter by `(asset_type, doc_id)`.
Step 6. Migration: unique `(asset_type, doc_id, version)` after Step 2 shows no conflicts.
Step 7. Make the inventory (`08_read_api`) show superseded documents so a loss is visible.

### 2B. Tender compliance status
Step 1. Test: strategist returns `compliance: "full"` with no `kb:` source; expect status other than Covered.
Step 2. `n8n/contracts/proposal-agents.js:489-492`: Covered only if the response cites at least one `kb:` source and `req.oliveSoft.status === 'supported'`; otherwise `Partially Covered` or `Requires User Input`.
Step 3. Compute `checks.sourceReferencesValid`, `numbersSupported`, `mandatoryRepresented` instead of hard-coding true (around line 708).
Step 4. Fix the review trace line to `proposal-review.js:62`. Rerun the workflow 19 exporter; run tests.
Step 5 (optional, design decision): make the workflow 23 review gate real by storing the approved content md5 and requiring it at generate/download (migrations 012/014 plus workflow 22/24).

### 2C. LLM-extracted requirement fields (workflow 14)
Step 1. Test: synthetic model reply with label unrelated to a 4-character quote like `must` and `mandatory: true`; expect rejection.
Step 2. In the Validate source quotes logic (contract and exporter): require label key terms to overlap the quote; derive `mandatory` from modal keywords found inside the quote; verify `relevance_quote` is a substring; accept a model deadline only inside or adjacent to a quoted span.
Step 3. Wrap notice text in explicit delimiters in the prompt.
Step 4. Mirror the checks in `record_discovered_opportunity` (new migration; preserve the function's grants).
Step 5. Optional: mark the requirement label as untrusted in the workflow 05 judge prompt.

## Workstream 3: Hardening backlog (1 to 2 weeks; small PRs, highest value first)

1. Cost and abuse limits: rate limit `/api/tenders` and `/api/discovery`; per-scan DeepSeek call cap and content-hash skip for review-state candidates in workflow 14; a failed-attempt throttle on the roughly 20 header-password routes (the session endpoint already has one, but it is per-instance and in memory).
2. Workflow 00: replace `new URL()` with the pattern check from `n8n/contracts/canva.js` (`canvaUrl`); validate calendar dates for `deadline`.
3. Retire legacy workflows 01 and 06 (06 is still listed active in `workflow-ids.json`), or whitelist fields and add dedupe if 01 stays.
4. Shared key and fixed actor: rotate the n8n `api-key` on a schedule; document the single-tenant assumption; split keys per webhook family if practical.
5. Output hardening in `proposal-agents.js`: screen prospect `k.claim`; widen the contact guard to bare domains and local phone formats; warn instead of silently dropping an AGENT_BLOCKED source.
6. Renderer, Canva and download paths: HAICOP detail fetch with no redirects, size cap and host check; narrow the Canva download host to the export host; use `maxResponseSize`; verify real Canva OAuth scopes in the portal and drop the hardcoded scope list.
7. Dashboard: add a Content-Security-Policy; add the missing https check on `LeadView.tsx` `lead.sourceUrl`; pin CI actions by SHA.
8. Defense in depth: add the `snapshot.version` vs `expectedVersion` comparison in the workflow 23 Code node; clear or recompute `requirementRepresentation` after a revise.

## Workstream 4: Close-out

Step 1. Run `bash scripts/test-all.sh --db`, `node --test n8n/tests/*.test.js`, `node --test dashboard/tests/*.test.cjs`, `cd renderer && npm test`.
Step 2. Update `Truth.md` for each item with evidence (test output, CI run, live check).
Step 3. Rerun the security audit on the changed files with run 1 as the prior run.
Step 4. Record any deployment fact that is still unobservable as an owner check in `docs/live-overview.md`.

## Order, effort and risk

| Order | Work | Effort | Risk if skipped |
|---|---|---|---|
| 1 | Workstream 0 | 0.5 day | Possibly open database |
| 2 | Workstream 1 | 1 to 2 days | Stalled n8n runner |
| 3 | Workstream 2 | 3 to 5 days | Silent data loss; misleading deck status |
| 4 | Workstream 3, items 1 to 3 | 2 to 3 days | Cost abuse by a key holder |
| 5 | Rest of Workstream 3, then 4 | 1 to 2 weeks | Defense in depth |

## Status (2026-11-04, end of session)

| Item | State |
|---|---|
| Live database exposure (anon key could read/write opportunity objects) | **Closed** and verified live: migration 036. Job runner (workflow 07, every minute) kept succeeding through it; no failed n8n execution anywhere since. |
| Function `search_path` (24 advisor warnings) | **Closed** live: migration 037. Advisor shows only INFO "RLS enabled, no policy" (intended). |
| RFP regex, DOCX body cap (workflows 17, 03) | **Deployed live** by node patches, and in the repo. |
| Find a Tender strip, extraction field binding (workflow 14) | **Deployed live** by node patches, and in the repo. The live prompt already asks for `relevance_quote`. |
| Workflow 00 URL/date validation | **Deployed live** and in the repo. |
| Contact guard and prospect-claim screening (workflow 19) | **Deployed live** (five nodes) and in the repo. |
| Knowledge upload id and cross-type guard (workflow 12 "Knowledge Upload ... (draft)") | **Deployed live** and in the repo. |
| Tender-outline "Covered" rule | **In the repo only**: live workflow 19 does not contain the tender outline (template 2.1.0) yet, and its classic rule already requires a citation and a supported judgment. The fix ships with the next import of the repo export. |
| Dashboard fixes (zip bounds, request budgets, https links, id header) | **Pushed** in PR #48; live after merge and Vercel deploy. |
| CI action SHA pins | **Done**: `verification.yml` pins checkout, setup-node and upload-artifact (all v4) to commit SHAs; pushed after the GitHub `workflow` token scope was granted. |
| Rotate the n8n `api-key`, split keys per webhook family | **Owner action**: the key is also in Vercel; rotating one side alone breaks the dashboard. |
| Legacy workflows wf1_tender_detection, wf2_prospect_research, wf3_rag_matching | **Deactivated live** (2026-11-04) after confirmation that `OLIVESOFT_N8N_ASYNC_INTAKE` is `1` in Vercel production. Reversible by re-activating them in n8n. 06 was already inactive; `workflow-ids.json` is wrong about it. `wf5_api` stays active (dashboard read API). |
| Unauthenticated webhooks | n8n audit: **none on any active workflow** (4 inactive legacy test workflows only). "Hardcoded credit card/phone/bearer" findings are the fixed workspace actor constant, by design. |
| n8n itself (reports 2.43.7, 4 updates behind) | **Owner action**: upgrade. |
| Migration 030 (`olivesoft_n8n` role and policies) | **Superseded in effect** by 036; the role does not exist live, so 030 as written must not be applied until the n8n login is identified. |
| Canva download host pin, HAICOP redirect/size options | **Reviewed, no change**: the pin already requires https, no credentials, no redirects and a canva.com host; n8n keeps no execution history for workflow 28, so the real export host could not be confirmed and narrowing it could break exports. Accepted low risk. |
| Qdrant delete filter and version grouping by asset type, unique constraint | **Partly done**: live check found 58 documents and no doc_id shared across asset types, and the live n8n upload guard now blocks new cross-type reuse, so the delete filter needs no change. Migration 038 (DB trigger enforcing the same rule) is written but **not applied**: the tool-level apply prompt was declined twice, including after an explicit yes in chat. Apply it by approving that prompt or by running the SQL in the file in the Supabase SQL editor. |
| Access to the four opportunity objects before 2026-11-04 | **Not auditable**: the log API only returns the last 24 hours (no `/rest/v1` requests in that window). Check the Supabase dashboard's longer retention. |
