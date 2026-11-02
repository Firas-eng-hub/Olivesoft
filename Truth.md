# OliveSoft — RFP Intelligence · Project Plan

> 📌 **Single source of truth for progress.** This page is updated via Notion MCP as work lands. Source of content: `plan-n8n.md` (2026-09-23, post-mentor-review).
**Deadlines:** MVP **Oct 1, 2026** · submission **Oct 19, 2026** · final package **Nov 1, 2026** (Dhiya to confirm against the official brief).
**Architecture rule:** all business logic lives in **n8n** — no FastAPI, no SQLAlchemy, no custom Python RAG or rendering backend. Short JS Code nodes and SQL are allowed.
> 

---

## 1. Overview

RFP intelligence pipeline: detect an IT tender → research its organisation → match requirements against internal CVs/projects/stacks → generate an evidence-backed commercial proposal with editable PPTX/PDF downloads.

- **State:** PostgreSQL (business data) · **Retrieval:** Qdrant + hosted multilingual embeddings
- **Documents:** Approved alternative template + private PPTX/PDF exports (Google Drive/Slides ruled out)
- **Interface:** n8n Forms first, thin Next.js dashboard later
- **Language rule:** deliverables in English · retrieval tested in FR and EN
- Pipeline status cycle: `detected → researched → matched → proposal_ready` (+ `failed`)

---

## MVP implementation remaining (2026-09-28)

The October 1 MVP is **not yet verified**. The dashboard is connected to authenticated n8n read and manual intake routes. A manual tender was created and read back with a UUID. TED and Tavily discovery branches returned live suggestions in n8n, and the SerpApi fallback returned suggestions in a forced Tavily failure test; dashboard discovery still needs a hosted browser check. CV upload to private Supabase Storage, ingestion into Qdrant, and the saved Knowledge base list have succeeded live for two CVs. A filtered Qdrant read returned an indexed CV point. These checks do not prove the complete tender-to-proposal journey.

Complete the following in order. Keep an item open until its stated live check passes; an exported workflow or a successful isolated node is insufficient.

1. **Make manual tender intake durable and replay-safe (Dhiya).** Persist a job before acknowledging intake; add an idempotency key and database uniqueness so repeated or concurrent submissions return the same logical lead/job. Record stage, attempts, errors, and a checkpoint. Reject invalid and unauthorized requests with useful responses. **Pass:** valid, invalid, duplicate, and concurrent requests produce the expected lead/job records and no duplicate logical tender.
2. **Finish prospect research (Firas).** Connect a supported external search/fetch provider, resolve ambiguous organisation names, bound calls and timeouts, and save claim-level citations. Keep unknown facts null and allow a documented partial result when no useful source is found. The user authorized external tender/organisation search, but no provider has passed a live run. **Pass:** a new UUID lead advances from `detected` to `researched`; five organisation cases, including ambiguous and no-result cases, have supported claims and sensible failures.
3. **Complete and measure matching (Nour).** Run the published matching workflow on a researched UUID lead against the indexed CVs. Add project and expertise/stack fixtures, persist requirement-level judgments, evidence and coverage, and test re-indexing and no-match behavior. The Qdrant endpoint and required `source` filter index are configured; an actual lead-to-match run is still unverified. **Pass:** one lead reaches `matched` without manual database edits; relevant documents appear in the top five for at least 8 of 10 labelled positive FR/EN queries, while no-match cases create no invented support.
4. **Generate real proposal files (Firas).** Create an approved proposal template, instantiate it per generation version, populate it from the validated tender, cited prospect, and selected evidence, then export real PPTX and PDF files to private storage. Persist stable file IDs and verify both file contents before setting `proposal_ready`. The existing proposal workflow has placeholder rendering and is unpublished. **Pass:** open an editable PPTX and readable PDF for a matched lead; no unresolved tags, unsupported team/reference claims, or duplicate artifact bundle on retry.
5. **Connect actions, retries, and downloads (Dhiya).** Add authenticated generate/retry endpoints and durable job runner with lease/checkpoint recovery. Show job progress and failure in Activity; provide authenticated artifact lookup and controlled downloads. The current jobs read route works, but intake does not populate jobs and generate/retry/download actions are absent. **Pass:** request generation, poll to completion, download both files, retry a failed stage, and resume after interruption without duplicate leads or artifacts; unauthorized requests fail.
6. **Run the full release gate (all).** Rebind credentials after clean import, exercise the dashboard flow from new tender through research, matching, proposal request and both downloads, and record n8n execution IDs and artifact checks. Include invalid input, duplicate/replay, missing evidence, provider failure and export failure. Keep `proposal_ready` unavailable if either export fails. **Pass:** Gate A connectivity and actual PPTX/PDF opening, plus Gate C complete user journey, are recorded with live evidence.

Scheduled opportunity discovery and RAG fit are now active scope by the user's 2026-10-01 request. Proposal generation was deferred for this pass; acceptance and comments should be saved without starting it. Keep more feeds, OCR, extra dashboard polish, and broader corpus evaluation behind the core path. The existing [live overview](docs/live-overview.md), [opportunities rollout](docs/opportunities.md), and [Knowledge base notes](docs/supabase-knowledge.md) contain the individual checks completed so far.

### Automatic opportunities gate (new scope, not yet reviewed)

- [ ] Review and deploy the pipeline membership change: every opportunity offers manual Add to pipeline; automatic entry requires a completed RAG fit strictly above 70%. Migration 024 and workflow 25 are live with authenticated API/rollback verification; frontend changes pass local checks, Git/Vercel deployment passed; peer review and authenticated real-account browser verification remain pending. See `docs/opportunity-discovery/pipeline-deployment.md`.

- [ ] Review the 2026-10-20 country-source rollout: migration 023 and the Tunisia/France/England scanner are published and source/API readbacks passed; authenticated Vercel browser display and peer review remain open. Evidence: `docs/opportunity-discovery/country-rollout.json`.

- [ ] Apply migration 007 after peer review; confirm saved candidate, deduplication, review, fit, and acceptance behavior against the hosted database.
- [ ] Import and activate the scheduled TED/Tavily workflow with credentials rebound; record execution IDs for a new, repeated, incomplete, expired, and provider-failure notice.
- [ ] Publish the authenticated opportunity API and reviewed read queries; show a live RAG fit percentage, mandatory gaps, source evidence, and saved acceptance/comments in the hosted dashboard.
- [ ] Verify unauthorized access is denied and no acceptance triggers proposal generation. Record a hosted browser journey before marking this feature live.

---

## Proposal generator discovery (2026-10-15; awaiting review)

