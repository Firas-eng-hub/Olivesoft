# Architecture

OliveBranch finds public IT tenders, researches the buyer, checks each tender requirement against the company's own CVs, project references and stacks, and produces an editable proposal (PPTX and PDF) for a human to review. It never submits a bid or sends email.

## The three deployables

| Deployable | Where it runs | What it does | What it must not do |
| --- | --- | --- | --- |
| `dashboard/` | Vercel project, root directory `dashboard`, Next.js 16 / React 19 | Shows saved data and sends explicit user actions. Its `app/api/*` routes are server-side proxies that add the n8n key and forward to n8n | Make business decisions, score, or call LLMs |
| n8n | Azure App Service (`n8n/deploy/production.json` → `n8nOrigin`) | All business logic: collection, extraction, research, retrieval, matching, generation and orchestration. 29 workflows (`n8n/workflows/00`–`28`) | Run in "editor test URL" mode for production |
| `renderer/` | Second Vercel project, root `renderer`, Node 22 | Turns a validated proposal payload into PPTX (PptxGenJS) and PDF (pdf-lib). Rejects unresolved tags and uncited claims | Choose content, call LLMs or touch the database |

Backing services: Supabase PostgreSQL (data, jobs, state), private Supabase Storage (files), Qdrant Cloud (vectors), Google Gemini (embeddings), DeepSeek (chat models), Tavily (web search and extract), SerpApi (legacy fallback), Canva (optional editing), and the public procurement APIs (TED, BOAMP, Find a Tender, HAICOP).

## Component and data-flow diagram

```mermaid
flowchart LR
  subgraph Users
    B[Bid team browser]
  end
  subgraph Vercel
    D[Dashboard<br/>Next.js API proxies]
    R[Renderer<br/>PPTX + PDF]
  end
  subgraph Azure
    N[n8n<br/>workflows 00–28]
  end
  subgraph Supabase
    PG[(PostgreSQL<br/>public + proposal_private)]
    ST[(Private Storage<br/>4 buckets)]
  end
  Q[(Qdrant<br/>olivesoft_knowledge)]
  G[Gemini embeddings]
  DS[DeepSeek chat]
  TV[Tavily]
  SRC[TED / BOAMP /<br/>Find a Tender / HAICOP]
  CV[Canva]

  B -- signed session cookie --> D
  D -- api-key header --> N
  B -. direct signed PUT (tender upload) .-> ST
  SRC -- daily 06:00 scan --> N
  N <--> PG
  N <--> ST
  N --> G
  N <--> Q
  N --> DS
  N --> TV
  N -- Bearer token --> R
  N <--> CV
  D -- 60 s signed URL fetch, hash check --> ST
```

## Main processing chains

### 1. Discovery to qualified lead

```text
14_opportunity_scan (daily 06:00 Africa/Tunis)
  → fetch TED / BOAMP / Find a Tender / HAICOP
  → drop already-known candidates
  → DeepSeek extraction (requirements must be exact quotes)
  → record_discovered_opportunity()  → opportunity_candidates
     complete, in-date notices → queue_tender_intake() → leads + pipeline_jobs(intake)
     incomplete notices        → status needs_review (user completes via 15)

00_intake (manual JSON) and 17 /tenders/file (file) also call queue_tender_intake().

07_job_runner (every minute)
  → claim_pipeline_job()  (row lock + lease + fencing token)
  → 02_prospect_research  → persist_prospect()           lead.status = researched
  → 05_requirement_matching
       → 04_rag_search per requirement (Gemini + Qdrant)
       → DeepSeek judgment, quote verified
       → persist_requirement_matrix()                     lead.status = matched
  → queue_auto_draft() if fit > 70 and not accepted
```

### 2. Acceptance to proposal files

```text
Dashboard "Accept" → /api/opportunities/accept → 15 accept_opportunity()
  → 24_accept_and_generate (Execute Workflow)
       lead_generation_claim()  (one claim per lead and kind)
       → 17_rfp_ingestion (offer text from the lead)
       → 22_proposal_delivery
            → 19_proposal_content (HTTP: strategist + writer, DeepSeek)
            → renderer /api/render (Bearer token)
            → upload PPTX + PDF to olivesoft-proposal-private
            → proposal_delivery_advance()  → artifacts published
       lead_generation_mark(ready)                         lead.status = proposal_ready
Dashboard polls /api/overview → shows Ready → /api/leads/[id]/proposal?kind=pdf|pptx
```

`20_presentation_design` and `21_presentation_render` are reusable units. The normal delivery path (22) does not call them in sequence.

