# Part 1 review: scraping and matching (2026-10-20)

Covers scan **14**, research **02**, runner **07**, matching **05** and the read APIs **08** and **15**.

**Status:**
- Code, migrations and tests are on branch `dhiya`.
- **Nothing is deployed yet.** Applying migrations 021/022 on the live project was blocked pending an explicit confirmation from the project owner, and the new workflows depend on them.

## What was wrong (live evidence)
| # | Problem | Evidence |
|---|---|---|
| 1 | **No new offers since 10 Oct.** Workflow 14 failed on 17, 18 and 19 Oct with a Z.ai GLM 401. It was switched to DeepSeek on 19 Oct at 20:30, but that change had not yet run on schedule. | n8n executions 12988, 14426, 15867; latest `opportunity_candidates.first_seen_at` is 10 Oct |
| 2 | **At most 2 TED notices a day.** The scan used `limit:2` with one page; Tavily used `max_results:2` and never produced a candidate. | live node "TED recent IT notices" |
| 3 | **Non-IT notices became leads** (medical equipment, exhibition fit-out, RAID disks, health services). `classification-cpv=72000000` also matches *additional* CPV codes: 243 notices in 3 days. | TED API test; `leads` titles |
| 4 | **The fit score was close to 0 for every real offer** (Finland IT 0%, Swiss IT 0%, SIEM 6%, RAID 17%). The "requirements" were description sentences ("14 sub-areas", "up to 3 suppliers"), every plain string was treated as mandatory (05 and `006:390`), and the judge looked for that literal sentence in the CVs. | `opportunity_assessments`; judgments of lead 051331ee |
| 5 | **5 of 16 matching jobs ended "Retry limit reached"**, leaving their leads stuck at `researched`. Matching 16–19 requirements took longer than the 5-minute lease, so the job was re-claimed every minute until 3 attempts were used up. One failed requirement also failed the whole job. | `pipeline_jobs`; `claim_pipeline_job` (`006:293`) |
| 6 | **Lead status could be downgraded.** "Mark Lead Failed" (05, 02) and "Update Lead Status" (02) had no status guard, so they could overwrite a `matched` lead. | exports |
| 7 | **The dashboard showed wrong values.** The leads list had no judgments, so every requirement showed as "unknown". Two different percentages were shown. Opportunities always said "queued". | 08/15 queries, `n8n-overview.ts` |
| 8 | **Test leads are visible** (":knlnlk,lk,:", "devops" ×2, a verification tender, a synthetic tender). | `leads` |

## What changed
**Migration 021** (`db/migrations/021_discovery_quality.sql`)
- Discovered requirements are objects `{label, quote, mandatory, kind}`. The label is a short English capability statement; the quote must appear verbatim in the notice (ignoring case and spacing).
- A requirement is mandatory only when the notice says so. Plain strings are no longer mandatory by default (in `persist_requirement_matrix` too).
- Each candidate records `language`, `it_relevant` and a `review_reason` (NOT_IT, NO_DEADLINE, UNKNOWN_BUYER, THIN_SOURCE, NO_REQUIREMENTS, INVALID_REQUIREMENTS, EXPIRED). Non-IT notices are held for review instead of queued.
- A re-scan never replaces requirements, deadline or buyer with emptier values. Review candidates expire with their deadline (`expire_opportunity_candidates`).
- Leases go from 5 to 20 minutes. `requeue_pipeline_job(job)` resets a failed job of a lead that isn't matched yet.
- Lead proposals are in French when the offer is French, otherwise English (fixes the Czech SIEM offer becoming FR).

**Migration 022** adds `leads.is_test`, which the 08 and 15 read APIs filter out.

**Workflow 14**
- Reads 2 pages of 25 notices, filtered on `main-classification-proc IN (72000000 48000000)` and sorted newest first; Tavily returns 10 results.
- The page size is capped deliberately, because each queued lead costs a Tavily research call and about 15 judge calls.
- Notices that are already leads, expired or judged NOT_IT are skipped.
- Extraction is one direct DeepSeek call per notice, with thinking disabled, retry and continue-on-error. Each answer is paired by notice and checked against `external_id`.
- A bad row no longer stops the scan, and the workflow now uses error workflow 10.

**Workflow 05**
- The judge is a direct DeepSeek call that judges the capability, not the literal sentence or the buyer name.
- Every requirement keeps its row: a failed search or answer becomes `unknown` instead of failing the lead.
- Quotes are matched ignoring spacing and case, and the exact excerpt is stored.

**Workflows 02 and 07**
- 02 and 05 can no longer downgrade a matched lead.
- In 07, research and matching always reach the stage check, so a job is rescheduled with backoff instead of waiting for its lease to expire.

**Read side**
- 08 returns judgments in the list.
- 15 returns the lead status, review reason and language, and keeps object requirements.
- The dashboard shows one percentage (fit score) plus "supported N/M".

All workflow edits are produced by `n8n/scripts/part1_workflows.js`, which is idempotent.

## Checks
- `node --test n8n/tests/*.test.js`: 61/61. New: `opportunity_scan.test.js`, `requirement_matching.test.js`.
- `node --test dashboard/tests/*.test.cjs`: 20/20. `npm run typecheck`: clean.
- `bash db/tests/run_part1.sh`: migrations 006–022 on a throwaway PostgreSQL 17; assertions 007, 015, 017, 018, 019 and 021 pass.
- The live definitions of the functions that 021 replaces or patches were compared with the repo before applying; they match apart from line endings.

## Still open (needs the owner's go-ahead)
1. **Apply 021, then 022, on Supabase.**
2. **Publish workflows 14, 05, 02, 07, 08 and 15**, with credentials re-bound by node name, then check `versionId===activeVersionId`.
3. **Requeue the 5 stuck jobs** (Germany IT, Poland, Italy, Romania, Norway) with `requeue_pipeline_job`. Their old requirements are description sentences, so only new scans benefit fully.
4. **Run 14 once manually.** Expect 10 or more candidates, non-IT notices held as NOT_IT, capability requirements, and an IT offer scoring above 0.
5. **Flag the 5 test leads** with `is_test=true`: `41c78752…`, `8abd8a49…`, `8f4ee6a1…`, `d29d2eb0…`, `301fcf2c…`.
6. **Remaining review items for later:**
   - RAG benchmark 11 uses IDs that can never match.
   - The two ingestion branches use different embedding settings.
   - A second accept can start generation twice.
   - `/lead` doesn't validate its UUID.
