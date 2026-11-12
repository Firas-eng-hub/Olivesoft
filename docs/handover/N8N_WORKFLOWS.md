# n8n workflows

There are 29 credential-free exports in `n8n/workflows/`, numbered `00` to `28`. This file describes each one from its export. **An export is not proof of what is running live.** The live column comes from the read-only inventory of 2026-11-04 (`docs/test-evidence/2026-11-04-documentation/workflow-observations.json`) and the `Truth.md` entries for that date. This review did not re-check it.

## Concepts for readers new to n8n

- A **workflow** is a graph of nodes. A **trigger** node starts it: a Webhook (HTTP), a Schedule (cron), an Execute Workflow Trigger (called by another workflow), or an Error Trigger.
- A **Webhook** node publishes `POST|GET <origin>/webhook/<path>` once the workflow is **published (active)**. Editor test URLs (`/webhook-test/`) are not used in production.
- **Header Auth** on a webhook means n8n rejects any request without the right header value. Here the header is `api-key`.
- **Credentials** are stored encrypted in n8n, outside the workflow JSON. After importing an export you must **rebind** each node to a credential by name (checklist below).
- **Code nodes** run JavaScript with no `require`, `import`, `URL` or `URLSearchParams`. The logic lives in `n8n/contracts/*.js`, and `n8n/scripts/export_*.js` inline it into the JSON.
- **Execute Workflow** nodes call another workflow by its **ID**. IDs change when you import into a new instance (finding N-M1).
- The **error workflow** setting (`settings.errorWorkflow`) names the workflow that runs when an execution fails. Here that is `10_error_handler` (live ID `3qyIiBfrSWIGE0PD`).

## Call graph

```mermaid
flowchart TD
  W00[00 intake] --> DB[(queue_tender_intake)]
  W17[17 rfp_ingestion /tenders/file] --> DB
  W27[27 tender_uploads] --> W17
  W14[14 opportunity_scan<br/>daily 06:00] --> DB
  W26[26 simulated_feed] --> DB
  W15[15 opportunity_api] -->|review| DB
  DB --> W07[07 job_runner<br/>every minute]
  W07 --> W02[02 prospect_research]
  W07 --> W05[05 requirement_matching]
  W05 --> W04[04 rag_search]
  W11[11 rag_evaluation] --> W04
  W07 -->|proposal / draft| W24[24 accept_and_generate]
  W15 -->|accept / retry| W24
  W24 --> W17
  W24 --> W22[22 proposal_delivery]
  W22 -->|HTTP| W19[19 proposal_content]
  W22 -->|HTTP| R[renderer]
  W21[21 presentation_render] --> R
  W20[20 presentation_design]
  W12[12 knowledge_upload] --> W03[03 knowledge_ingestion]
  W09[09 actions] --> DB
  W08[08 read_api]
  W25[25 opportunity_pipeline]
  W16[16 proposal_foundation]
  W18[18 company_research]
  W23[23 proposal_review]
  W28[28 canva]
  W13[13 tender_discovery]
  W01[01 tender_detection legacy] --> L2[legacy research]
  ERR[10 error_handler] -.on any failure.-> PE[(pipeline_errors)]
```

Every workflow that queues work writes to `pipeline_jobs`. The runner (07) is the only thing that claims jobs and dispatches them.

## Webhook inventory

All webhooks use Header Auth. No two workflows publish the same path.

| Path (after `/webhook/`) | Method | Workflow |
| --- | --- | --- |
| `olivesoft/v1/intake` | POST | 00 |
| `tenders` *(not under v1)* | POST | 01 (legacy, deactivated live 2026-11-04) |
| `leads`, `lead`, `artifact`, `jobs`, `knowledge/documents`, `artifact/download` *(not under v1)* | GET | 08 |
| `olivesoft/v1/actions/retry`, `…/generate`, `…/research`, `…/draft/retry` | POST | 09 |
| `olivesoft/v1/knowledge/upload` | POST | 12 |
| `tenders/discover/ted`, `tenders/discover/tavily` *(not under v1)* | GET | 13 |
| `olivesoft/v1/opportunities` | GET | 15 |
| `olivesoft/v1/opportunities/accept`, `/review`, `/proposal/retry` | POST | 15 |
| `olivesoft/v1/proposals` | POST | 16 |
| `olivesoft/v1/proposals/rfp`, `olivesoft/v1/tenders/file` | POST | 17 |
| `olivesoft/v1/proposals/company-research` | POST | 18 |
| `olivesoft/v1/proposals/content` | POST | 19 |
| `olivesoft/v1/proposals/workflow` | POST | 22 |
| `olivesoft/v1/proposals/review` | POST | 23 |
| `olivesoft/v1/pipeline` (GET), `olivesoft/v1/opportunities/pipeline` (POST) | | 25 |
| `olivesoft/v1/tenders/uploads/initiate`, `/complete` | POST | 27 |
| `olivesoft/v1/proposals/canva` | POST | 28 |