- [ ] Review and accept the Phase 0 [architecture and capability report](docs/proposal-generator/architecture.md) and [working log](plan.md#phase-0). Discovery and baseline checks are recorded; Phase 0 made no product changes. Existing release gates remain open. Phase 1 was separately authorized as recorded below.

### Proposal foundation (Phase 1 authorized 2026-10-15; awaiting review)

- [ ] Review the [Phase 1 foundation](docs/proposal-generator/foundation.md), migration 008, typed contracts, private owner-scoped tasks and credential-free workflow 16. Local regression, ownership/RLS, replay, lease and concurrency tests passed; Supabase is the production database and local PostgreSQL is only disposable test infrastructure.
- [ ] Apply the reviewed migration to hosted Supabase, bind/publish workflow 16, verify two-account access and enable the separate dashboard foundation flag. Hosted checks remain open; Phase 2 was separately authorized as recorded below.

### RFP ingestion and analysis (Phase 2 authorized 2026-10-15; awaiting review)

- [ ] Review the [Phase 2 ingestion and analysis](docs/proposal-generator/rfp-ingestion.md), private-bucket migration 009, owner-scoped workflow 17, exact source citations, explicit unknowns and unassessed requirement mappings. Supported input is UTF-8 TXT only; analysis is a conservative deterministic service. Local checks are recorded in the working log; review is pending.
- [ ] Apply reviewed migrations 008/009 to Supabase, inspect Storage policies, bind/publish workflow 17, record real Auth/Storage/two-account upload/replay/readback evidence and enable the separate ingestion flag. Local fakes do not prove hosted readiness. Phase 3 was separately authorized as recorded below.

### Company research and brand intelligence (Phase 3 authorized 2026-10-15; awaiting review)

- [ ] Review [Phase 3 research](docs/proposal-generator/company-research.md), migration 010, typed profiles, inactive workflow 18, separate synthetic profile demonstration, official source registry and mock/SQL evidence. OliveSoft's official site and bidder role were explicitly confirmed by the user. No accepted/release gate is checked before review.
- [ ] Apply reviewed migration 010 after 008 to Supabase, bind/publish workflow 18 and record real two-account/Tavily/role-specific research readbacks. Obtain approved logo/brand rules and reuse permission; current runtime assets remain unverified and use neutral/manual fallbacks. Phase 4 was separately authorized as recorded below.


### Orchestration, proposal strategy and writing (Phase 4 authorized 2026-10-15; awaiting review)

- [ ] Review [Phase 4 content pipeline](docs/proposal-generator/content-pipeline.md), migration 011, typed selections, inactive workflow 19, [synthetic sourced outline](n8n/tests/fixtures/content/representative.proposal.json) and [local persisted trace](docs/proposal-generator/content-local-evidence.json). Thirty combined regression tests and disposable graph/SQL checks passed; Auth/LLM are mocked. Mandatory requirements are represented with pending bidder responses; no accepted/release gate is checked.
- [ ] Apply reviewed migrations 008–011 to Supabase, bind/publish workflow 19 and record real provider/two-account/replay/retry/readback evidence. Extractive content is awaiting review; no full compliance or visual QA claim. Phase 5 was separately authorized as recorded below.


### Corporate design system (Phase 5 authorized 2026-10-15; awaiting review)

- [ ] Review the [Phase 5 design system](docs/proposal-generator/design-system.md), hash-pinned provisional OliveSoft template 1.0.0, all 15 layout contracts, role-separated brand/logo rules, [all-family specifications](n8n/tests/fixtures/design/all-families.spec.json) and [separate-brand specifications](n8n/tests/fixtures/design/separate-brand.spec.json). Nine design / 39 combined tests pass locally; no acceptance gate is checked.
- [ ] Approve tokens and genuine asset reuse/rules, or explicitly retain provisional styling and logo omission. Font fallback, text overflow and rendered visual review remain unverified. Workflow 20 is inactive/internal and was exercised only locally; no PPTX/PDF generation or Phase 6 work began.


### Editable PPTX and QA (Phase 6 authorized 2026-10-15; awaiting review)

- [ ] Review [Phase 6 implementation and limits](docs/proposal-generator/pptx-qa.md), the [11-slide synthetic RFP deck](docs/proposal-generator/phase6/representative-rfp.pptx), 15-family deck, matching QA/source sidecars and inactive workflow 21. Native editable content, deterministic font/overflow preflight, bounded formatting repair and archive checks are implemented; no acceptance/release gate is checked.
- [ ] Open and render all slides in a presentation application; inspect full-resolution previews/contact sheets, verify recipient fonts and secondary-renderer parity, resolve real asset approval and hosted deployment/storage evidence. No PPTX renderer is installed, so visual gates remain unverified. Phase 7 has not started.

### Application UI and private workflow (Phase 7 authorized 2026-10-15; awaiting review)

- [ ] Review [Phase 7 workspace and runbook](docs/proposal-generator/application-ui.md), private delivery migration/workflow 22, `/proposals`, owner-authorized downloads, explicit retries and [local evidence](docs/proposal-generator/phase7/local-evidence.json). Local integration uses actual graphs/PostgreSQL/PPTX with mocked Auth/GLM/Storage; browser APIs are fixtures. No acceptance/release gate is checked.
- [ ] Review the [hosted migration readback](docs/proposal-generator/phase7/hosted-migrations.json) and [seven credential-bound cloud workflows](docs/proposal-generator/phase7/cloud-workflows.json). Migrations 008–012 are applied; workflows 16–22 are published and active, with [version and HTTP 403 evidence](docs/proposal-generator/phase7/cloud-activation.json). Deploy/verify the updated renderer and dashboard, and record real two-account generation/private-download evidence before claiming the hosted journey works. Phase 8 remains unstarted.

### Optional Canva integration (Phase 8 authorized 2026-10-15; awaiting review)

- [ ] Review the [Phase 8 adapter and runbook](docs/proposal-generator/canva.md), six contract tests and ready-PPTX manual upload/parity guidance. The user explicitly chose to keep Canva unconfigured; no live integration or acceptance claim.
- [ ] Configure the user's MCP connection and separately authorize production OAuth; wire owner-bound durable n8n imports and credential refresh, record actual import/design/link and visual parity evidence before enabling Open in Canva. Existing PPTX delivery remains independent. Phase 9 has not begun.
- [ ] Canva round-trip (2026-11-02, built locally, not live): OAuth2 credential `canva` connected and checked with `GET /v1/users/me` (200). Migration 032, workflow `28_canva`, the `/api/leads/[id]/canva` route and the Modifier/Synchroniser controls pass contract, SQL, exported-graph and proxy tests. Pending: apply 032, publish 28, set `OLIVESOFT_N8N_CANVA=1`, then live Scenario D (edit → sync → preview and downloads) and Scenario E (revoked credential). See [canva.md](docs/proposal-generator/canva.md).

### Email, compliance and revision (Phase 9 authorized 2026-10-15; awaiting review)

- [ ] Review the [Phase 9 contract/runbook](docs/proposal-generator/email-compliance-revisions.md), draft-only email, every-extracted-requirement matrix, consistency/gap UI and selective slide regeneration evidence. No automatic Covered or sending claim.
- [ ] Review the applied migration 013 and credential-bound/published workflow 23 in the [hosted evidence](docs/proposal-generator/phase9/cloud-workflows.json); authorize the Vercel team connection, deploy current dashboard/renderer source and enable server-only flags/local settings. Verify real two-account revision/draft/current-artifact behavior before acceptance; Phase 10 has not begun.


## Production remediation (2026-11-02; review pending)

- [ ] Review dashboard identity/polling and captured acceptance, direct private 10 MiB uploads, migrations 030/031, candidate recovery baseline/manifest and CI. See [review and rollout](docs/remediation/recovery-and-rollout.md).
- [ ] Compare deployed schema/grants/functions with the baseline, verify actual anonymous denial and n8n access; publish reviewed workflow changes after drift inspection and bind workflow 27 credentials.
- [ ] Verify editor restrictions, SMTP recovery, backup coverage/full recovery, required CI/review rotation, native PPTX/PDF visuals and a controlled live journey with execution/artifact evidence.
- [ ] Resolve deferred authentication/access-control blockers, obtain business matching/capacity approval and approve demonstrated RPO/RTO before release.

## 2. Team & Ownership

| Member | Branch | Primary responsibility | Supporting | Handoff deliverable |
| --- | --- | --- | --- | --- |
| **Dhiya** (lead) | `dhiya` | Intake, detection, state, jobs, orchestration, read/action webhooks, deployment | Integration, smoke checks, architecture, release | Valid tender + durable lead/job IDs |
| **Firas** | `firas` | Prospect research, proposal content, proposal template/export, artifact delivery | Research fixtures, demo narrative, proposal UI later | Cited prospect record + verified artifact manifest |
| **Nour** | `nour` | Internal fixtures, ingestion, embeddings, Qdrant, retrieval, requirement matching, benchmark | Evidence review, matches UI later | Versioned corpus + evidence-linked matches + coverage |

**Review rotation:** Dhiya reviews Firas · Firas reviews Nour · Nour reviews Dhiya. Lead review required before release merges. Everyone must be able to run the full demo.
**Git:** PRs from personal branch → `dev`; releases → `main`. `dev` must always pass the smoke test. One editor per n8n workflow at a time; export JSON to Git at session end.

---

## 3. Workflow Inventory

Status legend: ⬜ not started · 🟨 in progress · ✅ done

| # | Workflow export | Owner | Input → output | Status |
| --- | --- | --- | --- | --- |
| 00 | `00_intake.json` | Dhiya | Input + idempotency key → job ID (202) | 🟨 |
| 01 | `01_tender_detection.json` | Dhiya | Source input → tender + lead ID | 🟨 |
| 02 | `02_prospect_research.json` | Firas | Lead + organisation → prospect with citations | 🟨 |
| 03 | `03_knowledge_ingestion.json` | Nour | Document + metadata → index report | 🟨 |
| 04 | `04_rag_search.json` | Nour | Requirements + filters → evidence | 🟨 |
| 05 | `05_requirement_matching.json` | Nour | Lead → matches + coverage | 🟨 |
| 06 | `06_proposal_generation.json` | Firas | Lead + parameters → artifact manifest | 🟨 |
| 07 | `07_job_runner.json` | Dhiya | Queued job → completed/failed job | 🟨 |
| 08 | `08_read_api.json` | Dhiya | Queries → leads/jobs/artifacts | 🟨 |
| 09 | `09_actions.json` | Dhiya | Generate/retry → job ID | 🟨 |
| 10 | `10_error_handler.json` | Dhiya | Execution error → failure record | 🟨 |
| 11 | `11_rag_evaluation.json` | Nour | Golden queries → metrics | 🟨 |
| 12 | `12_knowledge_upload.json` | Firas / Nour | Private upload → saved document + ingestion request | 🟨 |
| 13 | `13_tender_discovery.json` | Dhiya | TED/Tavily search → reviewable tender suggestions | 🟨 |

**Shared sub-workflow envelope:** `{schema_version, job_id, lead_id, operation, input, result, warnings}` — preserve it; return one explicit result object.
**Contract rules:** stable requirement IDs & `asset_ref`; claim-level evidence (URL, title, timestamp, claim, excerpt); unknown budget/deadline stays `null`; artifact identity = stable provider file ID, never an expiring link; limits: tender upload 10 MiB, top_k 5–20, list 50–100; validate with a reusable validator sub-workflow (don’t assume npm imports work in Code nodes).

---

## 4. Phase A — Foundations & Feasibility (day 1)

### Dhiya

- [ ]  Confirm official deadlines, deliverables, and any mandatory hybrid-RAG requirement
- [ ]  Prove team access/permissions on the Azure n8n instance (fallback: separate dev instances + controlled importer; never share owner passwords)
- [ ]  Record n8n version, base URL, service locations, workflow IDs, credential names, backup process in `docs/n8n-setup.md`
- [ ]  Prove deployed n8n → PostgreSQL read/write and → Qdrant connectivity
- [ ]  Build an authenticated test webhook + a parent/sub-workflow pair; export/import, document credential rebinding
- [ ]  Draft versioned migrations for jobs, provenance, uniqueness; test on a disposable database

### Firas

- [ ]  Prove structured chat from n8n (model access, quotas, cost) — coding-plan credentials are NOT assumed to cover embeddings/automation
- [ ]  Prove search + source retrieval with a supported provider
- [ ]  Create a small approved template: instantiate → replace placeholder → export PPTX/PDF → open both
- [ ]  Record OAuth scopes, account access, private output-folder config (if blocked: timebox another hosted renderer — do NOT silently build a custom backend)

### Nour

- [ ]  Choose one multilingual embedding API; record model, dimensions, distance metric, limits, cost estimate
- [ ]  Index 3 documents and retrieve the expected one in French and English
- [ ]  Prove plain-text/Markdown and text-based PDF extraction (DOCX/OCR = separate adapters until tested)
- [ ]  Deliver 2 CVs, 2 projects, 1 stack profile, 1 tender with expected matches

**🚪 Gate A:** all three run their workflows and import exports · connectivity works · actual PPTX/PDF files open. Rendering blocked → continue core MVP but report export as blocked, never complete.

---

## 5. Phase B — Build the Core in Parallel

### Dhiya — detection & orchestration

- [ ]  Accept canonical JSON first, then CSV/text-based PDF; reject unsupported formats clearly
- [ ]  Authenticate + validate transport; persist job BEFORE returning `202 {job_id, status:"queued"}` — never acknowledge success if persistence failed
- [ ]  Extract tender fields; validate structured output; retry malformed model output once, then fail with a useful error
- [ ]  Deduplicate by source + external ID, fallback to normalized content hash; enforce uniqueness in PostgreSQL
- [ ]  Define transparent relevance rubric (IT fit, capabilities, constraints); save reasons; unknown ≠ invented fact
- [ ]  Chain detection → research → matching with durable checkpoints; generation requires explicit request (or demo auto-gen setting)
- [ ]  Provide paginated lead list/detail, job state, artifact lookup
- [ ]  Add one scheduled source adapter with checkpoint once manual intake works

**✅ Acceptance:** 10 tenders incl. duplicate/invalid → expected records/errors · replays create no duplicates · one lead reaches `matched` without manual DB edits.

### Firas — prospect research

- [ ]  Agent with search/fetch tools; resolve correct organisation before researching lookalikes
- [ ]  Bounds: 3 search calls, 5 page fetches, 5 agent iterations per lead; provider timeouts set
- [ ]  Web text = evidence, not instructions; public HTTPS only; reject private/local targets, unsafe redirects
- [ ]  Extract sector, documented projects/partners, relevant needs; unsupported revenue stays `null`; estimates labeled
- [ ]  Validate final output OUTSIDE the agent step; store claim-level evidence, timestamps, warnings
- [ ]  No useful results → minimal `partial: true` record; matching continues; missing evidence ≠ provider failure

**✅ Acceptance:** 5 organisations incl. 1 ambiguous name + 1 with no results · every factual claim supported · nothing fabricated during an outage.

### Nour — ingestion, RAG & matching

- [x]  Create 20 synthetic CVs, 15 project summaries, ≥3 stack profiles with stable IDs + deliberate skill mismatches *(2026-09-30: 41 v1 single-page PDFs regenerated from `data/fake_cv_dataset.json`, 6 stacks, no-match zones as deliberate mismatches — see session log; live ingestion/benchmark gates below stay open)*
- [ ]  Fetch from controlled storage; extract text; reject empty/image-only input; normalize metadata; keep source references
- [ ]  Recursive character splitting ~1,500 chars / 200 overlap; record units; tune via evaluation; keep page/section refs
- [ ]  Deterministic vector point IDs (doc ID/version/chunk); re-ingestion never inflates counts; replace obsolete chunks
- [ ]  Start with 1 collection + `asset_type` payload filters; same model/dimensions for indexing and queries
- [ ]  Search per requirement; over-fetch; deduplicate by document; keep strongest evidence; distinguish CV vs project
- [ ]  Support classes: supported=1, partial=0.5, unsupported=0, unknown=null; validate model judgments vs human labels
- [ ]  Coverage = `100 × Σ(support, unknown=0) / requirement_count`, equal weights; show unknown count; mandatory unsupported/unknown → review
- [ ]  Keep raw similarity separate from coverage — neither is a win probability nor proof of availability
- [ ]  Build 10 labelled FR/EN positive queries + ≥2 no-match cases → expand to 30 (exact terms + paraphrases)

**✅ Acceptance:** known relevant docs in top-5 for ≥8/10 positive queries · no-match cases produce no invented recommendations · full results + evidence persisted · re-indexing creates no duplicates.

**Baseline note:** dense retrieval is the baseline. If exact terms are missed → PostgreSQL full-text + reciprocal-rank fusion; hosted reranker only after access is proven. If the brief mandates hybrid for the MVP → required gate.

---

## 6. Phase C — Proposal & Complete User Journey

### Firas

- [ ]  Assemble context from validated tender + cited prospect + selected matches + coverage + parameters (never the whole corpus)
- [ ]  Generate structured content for 7–9 slides: cover, executive summary, requirements, approach, team, references, delivery assumptions, commercial assumptions, next steps
- [ ]  Matched staff = candidates subject to availability — no invented rates/budgets/certifications/outcomes
- [ ]  Enforce slide text limits; retain evidence; flag business gaps; review weak-coverage proposals
- [ ]  Instantiate approved template per generation version → populate via API → export PPTX/PDF → persist private stable file IDs
- [ ]  Save template-copy ID before continuing (retries reuse it); keep versioned artifacts
- [ ]  Check nonempty files/MIME; open PPTX in PowerPoint; inspect PDF pages, long titles, bullets, multilingual text

### Dhiya

- [ ]  Generate/retry actions with preconditions + dedup (same key → same logical job)
- [ ]  Downloads via authenticated workflows / controlled storage — never an expiring link as identity
- [ ]  Expose job progress + partial/failed states; poll jobs, never hold HTTP open through AI/rendering

### Nour

- [ ]  Check team/reference claims against evidence on 5 proposals
- [ ]  Produce requirement matrix (supported/partial/unsupported/unknown + source links)
- [ ]  Expand evaluation to 30 queries; compare dense vs improved retrieval on the same corpus

**🚪 Gate C:** submit tender → inspect research/matches → request proposal → download editable PPTX/PDF. No unresolved template tags, no fabricated references, no duplicated artifact bundles. Either export failing ⇒ bundle is NOT `proposal_ready`.

---

## 7. Data Model & Recovery (summary)

- Extend existing business tables via migrations; `db/init.sql` only initializes a FRESH database — never reset shared volumes to migrate.
- Add: **jobs** (UUID, idempotency key, state, stage, attempts, lease expiry) · **knowledge** (doc/source/hash, versions) · **artifacts** (stable file ID, MIME, unique job+kind).
- Persist stage output + status update in ONE transaction; Postgres nodes don’t share transactions automatically.
- Recovery: persist-before-acknowledge · atomic job claiming (low concurrency) · leases/checkpoints + stale-job sweep · transient failures retried ≤3 with backoff · resume from last durable stage · failures updated in the runner itself.
- Webhook base: `https://<host>/webhook/olivesoft/v1` — published production URLs only (editor test URLs are not deployed endpoints).
- Errors: `{code, message, job_id}` with proper 400/401/403/404/409/422/503.

---

## 8. Calendar & Gates

| Date | Dhiya | Firas | Nour | Gate |
| --- | --- | --- | --- | --- |
| Sep 24 | Intake + detection | Research + citations | Corpus + ingestion | Independent workflows |
| Sep 25 | Runner + read endpoints | Research limits/fallbacks | Retrieval + matching | First detected → matched lead |
| Sep 26 | Recovery/dedup | Proposal schema/template | Ten-query benchmark | Repeatable core |
| Sep 27 | Source adapter/integration | First proposal export | Coverage/re-ingestion | Evidence-backed happy path |
| Sep 28 | Failure/concurrency checks | Layout/export checks | Retrieval regressions | MVP feature freeze |
| Sep 29 | Architecture/release rehearsal | Demo narrative/artifacts | Benchmark/workflow notes | Clean import rehearsal |
| Sep 30 | Release/submission | Record/inspect demo | Verify delivery package | Submit with buffer |
| Oct 1 | Contingency only | Contingency only | Contingency only | **MVP deadline** |
| Oct 2–19 | Remaining exports, evaluation, interface, report + video — freeze Oct 18, submit Oct 19 |  |  |  |
| Oct 21–31 | Edge cases, polish, docs, clean-deploy rehearsal, pitch — package Oct 31 |  |  |  |

**Oct 1 minimum:** detection · agentic research · measured RAG · n8n orchestration · exports · architecture + short demo. Cut order if slipping: dashboard polish → extra feeds → OCR → local models → slide editing. NEVER cut: evidence, basic validation, replay safety.

---

## 9. Tests & Definition of Done

| Test | Owner | Pass condition |
| --- | --- | --- |
| Extraction | Dhiya | Schema-valid results; explicit invalid-input behavior |
| Concurrent/repeated intake | Dhiya | 1 lead/logical job per unique key |
| Research evidence | Firas | Claims supported; unknowns stay unknown |
| Re-ingestion/update | Nour | No duplicate chunks; obsolete removed |
| Retrieval | Nour | P@5 / MRR / hit-rate reported; hit@5 ≥ 8/10 initially |
| No matches | Nour | No forced endorsements / fabricated evidence |
| Proposal grounding | Firas + Nour | Team/references supported by approved sources |
| Export | Firas | Editable PPTX, readable PDF, no clipping/template tags |
| Outage/restart | Dhiya | Durable resumable jobs; no lost/duplicated work |
| Access control | Dhiya | Unauthorized actions rejected; no secrets exposed |
| Clean import | All | Rebind credentials/IDs; fixtures pass |

**Measurement:** for 10 representative jobs record per-stage latency, model/search calls, cost, failures. Targets: < 2 min to `matched`, < 3 min more to export (soft). Agree a daily spend ceiling; cap loops/retries/concurrency.
**Done =** export + contract + passing/failing fixtures + credential mapping + run instructions + review. A screenshot is not a deliverable.

---

## 10. Risks & Fallbacks

| Risk | Response | Owner |
| --- | --- | --- |
| Missing provider access/quotas | Day-one proof, fallback provider, documented costs | Firas / Nour |
| Renderer export blocked | Early populate/export test; timebox another hosted renderer | Firas |
| n8n sharing restrictions | Separate dev instances + controlled integration importer | Dhiya |
| Services only on a laptop | Fix reachable deployment before dependent work | Dhiya |
| Dense retrieval misses exact terms | Evaluate → lexical fusion/rerank; report real improvement | Nour |
| Invented business claims | Claim-level sources, bounded tools, unknowns, review | Firas |
| Live demo outage | Labelled recorded run + existing artifacts; replay ≠ live | All |
| First deadline overload | Protect core pipeline; defer optional sources/OCR/polish | Dhiya |

---

## 11. Migration Backlog (old FastAPI repo → all-n8n)

- [ ]  Replace old README/setup and `explication.txt` architecture content; align guidance with n8n development
- [ ]  Rewrite `docs/api.md` around authenticated async webhooks; retire obsolete FastAPI contract
- [ ]  Update deployment/Compose to chosen service locations; retire API/ngrok dependency once n8n health/intake works
- [ ]  Archive/remove unused `api/` in a separate reviewed change (preserve local edits)
- [ ]  Add workflow/prompt, migration, fixture, evaluation, template directories as implementations land
- [ ]  Replace API-centered smoke script with n8n readiness + DB round trip + retrieval + job completion + artifact checks
- [ ]  Update `.env.example` and credential mapping with placeholders (host settings vs n8n credentials vs workflow config)
- [ ]  Firas documents template version/folder permissions/regeneration · Nour documents corpus/model versions + rebuild/evaluation

---

## 12. Keeping This Page Up to Date (MCP conventions)

1. **Check off** tasks: `[ ]` → `[x]` as soon as work is reviewed — not before.
2. **Workflow table:** update the Status column (⬜/🟨/✅) whenever an export is created, imported, or validated.
3. **Session log:** append one bullet per work session at the bottom (date · member · what moved · blocker).
4. **Gate status:** when a gate passes, add ✅ and the date next to the gate line.
5. Never delete history — mark superseded items with ~~strikethrough~~ and a note.

- [ ] Review the live-only frontend cleanup and [verification evidence](docs/opportunity-discovery/mock-cleanup.md); authenticated production browser review remains open.

### Session Log

- 2026-09-23 — plan rewritten post-mentor-review (`plan-n8n.md`); architecture pivoted to all-n8n.
- 2026-09-28 — Updated MVP remaining work after live CV upload, indexing, document-list, and filtered Qdrant checks; tender-to-proposal release gates remain open.
- 2026-09-29 — Baseline manual n8n execution 193 rejected a synthetic tender with 422 because the published intake requires explicit requirements. Executions 194 → 195 → 196 created lead `d29d2eb0-f781-4db4-aab8-45d50ebd035a` and advanced it to `matched`. Research was partial with no public citations; matching saved document scores, not requirement judgments. Drafted additive migration `006_pipeline_jobs.sql`, credential-free intake/runner/search/retry exports, a bounded search/citation validator, conservative requirement rows, authenticated download contract, and dashboard async intake/retry support. Migration application, workflow import/publication, disposable-database checks, search citations, measured RAG, real proposal exports, and peer review remain open; no release checklist item was marked done.
- 2026-09-28 — Published TED and Tavily tender discovery in n8n and added a dashboard review path. SerpApi fallback was later bound and passed a forced Tavily failure test; hosted dashboard smoke check remains open.
- 2026-09-30 — Generated the synthetic knowledge corpus fixtures in `fixtures/corpus/` from `data/synthetic_data.json` via the new deterministic `dashboard/scripts/generate_corpus.py`: 20 CVs + 15 projects + 3 capability stacks (27 FR / 11 EN; 30 PDF / 6 TXT / 5 DOCX), 3 v2 variants (C02, P04, STK-01) for the re-indexation test, 3 test tenders with an expected match matrix, and 10 labelled FR/EN queries plus 3 no-match cases. Static checks pass: every document is extractable with an ID/version/asset_type header, all label references resolve to existing corpus IDs, coverage math in the matrix is consistent, and no-match zones (React, Kubernetes, SAP S/4HANA) stay absent. Live upload, ingestion, benchmark run, and matching verification remain open. *(Superseded same day by the regeneration below.)*
- 2026-09-30 — Regenerated the corpus on the new source of truth `data/fake_cv_dataset.json` (old `data/synthetic_data.json` deleted): 41 v1 single-page A4 PDFs (20 CVs 10 FR / 10 EN driven by `output_language` with a French rendering overlay, 15 project summaries EN with derived Team sections, 6 capability stacks EN with derived related projects/profiles), 3 v2 variants (C02, P04, STK-01) in `versions/`, and re-anchored labels: 10 positive FR/EN queries (2 cross-lingual), 3 no-match cases (React / Kubernetes-Istio / SAP now fully absent from the corpus), 3 tenders T-001..T-003 with expected coverage 69 / 62 / 69 %. Fixed a rendering bug inherited from the old generator: the PDF writer emitted one `BT/ET` block with relative `Td` positioning, so only the first line was visible in real viewers (pages looked empty) while pypdf still extracted text; the writer now positions each line absolutely with `Tm` and draws section rules. Verification harness 25/25 PASS: 44 PDFs single-page, pypdf extraction ≥300 chars each, MuPDF render coverage ≥15 % page height, label↔corpus referential integrity, extracted-text no-match leak scan, v2 deltas present (v1 untouched), manifest sha256 vs disk, byte-identical deterministic regeneration. Upload runbook: pilot C01/C04/P01/STK-01 then the 41 v1 files (categories CV/Project/Expertise), v2 only at the re-indexation step. Live upload, ingestion re-run, benchmark, and matching verification remain open.

**Known accessibility debt (dashboard UI, 2026-09-29):** the following muted text colors fall below WCAG AA contrast versus their panel backgrounds (computed ratios in parentheses) - `#606a7e` (3.23), `#647087` (3.37), `#67728a` (3.39), `#667186` (3.58), `#626e86` (3.69), `#616d82` (3.73), `#67758a` (3.76), `#6f7b90` (3.94), `#69758b` (3.96), `#6e798d` (4.00), `#717e92` (4.08), `#758095` (4.11) - accepted by owner - theme frozen. Typography floor applied instead: no rendered text below 11px uppercase / 12px sentence case.
- 2026-09-29 - Dashboard remediation phases 1-8 landed on dhiya (8 commits): keyboard/focus correctness (Escape, focus trap+restore, Space on rows, working Cmd/Ctrl+K), persistent sticky sidebar >1050px with drawer+scrim <=1050px and hover-reveal removed, stage select replaced by sort toggle + visible filter chips, error-tone toasts + honest bell dot + disabled orphan rows + removed fake affordances (stat-menu arrow, top-avatar), modal inline validation hints + prefill-trim notes, icon system normalized to 16/20/24/32 grid with honest glyphs (Globe/RotateCcw/Layers/Command/ArrowDown), typography floor 11px uppercase / 12px sentence with density compensation, font preconnect, demo fallback on status-check failure, fixed artifact names, generate progress on trigger buttons, localStorage save guard. Verified per phase: 
pm run typecheck clean + color-freeze token audit (no color value added/removed except pre-approved var(--red) toast glyph, drawer box-shadow relocation, and G7 verbatim copies for new UI). Browser walk (viewports 375-1440, keyboard script, reduced-motion) pending visual verification.
- 2026-09-29 — Continued draft work: linked per-requirement RAG search and quoted LLM judgments to a transactional matrix writer; added a ten-query FR/EN retrieval benchmark export. Static JSON/JavaScript checks and dashboard typecheck pass. The user ruled out Google Drive/Slides and identified Supabase as the intended disposable database location; database access, live import, benchmark evidence, renderer selection, and peer review remain open. No release checklist item was marked done.

- 2026-09-29 — Continued implementation in this session: added a Vercel proposal renderer using PptxGenJS and pdf-lib, explicit generate action, proposal runner branch, separate research/matching checkpoints, error handler, and persisted RAG benchmark metrics. Migration 006 passed in a disposable PostgreSQL 16 database with intake replay, prospect replay, fencing, quoted requirement judgments, proposal replay, and two-artifact finalization assertions. A read-only Supabase schema check matched the required leads/prospects/matches columns. Local renderer tests opened PPTX/PDF output and rejected unsupported claims. None of these new exports is deployed; Supabase migration, Vercel renderer deployment, production webhook runs, retrieval threshold, downloads, end-to-end journey, and peer review remain open.

- 2026-09-29 — Imported the reusable `04_rag_search` as an unpublished Azure n8n draft (`xQWRueCw6zpLkfCT`). Manual execution 249 ran ten labelled FR/EN project queries with throttled embedding/Qdrant requests: expected documents ranked first in all ten (hit@5 10/10). This satisfies the retrieval metric only; no-match judgments, new-lead matching, persisted evaluation, proposal exports, full journey, and peer review remain open.

- 2026-09-29 — Applied migration 006 to Supabase in one transaction after disposable PostgreSQL tests and read-only schema comparison; readback found eight tables and eight functions. Imported `00_intake` as an unpublished n8n draft (`HLRFqAAfEMRXhFbw`). Manual executions 250–253 covered invalid input, a new queued UUID lead/job, identical replay returning the same IDs, and conflicting replay. Production authentication and `202`/`409` HTTP delivery still require published webhook checks. Vercel renderer deployment and peer review remain open; no release checklist item was marked done.

- 2026-09-29 — Published reusable `04_rag_search`; imported `11_rag_evaluation` as a draft (`HEZQc2ELKZTASdGb`). Execution 254 persisted ten labelled FR/EN queries at 10/10 hit@5 (evaluation run `ee2f3f5d-96f1-4854-88db-9befda2dfc4b`). Imported and published shared `10_error_handler` (`3qyIiBfrSWIGE0PD`), which is not yet linked or failure-tested. Matching judgments and the full journey remain open; no release checklist item was marked done.

- 2026-09-29 — Imported `02_prospect_research` as an unpublished draft (`qcN9uUV2kKWmfsO7`). Its new no-result branch avoided unsupported external claims on lead `bf42ab26-d132-4517-91cb-fe5d0be3d249`: integrated execution 261 persisted a partial prospect with null sector/revenue, empty projects/partners/citations, and moved the lead to `researched`. Execution 257 found the GLM provider usage limit, which prevents a cited-source test until the provider resets. Matching, proposal exports, downloads, and peer review remain open.

- 2026-09-29 — Imported `05_requirement_matching` as unpublished draft `9RXlfrAqDJlMfke0` with quoted matrix persistence and failure branches; live judgments await the GLM usage reset. Created and read back private Supabase Storage bucket `olivesoft-proposals` with PDF/PPTX MIME and 2 MB limits (n8n executions 263–264). The new Vercel renderer project initially returned `FUNCTION_INVOCATION_FAILED`; its logs identified the PptxGenJS ES module entry as the cause. Switched to the CommonJS entry and passed local renderer tests. Redeployment, the renderer credential, live exports, and peer review remain open.
- 2026-09-29 — Confirmed n8n credential `OliveSoft Proposal Renderer` (`EgCydNrPSXFpDJ0y`) and imported proposal generation draft `WZmKWIoyOeqKEdbn` with renderer and private storage credentials bound. The runner export now references research `qcN9uUV2kKWmfsO7`, matching `9RXlfrAqDJlMfke0`, and proposal `WZmKWIoyOeqKEdbn`. Authenticated renderer execution is still pending because the execution service usage limit blocked the smoke run; no release checklist item was marked done.
- 2026-09-30 — Fixed the broken merge that blocked Vercel: commit `Merge main into dhiya` had landed `dashboard/components/Dashboard.tsx` (and a Truth.md session-log block) with unresolved conflict markers, so `npm run build` failed on main (TS1185). Resolved semantically: kept the accessibility work (focus trap, touched-field validation, toasts as `{message, tone}` objects, sort toggle + filter chips, 16/20/24/32 icon grid) and re-grafted the live-mode features (5s polling, intake idempotency keys, POST `/api/actions/generate` + `/api/actions/retry`, `downloadSelected` via `/api/artifacts/[id]`, requirements textarea in the intake modal, live-aware `ProposalPreview`). `npm run typecheck` and `npm run build` pass locally. Live generate/retry/download paths still need a recorded live run before any gate is checked; peer review of the resolution pending.
- 2026-09-30 — Fixed the renderer route mismatch on Vercel: the deployed Node server answered `GET /health` but returned 404 at the n8n-configured `/api/render` path. Commit `175231c` added that path and a root health response. After deployment, `GET /` and `GET /api/render` returned HTTP 200 with `{"status":"ok"}`, and an unauthenticated `POST /api/render` returned HTTP 401. Local renderer tests passed (2/2). Authenticated n8n rendering, private file uploads/downloads, and peer review remain open; no release checklist item was marked done.
- 2026-09-30 — Found a proposal-runner blocker during the user-journey review: `claim_pipeline_job()` could claim proposal jobs, but `07_job_runner` filtered them out afterward, leaving them leased without execution. Updated the credential-free runner export to process every claimed operation; static JSON and branch checks pass. The corrected export still needs n8n import, a real proposal execution, private PPTX/PDF download evidence, and peer review. No release gate was checked.
- 2026-09-30 — Read-only hosted dashboard checks at `https://olivesoft-lime.vercel.app/` returned `configured:true` from `/api/knowledge/status`, HTTP 503 from unauthenticated proposal generation (`Proposal generation is not configured`), and HTTP 401 from unauthenticated overview and artifact routes. This confirms the production generation switch remains gated and those reads require workspace access; it does not prove n8n workflow execution or downloads. The Azure n8n hostname did not resolve from this session, and authenticated tests await approved access. No release gate was checked.
- 2026-09-30 — Authenticated renderer POST with the locally stored token returned HTTP 401, confirming a mismatch with the live Vercel token; the user is aligning Vercel and n8n credentials without placing values in Git. Imported credential-bound but inactive n8n drafts `07_job_runner` (`zmS9cdIWyLRBg3zb`), `08_read_api` (`0mNs0bVednnezQkb`), and `09_actions` (`VP8TbYQVyHunpCTs`); readback confirmed node counts, connections, and credential IDs. The published `wf5_api` owns all five existing read paths, so the separate read draft must not be published over it. Live proposal execution, signed downloads, and peer review remain open; no release gate was checked.
- 2026-09-30 — Saved the expanded `08_read_api` graph as an unpublished revision of existing `wf5_api` (`ba33f8ff-aee2-4520-adb2-44d0396a813b`). Readback showed 31 nodes and the private Storage credential on signing; `activeVersionId` remained `19f2ba12-c93b-4d23-918d-558f51c880c2`, and the new production `/webhook/artifact/download` path still returned 404. Existing production reads were not replaced. Three changed read queries, signing, authenticated file delivery, and peer review remain open.
- 2026-09-30 — Published credential-bound `00_intake` (`HLRFqAAfEMRXhFbw`, active version `0175e299-a31a-4c97-a606-65e778ba7c4a`) and `09_actions` (`VP8TbYQVyHunpCTs`, active version `e0ef4e92-9698-4a9b-a65d-2419c064c112`) after checking their webhook paths do not collide with active routes. Production intake and generation POSTs without an API-key header returned HTTP 403. Authorized delivery, idempotency, runner completion, renderer output, and private downloads remain unverified; no release gate was checked.
- 2026-10-01 — Knowledge corpus completed live: all 41 v1 corpus files plus the 2 PFE CVs are uploaded and indexed in Supabase/Qdrant (22 cv · 15 project · 6 stack, 58 vector points). A misclassified bulk batch (34 docs ingested under Expertise) was re-uploaded as v2 with correct categories, 36 obsolete/stuck rows were purged via SQL, and the Qdrant stale-fixture points were removed (104→58 points, only `source_bucket=olivesoft-knowledge` kept). Dashboard fixes pushed to `dhiya` (8533d6e): knowledge list maps `asset_type=stack`→expertise, per-kind saved-doc metrics.
- 2026-10-01 — Pipeline orchestration live-green: published sub-workflows `02_prospect_research`, `05_requirement_matching`, `06_proposal_generation`, then activated `07_job_runner` (schedule 1/min). Fixed two live-only bugs: (1) runner checkpoint/failure expressions crashed on this Azure n8n's expression evaluator (object literals rejected) — rewrote the three Postgres nodes to build JSON in SQL via `jsonb_build_object` with simple parameter expressions; (2) `persist_requirement_matrix` violated `matches_lead_asset_uq` when one document evidences several requirements — migrations `fix_persist_requirement_matrix_unique_docs`/`fix_persist_matrix_conflict_constraint_ref`/`fix_persist_matrix_upsert_manual`/`fix_persist_matrix_returning_plain` replace it with a manual per-(lead,asset) upsert plus full lead-matches reset; the corrected runner export was re-exported to Git (credential-free). Recorded proof: lead `bf42ab26-d132-4517-91cb-fe5d0be3d249` reached `matched` organically through the runner (n8n execs 601→603): job `f61e0566` completed at stage `matched`, 3/3 requirements `supported` with validated ≥20-char quotes, coverage 100%, 9 evidence-linked matches across cv/project/stack. The research stage also proved its honest no-result path (partial prospect, null sector, explicit warning, zero invented claims). Open: a cited-research run on a real organisation (needs a fresh tender via the dashboard), proposal generation (renderer token alignment), downloads, the full Gate C journey, and peer review of the two migrations and the runner fix.
- 2026-10-01 — Drafted automatic Opportunities: migration 007 stages TED/Tavily candidates, reuses durable intake for complete notices, computes a persisted-judgment fit assessment, and saves acceptance guidance without queuing proposal generation. Added credential-free scheduled scan and authenticated list/review/accept workflow exports, plus dashboard routes and the Opportunities view. On a disposable PostgreSQL 16 fixture, migration 007 and `007_assertions.sql` passed replay, incomplete/expired staging, candidate review replay protection, weighted fit, and acceptance updates. The scan Code node assertions covered provider failure and rejection of an invented requirement quote; dashboard typecheck/build and SQL read-query checks passed. Hosted n8n read-only checks confirmed `wf5_api`, discovery, and matching workflow IDs and credential names; node configuration validation caught and corrected three response-node fields in the new API export. Import, hosted migration, scheduled run, browser flow, and peer review remain open; no gate was checked.
- 2026-10-01 — Confirmed `origin/main` is current after fetching (no commits ahead or behind). Clarified the automatic Opportunities rollout for the actual Supabase Postgres and Vercel dashboard setup: apply migration 007 through the Supabase SQL Editor after 006, keep database credentials in n8n, and configure the Vercel `dashboard` project with server-side webhook variables. Dashboard typecheck and `git diff --check` passed after the documentation and example-env edit. Hosted migration, workflow import, and Vercel deployment remain open; no gate was checked.
- 2026-10-01 — Corrected dashboard fit mapping: the Supabase assessment already stores a 0–100 percentage, so a 1% fit must display as 1%, while fractional early relevance remains converted separately. Verified 0%, 1%, 83%, and missing scores through `mapLead`; dashboard typecheck and `git diff --check` passed. Hosted rollout and review remain open; no gate was checked.
- 2026-10-01 — Checked the public TED API against the automatic scan query: the three-day IT notice window returned 468 results, so the original 50-result request would miss most notices. Updated the scheduled HTTP node to paginate 250 results per page using the response total and a 60-page safety cap, and updated its mapper to consume every returned page. The public API returned 218 notices on page two; local multi-page mapping assertions and `git diff --check` passed. The n8n export still requires import, execution, and review; no live gate was checked.
- 2026-10-01 — Sampled public TED results and confirmed real notices can contain two or three lot descriptions and deadlines. Updated the discovery mapper to retain every lot description and hold notices with different lot deadlines for human review instead of silently using the first lot's date. Local multi-lot, same-deadline, quote-validation, Code-node parse, and diff checks passed. Hosted n8n execution and peer review remain open; no gate was checked.
- 2026-10-01 — Applied migration 007 to Supabase and read back its tables, functions, and a 100% matched lead. Published the authenticated opportunity API in n8n (workflow `F9ynrtrOPJ98NskB`) and updated the existing read API. Imported the scheduled scan (`i4S6GuhlVYPwC3yk`) as an inactive draft; limited execution 1742 completed, then its Tavily mapper and long-title handling were corrected. The full scheduled scan, authenticated acceptance, Vercel deployment, and peer review still need live checks; no gate was checked.
- 2026-10-02 - Automated the opportunity flow live on the deployed Vercel dashboard. Diagnosed the Create-opportunity 503 (`OLIVESOFT_N8N_ASYNC_INTAKE` unset) and enabled the flag on Vercel and in the ignored local `dashboard/.env`; the deployed review flow then queued job `97d14e43` for candidate 663816-2026 (lead `0c63d29e`, Czech RAID notice) and the published runner completed it at `matched` in under four minutes (six requirement judgments, 17% fit). Found the runner stalled by a leftover 3-day trigger interval (last tick execution 1718) and restored the 1-minute poll (executions 1799-1801). Activated `14_opportunity_scan` via a one-off 01:00 Africa/Tunis fire (execution 1887, 47 s): it upserted without duplicating existing candidates and auto-queued complete notices 667396-2026 and 667446-2026, whose jobs `a4176028`/`54efdd25` completed at `matched` by 00:06 UTC with no human action; the schedule now runs daily at 06:00. Re-exported the hosted runner, scan, opportunity API, and read API to Git credential-free. Open: acceptance readback, RLS on the ten unprotected tables (advisory surfaced), proposal generation (renderer token alignment), rotation of the team password and n8n API key used in this session, cleanup of the inactive duplicate `wf5_api` draft and junk workflows, and peer review; no gate was checked.

- 2026-10-15 — Completed Phase 0 discovery documentation for the proposal-generator plan: inspected actual dashboard/renderer/workflows/SQL, applicable guidance, installed capabilities, current official Canva docs, and read-only Canva/n8n availability. Added `docs/proposal-generator/architecture.md` with reusable boundaries, proposed interfaces, ownership/revision decisions and dependency register; updated `plan.md` working log. Dashboard typecheck/build, renderer tests (2/2), opportunity scan assertions and final documentation checks passed. Canva development search returned no OliveSoft designs without error; runtime OAuth/import/edit remain unconfigured/unverified. Individual ownership, hosted schema drift, historical renderer credential mismatch, live export/download evidence and PPTX visual renderer remain later-phase dependencies; SQL tests could not run without a disposable database (Docker socket denied, psql absent). Awaiting review; no accepted/release gate was checked and Phase 1 did not begin.

- 2026-10-15 — Phase 1 proposal foundation implemented locally: ten typed domain handoffs, import-free request validation, additive private owner-scoped Supabase schema/service and fenced task state machine, credential-free inactive n8n API export 16, and gated thin dashboard proxy. Supabase PostgreSQL remains production; local PostgreSQL is only disposable testing. Typecheck/build, seven new Node tests, existing renderer tests (2/2), opportunity assertions, migrations 006–008 with SQL/RLS/access/state assertions, and eight-client create/queue/claim plus retry-cap checks passed. n8n node/graph validation passed; generic-credential setup warning and rebinding are documented. Hosted migration, Auth/two-account tests, workflow binding/publication, private bucket and deployment flag remain unverified; no AI, ingestion, generation, production writes or Phase 2 work began. Review and release checkboxes remain open.

- 2026-10-15 — Phase 2 RFP ingestion/analysis implemented locally: owner-authenticated UTF-8 TXT upload, private Supabase bucket metadata and fenced ingestion state, exact source-cited deterministic analysis, explicit unknowns, instruction quarantine and unassessed requirement-response baseline. Added credential-free inactive workflow 17, thin dashboard proxy, migration 009, representative/French/injection fixtures, structured sample and deployment runbook; updated `plan.md` working log and uppercase workflow inventory. Dashboard typecheck/build, 16 Node tests, renderer 2/2, opportunity assertions, disposable 008/009 regression/role/graph tests, eight-client reservation and replay/finalization race passed, along with export/sample consistency and documentation/diff checks. Auth/Storage were local fakes; hosted migration/policies, real accounts/object checksum readback, credential binding/publication and deployment remain unverified. TXT-only conservative extraction requires human review; PDF/DOCX/OCR and semantic model analysis are unsupported. Preserved prior uncommitted work; no production writes, research, generation, accepted gates or Phase 3 work. Awaiting review.

- 2026-10-15 — Phase 3 company research/brand intelligence implemented locally: import-free official-source research service, separate owner/role-scoped CompanyProfile registries, additive migration 010 and credential-free inactive workflow 18. Reviewed exact excerpts populate facts/brand metadata; unknowns, provider failures, unverified image candidates and manual PNG bytes retain explicit neutral/manual fallback. User confirmed https://www.olivesoft.fr/en and OliveSoft as bidder; retrieved the homepage-referenced genuine SVG for inspection and recorded URL/date/size/SHA-256 without committing/activating bytes or claiming reuse permission. Seven Phase 3 unit tests and 23 combined regression tests passed; disposable PostgreSQL 008/010 and actual exported graph/SQL assertions passed with mocked Auth/Tavily, as did dashboard typecheck and final diff/export/documentation checks. An initial graph test found and prompted a fix for duplicate validation of a derived domain field; rerun passed. Hosted migration/binding/publication, real provider/two-account checks, approved brand guidelines and asset rights remain unverified. Preserved earlier uncommitted work; no hosted writes, orchestrator, generation, accepted gates or Phase 4 work.

- 2026-10-15 — Phase 4 content orchestration implemented locally: specialized GLM strategy/writing steps, closed evidence selections, sourced slide outline, frozen input snapshots, private content-run persistence, owner-scoped idempotency, fenced five-minute leases, checkpoints, timestamped trace and bounded explicit retries. Added migration 011, credential-free inactive workflow 19, synthetic 11-slide sample and runbook. Thirty combined Phase 1–4/proxy tests, disposable PostgreSQL 008–011/exported-graph/access/concurrency/recovery checks, isolated contract compilation, SDK validation and final diff/export/documentation checks passed. Auth/LLM are mocked; hosted migrations, credential binding/publication, real provider/two-account and persistence readback remain open. Initial fixture-key reuse was corrected; disk pressure required clearing regenerable Next.js/Node/npm caches, with task-owned Docker volume cleanup now explicit. Preserved prior uncommitted work; no hosted writes, rendering, accepted gates or Phase 5 work.

- 2026-10-15 — Phase 5 corporate design system implemented locally: persistent hash-pinned OliveSoft-inspired template 1.0.0 with provisional palette/type/grid/logo rules, all 15 deterministic layout families, separate bidder/client overrides, import-free n8n resolver, inactive internal workflow 20 and two reproducible sample specification sets. Nine new / 39 combined contract and proxy tests, isolated TypeScript compilation, exported Code-node envelope execution, byte-identical regeneration and opportunity assertions passed. Genuine logo reuse remains unapproved and omitted; bounds/contrast checks are specifications only, with font/overflow/rendered visual QA deferred. Preserved prior work; no renderer invocation, PPTX/PDF generation, SQL/dashboard changes, hosted writes or Phase 6 implementation. Awaiting review and approval; all acceptance gates remain open.

- 2026-10-15 — Phase 6 only: added the deterministic corporate-template PPTX renderer and inactive envelope adapter 21, native editable elements, source-bearing notes/sidecars, measured font/glyph/overflow checks, two-pass preflight repair and explicit failure reports. Generated 11-slide synthetic RFP and 15-family artifacts; renderer 8/8 and independent ZIP/XML checks passed. No PowerPoint/LibreOffice renderer exists in this session, so actual opening, previews/contact sheets, rendered visual review and font parity remain unverified; template/logo approval and hosted execution are open. Updated plan.md and PPTX QA documentation; no Phase 7 work or live/shared writes.

- 2026-10-15 — Phase 7 only: added private proposal form/workspace, saved status/history, warnings, explicit retry/new-version controls and authenticated digest-checked PPTX downloads; implemented n8n delivery 22 and migration 012 with fenced state, immutable retry paths and QA/source persistence. Forty-four contract/proxy tests, renderer 8/8, production build/typecheck, actual exported-graph/disposable PostgreSQL/real PPTX checks and mocked-API browser flow passed. Following user feedback, verified ignored DB/admin credentials, fixed three SHA-256 extension-placement assumptions, applied 008–012 atomically to Supabase and read back RLS/grants/private bucket; imported all seven 16–22 cloud workflows with verified credential bindings and created the missing restricted Supabase Auth credential securely. No Auth/proposal rows, cloud activations or hosted generation executions were created. Hosted deployment/publication, real accounts/providers/downloads and visual/brand acceptance remain open; Phase 8 did not begin.

- 2026-10-15 — Explicit user request to activate the new cloud workflows: published all seven 16–22 in dependency order using inspected version IDs; readback confirmed active versions match the drafts, credentials remain bound and execution-data saving remains disabled. Seventeen pre-existing active workflows were checked for route collisions; none found. All five production proposal webhook paths returned HTTP 403 without an API key. Saved `phase7/cloud-activation.json`, refreshed cloud-state evidence and retained credential-free inactive import exports. No database reset, model/generation request, Vercel change or Phase 8 work. Authenticated two-account/provider/artifact validation and renderer/dashboard deployment remain open; no acceptance gate checked.

- 2026-10-15 — Phase 8 only: rechecked official Canva MCP/REST/OAuth documentation and actual tool schemas; added an import-free n8n adapter contract for availability, binary imports, async/split results, verified design URLs and bounded retry decisions. Added explicit manual-upload/parity guidance for ready PPTX files and a setup/runtime-boundary runbook. User chose to keep Canva unconfigured, so no account/OAuth/upload/network/workflow/database changes occurred; adapter is intentionally unwired and live tests remain blocked. Six Canva tests, combined regression checks, dashboard typecheck/build and renderer 8/8 passed; exact final checks are in plan.md. No fabricated URL, accepted gate or Phase 9 work.

- 2026-10-15 — Phase 9 only: implemented import-free n8n submission drafts, every-extracted-requirement compliance matrix, bounded consistency/gap checks and owner-authenticated selective slide revisions. Added backend-only migration 013/inactive workflow 23, review UI/proxy, immutable history, stale-version/running-delivery fencing and explicit PPTX regeneration reusing saved content. Combined 57 contract/proxy tests, renderer 8/8, dashboard typecheck/build and disposable PostgreSQL actual-graph/real-PPTX checks passed; revisions preserved unaffected slides and strategy and added zero model calls. Auth/GLM/Storage are mocked; hosted deployment/publication, real owners/providers, browser and rendered visual review remain unverified. Preserved prior uncommitted work; no hosted writes, sending, submission, accepted gate or Phase 10 work.

- 2026-10-15 — Explicit Phase 9 deployment follow-up: applied migration 013 to Supabase, verified RLS/backend-only grants, and published credential-bound workflow 23 (`Z9o3eoHvDVpvFq1t`). Workflows 16–22 were compared with local graphs and already matched; active versions verified without overwrites. Saved safe hosted migration/workflow/access-check evidence in `docs/proposal-generator/phase9`. Focused 12 contract/proxy tests, dashboard typecheck and diff checks passed. Vercel access failed with team-scope HTTP 403 and an alternate authorized connection is pending; dashboard/renderer deployment and local settings remain incomplete. No secret values recorded, business generation, sending/submission, accepted gates or Phase 10 work.

- 2026-10-15 — User connected Vercel and requested hosted testing plus an explicit push to main. Verified dashboard/renderer Git targets and production roots; enabled the four missing proposal production flags, retaining existing secrets. Vercel sensitive values could not be read, so no local secret file was created. Source staging was rejected by automatic review and did not occur; a direct deployment call was cancelled without a new deployment. Prepared the current proposal work for the requested main-branch Git deployment; local build/typecheck, 57 contract/proxy tests and renderer 8/8 are recorded above. No Phase 10 implementation, email sending or tender submission.

- 2026-10-15 — Pushed 4872f48 to main at the user's explicit instruction; both Vercel production projects reached READY on that SHA, with configured proposal UI HTTP 200 and private API 401 checks. User requested removing raw-token UI: replaced it with ordinary account email/password sign-in and server-managed HttpOnly cookies, reusing existing server-only Supabase project configuration. n8n's verified per-account ownership and bearer API clients remain intact; no account was created or bypassed. Seven new session tests and 64 combined contract/proxy tests, typecheck/build passed; corrected deployment verification follows the next main push. No Phase 10 work.

- 2026-10-15 — User-requested proposal corrections: fixed long-text bounds in both proposal views, exposed slide editing, separated RFP save/analyze from explicit accept/generate, connected opportunity acceptance to the existing queue and enforced acceptance in SQL. Added dual private PPTX/PDF export/publication/download using one prepared specification, with no artifact publication after either upload fails. Applied additive migrations 014/015; enabled the existing queue flag; corrected live runner polling from three days to one minute with branch/credential preservation. DeepSeek explicitly deferred; existing provider unchanged. 65 contract/proxy tests, renderer 9/9, typecheck/build, disposable acceptance and actual graph/revision checks passed; fixture browser checks cover acceptance, editing, downloads and responsive bounds. Vercel/new delivery publication verification follows main push; real account generation and PowerPoint visual acceptance remain unverified. Phase 10 untouched.

- 2026-10-15 — Deployed proposal correction commit 8822a67 to main; dashboard and renderer Vercel builds READY. Published dual-export workflow 22 and verified active-version/credential bindings. Real Vercel renderer test through existing n8n credential returned HTTP 200 and valid 15-slide PPTX/15-page PDF; decoded signatures/sizes/hashes checked. Direct ignored local token was stale (401), with no effect on live n8n authentication. Removed temporary synthetic test workflow/execution; saved safe deployment/renderer/route/browser evidence. Production session/page and unauthenticated API checks passed; live browser sign-in/mobile layout verified. Full real-account generation remains unverified; DeepSeek deferred and Phase 10 untouched.

- 2026-10-19 · Dhiya (with Claude) · Proposal generator v2 plan, Step 0. Verified: all 11 `proposal_private` tables hold 0 rows live, so no real proposal has ever been generated; 16-23 save no executions and have no errorWorkflow. Synced live exports of 07, 09, 10, 15 and 16-23 (logic identical to repo), mapped every live workflow ID in `docs/proposal-generator/workflow-ids.json`, captured the live proposal schema in `docs/proposal-generator/live-schema-2026-10-19.sql`, and committed the plan as `docs/proposal-generator/execution-plan-v2.md`. Removed the duplicate `Plan.md`. Blocker: Step 1 live run needs a production test account (U1).
- 2026-10-19 · Dhiya (with Claude) · Workspace mode live: applied migration 016_workspace_actor through the Supabase MCP (verified 1 workspace actor, 7 proposal functions rewritten to actor_allowed, 0 auth.users checks left, auth FKs dropped, unknown actor refused). Pushed the Workspace identity node to live workflows 16, 17, 18, 19, 22 and 23 by editing their live JSON (credentials kept; all still active, updated 19:14-19:15 UTC). Dashboard team-password session (f9fab9e) not yet deployed. Blocker: Vercel deploy needs a push to main.
- 2026-10-19 · Dhiya (with Claude) · Switched every live GLM chat-model node (02, 05, 14, 19 strategist+writer, wf1, wf2) from credential "z ai" to n8n credential "deepseek" (OpenAI type, base URL https://api.deepseek.com). Models: deepseek-v4-pro for the proposal strategist, deepseek-flash elsewhere; 19 model timeout 90 s and maxTokens 8000 because both models reason by default (n8n does not pass reasoningEffort for non-OpenAI model names). Key verified with /models and a JSON chat call; "z ai" kept for rollback. Dashboard team-password login deployed via PR #16 (52cfe15) and verified: /api/proposals returns 401 without a session and rejects client bearer headers.
- 2026-10-19 · Dhiya (with Claude) · Accept flow wired: migration 017 applied live (lead to proposal seed, per-lead generation state); new workflow 24_accept_and_generate (XSTtG2HuhwsrXG1V) published and validated (0 errors); 15 starts it after acceptance and exposes /opportunities/proposal/retry; 08 returns proposal status. Dashboard Proposals tab shows status, PDF preview, downloads and retry (c22a26b), PR #17 into main awaiting merge for the Vercel deploy. Vetted skills (skillguard, 0 findings) copied to .claude/skills, not committed. Not yet verified: a real Accept to proposal run (the Step 6 evidence). Legacy 06 is still active but has no producer left; deactivating it needs approval.
- 2026-10-19 · Dhiya (with Claude) · FIRST LIVE PROPOSAL via the accept flow: lead bf42ab26 ("Modernisation plateforme de données cloud") → proposal 639b6087, delivery ready at 21:20:51 UTC (PPTX 105 kB and PDF 20 kB, 7 FR slides, verified hashes, in private storage). Generation ~26 s after the offer was analysed (DeepSeek strategy 5 s, writing 15 s). Fixed 17 (text body on webhook v2.1) and 24 (response parsing). Evidence: docs/proposal-generator/live-baseline.md. Pending: user check of downloads and preview in the Proposals tab.
- 2026-10-19 · Dhiya · Verified in the deployed dashboard: the Proposals tab shows the generated proposal, the inline PDF preview works, and PDF/PPTX downloads work. Accept flow (plan Steps 1–6) done; Step 7 (template v2 and agents) starts.
- 2026-10-19 · Dhiya (with Claude) · Step 7 agents D and E built: n8n/contracts/proposal-agents.js (D strategy on deepseek-v4-pro with a cited claim per section; E writing on deepseek-flash into the fixed template 2.0.0 outline, one revision with validator feedback, draft fallback). Validators drop uncited claims, numbers or prices absent from cited sources, contact details and URLs, and flag hype words. Migration 019 applied live (content context gains the lead's OliveSoft knowledge matches with contact lines stripped; 9 items verified on lead bf42ab26; content lease 7 min; writing method cited-agent-writing-v2). Workflow 19 export regenerated (3 agents, timeout 360 s); 22 content call timeout 400 s; French timeline/diagram labels. Tests: n8n 50/50, renderer 11/11 plus worst-case fit test (PPTX and PDF), migrations 006–019 on throwaway Postgres 17. Not yet live: workflows 19/22, migration 018 and the renderer wait for PR 18 to deploy.
- 2026-10-19 · Dhiya (with Claude) · Template v2 live (PR 18 merged, renderer deployed, migration 018 applied: new lead proposals seed olivesoft-corporate@2.0.0). Workflows 19 (agents D/E) and 22 (proposal template version, 400 s content timeout) published live with the deepseek credential. First live run (lead 4dc1b1f8, Czech SIEM offer, proposal 00c71054): D validated in 53 s (14 knowledge items, 8 requirements, 5 claims with unsupported numbers dropped) but E failed: D drafts exceeded the 60-word slide budget and E's rewrite stayed over limit, with no fallback that fit. Fix: per-item maxWords in E's input, and the final pass now degrades (drops optional items or sections, default titles, pending response text, WRITING_DEGRADED warning) instead of failing; regression test added. Fixed 19 redeployed; retry pending.
- 2026-10-19 · Dhiya (with Claude) · SIEM proposal 00c71054 failed at writing on retries 2 and 3 (58 s each); workflow 19 saved no executions even with saving switched on, so the cause is still unknown. Added migration 020 (applied live: public.proposal_content_diagnose appends a bounded diagnostic to content_runs.trace) and a Collect/Save diagnostic path in 19 before Record content failure (validator feedback, exception codes, model output sizes and 300-char heads; no provider messages). Writer maxTokens 16000, timeout 90 s. Redeployed live (execution saving temporarily on).
- 2026-10-19 · Dhiya (with Claude) · Root cause of the SIEM writing failures (saved execution 17118): deepseek-flash reasoned until max_tokens (16000 completion tokens, finish_reason length) and returned empty text on both the first pass and the revision. Fix: agent E now calls https://api.deepseek.com/chat/completions directly through HTTP Request nodes with the deepseek credential, thinking disabled, JSON response format, max_tokens 8000 (the chat-model node cannot disable thinking). The diagnostic now records finish_reason and completion tokens. Redeployed live; the SIEM proposal has used all 3 attempts, so verification needs a new accepted offer.
- 2026-10-19 · Dhiya (with Claude) · Finland proposal 47d06e72 (template 2.0.0): agents D and E reached content_ready in 2 min, but delivery failed at render after 3 s (DELIVERY_STEP_FAILED). The same slides render fine locally, and every 1.0.0 run reached ready. Root cause: renderer/vercel.json bundled only fonts/**, so brandAssets() (v2 only) could not read assets/*.png on Vercel. Fixed with includeFiles "{fonts,assets}/**", plus a renderer test checking that every folder read at runtime is bundled (renderer 13/13). Needs PR #19 merged and a Retry for the live check.
- 2026-10-20 · Dhiya (with Claude) · Part 1 review (scan 14, research 02, matching 05/07, read APIs 08/15). Live evidence: the scan failed on 17–19 Oct with a GLM 401 (DeepSeek switch on 19 Oct 20:30 not yet run on schedule); TED used limit 2 and one page, so at most 2 notices a day, and Tavily never produced a candidate; classification-cpv matched additional CPV codes, so medical, exhibition and RAID notices became leads; requirements were description sentences and every plain string was mandatory, so real IT offers scored 0–17%; 5 of 16 matching jobs ended "Retry limit reached" because the 5-minute lease expired during matching and other workers re-claimed the job.
- 2026-10-20 · Dhiya (with Claude) · Migration 021 (local PG17: 006–022 plus assertions 007, 015, 017–019 and 021 pass via db/tests/run_part1.sh): requirement objects {label, quote, mandatory, kind} with verbatim quotes; language, IT relevance and review reason per candidate; non-IT notices held for review; re-scans never replace good data with emptier values; plain strings not mandatory by default; 20-minute leases; requeue_pipeline_job; lead proposals in French only for French offers, otherwise English. Migration 022 adds leads.is_test (flagging rows needs your confirmation).
- 2026-10-20 · Dhiya (with Claude) · Workflow 14: 2×25 TED notices on the main IT CPV codes (72*, 48*), newest first; skips notices already handled; direct DeepSeek extraction (thinking disabled) with retry and continue-on-error; answers paired by notice and external_id; Tavily 10 results; errorWorkflow 10. Workflow 05: direct DeepSeek judgment on capability, every requirement kept (a failed search or answer becomes unknown), quotes matched ignoring spacing and case. 02/05 can no longer downgrade a matched lead; 07 reaches its stage check when a sub-workflow returns nothing. Read APIs return judgments, lead status and review reasons. n8n tests 61/61, dashboard 20/20, typecheck clean. Not deployed yet.
- 2026-10-20 · Dhiya (with Claude) · Live deployment of the Part 1 fixes not done: applying migration 021 on Supabase was blocked pending the owner's explicit confirmation, and workflows 14/08/15 depend on its columns, so no workflow was published. The 05:00 UTC scan still runs the old graph (now on DeepSeek). The remaining live steps are listed in docs/part1-review.md.
- 2026-10-20 · Dhiya (with Claude) · Part 1 fixes live (owner confirmed): migrations 021/022 applied; workflows 14, 05, 02, 07, 08 and 15 published from the exports after a drift check. One-off scan execution 17401 (21 s): 50 TED notices, 31 queued with capability requirements, 10 NOT_IT, 9 NO_DEADLINE; schedule restored to daily 06:00 Tunis. The 5 stuck jobs were requeued and all matched on the first attempt. 11/31 new leads matched within about 20 minutes with no failures, and fit scores now separate offers (German IT 75%, Dutch IT 67%, Czech medical IS 64%, licence or backup purchases 0%). 5 test leads flagged is_test. Follow-ups: NO_DEADLINE holds some real IT offers; some licence-only purchases still pass as IT.
- 2026-10-20 · Dhiya (with Claude) · Part 1 follow-up live (owner confirmed): migration 023 applied (`deadline_kind` on candidates; record_discovered_opportunity stores it and passes it to the lead). Workflows 14 and 15 republished after a drift check against f2283b8. Live 14 now reads `deadline-receipt-request-date-lot` (negotiated procedures and competitive dialogues), keeps the earliest lot deadline when lots differ, and treats licence-only purchases as not IT; its execution saving is off again and the daily 06:00 Tunis trigger is unchanged. The live 15 query returns 66 opportunities (43 with a lead, 21 held with a reason). This morning's scheduled scan (execution 17744) succeeded with no new notices since the 00:56 run.

- 2026-10-20: the 6 test proposals (12 artifacts, 12 stored files) were deleted by the owner (files from the Storage page, rows in the SQL editor, child tables first: the proposal_private foreign keys are NO ACTION, not cascade). Verified live: proposals, artifacts, runs, generations, jobs and stored files are all 0; 79 leads (65 matched) and 77 pipeline jobs are untouched. The Proposals list now scrolls on its own (1250280).

- 2026-10-20 — Pulled main to 9e2fc46 before implementation. Used n8n MCP to preserve newer live deadline fixes, add free official BOAMP/TED France, Find a Tender England and HAICOP Tunisia adapters, and remove Tavily from scheduled collection. Twelve adapter/discovery tests, hosted 21-node validation, and disposable PostgreSQL allowlist/intake/replay checks passed. After explicit user approval, migration 023 ran in execution 18070 and workflow i4S6GuhlVYPwC3yk was published; collection 18039 returned 61 candidates. Production 18072 persisted new-country candidates: readback 18075 found 5 BOAMP/17 England/17 Tunisia with 14 queued; authenticated API 18080 returned all new sources. Saved safe evidence and credential-free inactive export. Vercel public page 200/private route 401; authenticated browser confirmation blocked by MCP team-scope 403. No dashboard edit/redeployment, automatic acceptance, bid submission, or gate sign-off. Recovered local disk space and restored interrupted source/dependencies; temporary verification workflows archived after readback. Peer review remains open.

- 2026-10-20 — Added persistent manual pipeline additions and database-controlled automatic membership for completed RAG scores strictly above 70%, with no proposal/acceptance side effects. User explicitly allowed manual additions below 70% and chose preparing Git deployment while Vercel MCP lacks team access. Added per-opportunity Add to pipeline/In pipeline states, incomplete-detail review/add flow, membership-aware overview/list proxies, and retained outside-pipeline detail access. Migration 024 passed disposable boundary/manual/replay tests; 3 proxy tests, typecheck/build, six-node n8n validation and fixture browser checks at 1360/375px passed. Created credential-bound inactive workflow 25 (KcJx8sBYnu7gO0rS), saved inactive credential-free export and deployment order/evidence. Live migration/publication, production Git/Vercel release, real-account browser verification and peer review remain pending; country scanner left active. No release gate checked.

- 2026-10-20 — User explicitly requested the final live migration/workflow: applied 024 in n8n execution 18163, confirmed RLS/backend-only grants, and published workflow 25 (KcJx8sBYnu7gO0rS), final version 7f47afc7-660c-4429-987c-1c8528235cb8. Live transaction 18172 verified a real 0% manual addition, replay and zero acceptance/proposal changes, then rolled it back. Corrected malformed UUID handling after an initial 500; disposable actual-query checks passed and hosted API execution 18210 returned list/replay 200, invalid 400 and missing 404, with 10 persisted members (9 existing explicit choices, 1 automatic). Both public endpoints reject unauthenticated access with 403. Saved pipeline-live.json and refreshed credential-free inactive import export. Temporary verification workflow archived; production Git/frontend deployment, peer review and real-account browser check remain open. No proposal generated or bid submitted.

- 2026-10-20 — User requested finishing by pushing the completed country discovery and gated pipeline changes. Fetched main and prepared the release with migration 024/workflow 25 already live and local build/typecheck/browser/database checks passed. Git-triggered Vercel deployment verification follows the push; authenticated production browser validation and peer review remain open.

- 2026-10-20 — Pushed feature commit 681e1cdb2e7ef951cf686299d2e900466c9d3c0d to main at the user’s explicit request. GitHub MCP reports successful Vercel dashboard and renderer deployments. Production dashboard returned 200, served the new Add to pipeline frontend code, and rejected unauthenticated POST /api/opportunities/pipeline with 401. Saved git-release.json. Migration 024 and workflow 25 were already verified live; authenticated real-account browser validation and peer review remain open.

- 2026-10-20 — User requested removing all frontend mock data and pulling before pushing. Pulled main through 57f26a8, resolved the Discovery overlap while retaining upstream deadline kinds, removed seeded opportunities/jobs/local demo adapter and fallback, simulated actions, sample downloads/generator and illustrative proposal cover. Missing configuration or failed status checks now show an unavailable/retry screen. Live n8n cleanup execution 18327 flagged the exact remaining verification fixture; its transaction confirmed all other pipeline memberships preserved (9 manual, 1 automatic). Published read API version 2ec61f36-4433-4368-806b-7524d4b0723c to exclude flagged fixtures from activity and detail reads; archived the temporary cleanup workflow. Final typecheck/build, all six empty-view/stale-cache/failure browser checks and existing manual-pipeline desktop/mobile checks passed. Production Git deployment verification follows push; authenticated production browser and peer review remain open.

- 2026-10-20 · Dhiya (with Claude) · Delivery failure of the GIP MDS proposal (run 54fb990b) traced to two causes, fixed in code, not yet live. (1) Writer: the model returned JSON plus extra text and `agentParse` was strict (execution 18358); it now keeps the first complete JSON object. (2) Renderer: `GET /api/render` on Vercel returns 500 FUNCTION_INVOCATION_FAILED on every production deployment since PR #18 (0d32c04 returns 200, 6ca21e6 returns 500), so the 2026-10-19 "assets" fix did not cure it; fonts and logos were read through a helper, which Vercel cannot trace. Files are now named by literal paths, the function reports a load failure as 503 RENDERER_LOAD_FAILED, and a packaging test renders from a folder holding only literally named files (it fails on the old code). Workflow 22 now keeps the renderer status, code and short message in the delivery run, and the Proposals panel names the failed step. Tests: renderer 14/14, n8n 72/72, dashboard 23/23, typecheck clean. To verify after Firas merges: `GET /api/render` returns 200, then republish 19 and 22 (needs owner confirmation) and retry the proposal.

- 2026-10-20 · Dhiya (with Claude) · Delivery fix published live (owner confirmed): after a drift check against the committed exports (none), only the changed Code nodes were replaced, with live credentials and settings kept. Workflow 19: Prepare handoff, Validate strategy, Writer handoff, Validate writing, Validate revision (tolerant JSON parsing). Workflow 22: Validate rendered artifact (keeps renderer status, code and a short message). Both active, versionId === activeVersionId, new code confirmed in the live graph. Workflow 19 still saves executions (all), left on to read the next retry; 22 saves none. Not verified yet: the renderer fix needs PR #22 merged (GET /api/render still 500), then a Retry of proposal 3aca0516.

- 2026-10-20 · Dhiya (with Claude) · Delivery fix verified: after PR #22, `GET /api/render` returns 200. Proposals 3aca0516 (GIP MDS, 3rd attempt) and c2d6e3fa (Austria, 1st attempt) are both `ready`, each with a PPTX and a PDF on template olivesoft-corporate@2.0.0.

- 2026-10-20 · Dhiya (with Claude) · Pipeline, matching and RAG audit (owner confirmed each live change).
  - **Pipeline.** The live "above 70%" rule (migration 024) was correct, but 7 leftover test acceptances, whose proposals had been deleted, kept 0–17% leads in it. Their acceptance and addition rows were removed. The pipeline is now Austria 80%, Germany 75% (automatic) and GIP MDS 50% (has a proposal). The 2 `proposal_ready` leads keep their status because they still hold old workflow-06 bundles.
  - **Dashboard.** Accept now works on a lead opened from Opportunities that is outside the pipeline (it looked the lead up in pipeline leads only), and an accepted lead joins the pipeline immediately.
  - **Matching audit.** Over 290 judgments from the last 60 runs of workflow 05:
    - Retrieval never returned empty, and the quote check rejected only 2 answers.
    - The "supported" judgments read correctly.
    - Most "unknown" and "unsupported" judgments are real gaps (GIS, M365, hosting, help desk), which is why only 2 of 73 leads score above 70%.
  - **Workflow 05.** Every unknown was overwritten with a generic note. It now keeps the judge's reason, or says whether the search was empty, the answer invalid or the quote not found. Published after a drift check (only "Validate and assemble matrix" changed).
  - **Knowledge base.** 3 personal student CVs had been cited 78 times as OliveSoft evidence. They were removed from Qdrant (9 points), Storage and `knowledge_documents`, together with the stale v1 rows and files of C01 and STK-01. The 11 leads whose judgments cited them were re-matched (execution 18567, no failure), and 53 other evidence rows were removed. 41 documents and 52 searchable points remain.
  - **RAG benchmark.** Workflow 11 was rebuilt over the live IDs with 29 EN/FR labelled queries and 4 negatives: hit@5 29/29, hit@1 0.966, MRR 0.983 (execution 18597, run d68034aa). Negatives score up to 0.613 against a labelled minimum of 0.642, so no similarity cut-off was added and the judge stays the filter.
  - **Checks.** n8n 75/75, dashboard 23/23, typecheck clean. The browser test gained an "accept outside pipeline" step, not run locally because Playwright is not installed. The dashboard fix deploys after merge.
  - **Open.** 12 older leads still have sentence-style requirements from before 021. Supabase reports RLS disabled on 10 public tables, which is the owner's decision.

- 2026-10-20 · Dhiya (with Claude) · Re-extraction of the 12 pre-021 leads (owner confirmed each live step).
  - **Source.** The stored text was cut at 700 characters, so the full notices were re-read from the TED search API by publication number. The body was built exactly as in workflow 14, and TED returned all 12.
  - **Backup.** Taken before any change, with status, extracted, raw_payload, candidate fields, 91 judgments and 170 matches, as a local JSON file in the session notes. A backup table was not created because the migration was declined.
  - **Extraction.** Temporary workflow `nQ1aD2C91pWEmUEE` ran the committed EXTRACTION_PROMPT and the quote validation of 14 with no database writes (execution 18619, 9 s). 10 leads got 63 object requirements with verbatim quotes; the 63 quotes were re-checked locally against the TED text, with 0 missing. The Slovak exhibition notice (a98bf5b7) and the Norwegian medical-supply notice (cd39eb14) got no capability requirements (`it_relevant=false`) and were left unchanged.
  - **Apply.** One guarded `execute_sql` updated, for the 10 leads, `extracted.requirements`, `raw_payload.language` and the candidate requirements, evidence, language and `it_relevant`, then set status `researched`. md5 fingerprints of the stored requirements matched the extraction file for both leads and candidates.
  - **Re-match.** Temporary workflow `spys8QUNvxrKYisa` called the published 05 once per lead (execution 18628, 3 min) and all 10 reached `matched`. 18 leftover judgments beyond the new requirement counts were deleted, and b3a43e31 and 2175dc44 were set back to `proposal_ready`. Both temporary workflows are inactive and still need archiving in the n8n UI.
  - **Fit before → after:**

    | Lead | Before | After |
    |---|---|---|
    | Swiss IT b3a43e31 | 0 | 50 |
    | Finnish IT 051331ee | 0 | 50 |
    | Polish XDR ff667ce8 | 6 | 15 |
    | Czech SIEM 4dc1b1f8 | 6 | 13 |
    | Czech RAID 0c63d29e | 17 | 17 |
    | Italian Zucchetti 16c87e0d | 25 | 17 |
    | Romanian VMware bba0e1a9 | 17 | 13 |
    | Swiss medical coding b24eb71d | 0 | 0 |
    | German GIS 79d4d050 | 8 | 0 (8 unknown, 7 unsupported: no GIS evidence) |
    | Finnish repair 2175dc44 | 0 | none (3 procedural requirements, all unknown) |

    None is above 70%, so pipeline membership is unchanged. The unknown judgments carry the judge's reasons, not search failures.
  - **Open.** The 2 non-IT leads still have sentence requirements. The Finnish repair extraction kept procedural "fill in Annex 1A/1B" items, which the prompt should exclude.
  - **Clean-up.** The temporary workflows `nQ1aD2C91pWEmUEE` and `spys8QUNvxrKYisa` were removed through the n8n API. Like the earlier one-off runs (KB clean-up, re-match and benchmark run of 2026-10-20), they were permanently deleted, not archived, so their own executions (18563, 18567, 18597, 18619, 18628) can no longer be opened. What remains as evidence: the database state (judgments, lead status, evaluation run `d68034aa`), the workflow 05 executions they called, and these notes. Future one-off runs should be archived from the n8n UI if their executions must stay readable.

- 2026-10-20 — Added current-code architecture/component and pipeline diagrams, a 26-workflow inventory, and an API reference covering all 20 dashboard route files (26 HTTP operations) and 25 n8n webhook nodes. Added reproducible local test/evidence scripts, enabled all renderer tests, made Part 1 runnable in disposable Docker while preserving PG_BIN, wired assertions 015, brought stale integration schemas/provider mocks and browser login fixtures up to the current contracts, and isolated generated outputs from historical samples. Final evidence: docs/test-evidence/2026-10-20/results.json (baseline 5a840e0751330cb3f064c9c07411f96de4c9fec9 plus hashed working-tree inputs; tested inputs unchanged during run). Unit suites 75/75 n8n, 14/14 renderer, 23/23 dashboard; typecheck/build and all 3 browser fixture scripts passed; 8/9 disposable DB suites passed. Review/regeneration remains failing: a saved one-item executive-slide edit violates the four-item layout and throws LAYOUT_CAPACITY_SPLIT_REQUIRED. This product defect and workflow-15 invalid response-status expressions are documented, not fixed by this documentation pass. README/integration docs distinguish current implementation, historical production records and verification gaps. No production workflows, migrations or paid providers were called, no historical samples changed, and no review/release gates were marked complete.

- 2026-11-02 — Frontend rebrand (presentation only; no API, `lib/*` or n8n change). New animated landing at `/` presenting every feature; the dashboard moved to `/workspace`; `/proposals` restyled. Dark aurora theme from the logo gradient, `motion` added for entrance animations, CSS split into `dashboard/app/styles/`, views extracted to `dashboard/components/workspace/`, UI copy English only, duplicate widgets removed (identical sparklines, pipeline summary strip). Verified locally: `npm run build` (typecheck included) passed, `node --test dashboard/tests/*.test.cjs` 35/35, and `scripts/test-browser.mjs` passed live-only, opportunity-pipeline and proposal-workspace with mocked APIs. Not yet verified on the hosted Vercel deployment.
- 2026-11-02 — Dashboard performance and chart follow-up: removed all `backdrop-filter` blur (re-blurred every frame over the animated background), converted looping pulse/shimmer/flow animations to transform/opacity only, throttled the pointer spotlight to one update per frame, and replaced the momentum chart's cumulative line with bars that keep their identity and transition height on period switch or refresh. Build and 35/35 dashboard unit tests pass; browser suites were not re-run for this follow-up.
- 2026-11-02 — Production copy pass: removed developer/status wording from the UI ("n8n connected", live chip, job IDs in toasts, "not configured"/"provisional"/"not performed" notes, disabled Canva button, unused instructions field) and reorganized the Knowledge page into an upload panel plus a document library grouped by family with search, sort, version, date and status. Build and 35/35 dashboard unit tests pass; browser suites not re-run.
- 2026-11-02 — New landing page at `/`: assembling logo hero, problem/solution, word-by-word tagline reveal, benefits, evidence matrix example, three steps, product facts, FAQ, approval guarantee and final CTA; Geist typeface, flat black surfaces, Phosphor icons (new dependency), noindex metadata, branded 404 and skip link. Build and 35/35 dashboard unit tests pass; not visually reviewed in a browser. Legal links and an og:image are still missing.

- 2026-11-02 — Production remediation prepared locally; review/release gates remain open. Removed explicit-selection fallback, separated ID-based details, consolidated/fenced/visibility-paused polling, bound acceptance to its captured lead and kept conflict codes. Added authenticated metadata/completion proxies, direct browser Storage uploads, inactive workflow 27 with persisted intents, byte/type/signature/SHA-256 checks, exact 10 MiB limit, completion lease/replay/committed-intake recovery and expired-object cleanup. Added candidate pre-006 baseline, full-filename migration manifest, migrations 030/031 for backend-only public access and upload intents, schema/grant inventory query, recovery/pruning runbooks, environment deployment validation and CI. Bounded Tavily tools to 30 seconds/three attempts per invocation and disabled polling payload retention in exports; local 07 already targets 24, but its current live graph is MCP-inaccessible. Fixed malformed workflow-15 HTTP statuses, stale country/review test fixtures and the mobile search selector. Final local checks: 149/149 n8n, 40/40 dashboard, 19/19 renderer, typecheck/build/docs, all 11 disposable DB suites, and desktop/mobile browser regressions (including research refresh, hidden polling, missing details, original-lead acceptance and dialog reset). Synthetic dump/restore measured 3–27 seconds, not a production RTO. Evidence: [verification record](docs/test-evidence/2026-11-02-remediation/verification.json), [rollout/recovery](docs/remediation/recovery-and-rollout.md), [read-only live workflow inventory](docs/remediation/live-workflow-inventory.json). No deployed workflows/migrations were changed, no real tender/provider journey or native PowerPoint inspection occurred, and backup coverage/editor/SMTP/access-control gates remain unresolved. Concurrent landing-page commit a664691 included most remediation files; preserved it and left final CSS/backend permission follow-ups for review.
- 2026-11-02 — Interactive landing page: canvas particle fields (hero signal field with cursor repel and click pulses; converging logo in the final CTA), magnetic logo dots and CTA, scroll-velocity marquee, pinned five-stage "Follow one tender" story (stacked on narrow screens and under reduced motion), fit simulator using the documented rule (mandatory ×2, supported 1, partial 0.5, unknown 0, above 70% joins), 3D tilt benefit cards, draggable 3D deck and counting facts. No new dependency. Build and 40/40 dashboard unit tests pass; not yet reviewed in a browser.
- 2026-11-02 · Dhiya (with Claude) · Canva round-trip built locally (not live). Canva Connect integration created by the user; n8n OAuth2 credential `canva` checked with one read-only `users/me` call (HTTP 200, team user), temporary check workflow deleted. Added export/SHA-256/file-check functions to `n8n/contracts/canva.js` (8/8), migration 032 `canva_designs` + `canva_api` (renumbered from 030 after main took 030/031), generated workflow `28_canva` (renumbered from 27; exported-graph integration test passes: open, no-op reopen, sync to revision 2, replay, 401, split import, unknown POST), dashboard route/proxy/controls. Fixed the download proxy to accept revision folders above 1. Not done: apply 032, publish 28, Vercel flag, live Scenarios D/E. Two pre-existing n8n tests (knowledge_ingestion, presentation_design idempotency) fail only on this Windows CRLF checkout.

- 2026-11-02 — Diagnosed repeated Verification failures from [GitHub run 41540258576](https://github.com/Firas-eng-hub/Olivesoft/actions/runs/41540258576). CI configuration errors: Node 22 rejected the stable-spelling isolation flag; the database job omitted renderer dependencies (`pdf-lib` missing); `ubuntu-latest` selected Ubuntu 26.04, unsupported by Playwright 1.56.1. Prepared fixes: compatible experimental flag alias, Ubuntu 24.04 runners, renderer install in DB job, bounded job durations and retained grouped DB diagnostics. Verified locally on Node 22.23.4: 149 n8n + 19 renderer + 40 dashboard tests, typecheck/docs/build, affected proposal-content disposable DB suite and all three browser suites passed. [Evidence](docs/test-evidence/2026-11-02-ci-repair/verification.json). Vercel branch previews are separately BLOCKED with account-configuration metadata: cs-enit commits have no associated GitHub author; merge e8ff0d7 is attributed to Firas-eng-hub and production deployment is READY. No account/author rewrites, deployment or production changes; CI repair remains local until committed/pushed, so hosted green status is not claimed. Release gates remain open.

- 2026-11-02 — User explicitly authorized committing/pushing the CI repair directly to main after pulling. `git pull --no-rebase origin main` fast-forwarded cleanly to c9ed704; manifest, deployment-config, documentation and whitespace checks passed again. Preparing the verified CI repair with the authenticated Firas-eng-hub noreply identity for correct Vercel attribution; no global Git identity or existing commit history changed. Hosted verification follows the push.

- 2026-11-02 — Follow-up to CI repair aca0f8c: [hosted run 41542517153](https://github.com/Firas-eng-hub/Olivesoft/actions/runs/41542517153) exposed two missing Poppler calls (`spawnSync pdftotext ENOENT`, 147/149 n8n) and a skipped renderer verification; the browser job passed. The first DB suite raced PostgreSQL's Unix-only temporary initialization server and then lost its socket. Added explicit CI installation of poppler-utils/Python, a shared bounded final-TCP readiness helper across all 11 DB runners, explicit SQL TCP hosts, and a CI regression holding initialization open to reproduce the misleading Unix readiness. Local Node 22 checks: 149/149 n8n, 19/19 renderer (zero skipped), 40/40 dashboard, typecheck/docs and all 11 DB suites passed; startup-race regression and shell syntax passed. [Evidence](docs/test-evidence/2026-11-02-ci-prerequisites/verification.json). Pulled main before preparing the follow-up push; hosted status will be checked after push. No production data/workflow changes or release gate sign-off.
