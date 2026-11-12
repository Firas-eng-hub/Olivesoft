# Database (Supabase PostgreSQL)

This schema was reconstructed by applying `db/migration-manifest.json` to an empty PostgreSQL 17 cluster on 2026-11-12. That cluster used the repo's minimal Supabase fixtures (`db/tests/008_auth_fixture.sql`, `db/tests/009_storage_fixture.sql`) and the `extensions` schema with `pgcrypto`. All 35 files applied without error. **The live database was not inspected.** The baseline is still marked "candidate" until someone compares it with a production dump.

## Two schemas

| Schema | Holds | Who reads it |
| --- | --- | --- |
| `public` | Leads, research, matching, discovery, jobs, knowledge registry, legacy artifacts | n8n only. `anon` and `authenticated` have no table grants (migration 036) |
| `proposal_private` | Proposal records, runs, artifacts, reviews, Canva | n8n. `authenticated` has owner-only SELECT on 5 tables, for future per-user access |

## Tables

### `public`

| Table | Key columns | Purpose |
| --- | --- | --- |
| `leads` | `id`, `title`, `source`, `raw_payload`, `extracted` (jsonb with requirements), `status`, `deadline`, `is_test` | One tender being worked on |
| `prospects` | `lead_id` → leads, `org_name`, `sector`, `revenue_range`, `projects`, `partners`, `needs`, `evidence`, `research`, `partial`, `retrieved_at` | Buyer research results (append-only; `latest_prospects` view shows the newest) |
| `requirement_judgments` | PK (`lead_id`, `requirement_id`), `mandatory`, `status` ∈ supported, partial, unsupported, unknown, `evidence_match_ids`, `evidence_quote` | Judgment per requirement. CHECK: supported or partial must cite evidence |
| `matches` | `lead_id`, `asset_type`, `document_id`, `evidence`, `score` | Retrieved knowledge evidence |
| `opportunity_candidates` | `source`, `external_id`, `fingerprint`, `status` ∈ needs_review, queued, expired, `deadline_kind`, `requirements`, `lead_id` | Notices collected by discovery |
| `opportunity_lead_sources` | `lead_id`, `candidate_id`, `source`, `external_id` | Provenance across sources (028) |
| `opportunity_acceptances` | `lead_id`, `comments`, `priorities`, `exclusions`, `accepted_at` | The user's go decision and guidance |
| `opportunity_pipeline_additions` | `lead_id`, `added_at` | Manual "add to pipeline" |
| `pipeline_jobs` | `operation` ∈ intake, proposal, retry, research, draft; `state` ∈ queued, running, completed, failed; `attempts`, `lease_token`, `lease_until`, `next_retry_at`, `idempotency_key`, `request_hash`, `checkpoint` | Durable job queue |
| `pipeline_lead_identities` | `identity` → `lead_id` | Idempotency and dedup identity |
| `pipeline_stage_results` | (`job_id`, `stage`), `result` | Stage checkpoints |
| `pipeline_errors` | `execution_id`, `workflow_name`, `last_node`, `message` | Written by `10_error_handler` |
| `knowledge_documents` | `doc_id`, `asset_type` ∈ cv, project, stack, client, tool; `version`, `content_hash`, `state`, `metadata` (storage path); UNIQUE (`doc_id`, `version`) | Knowledge registry. Trigger `knowledge_doc_type_guard` (038) |
| `rag_evaluation_runs` | `labelled_queries`, `hits`, `hit_at_5`, `results` | Benchmark runs |
| `tender_upload_intents` | `key`, `bucket`, `path`, `expires_at`, `lease_*`, `response`, `cleaned_at` | Direct-upload capabilities (031) |
| `pipeline_artifact_bundles`, `pipeline_artifacts` | `job_id`, `kind` (pptx or pdf), `storage_path`, `sha256` | Legacy (workflow 06) file records |

### `proposal_private`

| Table | Purpose |
| --- | --- |
| `proposals` | One proposal (`kind` ∈ draft, accepted; `status`; `lead_id`; `owner_id`; `request`) |
| `jobs`, `events`, `command_keys` | Foundation job, state-change log, idempotent commands |
| `rfp_ingestions` | Source text, sha256, analysis (`status` ∈ ingesting, failed, analyzed) |
| `company_profiles` | Client and bidder profiles per proposal |
| `content_runs` | Content generation (`stage` ∈ strategy, writing, checking, failed, content_ready) |
| `delivery_runs` | Generation run (`stage` ∈ profiles, content, render, upload, ready, failed), `qa`, artifact IDs |
| `artifacts` | Stored files (`kind` ∈ pptx, pdf, preview, validation, rfp), bucket, path, size, sha256, template version, source (renderer or canva) |
| `lead_generations`, `lead_drafts` | Link from a lead to its accepted and draft proposal, with state and stage |
| `content_revisions`, `proposal_reviews` | Edit history and cached compliance report |
| `canva_designs` | Canva design ID, edit URL, baseline, sync state |
| `workspace_actors` | The fixed shared actor used in team-password mode (016) |