## Per-workflow reference

The "Credentials" line gives the credential **type** found in the export and the **name** used in production (from `docs/current-system.md` §15). Every webhook also needs the Header Auth credential **`OLIVESOFT_N8N_UPLOAD_API_KEY`**, and every Postgres node needs **`Postgres account`**.

### 00_intake
- **Purpose:** durable manual intake. Validates the payload, then queues a lead and an intake job.
- **Trigger:** `POST /webhook/olivesoft/v1/intake`, Header Auth.
- **Input:** `{title, organization, summary, requirements[], deadline?, source, source_url?, idempotency_key}`. The URL is checked by pattern (https, no IP literal, no userinfo or port) and dates must be real calendar dates.
- **Output:** 202 `{lead_id, job_id}`. 409 if the key was already used with a different payload.
- **Calls:** none. **Tables/functions:** `queue_tender_intake()`. **External:** none. **Credentials:** Header Auth, Postgres.

### 01_tender_detection (legacy)
- **Purpose:** old synchronous intake (LLM extraction, then legacy research). Used only when `OLIVESOFT_N8N_ASYNC_INTAKE` is not `1`.
- **Trigger:** `POST /webhook/tenders`. **Calls:** legacy research `yCkgzoyxGkFdWFto`. **Tables:** `leads`. **External:** DeepSeek (chat model). No `errorWorkflow` set.
- **Live:** deactivated 2026-11-04. Candidate for deletion.

### 02_prospect_research
- **Purpose:** research the buyer (sector, revenue or budget range, projects, partners, needs). Keeps only claims with a URL returned in the same run and a verbatim excerpt from that page.
- **Trigger:** sub-workflow (from 07). **Input:** envelope with the lead. **Output:** envelope with the profile; saved via `persist_prospect()` (lead → `researched`).
- **Nodes:** "Prospect Researcher" agent (`maxIterations` 6), "DeepSeek (agent)" model `deepseek-flash`, tools "Tavily search" and "Tavily extract" (30 s timeout, 3 tries).
- **External:** DeepSeek, Tavily. **Credentials:** `deepseek` (OpenAI-compatible), `OliveSoft Tavily` (Header Auth), Postgres.

### 03_knowledge_ingestion
- **Purpose:** index one uploaded knowledge file.
- **Trigger:** sub-workflow "From Supabase upload" (from 12). There is also a manual setup branch that creates the Qdrant collection and payload indexes.
- **Steps:** validate object → download from Storage (`/storage/v1/object/authenticated/…`) → route by type → extract PDF, TXT or DOCX → verify the registered revision → chunk (1,500 chars, 200 overlap, split on Markdown sections) → Gemini `gemini-embedding-2` at 768 dimensions → Qdrant upsert into `olivesoft_knowledge` → delete older versions → `UPDATE knowledge_documents SET state='indexed'`.
- **External:** Supabase Storage, Gemini, Qdrant (cluster URL is hard-coded). **Credentials:** `OliveSoft Supabase Storage`, Gemini Header Auth, Qdrant Header Auth, Postgres.
- **Gaps:** no `failed` state (R-M1); 10 HTTP nodes have no explicit timeout (N-L3).

### 04_rag_search
- **Purpose:** semantic search over the knowledge base.
- **Trigger:** sub-workflow (from 05 and 11). **Input:** `{query, asset_types?, top_k}`. **Output:** deduplicated documents with excerpts.
- **Behaviour:** embeds the query with Gemini, filters `source=supabase_storage` and optionally by type, over-fetches, deduplicates by document, returns the top 5 (dense).
- **External:** Gemini, Qdrant. **Credentials:** Gemini and Qdrant Header Auth.

