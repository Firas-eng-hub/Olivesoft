# OliveBranch architecture

Updated 2026-11-04 against pulled source `9b1ea2e`. Start with the [complete current-system guide](current-system.md) for actual UI usage and deployment distinctions. The [read-only n8n observations](test-evidence/2026-11-04-documentation/workflow-observations.json) record the visible inventory and ten published graph reads. Other production observations below retain their original dates; no fresh business execution or hosted browser check was performed. Transport contracts are in the [API reference](api-reference.md).

## Components and responsibilities

```mermaid
flowchart LR
  U[Team browser] <-->|HTTPS; team access| D[Next.js dashboard on Vercel]
  D <-->|Server-side api-key; authenticated proxies| N[n8n on Azure]
  S[Official procurement sources] --> N
  N <-->|Queries; durable jobs; proposal state| P[(Supabase PostgreSQL)]
  N <-->|Private originals and generated files| B[(Supabase Storage)]
  N <-->|Vectors and document payloads| Q[(Qdrant)]
  N <-->|Document and query embeddings| G[Gemini]
  N <-->|Extraction; judgments; proposal agents| L[DeepSeek]
  N <-->|Search and selected-page extraction| T[Tavily]
  N <-->|Interactive discovery fallback| A[SerpApi]
  N <-->|Bearer-protected rendering| R[Deterministic renderer on Vercel]
  B -->|Server-validated downloads| D
```

The dashboard displays persisted results, validates transport input, and submits explicit user actions. n8n owns research, matching, orchestration, generation, and database decisions. SQL functions own atomic claims, idempotency, state transitions and persistence. The renderer creates native PPTX objects and a separately composed PDF from validated content/design; it does not research, score opportunities, or invent proposal facts. PDF output is not proof of PowerPoint visual fidelity.

There are two proposal entry points: accepting a lead in the main dashboard, and the separate `/proposals` workspace for explicit proposal creation/RFP upload/generation. Both currently use shared team access and a fixed workspace actor. The older per-user ownership schema and negative tests do not establish per-user authentication in production.

## Data pipeline

```mermaid
flowchart TD
  Sources[TED France; BOAMP; Find a Tender; HAICOP] --> Scan[14: scan and extract]
  Scan --> Candidates[(opportunity_candidates)]
  Candidates -->|Complete, relevant notice| Intake[queue_tender_intake]
  Candidates -->|Incomplete: human review via 15| Intake
  Manual[Manual JSON intake via 00] --> Intake
  Intake --> Jobs[(leads; pipeline_jobs)]
  Jobs --> Worker[07: leased worker]
  Worker --> Research[02: prospect research]
  Research --> Prospects[(prospects)]
  Worker --> Match[05: requirement matching]
  Match --> Search[04: Gemini query embedding and Qdrant search]
  Search --> Match
  Match --> Judgments[(matches; requirement_judgments)]
  Judgments --> Assess[(opportunity_assessments)]
  Assess -->|Fit strictly above 70%, eligible deadline; or explicit membership| Pipeline[(opportunity_pipeline)]
  Pipeline --> Reads[08 / 25: dashboard reads]
  Assess -.->|Eligible automatic draft; local runner path| Bridge
  Assess -->|Explicit acceptance through 15| Accept[(opportunity_acceptances)]
  Accept --> Bridge[24: seed proposal; track lead_generations]
  Bridge --> RFP[17: analyze lead-derived offer text]
  RFP --> Delivery[22: delivery orchestration]
  Delivery --> Content[19: strategy and writing agents]
  Content --> Design[Versioned design contract; shared with 20]
  Design --> Renderer[Renderer; shared with 21]
  Renderer --> Storage[(Private PPTX and PDF; registered artifacts)]
  Storage --> Reads
  Upload[12: knowledge upload] --> Originals[(Knowledge originals and knowledge_documents)]
  Originals --> Ingest[03: extract; chunk; embed; upsert]
  Ingest --> Index[(Qdrant olivesoft_knowledge)]
  Index --> Search
```

This is an illustrative code-derived flow, not a recorded execution. Workflow 22 prepares design input and calls the renderer directly, which resolves the versioned design contract; it does not call workflows 20 and 21 as separate steps. Workflow 24 calls 17 and 22 through Execute Workflow nodes in both current source and the published graph read on November 4. Workflow 22 calls content 19 over HTTP and the renderer directly. Public service origins remain configured in exports.