### Views

| View | Definition |
| --- | --- |
| `opportunity_profiles` | Per lead: `fit_score` = round(100 × Σ(weight × support) / Σ weight), where weight is 2 if mandatory else 1, and support is 1 for supported, 0.5 for partial, 0 otherwise. NULL unless every requirement has a judgment and at least one is not unknown. Also gives `mandatory_gaps` and `unknown_count` |
| `opportunity_assessments` | Label: `insufficient_evidence` (NULL fit), `review_required` (mandatory gaps, or 40–69), `matches_profile` (≥70), `low_fit` (<40) |
| `opportunity_pipeline` | Non-test leads that were added manually, or accepted, or are `matched` or `proposal_ready` with fit **> 70** and a deadline that is NULL or not passed |
| `latest_prospects` | Newest prospect row per lead |

The ≥70 and >70 thresholds disagree at exactly 70 (finding R-L1).

### Functions (all `SECURITY INVOKER`, `search_path` pinned)

| Group | Functions |
| --- | --- |
| Intake and queue | `queue_tender_intake`, `queue_test_tender_intake`, `queue_pipeline_research`, `queue_pipeline_retry`, `queue_pipeline_proposal`, `queue_auto_draft`, `queue_draft_retry`, `requeue_pipeline_job` |
| Runner | `claim_pipeline_job` (row lock, 20-minute lease, new `lease_token`, max 3 attempts), `complete_pipeline_stage` (fenced by token) |
| Results | `persist_prospect`, `persist_requirement_matrix`, `finalize_proposal_bundle` (legacy) |
| Discovery | `record_discovered_opportunity`, `complete_opportunity_candidate`, `expire_opportunity_candidates`, `opportunity_fingerprint`, `opportunity_norm`, `discovery_text` |
| Decisions | `accept_opportunity`, `add_opportunity_to_pipeline` |
| Lead → proposal | `lead_generation_claim`, `lead_generation_mark`, `lead_generation_mark_kind`, `proposal_seed_from_lead` (2 overloads), `proposal_seed_draft_from_lead`, `lead_proposal_status`, `lead_draft_status` |
| Proposal pipeline | `proposal_foundation_api`, `claim_proposal_foundation_job`, `finish_proposal_foundation_job`, `begin_rfp_ingestion`, `finish_rfp_ingestion`, `company_research_context`, `save_company_profile`, `proposal_content_begin`, `proposal_content_advance`, `proposal_content_diagnose`, `proposal_delivery_begin`, `proposal_delivery_advance`, `proposal_review_load`, `proposal_review_save`, `canva_api` |
| Tender uploads | `tender_upload_begin`, `tender_upload_claim`, `tender_upload_finish` |
| Guards | `knowledge_doc_type_guard` (trigger on `knowledge_documents`) |
| `proposal_private` helpers | `actor_allowed`, `snapshot`, `rfp_snapshot`, `content_snapshot`, `delivery_snapshot`, `canva_snapshot`, `valid_request`, `knowledge_excerpt`, `lead_knowledge`, `lead_prospect`, `offer_language`, `offer_line`, `offer_rfp_text` |

## ER diagram (main relations)

```mermaid
erDiagram
  leads ||--o{ prospects : researched_by
  leads ||--o{ requirement_judgments : judged
  leads ||--o{ matches : evidence
  leads ||--o{ pipeline_jobs : work
  pipeline_jobs ||--o{ pipeline_stage_results : checkpoints
  leads ||--o| opportunity_acceptances : accepted
  leads ||--o| opportunity_pipeline_additions : added
  leads ||--o{ opportunity_lead_sources : provenance
  opportunity_candidates ||--o{ opportunity_lead_sources : source
  opportunity_candidates }o--o| leads : becomes
  pipeline_lead_identities }o--|| leads : identifies
  leads ||--o| lead_generations : accepted_proposal
  leads ||--o| lead_drafts : draft
  proposals ||--o{ jobs : foundation
  proposals ||--o{ rfp_ingestions : sources
  proposals ||--o{ content_runs : content
  proposals ||--o{ delivery_runs : generation
  proposals ||--o{ artifacts : files
  proposals ||--o| canva_designs : canva
  proposals ||--o| proposal_reviews : review
  lead_generations }o--|| proposals : links
  lead_drafts }o--|| proposals : links
```