### 05_requirement_matching
- **Purpose:** judge each requirement against retrieved evidence.
- **Trigger:** sub-workflow (from 07). **Calls:** 04 per requirement (`xQWRueCw6zpLkfCT`).
- **Behaviour:** "DeepSeek judgment" (60 s timeout, 2 tries) returns supported, partial, unsupported or unknown with quotes. Quotes are checked against the retrieved text, and invalid judgments become `unknown`. Saved via `persist_requirement_matrix()` (lead → `matched`).
- **Tables:** `leads`, `prospects`, `requirement_judgments`, `matches`. **Credentials:** `deepseek`, Postgres.

### 06_proposal_generation (retired)
- Old generator. **Inactive live.** Kept only because old artifacts reference it. Do not import. No `errorWorkflow`.

### 07_job_runner
- **Purpose:** the only job dispatcher.
- **Trigger:** schedule, every 1 minute.
- **Behaviour:** `claim_pipeline_job()` → by operation: research (02), matching (05), research refresh (02), proposal or draft (24). Saves checkpoints and calls `queue_auto_draft()` after matching.
- **Tables:** `pipeline_jobs`, `leads`, `prospects`. **Credentials:** Postgres.
- **Live:** active, but its graph is not readable through MCP, so the live version could not be compared with the export.

### 08_read_api (live name `wf5_api`)
- **Purpose:** read endpoints for the dashboard.
- **Trigger:** six GET webhooks: `leads` (LIMIT 200), `lead?id=`, `artifact`, `jobs` (LIMIT 100), `knowledge/documents`, `artifact/download?id=`.
- **Tables:** `leads`, `prospects`, `matches`, `requirement_judgments`, `opportunity_assessments`, `opportunity_acceptances`, `pipeline_jobs`, `knowledge_documents`, `pipeline_artifact*`, `lead_proposal_status()`, `lead_draft_status()`.
- **External:** Storage signing for legacy artifacts. **Credentials:** Header Auth, Postgres, `OliveSoft Supabase Storage`.

### 09_actions
- **Purpose:** explicit user actions.
- **Trigger:** `POST olivesoft/v1/actions/{retry,generate,research,draft/retry}`.
- **Functions:** `queue_pipeline_retry`, `queue_pipeline_proposal` (legacy `generate`, finding N-L2), `queue_pipeline_research`, `queue_draft_retry`. **Credentials:** Header Auth, Postgres.

### 10_error_handler
- **Purpose:** record failed executions.
- **Trigger:** Error Trigger. Set as `errorWorkflow` on 23 of 29 exports; missing on 01, 06, 20, 21 (and on 10 itself).
- **Behaviour:** normalises the error and inserts into `pipeline_errors`. **No alerting** (O-M1). Prune with `db/maintenance/prune_pipeline_errors.sql`.

### 11_rag_evaluation
- Manual benchmark (labelled queries → 04 → metrics → `rag_evaluation_runs`). Inactive. Development tooling.

### 12_knowledge_upload (live name "OliveSoft Knowledge Upload to Supabase (draft)")
- **Purpose:** receive a knowledge file from the dashboard.
- **Trigger:** `POST olivesoft/v1/knowledge/upload`. The raw body is the file; headers carry `x-olivesoft-kind`, `x-olivesoft-filename` and optionally `x-olivesoft-doc-id`.
- **Behaviour:** derives `doc_id` and version, stores the original in `olivesoft-knowledge`, inserts `knowledge_documents`, then calls 03 (`1nspjntygwd5WWej`). Returns `{doc_id, version, bucket, storage_path}`.
- **Credentials:** Header Auth, `OliveSoft Supabase Storage`, Postgres.

### 13_tender_discovery (live name `tender_discovery`)
- **Purpose:** on-demand interactive search. **The current UI does not call it.**
- **Trigger:** `GET tenders/discover/ted` and `GET tenders/discover/tavily`.
- **External:** TED Search API v3 (20 s timeout), Tavily search (20 s), SerpApi fallback (20 s, key in the query string as `api_key`).
- **Credentials:** `OliveSoft Tavily`, `OliveSoft SerpApi query`.