### 3. Knowledge base

```text
Dashboard upload → /api/knowledge/upload → 12_knowledge_upload
  → store original in olivesoft-knowledge, insert knowledge_documents (new version)
  → 03_knowledge_ingestion (sub-workflow)
       download → extract (PDF/DOCX/TXT) → chunk 1500/200 → Gemini 768-d
       → Qdrant upsert → delete older versions → state = indexed
```

### 4. Separate proposal studio (`/proposals`)

```text
16_proposal_foundation (create/list/get) → 17 (TXT RFP) → 22 (generate/status/download) → 23 (review, email draft, slide edits)
```

## Lead status lifecycle

`leads.status` has no CHECK constraint (finding D-L1). These are the values the SQL functions write:

```mermaid
stateDiagram-v2
  [*] --> detected: queue_tender_intake()
  detected --> researched: persist_prospect() (02)
  researched --> matched: persist_requirement_matrix() (05)
  matched --> proposal_ready: lead_generation_mark ready (24)
  detected --> failed: job attempts exhausted
  researched --> failed: job attempts exhausted
  matched --> failed: job attempts exhausted
  failed --> researched: explicit retry (/api/actions/retry → 09 → queue_pipeline_retry), resumes from the last saved checkpoint
```

The retry arrow is simplified: a retry queues a new `retry` job, and the lead's status moves forward again as each stage completes.

Pipeline membership, acceptance, the automatic draft and file readiness are **separate facts**, stored in `opportunity_pipeline` (view), `opportunity_acceptances`, `proposal_private.lead_drafts` and `proposal_private.lead_generations`. A lead can be `matched`, in the pipeline, accepted, and have a draft that is `ready` while the accepted proposal is still `running`.

## Job lifecycle (`public.pipeline_jobs`)

Operations: `intake`, `research`, `retry`, `proposal`, `draft`. States: `queued`, `running`, `completed`, `failed`.

```mermaid
stateDiagram-v2
  [*] --> queued: queue_* function (idempotency key)
  queued --> running: claim_pipeline_job()\nattempts+1, lease 20 min, new lease_token
  running --> completed: complete_pipeline_stage() with matching lease_token
  running --> queued: failure, attempts < 3, next_retry_at = backoff
  running --> queued: lease expired (worker died), attempts < 3
  queued --> failed: attempts >= 3
  running --> failed: lease expired and attempts >= 3
  failed --> queued: requeue_pipeline_job() (explicit retry)
```

- **Fencing:** every write back checks the `lease_token` that was issued at claim time, so a worker whose lease expired cannot overwrite newer work.
- **Checkpoints:** `pipeline_stage_results` saves each stage's result, so a retry resumes after the last completed stage.
- **Idempotency:** `pipeline_lead_identities` plus idempotency keys. The same key with the same payload returns the original job. The same key with a different payload returns 409.
- Proposal-side tables (`proposal_private.jobs`, `content_runs`, `delivery_runs`, `lead_generations`, `lead_drafts`, `canva_designs`) have their own state machines and shorter leases (for example 5 minutes for foundation jobs). Do not assume the 20-minute runner lease applies to them.

## Shared sub-workflow envelope

Sub-workflows take and return:

```json
{"schema_version":1,"job_id":null,"lead_id":"<uuid>","operation":"research","input":{},"result":{},"warnings":[]}
```

Exactly one result object is returned. Success is decided by what was saved in the database, not by the HTTP status alone.

## Design rules that shape the code

- **Business logic stays in n8n and SQL.** The dashboard and renderer format and transport only.
- **n8n Code nodes have no `require`, `import`, `URL` or `URLSearchParams`.** Logic lives in `n8n/contracts/*.js`, and exporters in `n8n/scripts/` inline it into the workflow JSON. Edit the contract or exporter, run the exporter, and commit both. Do not hand-edit the generated JSON.
- **Azure n8n denies `$env`.** Service URLs are written into the exports. Secrets live only in n8n credentials.
- **Only published production webhook URLs** (`/webhook/...`) are real. Editor test URLs (`/webhook-test/...`) are not.
- **Every claim must be backed by a quote.** Requirements, research facts and proposal claims must be verbatim excerpts from a source returned in the same run.

## Where else to look

- [N8N_WORKFLOWS.md](N8N_WORKFLOWS.md): one section per workflow
- [DATABASE.md](DATABASE.md): tables, functions, RLS
- [docs/current-system.md](../current-system.md): the detailed feature guide, dated 2026-11-04