Pipeline membership is distinct from acceptance. Migration 024 includes non-test matched/proposal-ready leads with fit **strictly greater than 70** and no expired deadline, plus explicit manual additions and acceptances. Manual addition below that score is allowed. Membership and acceptance are separate decisions. Migration 027 and runner 07 implement one automatic first draft for an eligible unaccepted lead above 70%; the UI reads its separate draft state. Its guards have historical live evidence, but a completed first automatic draft remains unverified and the current live runner graph is MCP-inaccessible.

## Workflow inventory

All exports are under [`n8n/workflows`](../n8n/workflows/). Names below omit `.json`. Recorded IDs 00–24 come from the [2026-10-19 map](proposal-generator/workflow-ids.json); 25 comes from the [2026-10-20 pipeline evidence](opportunity-discovery/pipeline-live.json). The November 4 connected inventory reports the core workflows active except 06, 11 and 26; workflow 27 was not returned. Current metadata is in the observation file above. Publication does not prove current execution success or equivalence to the local export.

| Export | Trigger | Responsibility and principal persisted data | Recorded live ID |
| --- | --- | --- | --- |
| 00_intake | POST webhook | Validate JSON and atomically queue `leads`, `pipeline_jobs`, identities/requests | `HLRFqAAfEMRXhFbw` |
| 01_tender_detection | POST webhook | Legacy direct insert into `leads` (`POST /webhook/tenders`); still active because the dashboard uses it unless async intake is enabled; its export does not match the live graph | `hiy8UJ2hy94RQCJo` |
| 02_prospect_research | Sub-workflow | Agent with Tavily search and extract tools (up to 6 iterations); every fact needs a cited, verbatim excerpt from a page the tools returned; one `prospects` row per run, lead stage | `qcN9uUV2kKWmfsO7` |
| 03_knowledge_ingestion | Sub-workflow; manual branches | Extract originals, chunk/embed/upsert Qdrant, `knowledge_documents` | `1nspjntygwd5WWej` |
| 04_rag_search | Sub-workflow; manual check | Query embedding and dense document retrieval; no support judgment | `xQWRueCw6zpLkfCT` |
| 05_requirement_matching | Sub-workflow | Requirement judgments/evidence into `matches`, `requirement_judgments` | `9RXlfrAqDJlMfke0` |
| 06_proposal_generation | Sub-workflow | Legacy bundles in `pipeline_artifact_bundles`, `pipeline_artifacts`; deactivated 2026-10-20, nothing calls it | `WZmKWIoyOeqKEdbn` |
| 07_job_runner | Every minute | Claim/resume/checkpoint/retry `pipeline_jobs`; local graph calls 02, 05 and 24; current live graph inaccessible | `zmS9cdIWyLRBg3zb` |
| 08_read_api | Six GET webhooks | Leads, jobs, judgments, knowledge inventory and legacy artifacts | `HFwm7nYrcDS4adfZ` |
| 09_actions | Four POST webhooks | Queue retry, research refresh, failed-draft retry or retained legacy proposal jobs | `VP8TbYQVyHunpCTs` |
| 10_error_handler | n8n error trigger | Normalize execution failures into `pipeline_errors` | `3qyIiBfrSWIGE0PD` |
| 11_rag_evaluation | Manual | Labelled retrieval queries and `rag_evaluation_runs` | `HEZQc2ELKZTASdGb` |
| 12_knowledge_upload | Binary POST webhook | Store original; register/version `knowledge_documents`; start 03 | `dvXGNUUukgVpkZgL` |
| 13_tender_discovery | Two GET webhooks | Interactive TED/Tavily suggestions; SerpApi fallback; no automatic intake | `I3bURz1ImcNBPhqr` |
| 14_opportunity_scan | Daily 06:00 Africa/Tunis | Four official feeds, extraction, review/queue/expire `opportunity_candidates` | `i4S6GuhlVYPwC3yk` |
| 15_opportunity_api | GET and three POST webhooks | List/review/accept candidates; acceptance starts 24; proposal retry | `F9ynrtrOPJ98NskB` |
| 16_proposal_foundation | POST webhook | Proposal commands in `proposal_private.proposals`, jobs and command ledger | `SKQnENKBtWWmjPRb` |
| 17_rfp_ingestion | Two POST webhooks; internal caller | Studio TXT analysis, PDF/DOCX/TXT tender extraction and internal offer-text analysis | `ZTWLq7L4KEivVa0B` |
| 18_company_research | POST webhook | User-confirmed official pages/excerpts into `proposal_private.company_profiles` | `jxvVMDP708OVUP2R` |
| 19_proposal_content | POST webhook | Cited strategy/writing, validation, `content_runs` and diagnostics | `Yg1Afj2FQsICaJ01` |
| 20_presentation_design | Sub-workflow | Resolve template tokens/layouts; no standalone persistence | `fxxuvstKbaz2TFAY` |
| 21_presentation_render | Sub-workflow | Validate render envelope and return explicit bytes/QA | `NhidllmAI7QRu5fZ` |
| 22_proposal_delivery | POST webhook | Leased generation, profiles/content/render/upload; `delivery_runs`, artifacts | `THlIjhYIJAdwVSZ8` |
| 23_proposal_review | POST webhook | Review/email draft, selective revisions, `content_revisions`; no sending | `Z9o3eoHvDVpvFq1t` |
| 24_accept_and_generate | Sub-workflow | Accepted lead → seed → RFP → delivery; `lead_generations` | `XSTtG2HuhwsrXG1V` |
| 25_opportunity_pipeline | GET/POST webhooks | Membership view and `opportunity_pipeline_additions` | `KcJx8sBYnu7gO0rS` |
| 26_simulated_feed | Manual | Replays the three fixture tenders through intake as `is_test` leads (hidden, never drafted), for demos and benchmarks; created inactive on 2026-10-20 | `uXGX8cBcvj6hFAYy` |
| 27_tender_uploads | Two POST webhooks and scheduled cleanup | Prepared private tender upload intents, completion and expired-object cleanup; UI wired, not returned by visible November 4 live inventory | — |
| 28_canva | Webhook | Ready proposal import/check/sync; private artifact revisions and edit baseline, migrations 032/033; active graph read November 4 | `5WSlRtSK5wFjkBoF` |