### 14_opportunity_scan
- **Purpose:** daily collection of public notices.
- **Trigger:** schedule, daily at 06:00 in the instance timezone (Africa/Tunis).
- **Sources:** TED (France, CPV 72*/48*, 3-day lookback, ≤1,000), BOAMP (≤1,000, JOUE excluded), Find a Tender (England, ≤5,000), HAICOP Tunisia HTML list and detail pages (14 days, ≤2,000). Each fetch has a 30 s timeout and "continue on error".
- **Behaviour:** map → normalise → drop known → "DeepSeek extraction" (60 s, 2 tries) → "Validate source quotes" (max 15 requirements, each must be an exact quote) → `record_discovered_opportunity()`. It also calls `expire_opportunity_candidates()`.
- **Credentials:** `deepseek`, Postgres. **Cost note:** one LLM call per new candidate, no per-run cap (E-M1).

### 15_opportunity_api
- **Purpose:** opportunities list, review completion, acceptance and proposal retry.
- **Trigger:** `GET olivesoft/v1/opportunities`; `POST …/accept`, `…/review`, `…/proposal/retry`.
- **Calls:** 24 (`XSTtG2HuhwsrXG1V`) on accept and on retry.
- **Functions and tables:** `accept_opportunity()`, `complete_opportunity_candidate()`, `opportunity_candidates`, `opportunity_assessments`, `pipeline_lead_identities`, `lead_proposal_status()`.
- **Live:** active; graph not readable through MCP.

### 16_proposal_foundation
- Studio: create, list and get proposals (`proposal_foundation_api()`). Resolves the fixed workspace actor. `POST olivesoft/v1/proposals`.

### 17_rfp_ingestion
- **Purpose:** analyse an RFP and extract requirements as exact quotes.
- **Triggers:** `POST olivesoft/v1/proposals/rfp` (studio TXT), `POST olivesoft/v1/tenders/file` (tender file → `queue_tender_intake()`), and sub-workflow (from 24 and 27).
- **Behaviour:** PDF, DOCX and TXT extraction (DOCX expansion capped). Scanned PDFs return `OCR_REQUIRED`. DeepSeek analysis.
- **Credentials:** Header Auth, Postgres, `OliveSoft Supabase Storage`, `deepseek`.

### 18_company_research
- **Purpose:** user-confirmed company page research via Tavily extract. Published, but **no UI form calls it**. `POST olivesoft/v1/proposals/company-research`.

### 19_proposal_content
- **Purpose:** write cited proposal content.
- **Trigger:** `POST olivesoft/v1/proposals/content` (called over HTTP by 22).
- **Nodes:** "Proposal strategist" agent (`deepseek-v4-pro`, 150 s), "Proposal writer" and "Proposal writer revision" (HTTP to DeepSeek, 90 s, 2 tries).
- **Behaviour:** closed-contract validation (`n8n/contracts/proposal-agents.js`). Every claim must cite a source ID, contact details are screened, and text budgets are enforced.
- **Live:** **the published graph lacks template 2.1.0** (O-H1).

### 20_presentation_design / 21_presentation_render
- Reusable units: design resolution (20) and renderer call (21). Not called in sequence by 22. No `errorWorkflow` set.

### 22_proposal_delivery
- **Purpose:** orchestrate one generation and serve status and downloads.
- **Triggers:** `POST olivesoft/v1/proposals/workflow` (operations `generate`, `retry`, `get`, `download`) and sub-workflow (from 24).
- **Behaviour:** profiles → content (19) → renderer `https://olivesoft-og6r.vercel.app/api/render` (Bearer) → upload PPTX and PDF to `olivesoft-proposal-private` → publish artifacts (`proposal_delivery_advance()`).
- **Tables:** `proposal_private.delivery_runs`, `content_runs`, `company_profiles`, `artifacts`.
- **Credentials:** Header Auth, Postgres, `OliveSoft Supabase Storage`, `OliveSoft Proposal Renderer`.

### 23_proposal_review
- Studio compliance matrix, email draft and selected-slide revision (`proposal_review_load()`, `proposal_review_save()`). `POST olivesoft/v1/proposals/review`.

### 24_accept_and_generate
- **Purpose:** bridge from an accepted lead (or automatic draft) to a proposal.
- **Trigger:** sub-workflow (from 07 and 15).
- **Behaviour:** `lead_generation_claim()` → seed the proposal → 17 "Ingest offer text" (`ZTWLq7L4KEivVa0B`) → 22 "Generate proposal" (`THlIjhYIJAdwVSZ8`) → mark the result.

### 25_opportunity_pipeline
- `GET olivesoft/v1/pipeline` (pipeline leads plus `pipeline_lead_ids`), `POST olivesoft/v1/opportunities/pipeline` (manual addition). Reads the `opportunity_pipeline` view.

