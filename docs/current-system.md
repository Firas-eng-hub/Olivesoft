# OliveBranch: complete system and feature guide

**As of 2026-11-04 · source baseline `9b1ea2e` · latest `origin/main` pulled before writing.**

This is the main guide to what OliveBranch does, what the current app actually uses, how its parts connect, and what remains unverified. It covers the public website, team workspace, proposal studio, workflows, database, retrieval, generation, Canva, configuration, testing and operations. [Truth.md](../Truth.md) remains the progress ledger; this guide explains the current implementation rather than replacing review or release approval.

## Contents

1. [Current situation](#1-current-situation)
2. [Product and architecture](#2-product-and-architecture)
3. [Feature and usage inventory](#3-feature-and-usage-inventory)
4. [Public website and appearance](#4-public-website-and-appearance)
5. [Team workspace](#5-team-workspace)
6. [Opportunity discovery and intake](#6-opportunity-discovery-and-intake)
7. [Research, knowledge and matching](#7-research-knowledge-and-matching)
8. [Drafts, acceptance and generation](#8-drafts-acceptance-and-generation)
9. [Proposal studio and review](#9-proposal-studio-and-review)
10. [Templates, rendering and incomplete fields](#10-templates-rendering-and-incomplete-fields)
11. [Canva editing](#11-canva-editing)
12. [Workflow inventory and actual use](#12-workflow-inventory-and-actual-use)
13. [Data and persistence](#13-data-and-persistence)
14. [HTTP interfaces and authentication](#14-http-interfaces-and-authentication)
15. [Installation and configuration](#15-installation-and-configuration)
16. [Testing and evidence](#16-testing-and-evidence)
17. [Operations and troubleshooting](#17-operations-and-troubleshooting)
18. [Known gaps and next work](#18-known-gaps-and-next-work)
19. [Repository and documentation map](#19-repository-and-documentation-map)
20. [Maintaining this guide](#20-maintaining-this-guide)

## 1. Current situation

OliveBranch has a connected tender qualification and proposal application. The current source has a public landing page at `/`, the shared team workspace at `/workspace`, and the separate proposal studio at `/proposals`. Business processing lives in n8n and SQL; editable PPTX and independently composed PDF files come from a separate JavaScript renderer. The workspace has **no seeded demo fallback**. The landing page includes labelled illustrative product interactions, which do not create real leads.

### What was checked for this guide

- Pulled the current branch, fetched `origin/main`, and fast-forwarded to `9b1ea2e`; the prior source tree was identical to that latest main tree.
- Traced current page imports, rendered components, fetch calls, route handlers, workflow exports, SQL migrations and test runners. A component or endpoint is not described as a user feature merely because its file exists.
- Read the connected n8n workflow inventory: **49 visible workflow records**. Read ten published graphs, including research, matching, scan, read API, content, delivery, acceptance and Canva. Saved sanitized metadata in [workflow-observations.json](test-evidence/2026-11-04-documentation/workflow-observations.json).
- Read the existing dated local tests, benchmarks and rollout records. No workflow execution, paid provider call, production database mutation, deployment or authenticated hosted-browser journey was performed for this documentation pass.

### How to interpret status

| Label | Meaning |
| --- | --- |
| **Wired** | Current source connects the feature to a page/action or to its processing chain. This establishes implementation use, not hosted success. |
| **Published** | The connected n8n inventory reports the workflow active; selected graph reads also establish its published contents. |
| **Recorded live** | A dated repository record describes an actual provider/database/artifact result. It is not a fresh health check. |
| **Prepared** | Code or migration exists, but current publication/use is not established. |
| **Legacy / tooling** | Retained compatibility path, independent sub-workflow or development tool, rather than the normal current UI path. |
| **Unverified** | The available evidence does not establish that specific claim. |

### Most important current distinctions

| Area | Current situation |
| --- | --- |
| Saved opportunities, research and matching | Wired into the workspace; their n8n processing/read workflows are published. Older successful runs and benchmarks are recorded. |
| Accepted proposal generation and downloads | Wired; 24/17/19/22 are published and delivered files are recorded historically. A new complete scan-to-download production trace was not obtained. |
| Automatic first draft | SQL, runner export and UI support it. Eligibility guards were tested live historically; an automatic first draft completing end to end is still not established by the records reviewed. The live runner graph is not MCP-readable. |
| Canva | Wired into ready accepted/draft proposals; workflow 28 is active and its published graph includes edit checking. Earlier imports/syncs are recorded, but the full live acceptance scenarios remain open. |
| Template 2.1.0 and fields to complete | Selected/wired in current source. **The published workflow 19 read for this guide lacks `AGENT_TENDER`, `2.1.0` and `fieldsToComplete`, unlike the local export.** Do not describe the complete newer outline as verified in production. |
| Private 10 MiB tender upload | Current file picker uses the new initiation/completion routes, but workflow 27 was absent from the visible n8n inventory. Real upload transport is not established; this is a deployment gap in a wired UI path. |
| Frontend version in production | Latest source was pulled, but the hosted Vercel deployment SHA, flags and authenticated UI were not inspected. |
| Release readiness | Open review, access, recovery, visual QA and complete live-journey gates remain. Published workflows and passing local tests do not close them. |

## 2. Product and architecture

OliveBranch helps an internal bid team find IT procurement notices, understand the buyer, compare requirements with internal evidence, decide which opportunities to pursue, and prepare proposals for human review. A fit score measures internal evidence coverage; it is not a prediction of winning or legal compliance.

```mermaid
flowchart LR
  Browser[Team browser] --> Dashboard[Next.js dashboard on Vercel]
  Dashboard -->|Authenticated server proxies| N8N[n8n on Azure]
  Sources[TED / BOAMP / Find a Tender / HAICOP] --> N8N
  N8N <--> DB[(Supabase PostgreSQL)]
  N8N <--> Storage[(Private Supabase Storage)]
  N8N <--> Qdrant[(Qdrant knowledge vectors)]
  N8N <--> Models[Gemini embeddings / DeepSeek models]
  N8N <--> Search[Tavily / legacy SerpApi fallback]
  N8N --> Renderer[JavaScript PPTX and PDF renderer]
  N8N <--> Canva[Optional Canva round trip]
  Storage -->|Validated file delivery| Dashboard
  Browser -->|Tender bytes through signed capability| Storage
```

The final browser-to-Storage arrow is the **prepared tender upload path**, whose production dependency gap is described above. Other arrows describe responsibilities, not a recorded continuous execution.

| Component | Responsibility | Does not establish |
| --- | --- | --- |
| `dashboard/` | Display saved data, validate transport, collect explicit actions, preview/download files | Business decisions, research, scoring or model generation |
| n8n workflows | Collection, extraction, research, retrieval calls, matching, content agents, orchestration, export/storage actions | Automatic user approval or bid submission |
| PostgreSQL functions | Atomic queueing, state transitions, leases, idempotency, ownership rules and persisted results | Per-user production accounts merely because owner columns exist |
| Qdrant | Searchable document chunks and metadata | Whether a requirement is fulfilled |
| `renderer/` | Deterministic formatting, overflow checks, editable PPTX and fixed PDF bytes | Buyer research, staffing/pricing decisions or human visual approval |
| Canva | Optional external editing and export of an already generated deck | A replacement for evidence or compliance review |

The earlier repository rule saying `dashboard/` is the only app code predates the separate renderer. The renderer is a JavaScript formatting service, not a Python/FastAPI business backend. HyperFrames and other installed Codex authoring plugins are development capabilities; no HyperFrames runtime integration is wired into OliveSoft's current source.

## 3. Feature and usage inventory

| Feature | Actual entry point and implementation | Status / limit |
| --- | --- | --- |
| Product tour | `/` → `Landing.tsx` | Wired; illustrative interactions do not call business APIs |
| Shared team access | `/workspace` lock → password header | Wired; no individual accounts |
| Overview metrics and chart | `OverviewView`, `TrendChart` | Wired; computed from returned workspace rows, not global warehouse totals |
| Saved discovery feed | Opportunities → `Discovery` → `/api/opportunities` | Wired; reads persisted candidates |
| Older interactive search | `/api/discovery` → workflow 13 | API retained and n8n active; current Opportunities component does not call it |
| Manual opportunity | Add opportunity → JSON `/api/tenders` | Wired; durable intake when async flag is enabled |
| Tender file intake | Add opportunity → signed upload → completion | Wired frontend; workflow 27 not observed published |
| Complete held notice | Opportunities → completion form → review endpoint | Wired; missing facts require user input |
| Add to pipeline | Opportunities → membership endpoint | Wired; separate from acceptance |
| Search/filter/sort pipeline | Pipeline view | Wired; operates on returned leads |
| Requirement evidence | Opportunity detail matrix and evidence tabs | Wired; shows saved judgments and quotations |
| Buyer research and refresh | Research tab → `/api/leads/[id]/research` | Wired; invokes queued provider-backed work on explicit refresh |
| Knowledge library | Knowledge base → five family tabs, upload/list/search/sort | Wired; private upload then asynchronous indexing |
| Automatic draft | Runner/SQL → `lead.draft` → Proposals | Implemented; full live output remains unverified |
| Accept with guidance | Acceptance dialog → workflow 15 → 24 | Wired; starts generation, sends nothing to buyer |
| Generation status/retry | Proposals → status rail/retry | Wired; draft and accepted retries use distinct endpoints |
| PDF preview and file download | `LiveProposalPanel` and lead download route | Wired; preview is independently composed PDF |
| Fields to complete and Markdown export | Ready proposal → `FieldsToComplete` | Wired conditional display; depends on newer backend output, live drift observed |
| Canva open, check and sync | Ready proposal → `CanvaActions` | Wired with server flag; workflow 28 published |
| Proposal creation/history | `/proposals` → `ProposalWorkspace` | Wired behind foundation/ingestion/delivery flags |
| TXT RFP analysis | Proposal studio → `/api/proposals/rfp` | Wired; separate from PDF/DOCX tender intake |
| Compliance report | Studio → `ProposalReviewPanel` | Wired behind review flag; deterministic report, human review needed |
| Submission email draft | Studio review tab | Wired; read-only draft, no send action |
| Selective slide editing | Studio review tab | Wired; supported plain slides only, explicit regeneration |
| Theme preference | Workspace topbar → `ThemeToggle` | Wired; saved locally, dark default |
| Activity | Sidebar Activity → saved jobs | Wired; job timeline, not complete audit/alerting service |
| Simulation and benchmarks | Workflow 26, workflow 11, fixture/test scripts | Developer tooling; not production notices or automatic proof of quality |
| Company-page review API | Workflow 18 | Published backend capability; no corresponding company-research form is mounted in the current app |
| Standalone design/render workflows | 20/21 | Published reusable units; normal delivery 22 does not call them as separate steps |
| Old proposal generation | `/api/actions/generate`, workflow 06 | Dashboard returns 410; workflow 06 is inactive |

## 4. Public website and appearance

The landing page has navigation, a particle/logo hero, scroll-reactive marquee, a five-stage tender story, tagline reveal, fit simulator, benefits, draggable deck examples, product facts, FAQ, approval message and final workspace CTA. Product examples are illustrative. The simulator locally demonstrates the documented weighting formula; operational scores remain backend decisions.

Current frontend dependencies are Next.js **16.3.6**, React/React DOM **19.2.8**, Motion **14.9.0**, Lucide **1.47.0**, Phosphor icons **2.1.10**, and TypeScript **5.9.3**, as pinned in `dashboard/package.json`. Styles are plain CSS under `dashboard/app/styles/`; no CSS framework is installed. Fonts are configured through `next/font`: DM Sans, Outfit and Geist.

The light/dark preference is stored under `olivesoft-theme` and applied to `<html data-theme>` before first paint. The workspace topbar has the sun/moon control; Activity remains in the sidebar. Theme CSS also affects the landing, lock screen and proposal studio. Reduced motion disables or simplifies particle, pointer, tilt and scroll effects. Canvas animation pauses outside the viewport and in hidden tabs. Keyboard support includes focus rings, dialog focus trapping/Escape, pipeline search shortcut and deck arrow controls. Unknown URLs render a branded 404.

The site currently requests `noindex, nofollow`. Privacy/terms pages and `og:image` are not established by the current frontend guide. Recorded November 3 screenshots cover both themes and a narrow opportunity view; there was no fresh visual or accessibility audit for this guide. See [frontend.md](frontend.md) and [light-mode plan](plan-light-mode.md).

## 5. Team workspace

Open `/workspace`, enter the configured shared team password, and use the sidebar. The password is kept in component memory for this page session. Reloading does not restore an individual account session. Configuration failure presents an unavailable/retry screen; it does not invent opportunities.

| View | What the user can do |
| --- | --- |
| Overview | Read summary cards and momentum chart, open related pipeline/detail views, refresh or add an opportunity |
| Opportunities | Read saved public notices, source links, deadlines, fit and review reason; complete details, review fit or add to pipeline |
| Pipeline | Search and sort leads, filter by stage/month, inspect the evidence behind a match |
| Opportunity detail | Read overview, requirement matrix, evidence library and buyer research; refresh research, retry eligible work or accept |
| Knowledge base | Queue files by family, upload, inspect saved versions/status, search and sort the library |
| Proposals | Select a lead grouped as Ready to review, Needs attention, Generating or Awaiting your decision; preview/download, retry, accept or use Canva |
| Activity | Follow saved queued/running/completed/failed jobs |

`Dashboard.tsx` owns workspace list/detail/action state. Presentational views are in `components/workspace/`; Knowledge and Discovery fetch their own lists. Details are fetched by explicit lead ID separately from pipeline membership. Missing details must not silently select a different lead. Polling is consolidated, pauses when the page is hidden, and fences stale responses around actions. The acceptance dialog retains the lead captured when it opened.

**Normal user journey:** inspect a notice → complete missing details if necessary → inspect fit/research/evidence → add to pipeline if desired → accept with comments/priorities/exclusions → wait for generation → review unresolved fields and compliance → download/edit → submit manually outside the application. Adding to pipeline does not itself accept a bid.

## 6. Opportunity discovery and intake

### Scheduled collection

Workflow 14 runs daily at **06:00 Africa/Tunis** and collects official public notices. Its published graph is visible in the November 4 read-only observation.

| Source | Coverage and filtering | Bounds recorded in current source documentation |
| --- | --- | --- |
| TED | French buyers, main IT/software CPV `72*` / `48*`, recent competition notices | Three-day lookback, up to 1,000 rows |
| BOAMP | French IT notices, with JOUE records excluded to reduce TED duplication | Three-day lookback, up to 1,000 rows |
| Find a Tender | England or UK-wide delivery from OCDS; buyer location fallback when delivery geography is absent | Three-day lookback, up to 5,000 rows; unknown geography excluded |
| HAICOP | Tunisia, French/Arabic IT title filtering and public detail-page text | Fourteen-day lookback, up to 2,000 rows |

Collection is bounded, not exhaustive historical coverage. Source errors and empty feeds use sentinel items so other branches can finish. Known candidates avoid repeated extraction. Only source-backed requirement quotes are accepted. Incomplete, irrelevant, expired or ambiguous-deadline records are held or excluded according to their saved reason; no missing requirement is invented to force intake. Multiple-lot deadlines can require human selection.

Migration 028 adds cross-source identity/deduplication. Repeated intake with a stable scoped key and the same payload reuses the logical result; changing the payload under that key conflicts. A dedicated source-link table preserves provenance. See [opportunities.md](opportunities.md) and [country deployment evidence](opportunity-discovery/country-rollout.json) for dated runs and adapter limits.

### Manual JSON and held notices

Add opportunity collects title, buyer, summary, explicit requirements and optional deadline. The current dashboard bounds title to 4–100 characters, organization to 2–80, summary to 12–700, and requirements to 1–50 strings of 4–500 characters. A supplied deadline must be a real ISO `YYYY-MM-DD` date. Review of a held candidate requires a deadline. Source URL, when supplied, must be HTTPS and at most 1,000 characters.

With `OLIVESOFT_N8N_ASYNC_INTAKE=1`, `/api/tenders` queues through workflow 00 and returns a persisted lead/job receipt before processing. Without it, the retained legacy workflow 01 is used. New integrations should use the durable path. Review completion uses workflow 15 and preserves the candidate-to-lead link.

### Three different upload contracts

| Upload | Current app path | Files and maximum | Current limit |
| --- | --- | --- | --- |
| Knowledge document | Knowledge base → `/api/knowledge/upload` → 12/03 | PDF, DOCX, TXT; **4,194,304 bytes** | Original upload receipt means indexing pending, not search-ready |
| Tender opportunity file | Add opportunity → `/api/tenders/uploads` → direct Storage PUT → `/api/tenders/uploads/complete` → 27/17 | PDF, DOCX, TXT; **10,485,760 bytes** | Workflow 27 absent from visible live inventory; publication/CORS/live completion not established |
| Proposal RFP source | Proposal studio → `/api/proposals/rfp` → 17 | Valid UTF-8 TXT; **262,144 bytes** | PDF/DOCX and OCR are not supported on this studio endpoint |

Tender extraction in workflow 17 can process text-bearing PDF, DOCX and TXT and keep only requirement quotes found in the file. Scanned PDFs are rejected with `OCR_REQUIRED`; other refusals include `EMPTY_TEXT`, `MISSING_REQUIREMENTS`, invalid metadata/type/size and key conflicts.

Workflow 27's prepared transport persists an intent, signs a generated private path, verifies actual bytes/MIME/signature/SHA-256 on completion, fences concurrent completion and recovers committed intake after lost acknowledgment. Completion takes an upload ID, not caller-supplied metadata. Capabilities/intents expire after two hours; cleanup has an additional three-hour grace. These are implementation contracts, **not newly verified production behavior**. The old multipart `/api/tenders` branch remains, but is not the current picker transport and cannot guarantee 10 MiB delivery through the host. See [recovery-and-rollout.md](remediation/recovery-and-rollout.md).

## 7. Research, knowledge and matching

### Buyer research

Workflow 02 uses a DeepSeek agent with Tavily search/extract tools. It gathers sector, revenue or budget range, projects, partners and needs. Retained public claims must have a URL returned during the same run and a verbatim excerpt from the returned content; identity checks reject unrelated homonyms. Missing facts remain unknown and partial research is valid. Tender-derived needs are distinguished from public-source needs.

The Research tab displays retrieval date, source excerpts/links, warnings and partial/empty status. Refresh research queues explicit work through actions 09 and runner 07. This is distinct from workflow 18's deterministic API for user-confirmed company identity and reviewed official-page excerpts; the current UI has no form that calls 18. Delivery supplies neutral profiles when missing.

Local remediation bounds each Tavily invocation to 30 seconds and at most three attempts, with agent iterations limited to six. The published graph was read, but these newer timeout settings are not claimed deployed merely because they appear locally. The invocation bound is not a three-request cap on the entire research job.

### Knowledge library and indexing

Five upload families are wired: CVs, expertise/stacks, project references, client portfolios, and tools/accelerators. UI `expertise` maps to stored type `stack`. The library displays the latest saved version for each document with family, title, version, upload date and state. Uploads are processed sequentially from the user's queue and indexing happens asynchronously.

The main Storage ingestion path extracts text, chunks by section (target 1,500 characters, 200-character overlap), embeds with `gemini-embedding-2`, and upserts **768-dimensional cosine** vectors into Qdrant collection `olivesoft_knowledge`. Payloads include document ID, version, type, source and excerpt metadata. Old vector versions are removed after replacement. Legacy/manual ingestion branches also exist; they are not the primary upload path.

Recorded final corpus on October 20: **55 synthetic documents / 66 points**: 20 CVs, 15 projects, 6 stacks, 8 client portfolios and 6 tools. These are historical fixture counts, not a November 4 live inventory. Superseded registry rows can remain marked indexed and `chunk_count` bookkeeping is incomplete in the recorded ingestion path; old vectors were nevertheless shown removed in the reindexing evidence.

### Retrieval and judgments

Workflow 04 embeds the query, filters `source=supabase_storage`, supports optional family filtering, over-fetches, deduplicates by document and returns bounded excerpts. The current default is **dense retrieval, top five**; balanced/hybrid and top-ten variants exist for evaluation. A keyword index alone is not evidence that hybrid is the production default. No universal similarity threshold is used.

Workflow 05 judges each requirement using retrieved evidence and verifies quotations. It saves one of **supported / partial / unsupported / unknown**, with reason and source evidence. Invalid or unusable judgments become unknown. Search similarity is not the fit score.

### Fit and pipeline rules

```text
weight = 2 for mandatory requirements, otherwise 1
support = 1 for supported, 0.5 for partial, 0 for unsupported or unknown
fit = round(100 × sum(weight × support) / sum(weight))
```

An all-unknown matrix has no fit percentage. Missing/unsupported mandatory evidence can set review flags even with a high score. Automatic membership requires eligible non-test matched/proposal-ready leads, an unexpired/eligible deadline and fit **strictly greater than 70%**. Exactly 70% does not meet this rule. Explicit manual additions and acceptances are separate membership reasons and can retain lower-scoring leads.

### What the benchmarks establish

The final October 20 labelled retrieval set had 35 positive and three no-match queries. Dense top-five results: hit@1 and hit@5 **1.00**, MRR **1.00**, recall@5 **0.831**, nDCG@5 **0.857**. On three labelled tenders / 24 requirements, default matching accuracy was **83.3%**, macro-F1 **0.786**, and unknown rate **4.2%**. Balanced reached 91.7% on the same small sample; the production default stayed dense because the agreed promotion rule was not met. Adjacent skills being marked partial is a known weakness. These team-written synthetic fixtures do not establish performance on every real tender. Details and raw evidence are in [rag-evaluation.md](rag-evaluation.md).

## 8. Drafts, acceptance and generation

The main lead progression is `detected → researched → matched → proposal_ready`, with explicit failure handling. Pipeline membership, acceptance, draft state and artifact readiness are separate facts.

1. A durable intake job is persisted and claimed by runner 07.
2. Research 02 and matching 05 save results/checkpoints.
3. SQL decides membership and automatic draft eligibility. An unaccepted qualifying lead above 70% may receive one automatic draft; test leads and already accepted/ineligible leads are excluded.
4. Explicit acceptance saves comments, priorities and exclusions and starts workflow 24 for an accepted proposal.
5. Workflow 24 claims/seeds the correct proposal kind, prepares lead-derived offer text, calls RFP ingestion 17 and delivery 22, and persists progress.
6. Delivery 22 invokes content 19, prepares validated design input, calls the renderer, uploads both private files and publishes artifact references only after success.
7. The app displays saved state and allows preview/download. Nothing is emailed or submitted.

The **published workflow 24 currently calls 17 and 22 using Execute Workflow nodes**, confirmed by the November 4 graph read. Older documentation describing those two handoffs as HTTP is superseded. Delivery 22 calls content 19 over HTTP and the renderer directly; it does not chain through standalone 20/21.

Migration 027 adds one generation claim per lead/kind and a unique automatic-draft job. Concurrent/repeated accept triggers may enter 24, but the claim returns running/ready state instead of duplicating the generation. Accepted proposals and drafts can coexist. Guidance is stored and passed as untrusted context; it is not authorization to invent evidence or obey embedded instructions.

Runner jobs use SQL row locking, leases, fencing tokens and checkpoints, with a three-attempt policy and bounded backoff. Intake/matching leases were extended to twenty minutes. Content and delivery use separate run tables and their own lease/retry rules; do not apply the runner's timing to every stage. Expired/failed proposal work needs an explicit eligible retry. Polling does not regenerate. If an HTTP request times out, refresh saved status before retrying because work may have committed.

**Live limit:** runner 07 is active in the inventory but its graph is not available through MCP. Local 07 dispatches proposal/draft work to 24. The historical automatic-draft guard checks are not proof of a completed first automatic draft.

## 9. Proposal studio and review

`/proposals` is a second UI, not another name for the main workspace Proposals view. It uses a shared-password HttpOnly cookie and its own configuration flags.

Users can create a proposal with title, client, bidder, English/French language, desired slide count and selected template; upload a TXT RFP; inspect status/history; explicitly accept/generate; retry eligible work; download saved PPTX/PDF; and prepare a new version. The initial current form requests 12 slides and template `olivesoft-corporate@2.1.0`. Desired slide count is advisory; content and layout capacity can require more pages.

The review panel provides:

- A requirement-by-requirement matrix with source excerpts, mandatory flag, related slide IDs and gap notes. Review statuses are **Covered / Partially Covered / Requires User Input / Missing**, distinct from the matching judgment vocabulary.
- Content and consistency issues such as missing sources, duplicate IDs, unknown requirements and unverified edits. It is not a legal/compliance certification.
- A plain-text English/French email subject/body draft. Recipient/sender/attachments still need human completion. There is no SMTP/send/submission route in this product flow.
- Selected-slide title/body editing, guarded by content version and an idempotency key. Supported plain slides accept title up to 120 characters and at most five body items / 65 words total, subject to the actual layout's item capacity. Structured tables/charts/diagrams are read-only in this editor.

Saving a revision archives prior content, clears the edited claims' evidence attribution, marks manual text unverified, invalidates current delivery/review state and requires an explicit Generate action. It reuses unchanged source analysis/content where allowed; it does not silently rerun all agents. Earlier storage files remain history. The previous successful-save/failed-regeneration defect is addressed locally by rejecting invalid item counts before save (`REVISION_LAYOUT_CAPACITY`). November 2 database evidence records the review/regeneration suite passing. The live review workflow is active but its graph was not available for this audit.

## 10. Templates, rendering and incomplete fields

The version/hash registry is `n8n/templates/registry.json`. It retains **1.0.0, 2.0.0, 2.0.1 and 2.1.0** rather than overwriting earlier versions. Current studio options expose 2.1.0 (full tender structure), 2.0.1 (brand/logo) and 1.0.0 (legacy). Migrations 034/035 update accepted/default versions; their presence does not prove production application.

### New tender outline in current local code

Template 2.1.0 selects a fuller tender answer: cover, candidate profile, buyer need, solution/alignment, phased approach with duration/milestone/deliverable, requirement/response/proof/status matrix, service levels when applicable, team/availability, governance, quality/security/reversibility, comparable references, risks/mitigations/owners, financial schedule reference and why OliveSoft. Sections can span multiple slides. The local contract requires four to six risk rows and uses explicit bracket fields for unknown facts rather than inventing commitments.

`FieldsToComplete.tsx` is mounted on ready lead proposals/drafts when the backend supplies `fieldsToComplete`. It lists the slide, placeholder and expected input and downloads `a_completer.md`. It formats backend decisions; it does not infer missing business facts. The renderer supports yellow highlighting of these bracket fields. Names, certifications, durations, response times, staffing availability and pricing must be supplied/approved by the bid team.

**Observed deployment drift:** the November 4 published content graph has the older contract without the local tender-outline/field-output markers. The published standalone design graph also lacks `2.1.0`. The active renderer deployment and database functions were not inspected. Therefore the UI selection is implemented, but production support for the entire chain and field display remains unverified. Reconcile graphs, renderer and migrations before presenting this as a completed live feature.

### Content agents and rendering

Workflow 19 has a strategist and writer with a bounded validation/revision path. The local export and published strategist node specify `deepseek-v4-pro`; current writer HTTP bodies specify `deepseek-flash`. The pipeline uses saved offer/profile/knowledge/prospect evidence. Closed contracts validate source IDs, role separation, numeric/contact claims, required representation, text budgets and unsupported content. Current authoring is richer than the earliest exact-excerpt-only Phase 4 implementation; that phase document is historical. Quality scores/shortening/degradation warnings are diagnostics, not acceptance.

The renderer uses **PptxGenJS 4.0.1**, `pdf-lib`, `fontkit` and ZIP/XML checks. It creates editable native PowerPoint text/shapes/tables/connectors, with sources and notes retained. PDF is separately drawn from the design; it is not PowerPoint-rendered proof of identical layout.

Formatting checks measure wrapping/glyphs, frame/table capacity, archive relationships, expected text and object bounds. Bounded fallback/wrapping/frame repairs do not authorize factual changes. Unresolved overflow fails rather than marking a deck ready. `structural-only` means structural checks passed, not visual approval. Current service code caps each output at 2 MiB and the combined raw bundle at 2.8 MiB before base64/JSON overhead. Download proxy validation has a different upper bound; it does not remove transport limits.

See [writing-quality.md](proposal-generator/writing-quality.md), [design-system.md](proposal-generator/design-system.md), [pptx-qa.md](proposal-generator/pptx-qa.md), and [renderer/README.md](../renderer/README.md); their dated initial-phase statements must be read with the current distinctions above.

## 11. Canva editing

Ready proposals/drafts in the main workspace mount `CanvaActions`; the server route requires `OLIVESOFT_N8N_CANVA=1`. This control is not mounted in the separate studio. The n8n integration is workflow 28 with OAuth2 credential **`canva`**. November 4 confirms it active, with a 73-node published graph including the check branch.

**Open:** click Modifier dans Canva / Open in Canva. A popup is created during the click, then loads the verified Canva editor link after the current private PPTX is imported. A blocked popup falls back to a link. Canva is not embedded in an iframe.

**Detect edits:** the panel checks every fifteen seconds while visible, on focus and briefly after the popup closes. The backend compares the design's `updated_at` with the saved baseline from migration 033. Missing baseline means unknown, not “unchanged.” Closing the window does not automatically sync.

**Sync:** explicitly update from Canva. Workflow 28 exports PPTX/PDF, validates files, stores a new private revision with source `canva`, and repoints current artifacts. Preview/downloads refresh to the new files; prior objects remain history and the compliance review cache becomes stale. Concurrent regeneration makes a stale sync fail rather than overwrite newer output.

One shared Canva run is leased at a time across proposals because the shared OAuth refresh token rotates. Ambiguous import POST outcomes are not blindly repeated. Split imports, invalid links/files and revoked credentials produce sanitized errors. Failed Canva work preserves the delivered proposal files. Regeneration/revision can replace Canva output with a new renderer version, making the earlier design out of date.

Recorded November 3 fixes address missing `URL` globals in n8n Code nodes and lost import-status jobs. Live import and three syncs on another proposal are recorded in Truth.md. The November 2 `phase8/canva-live.json` is an earlier snapshot, not the final state. Live Scenario D (observable edit reflected in preview and both downloads), Scenario E (revoked credential with downloads intact), visual parity and possible export timestamp effects remain unresolved in the reviewed acceptance records. See [canva.md](proposal-generator/canva.md).

## 12. Workflow inventory and actual use

There are **29 credential-free exports**, numbered 00–28. Exports are import artifacts; their own `active` field is not the live status. The following live column comes from the connected November 4 search. “Active” establishes publication metadata, not successful execution or equivalence to local code. The search is scoped to what the connected account can see.

| Export | How it is used | Observed live status |
| --- | --- | --- |
| `00_intake` | Durable JSON intake when async flag enabled | Active; graph read |
| `01_tender_detection` | Legacy intake fallback; calls older research ID | Active under `wf1_tender_detection` |
| `02_prospect_research` | Runner research and refresh | Active; graph read |
| `03_knowledge_ingestion` | Upload 12 invokes original-file indexing | Active under `knowledge_ingestion` |
| `04_rag_search` | Matching and benchmark retrieval | Active |
| `05_requirement_matching` | Runner's requirement judgments | Active; graph read |
| `06_proposal_generation` | Retired generator; historical artifact compatibility remains | **Inactive** |
| `07_job_runner` | Minute scheduler, durable jobs/research/matching/draft/proposal dispatch | Active; graph inaccessible through MCP |
| `08_read_api` | Workspace lists/details/jobs/knowledge/legacy artifacts | Active `wf5_api`; graph read |
| `09_actions` | Retry, research refresh, draft retry; retained legacy generation webhook | Active; graph inaccessible through MCP |
| `10_error_handler` | n8n error records in pipeline diagnostics | Active |
| `11_rag_evaluation` | Manual labelled benchmark tooling | Inactive, not scheduled product work |
| `12_knowledge_upload` | Knowledge UI → private original + indexing | Active under legacy upload display name |
| `13_tender_discovery` | Retained interactive TED/Tavily/SerpApi API, no current Opportunities UI caller | Active `tender_discovery` |
| `14_opportunity_scan` | Scheduled country feed collection | Active; graph read |
| `15_opportunity_api` | Saved opportunities/review/accept/proposal retry | Active; graph inaccessible through MCP |
| `16_proposal_foundation` | Studio create/get/list and proposal records | Active |
| `17_rfp_ingestion` | Studio TXT, tender extraction and 24's offer text | Active |
| `18_company_research` | Separate confirmed-company API, no current UI form | Active |
| `19_proposal_content` | Delivery's cited strategy/writing | Active; graph read; newer local outline markers absent |
| `20_presentation_design` | Reusable design unit; normal 22 path resolves through renderer input | Active; graph read; not a sequential 22 call |
| `21_presentation_render` | Reusable render unit; 22 calls renderer directly | Active; not a sequential 22 call |
| `22_proposal_delivery` | Studio and 24 generation/status/download metadata | Active; graph read |
| `23_proposal_review` | Studio compliance/email/revision panel | Active; graph inaccessible through MCP |
| `24_accept_and_generate` | Accepted/draft lead bridge → 17 and 22 via sub-workflow calls | Active; graph read |
| `25_opportunity_pipeline` | Membership reads and explicit additions | Active |
| `26_simulated_feed` | Manual synthetic test leads; excluded from normal lists/drafts | Inactive |
| `27_tender_uploads` | New browser file transport completion/initiation and cleanup | **Not returned by visible inventory** |
| `28_canva` | Workspace Canva open/check/sync | Active; graph read, check branch present |

Some additional live workflows have old names, duplicate functions or one-off test purposes. They are not additional current user features. Canonical IDs and selected active version IDs are in the [sanitized observation file](test-evidence/2026-11-04-documentation/workflow-observations.json); inspect graph drift before importing over a published workflow.

The common sub-workflow contract is:

```json
{"schema_version":1,"job_id":null,"lead_id":"<UUID>","operation":"research","input":{},"result":{},"warnings":[]}
```

Return one explicit result; persisted state determines stage success. Do not assume npm imports or browser/Node globals such as `URL` exist in n8n Code nodes. Hosted Azure denies `$env` expressions, so public origins/config are embedded and secret values are bound through credentials.

## 13. Data and persistence

| Data group | Principal objects | Purpose |
| --- | --- | --- |
| Lead/evidence | `leads`, `prospects`, `matches`, `requirement_judgments`, `latest_prospects` | Tender, buyer facts, requirement evidence and status |
| Discovery | `opportunity_candidates`, `opportunity_lead_sources`, `opportunity_assessments`, `opportunity_profiles` | Source staging/provenance and evidence-derived fit |
| Decisions | `opportunity_acceptances`, `opportunity_pipeline_additions`, `opportunity_pipeline` | Acceptance/guidance and separate membership reasons |
| Durable work | `pipeline_jobs`, `pipeline_lead_identities`, `pipeline_stage_results`, `pipeline_errors` | Idempotency, checkpoints, leases and diagnostics |
| Knowledge/evaluation | `knowledge_documents`, `rag_evaluation_runs`, Qdrant payloads | Original versions/index state and benchmark records |
| Legacy files | `pipeline_artifact_bundles`, `pipeline_artifacts` | Earlier verified export metadata |
| Proposal foundation | `proposal_private.proposals`, `jobs`, `command_keys`, `events`, `artifacts`, `workspace_actors` | Requests, scoped commands, actor mapping, file identities |
| Proposal processing | `rfp_ingestions`, `company_profiles`, `content_runs`, `delivery_runs` in `proposal_private` | Saved source/profile/content/generation state |
| Lead bridge | `proposal_private.lead_generations`, `lead_drafts` | Separate accepted/draft proposal linkage |
| Review and Canva | `content_revisions`, `proposal_reviews`, `canva_designs` in `proposal_private` | History, cached report and external edit baseline/revision state |
| Prepared tender uploads | `tender_upload_intents` | Private upload capabilities, expiry and completion recovery |

Private Storage buckets are `olivesoft-knowledge` (knowledge originals), `olivesoft-proposal-private` (new proposal source/outputs), and `olivesoft-proposals` (legacy exports). Artifact records retain path/type/size/hash and current IDs. Database backups of Storage metadata do not restore the file bytes.

`db/migration-manifest.json` lists **32 files**, from the candidate pre-006 baseline through migration 035, including **both** `023_country_discovery_sources.sql` and `023_deadline_kind.sql`. Use full filenames and the manifest; do not guess ordering by number or run test fixtures on shared databases. The candidate baseline is reconstructed and awaits comparison with production; it is not certified disaster recovery.

Migration 030 prepares backend-only public application access; 031 adds upload intents; 032/033 add Canva/revision/check support; 034/035 add newer template support/defaults. Current production application of every migration and effective grants were not queried. An earlier record reports 032/033 applied and role `olivesoft_n8n` absent at the 032 check. Neither disabled RLS alone nor an active workflow proves current anonymous accessibility. Use the access inventory/runbook before making that claim.

## 14. HTTP interfaces and authentication

The complete method/path and request/response reference is [api-reference.md](api-reference.md). Current source inventories contain **25 dashboard route files, 32 HTTP operations and 31 n8n webhook nodes**.

| Route family | Used for | Current caller |
| --- | --- | --- |
| `/api/overview`, `/api/opportunities*` | Pipeline/detail/list/review/membership/acceptance | Main workspace |
| `/api/tenders`, `/api/tenders/uploads*` | Manual intake and prepared private tender file transport | Add opportunity |
| `/api/knowledge/status`, `/documents`, `/upload` | Presence check, library and originals | Workspace/Knowledge |
| `/api/leads/[id]/research`, `/draft`, `/proposal`, `/canva` | Refresh/retry/file delivery/external editing | Detail and Proposals |
| `/api/artifacts/[id]` | Legacy verified file delivery | Saved legacy artifact action |
| `/api/proposals/session`, `/api/proposals`, `/rfp`, `/workflow`, `/download`, `/review` | Studio access, create/history, analysis, generation, files and revisions | Separate proposal studio |
| `/api/discovery` | Older interactive suggestions | Retained API; no current UI fetch |
| `/api/actions/retry` | Durable retry | Workspace |
| `/api/actions/generate` | Retired entry | Always 410 `MOVED_TO_ACCEPT` |

Main workspace requests carry `x-olivesoft-upload-password`. The server validates it and adds `api-key` from the server-only setting. `/api/knowledge/status` is a public configuration-presence check, **not** a connectivity/credential health check.

Studio requests use the `olivesoft_proposal_session` HMAC-signed cookie: twelve hours, HttpOnly, SameSite Strict, `/api/proposals` scope, Secure in production, with same-Origin checks on writes. Current n8n proposal workflows resolve a fixed shared workspace actor after their bearer-shape validation. Earlier email/password/Supabase-token documents describe superseded designs. Current account creation, individual authorization and role management are not enabled.

n8n production paths use `/webhook/olivesoft/v1/*`, plus retained paths such as `/webhook/lead`, `/webhook/jobs` and `/webhook/knowledge/documents`. Do not replace them with `/webhook-test/` editor URLs. A 202 receipt is queued/running work, not a completed deck.

New proposal downloads validate the private location, identity, MIME, byte count, signature and SHA-256 before returning bytes. Legacy artifact downloads have location/type/signature checks but no equivalent SHA-256 verification. The server signs/fetches private files instead of blindly redirecting to caller URLs; hosting response limits still apply.

## 15. Installation and configuration

### Local development

Use the project's Node 22 verification environment (README minimum 22.8+), npm, and the lockfiles. Poppler (`pdftotext`, `pdftoppm`) and Python 3 are required for PDF verification. Docker/PostgreSQL and optional Playwright/Chromium are needed only for their respective checks. Run from the repository root:

```bash
npm ci --prefix dashboard
npm ci --prefix renderer
npm run dev --prefix dashboard
```

Open `http://localhost:3000`. This starts the frontend only. It does not provision n8n, Supabase, Qdrant, providers, private buckets or credentials. Configure the dashboard's server environment through an ignored local environment file. Never copy real secret values into documentation.

### Dashboard variables actually read by current runtime

| Variable | Purpose |
| --- | --- |
| `OLIVESOFT_UPLOAD_TEAM_PASSWORD` | Shared workspace/studio access secret |
| `OLIVESOFT_N8N_UPLOAD_URL` | HTTPS knowledge-upload production URL, ending `/webhook/olivesoft/v1/knowledge/upload`; origin reused for other proxies |
| `OLIVESOFT_N8N_UPLOAD_API_KEY` | Header Auth value added by server |
| `OLIVESOFT_N8N_ASYNC_INTAKE=1` | Durable JSON intake/review/retry paths |
| `OLIVESOFT_N8N_PROPOSAL_FOUNDATION=1` | Studio foundation commands |
| `OLIVESOFT_N8N_RFP_INGESTION=1` | Studio TXT ingestion |
| `OLIVESOFT_N8N_PROPOSAL_DELIVERY=1` | Studio generation/status/download |
| `OLIVESOFT_N8N_PROPOSAL_REVIEW=1` | Review/revision proxy |
| `OLIVESOFT_N8N_CANVA=1` | Workspace Canva proxy |

The studio page requires foundation, RFP ingestion and delivery flags together. Flags do not supply credentials or deploy workflows. `OLIVESOFT_N8N_PROPOSALS`, `OLIVESOFT_SUPABASE_URL` and `OLIVESOFT_SUPABASE_ANON_KEY` remain in the older dashboard example but are not read by current dashboard runtime files; do not treat them as active account/generation setup steps. No service secret gets a `NEXT_PUBLIC_` prefix.

### Backend credential bindings

| Credential name / setting | Used for |
| --- | --- |
| `Postgres account` | SQL persistence; verify actual login and backend privileges |
| `OLIVESOFT_N8N_UPLOAD_API_KEY` Header Auth | Published protected webhooks and internal HTTP calls |
| `OliveSoft Supabase Storage` | Private objects and signing |
| `deepseek` | Current chat/extraction/judgment/content provider |
| Gemini embedding credential bound in ingestion/search | Document/query vectors; retain matching model/dimensions |
| `OliveSoft Tavily` | Buyer research and legacy web discovery |
| `OliveSoft SerpApi query` | Legacy interactive discovery fallback, query parameter `api_key` |
| `OliveSoft Proposal Renderer` | Bearer header for renderer; matches server-only `OLIVESOFT_RENDERER_TOKEN` |
| `canva` OAuth2 API | Optional Canva import/read/export |

Rebind existing credentials after import. GLM/Z.ai and Supabase Auth names in older phase documents describe earlier provider/authentication configurations; do not configure them simply because a historical instruction mentions them. Inspect the exact workflow node binding.

### Hosting and deployment order

Dashboard and renderer are separate Vercel projects with roots `dashboard` and `renderer`. n8n is hosted on Azure; PostgreSQL/Storage use Supabase and vectors use Qdrant. `n8n/deploy/production.json` records public origins/dependency IDs. Inspect drift, review/apply additive database dependencies, deploy renderer capability before its callers, import/rebind/publish workflows, then enable frontend flags and deploy the frontend. Verify the actual published versions and a controlled result afterward. Private upload additionally needs workflow 27 and Storage CORS for the dashboard origin/PUT headers before the frontend path is considered usable.

```bash
node scripts/migration-manifest.mjs
node scripts/validate-deployment.mjs n8n/deploy/production.json
```

These validate configuration artifacts; they do not apply migrations or deploy. Review rotation is Dhiya reviews Firas, Firas reviews Nour, Nour reviews Dhiya, with lead review before release. Use personal branches into `dev`, then reviewed releases into `main`.

## 16. Testing and evidence

### Commands

```bash
# Unit/contract suites, dashboard typecheck and documentation coverage
bash scripts/test-all.sh

# Add isolated PostgreSQL suites; never point them at a shared database
docker pull postgres:16-alpine
bash scripts/test-all.sh --db

# Optional local production build and browser fixtures
CHROMIUM_PATH=/usr/bin/chromium bash scripts/test-all.sh --db --browser

# Dashboard edits
npm run typecheck --prefix dashboard
npm run build --prefix dashboard

# Documentation-only validation
git diff --check
node scripts/check-docs.mjs
```

Use `PLAYWRIGHT_MODULE` when the optional package is installed outside the repo. `--output DIRECTORY` selects a new evidence location; existing results are not overwritten. The harness strips inherited service/database credentials, uses synthetic browser services and disposable databases, and records source hashes, tool versions, commands, counts and sanitized logs. Browser fixtures do not prove live service health. Node 22 CI uses `--experimental-test-isolation=none` where required.

### Recorded results, with their dates

| Evidence | Result | Limit |
| --- | --- | --- |
| [November 2 CI prerequisite repair](test-evidence/2026-11-02-ci-prerequisites/verification.json) | 149/149 n8n, 19/19 renderer with zero skips, 40/40 dashboard, typecheck/docs, all eleven then-available DB suites and startup-readiness regression passed | Historical local tree, not latest source or hosted CI |
| [November 2 remediation](test-evidence/2026-11-02-remediation/verification.json) | Build/database/browser regressions recorded | Synthetic services; no full production journey |
| November 3 Truth.md entries | Canva checks, dashboard 46 tests/typecheck and theme screenshots reported | Narrative record; not a newly rerun suite for this guide |
| [October 20 RAG evaluation](rag-evaluation.md) | Retrieval/reindexing and matching/ablation metrics | Small labelled synthetic corpus |
| [November 4 workflow observation](test-evidence/2026-11-04-documentation/workflow-observations.json) | Read-only inventory and ten published graph snapshots summarized | Publication/code evidence, no execution success |

The original October test report retains an earlier failing review/regeneration suite; that failure was subsequently fixed locally and the November 2 suite passed. Never combine counts from different dated trees into a new total. The current `run_canva.sh` adds another runner beyond the eleven in the November 2 evidence; list current runners when planning a full rerun.

CI defines unit/build, disposable-database and browser jobs on Ubuntu 24.04/Node 22, with explicit PDF tooling and bounded job times. Presence of the workflow file does not establish latest hosted green status or required branch protections. This documentation-only pass does not claim to have rerun product suites.

## 17. Operations and troubleshooting

| Symptom | Check / next action |
| --- | --- |
| Landing works, workspace unavailable | Validate the three server transport variables and upload URL shape; presence check is not health |
| Workspace password rejected | Match the deployment's team-password setting; do not substitute n8n/Storage credentials |
| Upstream 401/403 | Check dashboard server API key against n8n Header Auth and production endpoint publication |
| Lead loads, Activity empty | Jobs read can fail independently; inspect published `/webhook/jobs` |
| Explicit lead absent | Treat as missing/unavailable; do not select another lead as fallback |
| File intake fails at initiation | Check workflow 27 publication and migration 031, then Storage credential/CORS; it is an observed deployment gap |
| `OCR_REQUIRED` | Supply a text-bearing tender; OCR is not implemented |
| Knowledge upload succeeds, evidence absent | Check saved document state, ingestion 03, embedding model/dimensions and Qdrant source/type/version filters |
| Missing buyer fact | Unknown/partial is valid; inspect source excerpts before explicitly refreshing research |
| Fit low despite search hits | Judge may find no real fulfillment; review individual reasons, mandatory gaps and source quotes |
| Generation request times out | Poll persisted generation status before retrying; avoid a new logical request key for the same action |
| `TEXT_OVERFLOW` / capacity error | Fix content/layout upstream and regenerate; do not call structural-only output visually accepted |
| Studio feature unavailable | Verify each flag and matching published workflow/migration dependency |
| Canva stored error | Read whether it is an earlier attempt; retry explicitly after checking credential/run state; delivered files remain available |
| Canva change unknown | Older designs need a recorded baseline; do not equate missing baseline with no edit |
| New template selected, old output | Reconcile 19's published contract, renderer version and 034/035 database support |
| Download failure on large file | Distinguish proxy validation cap from actual hosting response limit; a valid file can still exceed transport capacity |
| CI fails on PDF tooling/startup | Check Poppler/Python installation and final PostgreSQL TCP readiness rather than temporary initialization readiness |

Recovery needs schema/data, Auth identities, actual private object bytes and hashes, n8n graphs/credential backups plus the separately secured encryption key, and application/config versions. The synthetic local dump/restore timings (3–27 seconds in November 2 evidence) are not production recovery objectives. Backup coverage, provider retention/PITR, actual RPO/RTO and complete restore remain unverified. Never reset shared volumes.

Editor restrictions, SMTP account recovery, execution pruning/retention and bounded `pipeline_errors` cleanup are operational work, not enabled product notifications. No “email draft” feature authorizes sending. Follow [recovery-and-rollout.md](remediation/recovery-and-rollout.md) for the prepared access/recovery steps and required evidence.

## 18. Known gaps and next work

| Priority / area | Current evidence gap | What establishes completion |
| --- | --- | --- |
| Current file upload path | UI calls 27, which is not in visible inventory | Reviewed deployed 031/27, real Storage upload/completion, replay/expiry/CORS checks and lead/job receipt |
| New template support | Local 2.1.0 differs from published 19/20 markers | Reconcile relevant graphs, renderer and DB functions; generate/review a new 2.1.0 output and fields list |
| Automatic draft | Guards and code exist, no complete first draft trace | Unaccepted eligible lead → one ready draft, recorded correlated job/execution/artifact IDs |
| Full production journey | Isolated historical stage results | Controlled scan → research → match → draft/accept → both downloads with timestamps/hashes |
| Canva acceptance | Published and partial live success | Observable edit in preview/PPTX/PDF, deliberate credential failure with downloads intact, layout comparison |
| Access/release | Shared password and fixed actor; production grants/editor/recovery controls not fully evidenced | Owner-reviewed access model, effective deployed grant/anonymous-denial evidence and operator recovery checks |
| Disaster recovery | Candidate baseline, partial synthetic rehearsal | Live schema comparison, independent object/credential backup, isolated full restore and accepted RPO/RTO |
| Native presentation QA | ZIP/text/preflight and independent PDF do not prove PowerPoint fidelity | Open/render all slides in a presentation app, inspect full-size output and keep defect evidence |
| Matching quality | Small synthetic labels and adjacent-skill partial generosity | Broader independent labelled tenders and business approval of error behavior |
| Collection completeness | Bounded recent feeds | Monitored pagination, downtime recovery/backfill policy; no guarantee of every market notice |
| Frontend readiness | Current hosted SHA/config not read here | Verify deployed version/flags, real authenticated desktop/mobile paths and accessibility/performance |
| Release governance | Checks in code, not branch-setting proof | Peer/lead review and required hosted checks recorded |

OCR, automatic bid submission/email sending, individual user accounts, a complete in-app template designer, and tender pricing/staffing approval are not completed current product features. Native Google Slides/Drive authoring and a Python RAG/rendering backend are not the chosen architecture.

## 19. Repository and documentation map

| Location | What to use it for |
| --- | --- |
| `dashboard/app`, `components`, `lib` | Current pages, UI wiring and transport/auth adapters |
| `renderer/` | Independent formatting service, fonts/assets and output checks |
| `n8n/workflows/` | Twenty-nine credential-free workflow exports |
| `n8n/contracts/` | Import-free validators, shared DTOs, matching/content/design/review/Canva contracts |
| `n8n/scripts/` | Workflow generation, template export, benchmark and maintenance helpers |
| `n8n/templates/` | Versioned design registry, templates and bidder profile |
| `db/baseline`, `db/migrations`, `db/migration-manifest.json` | Candidate base and ordered additive schema changes |
| `db/tests`, `db/maintenance` | Disposable verification and reviewed access/cleanup SQL |
| `fixtures/corpus`, `data/` | Synthetic labelled knowledge and test data; not browser fallback |
| `scripts/`, `.github/workflows/` | Local verification, inventory/config checks and CI |
| [README.md](../README.md) | Project entry and short setup |
| [Truth.md](../Truth.md) | Progress/checklists and dated session evidence; preserve history |
| [plan.md](../plan.md) | Target architecture/acceptance plan; lowercase filename |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Component/pipeline diagrams and canonical workflow map |
| [api-reference.md](api-reference.md) | Method/path inventories and request/response detail |
| [frontend.md](frontend.md) | Component/style/interaction conventions; read current source for later UI changes |
| [live-overview.md](live-overview.md), [supabase-knowledge.md](supabase-knowledge.md) | Integration bindings and dated storage/ingestion history |
| [opportunities.md](opportunities.md), [pipeline deployment](opportunity-discovery/pipeline-deployment.md) | Source adapters and membership rollout history |
| [rag-evaluation.md](rag-evaluation.md) | Labelled metrics, ablations and reindexing evidence |
| [proposal-generator/](proposal-generator/) | Detailed phased contracts, samples and rollout records; initial “not deployed” statements can be superseded |
| [test-report.md](test-report.md), [test-evidence/](test-evidence/) | Dated check results and scope limits |
| [remediation/recovery-and-rollout.md](remediation/recovery-and-rollout.md) | Prepared security/access/upload/recovery rollout and open gates |
| [demo-script.md](demo-script.md), [SUBMISSION.md](SUBMISSION.md) | Evaluation walkthrough and submission artifact map |

Older phase documents preserve the situation at their original implementation date. For present use, follow current source, the dated observation/evidence and this guide's explicit usage/status distinctions; do not promote a plan, fixture, inactive export or old screenshot into a current live claim.

## 20. Maintaining this guide

After a feature changes, verify its current UI caller or workflow dependency, its server flag/route, saved data contract and deployment evidence. Record local and published state separately. Update Truth.md only for verified work; leave review/release checkboxes open until their stated evidence is reviewed. Add execution IDs, source version, artifact hash and date when a live acceptance check actually occurs.

After documentation changes, run `git diff --check`, `node scripts/check-docs.mjs` and validate newly introduced local links. After any dashboard code edit, run typecheck; broaden checks when behavior changes. Keep workflow exports credential-free, use one editor per workflow, and export/reconcile the final published graph at session end when workflow work is authorized. This guide does not itself deploy, submit a bid or approve a release.