Legacy caveats: 01's export differs from its recorded live graph and still calls duplicate research ID `yCkgzoyxGkFdWFto`. The canonical 02/05 IDs above differ from older IDs in historical overview notes. Current local workflow 07 routes proposal/draft jobs to 24; its live graph could not be read. Dashboard `/api/actions/generate` returns 410. Workflow 03 retains manual/legacy ingestion branches with differing embedding settings. Do not infer that every export is the active deployment.

## Retrieval, generation, and recovery

The current retrieval workflow uses `gemini-embedding-2`, 768 dimensions, cosine vectors in `olivesoft_knowledge`. The Supabase ingestion path chunks by section (target 1,500 characters, overlap 200), stores document/version/type/source metadata and removes older versions after upsert. Supported ingestion/upload families are CV, project, stack (`expertise` in the UI), client and tool. Matching primarily judges CV/project/stack evidence; the unfiltered search and proposal context can include the wider corpus. Payload indexes include `asset_type`, `document_id`, `version`, `keywords_norm`, and `source`; keyword indexing does not imply hybrid search is implemented.

Search 04 filters `source=supabase_storage`, optionally filters type, over-fetches `top_k * 3`, deduplicates by document, and returns bounded results/excerpts. It supports three strategies (`dense` default, `balanced`, `hybrid`) and top 5 or 10. There is no similarity threshold: on the 38 labelled queries the lowest labelled top score (0.654) is only 0.011 above the highest no-match score (0.643), too thin to rely on. Workflow 05 assesses every requirement against cv, project and stack evidence and checks quotations; failed/invalid answers become unknown with a reason. Similarity alone is not a fulfillment score. [RAG evaluation](rag-evaluation.md) records the retrieval metrics, the four-configuration comparison and the requirement-matching result (accuracy 83.3% on 24 labelled requirements).

Research 02 is an agent with a Tavily search tool and a Tavily extract tool. A code step then keeps a fact only if its URL was returned by a tool in the same run, its excerpt occurs verbatim in that output, and the page is about the buyer (not a homonym); the database re-checks this on write. Revenue is a sourced range or empty. On the 20 leads of the pipeline plus the top 20 by fit: sector found for 95%, at least one cited fact for 95%, a revenue or budget range for 35%, no uncited claim. Workflow 18 is a separate deterministic, user-reviewed page/excerpt workflow, not autonomous prospect research. Content 19 can cite prospect facts (`prospect:N`) in its context, positioning and value-point slides; delivery 22 creates neutral company profiles when absent and does not read prospect facts. Unsupported claims and missing inputs remain explicit.

Pipeline jobs use atomic SQL claims with row locking, lease tokens and checkpoints. Migration 021 extends the intake/matching lease to 20 minutes. The worker polls each minute, limits attempts to three, and schedules failure backoff using `2^attempts` minutes (2, 4, then 8 minutes; the third failure ends the job). Checkpoints prevent restarting completed stages; stale lease tokens cannot commit. Proposal content/delivery use their own run tables, leases and state machines; retries reuse persisted progress and require the same scoped request key. Read-only status polling does not retry generation.