`knowledge_documents`, `rag_evaluation_runs`, `pipeline_errors` and `tender_upload_intents` stand alone. Qdrant points refer to `knowledge_documents` by `document_id` and `version`; there is no database foreign key.

## Row Level Security and grants (repo-built database)

| Check | Result |
| --- | --- |
| RLS enabled | All 32 tables (17 `public`, 15 `proposal_private`) |
| FORCE RLS | None. The table owner bypasses RLS |
| Policies | `n8n_backend_access` (ALL, role `olivesoft_n8n`) on every table. Owner-read policies on `proposals`, `jobs`, `events`, `artifacts`, `company_profiles`, `content_runs`, `rfp_ingestions` |
| `anon` | USAGE on `public` only. No table grants, no function EXECUTE |
| `authenticated` | SELECT on `proposal_private.{proposals,jobs,events,artifacts,company_profiles}` through owner policies. No function EXECUTE |
| `SECURITY DEFINER` | None |
| `search_path` | Pinned on every function (037) |
| Views | Owner-rights views with no grants to `anon` or `authenticated` |

**Not verified live.** `docs/current-system.md` records that role `olivesoft_n8n` was absent when 032 was checked. If n8n logs in as `postgres` or the service role, RLS does not apply to it (D-M2).

## Storage buckets

| Bucket | Created by repo SQL? | Content | Limit |
| --- | --- | --- | --- |
| `olivesoft-knowledge` | **No** (create manually, private) | Knowledge originals (`<kind>/<doc>/<version>`) | Dashboard caps uploads at 4 MiB |
| `olivesoft-proposal-private` | Yes (009/012) | Proposal sources and outputs `<owner>/<proposal>/<revision>/<artifact>` | 2 MiB; txt, pptx, pdf |
| `olivesoft-tender-private` | Yes (031) | Direct tender uploads | 10 MiB; pdf, docx, txt |
| `olivesoft-proposals` | **No** (legacy) | Workflow 06 exports | – |

All buckets must be **private**. n8n signs URLs that live 60 seconds. Bytes in Storage are **not** included in a database backup.

## Migration order

Apply **exactly** in the order of `db/migration-manifest.json`. Note that there are two `023_*` files:

```text
baseline/005_application.sql   (candidate: tables that predate the migrations)
006 pipeline_jobs              007 opportunities            008 proposal_foundation
009 rfp_ingestion              010 company_research         011 proposal_content
012 proposal_delivery          013 proposal_review          014 proposal_pdf
015 require_opportunity_acceptance                          016 workspace_actor
017 proposal_from_lead         018 template_v2              019 agent_content
020 content_diagnostic         021 discovery_quality        022 test_leads
023 country_discovery_sources  023 deadline_kind            024 opportunity_pipeline
025 prospect_research          026 lead_knowledge_prospect  027 orchestration_jobs
028 cross_source_dedup         029 knowledge_client_tool_types
030 private_application_access 031 tender_upload_intents    032 canva_designs
033 canva_remote_changes       034 template_v2_0_1          035 template_v2_1_0
036 lockdown_anon_authenticated  037 pin_function_search_path  038 knowledge_doc_type_guard
```

Prerequisites (provided by Supabase; created by fixtures in tests): `auth.users`, `auth.uid()`, `storage.buckets`, roles `anon` and `authenticated`, and `pgcrypto` in schema `extensions` with `search_path = public, extensions`.

**Re-running is not safe.** A second pass fails on 17 files (D-M1), and there is no applied-migrations table. Before applying anything to production, read the live state:

```sql
-- run in the Supabase SQL editor (read-only)
select to_regclass('public.knowledge_documents'), to_regclass('public.tender_upload_intents'),
       exists(select 1 from pg_trigger where tgname='knowledge_doc_type_guard') as has_038;
```

Live status recorded in `Truth.md` (2026-11-04): 036 and 037 applied; **038 not applied**; 031 not confirmed.

## Tests

```bash
# Local PostgreSQL 16+ (no Docker): two suites support PG_BIN
PG_BIN="/path/to/postgresql/bin" bash db/tests/run_part1.sh
PG_BIN="/path/to/postgresql/bin" bash db/tests/run_claude_research_orchestration.sh
# Everything else needs Docker with postgres:16-alpine already pulled
bash scripts/test-all.sh --db
```

On 2026-11-12 both `PG_BIN` suites passed on PostgreSQL 17, and `006_assertions.sql` passed after 006. `007_assertions.sql` only passes after migrations 015–020 (G-L2).

## Maintenance

- `db/maintenance/prune_pipeline_errors.sql`: delete old error rows. Nothing schedules it.
- There is no retention job for old prospects, superseded knowledge revisions or Storage objects (S-H3).