### 26_simulated_feed
- Inactive. Creates test leads (`queue_test_tender_intake()`, `is_test = true`), which are excluded from lists and drafts.

### 27_tender_uploads
- **Purpose:** private direct upload of tender files up to 10 MiB.
- **Triggers:** `POST …/tenders/uploads/initiate`, `…/complete`, and an hourly cleanup schedule.
- **Behaviour:** initiate creates an intent and a signed upload URL (2 h). Complete re-reads the object and verifies size, MIME, magic bytes and SHA-256, then calls 17. Cleanup removes expired objects after 3 more hours.
- **Live:** **not published** (O-H1). Needs migration 031 and Storage CORS for the dashboard origin.

### 28_canva
- **Purpose:** Canva round-trip (open, check, sync) for a ready proposal. 73 nodes. `POST olivesoft/v1/proposals/canva`.
- **External:** Canva REST `imports`, `designs` and `exports`. **Credentials:** OAuth2 `canva`, `OliveSoft Supabase Storage`, Postgres. Only one Canva run is leased at a time because the OAuth refresh token rotates.

## Credential rebinding checklist (after import into an n8n instance)

Create these credentials first. Then open each workflow, select the credential on every node that shows a warning, save, and publish.

| # | Credential name | n8n type | Used by | Notes |
| --- | --- | --- | --- | --- |
| 1 | `OLIVESOFT_N8N_UPLOAD_API_KEY` | Header Auth, header `api-key` | Every webhook | Value = Vercel `OLIVESOFT_N8N_UPLOAD_API_KEY`. Split per purpose (S-H1) |
| 2 | `Postgres account` | Postgres | All except 04, 13, 20, 21 | Supabase connection. Prefer a login that is a member of `olivesoft_n8n` (D-M2). SSL on |
| 3 | `OliveSoft Supabase Storage` | Header Auth, header `apikey` (`docs/supabase-knowledge.md` step 2) | 03, 06, 08, 12, 17, 22, 27, 28 | Supabase server **secret key** (`sb_secret_…`). Never give it to the dashboard |
| 4 | `deepseek` | OpenAI API (base URL `https://api.deepseek.com`) | 01, 02, 05, 14, 17, 19 | Set a spending cap |
| 5 | Gemini embedding credential | Header Auth (check the header name on the "Gemini embeddings" node before creating it) | 03, 04 | Must keep `gemini-embedding-2` at 768 dimensions, or re-index everything |
| 6 | `OliveSoft Qdrant Header Auth` | Header Auth (Qdrant expects header `api-key`) | 03, 04 | Cluster URL is in the export (N-M2) |
| 7 | `OliveSoft Tavily` | Header Auth, header `Authorization` (`docs/live-overview.md:38`) | 02, 13, 18 | |
| 8 | `OliveSoft SerpApi query` | Query Auth (`api_key`) | 13 | Legacy fallback; optional |
| 9 | `OliveSoft Proposal Renderer` | Header Auth (`Authorization: Bearer <token>`) | 06, 21, 22 | Same value as renderer env `OLIVESOFT_RENDERER_TOKEN` (24+ chars) |
| 10 | `canva` | OAuth2 API | 28 | Optional. Needs a Canva Connect app |

After import:

1. **Remap workflow IDs.** Update every Execute Workflow node (07, 05, 11, 12, 15, 24, 01) and every `settings.errorWorkflow` to the new IDs, then record them in `n8n/deploy/<env>.json` (N-M1).
2. **Replace hard-coded origins** if the Supabase project, Qdrant cluster or renderer URL changed (N-M2). Change them in `n8n/contracts` or `n8n/scripts`, re-run the exporters, then import.
3. **Set the instance timezone** to `Africa/Tunis`, or adjust the 14 schedule.
4. **Publish in dependency order:** 10 → 03, 04 → 02, 05 → 19, 17 → 22 → 24 → 07, 08, 09, 12, 15, 25 → others.
5. **Check each webhook:** without the key it must return 401 or 403; with the key it must return the expected 2xx or 4xx.

## Changing a workflow

1. Edit `n8n/contracts/<x>.js` or the exporter in `n8n/scripts/`.
2. Run `node n8n/scripts/<exporter>.js` and `node --test n8n/tests/<x>.test.js`.
3. Commit both the source and the regenerated JSON.
4. In live n8n, compare the published graph before importing (other people may have edited it live). One editor per workflow at a time.