Acceptance is idempotent since migration 027: `lead_generation_claim` takes one lock per lead and kind and returns the running or ready proposal instead of starting another, so two accepts start at most one generation. A lead has at most one automatic draft job (a unique index), and a draft and an accepted proposal can coexist. Intake detects conflicting payloads under one key, and manual membership uses one row per lead.

## Access and configuration

- Dashboard live transport requires `OLIVESOFT_UPLOAD_TEAM_PASSWORD`, `OLIVESOFT_N8N_UPLOAD_URL`, and `OLIVESOFT_N8N_UPLOAD_API_KEY`. Without valid configuration it shows unavailable/retry states; mock data was removed. The upload URL supplies the n8n origin.
- Main workspace APIs use `x-olivesoft-upload-password`. The server adds n8n `api-key`. Proposal workspace APIs use a 12-hour HMAC-signed HttpOnly cookie, restricted to `/api/proposals`, SameSite=Strict, Secure in production; writes require the same Origin. The n8n proposal workflows check bearer shape then resolve fixed actor `00000000-0000-4000-8000-000000000001` (migration 016). This is shared workspace access.
- n8n credentials hold database/provider/storage/renderer secrets. Exports omit credential values. Hosted n8n denies `$env` expressions; public service URLs in exports are configuration, not secrets. Rebind credential names after import; never use `NEXT_PUBLIC_` for service keys.
- Supabase holds original knowledge files, private RFPs and private proposal outputs. New proposals use `olivesoft-proposal-private`; legacy bundles use `olivesoft-proposals`. Download proxies verify location/type/size and file signatures; the new proposal proxy also verifies SHA-256 before returning bytes. Signing URLs expire after 60 seconds and are not exposed as an arbitrary redirect.
- `proposal_private` and pipeline membership objects have backend-only grants/RLS rules in migrations. This does not prove all public tables have RLS enabled; `Truth.md` records ten public tables without RLS as of the historical audit. This documentation pass does not audit or change production grants.

## Historical production evidence and limits

The following records were already present before this documentation pass. They are separate observations, **not one continuous end-to-end execution**; exact timestamps are unavailable unless the linked JSON records them.

| Recorded date | Stage | Existing reference | What it supports |
| --- | --- | --- | --- |
| 2026-10-20 | Scan | Execution `17401`, [overview](live-overview.md) | 50 TED notices, 31 queued, 10 NOT_IT, 9 NO_DEADLINE in the earlier scan configuration |
| 2026-10-20 | Country discovery | Executions `18072`, `18075`, `18080`, [country evidence](opportunity-discovery/country-rollout.json) | New-source persistence and authenticated readback |
| 2026-10-20 | Membership | Executions `18163`, `18172`, `18210`, [pipeline evidence](opportunity-discovery/pipeline-live.json) | Migration/publish; rolled-back manual-membership check; endpoint status checks |
| 2026-10-20 | Generation/delivery | `Truth.md`: GIP MDS proposal `3aca0516`, Austria `c2d6e3fa` | Recorded ready PPTX/PDF on template 2.0.0; no complete correlated execution trace committed |
| 2026-10-20 | Retrieval | Recorded execution `18597`, run `d68034aa-74e6-47e1-9120-43d8968090aa`, [evaluation](rag-evaluation.md) | 29/29 hit@5, MRR 0.983; historical metric only |

`Truth.md` records that temporary workflows for several one-off checks, including 18597, were deleted, so their own executions can no longer be opened. Later runs of 2026-10-20 were kept: retrieval ablation executions 19385, 19390, 19395 and 19410, matching executions 19301 and 19426, and the research backfill evidence in `docs/test-evidence/2026-10-20/research-backfill.md`. No full scan→research→matching→acceptance→download trace with correlated IDs/timestamps is claimed. The automatic draft has not been produced end to end: its guards were checked live (`ALREADY_ACCEPTED`, `FIT_NOT_ABOVE_70`, `LEAD_NOT_FOUND`, `TEST_LEAD`), but no unaccepted lead above 70% existed. Fresh local tests do not establish current production health, real model quality, PowerPoint visual/editing QA, or a release sign-off.


## Remediation prepared for review (2026-11-02)

`27_tender_uploads.json` adds private Storage initiation/completion and expired-object cleanup, with migration 031. Browser bytes bypass the dashboard; only metadata and upload IDs cross its authenticated proxy. Workflow 17 retains extraction and intake decisions. This is a local inactive export; publication and real Storage checks remain open. Migration 030 hardens public application access and the candidate baseline/explicit migration manifest permit disposable rebuilds. See [recovery and rollout](remediation/recovery-and-rollout.md) for exact limitations, credential bindings and open release gates.
