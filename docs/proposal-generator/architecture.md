# Proposal generator: Phase 0 discovery and architecture decisions

Evidence date: 2026-10-15. Status: discovery complete, awaiting review; Phase 1 is not authorized or implemented. This report follows [plan.md](../../plan.md), the root guidance (`AGENTS.md`, since removed), and [dashboard guidance](../../dashboard/AGENTS.md). Initial git status contained only the user-provided, untracked `plan.md`; preserve that file and its later phases.

Subsequent Phase 1 authorization and implementation are recorded in [foundation.md](foundation.md). The discovery snapshot below is retained as history. Phase 1 uses private proposal task tables with the existing queue patterns because legacy team-wide reads and automatic generation make the existing task rows unsuitable for individual private requests. Supabase PostgreSQL remains production; Docker is testing only.

## Architecture decision

Extend the existing n8n pipeline, Supabase PostgreSQL state and private Storage, thin Next.js dashboard, and deterministic JavaScript renderer. Keep research, reasoning, writing, orchestration, and persistence decisions in n8n. Use specialized n8n agent steps with validated outputs when their phases are authorized. Do not introduce a second agent backend, Python service, queue, or Google Drive/Slides dependency. Canva remains optional and cannot gate PPTX delivery.

The root guidance's statement that `dashboard/` is the only app code is outdated: `renderer/` exists and implements an authenticated formatter. [Plan.md](../../Plan.md) and [pipeline rollout](../pipeline-rollout.md) explicitly describe the approved PptxGenJS/pdf-lib path. Reuse that deterministic service within its current boundary; it does not make research, pricing, staffing, or scoring decisions.

## Current-system map

```mermaid
flowchart LR
  B[Browser: demo or team workspace] --> D[Next.js server routes on Vercel]
  D -->|server API key| N[n8n on Azure]
  N --> P[Supabase PostgreSQL: leads, judgments, jobs, artifacts]
  N --> S[Private Supabase Storage]
  N --> Q[Qdrant knowledge retrieval]
  N --> A[GLM, Gemini embeddings, Tavily / TED / SerpApi]
  N -->|validated content and bearer credential| R[Vercel JavaScript renderer]
  R -->|PPTX and separately composed PDF bytes| N
  N -. future optional adapter .-> C[Canva REST API with application OAuth]
```

Arrows show code/integration boundaries, not a verified end-to-end production run. Historical live evidence and current read-only discovery are distinguished below.

| Area | Actual files and behavior | Reuse / gap |
| --- | --- | --- |
| Frontend | [page.tsx](../../dashboard/app/page.tsx) renders [Dashboard.tsx](../../dashboard/components/Dashboard.tsx); Knowledge, Discovery and AcceptanceDialog components; React hooks, CSS in `app/globals.css`, Lucide icons | Reuse workspace navigation, forms, activity, warnings, artifact download and evidence display; no proposal creation form matching the new plan yet |
| Demo | [adapter.ts](../../dashboard/lib/adapter.ts), `lib/demo-data.ts`, and `scripts/generate_demo_artifacts.py` | Browser-local synthetic data and simulated progress are explicitly demo-only; static sample files do not establish generation |
| Frontend contracts | [types.ts](../../dashboard/lib/types.ts), [n8n-overview.ts](../../dashboard/lib/n8n-overview.ts), `lib/copy.ts` | Lead, RequirementMatch, Evidence, Job, Artifact view models and persisted read mapping exist; they are not the full proposed domain contracts |
| Access | [n8n-server.ts](../../dashboard/lib/n8n-server.ts) checks a timing-safe shared password header; Dashboard holds password in React state | Server keeps n8n key private. No individual identity, session provider, or per-user proposal ownership is implemented |
| Routes | `app/api/overview`, `tenders`, `discovery`, `opportunities/{review,accept}`, `knowledge/{upload,status,documents}`, `actions/{generate,retry}`, `artifacts/[id]` | Existing proxy and error patterns; avoid parallel duplicate endpoints |
| Generate/retry | [generate route](../../dashboard/app/api/actions/generate/route.ts), [retry route](../../dashboard/app/api/actions/retry/route.ts), [09_actions.json](../../n8n/workflows/09_actions.json) | Generation requires async-intake and proposal flags, UUID and idempotency key; 202 returns a persisted job identifier through n8n, rather than waiting for rendering |
| Upload | [knowledge upload route](../../dashboard/app/api/knowledge/upload/route.ts), [12_knowledge_upload.json](../../n8n/workflows/12_knowledge_upload.json) | 4 MB PDF/DOCX/TXT proxy, category and signature checks, private storage receipt. Categories are CV/expertise/project; this is not an RFP upload adapter |
| AI / retrieval | [02 research](../../n8n/workflows/02_prospect_research.json), [03 ingestion](../../n8n/workflows/03_knowledge_ingestion.json), [04 retrieval](../../n8n/workflows/04_rag_search.json), [05 matching](../../n8n/workflows/05_requirement_matching.json) | Tavily search, structured GLM output, citation filtering; PDF/TXT extraction and DOCX decompression; Gemini embeddings and Qdrant. Research export selects `glm-5.3`; matching selects `glm-4.6`. Installed nodes and exported settings do not verify provider quota/model availability |
| Jobs / recovery | [migration 006](../../db/migrations/006_pipeline_jobs.sql), [00 intake](../../n8n/workflows/00_intake.json), [07 runner](../../n8n/workflows/07_job_runner.json), [10 errors](../../n8n/workflows/10_error_handler.json) | Scoped idempotency, request hashes, uniqueness, `SKIP LOCKED` claims, five-minute leases, fencing tokens, stage results, three-attempt cap; reuse rather than add another queue |
| Opportunities | [migration 007](../../db/migrations/007_opportunities.sql), `14_opportunity_scan.json`, `15_opportunity_api.json` | Review and acceptance store guidance; acceptance must continue to avoid starting proposal generation |
| Proposal pipeline | [06 generation](../../n8n/workflows/06_proposal_generation.json) loads persisted requirements/research, reserves bundle, calls renderer, uploads and finalizes | Existing output is an evidence assessment deck; specialized strategy/writing and new slide contracts remain later-phase work |
| Formatting | [render.js](../../renderer/render.js), [pdf.js](../../renderer/pdf.js), [service.js](../../renderer/service.js), [HTTP handler](../../renderer/api/render.js) | PptxGenJS editable text/shapes; separate pdf-lib PDF, input validation, hashes, byte limits. Existing template is hardcoded `olivesoft-native-v1`; PDF is not a rendering of PPTX |
| Artifact delivery | [download route](../../dashboard/app/api/artifacts/[id]/route.ts), `08_read_api.json`, migration 006 | Stable UUID/provider identity, private paths, MIME/size/hash metadata; route restricts signed Storage origin/path and checks file length/signature. Requires ownership extension before private per-user delivery |

Dependency manifests: [dashboard/package.json](../../dashboard/package.json) pins Next 16.3.6, React/React DOM 19.2.8, TypeScript 5.9.3 and Lucide 1.47.0. [renderer/package.json](../../renderer/package.json) pins PptxGenJS 4.0.1 and includes JSZip, pdf-lib and fontkit. Both have lockfiles and installed `node_modules`. Shell runtime: Node 24.15.0, npm 11.12.1. No framework API changes were needed.

New n8n endpoints should use `/webhook/olivesoft/v1`. Existing read/download paths still use `/webhook/leads`, `/jobs`, `/lead`, `/artifact/download`, and `/knowledge/documents`; keep compatibility while adding versioned routes in a later authorized phase. Use production published webhooks, not editor-test paths. Never publish a duplicate `wf5_api` over existing paths.

## Capability matrix: actual tools and limitations

| Capability | Evidence in this session | Consequence |
| --- | --- | --- |
| Repository operations | Shell, patch tool, Node/npm, Python available | Documentation and baseline checks need no external writes |
| n8n development MCP | `mcp__n8n__search_workflows` succeeded; tool catalog includes node discovery, SDK reference, validation, workflow and execution reads/writes | Development control plane only; no workflow execution or mutation performed |
| Canva development tools | `mcp__codex_apps__canva_search_designs({query:"OliveSoft",limit:1})` succeeded with `items: []`, no error | Limited authenticated read access works now, despite the plan's original unconfigured assumption. No design/import/edit/export was tested |
| Canva tool schemas | Catalog exposes creation, search, fetch, brand kits/templates, import-from-URL, transaction editing and export tools | Tool exposure does not prove entitlement or operation success. Editing draft operations exclude page order/structure and require preview/approval before saving |
| Canva local configuration | Only MCP server name in local Codex config is `n8n`; Canva is exposed through hosted app tools | Do not infer direct endpoint connectivity from the hosted connector; no local Canva setup changed |
| PPTX generation | Existing PptxGenJS code and renderer tests | Reuse native editable text/shapes; no dedicated PPTX/presentation authoring skill is listed |
| PPTX visual rendering | `libreoffice` and `soffice` absent; no verified PowerPoint/secondary slide renderer | Structural tests cannot establish clipping, font fallback, or visual quality |
| PDF tooling | pdf-lib/fontkit dependencies, bundled DejaVuSans fonts; `pdftoppm` and `pdftotext` installed | PDF parsing/raster tools exist; separately composed PDF is insufficient to verify PPTX fidelity |
| Python fixtures | Standard-library demo artifact script; Pillow present; python-pptx and reportlab absent | Keep fixture tooling separate from production rendering |
| Other development apps | Google Drive/Slides and Composio tools are exposed | Drive/Slides are excluded by project decisions; no application runtime access follows from these tools |
| Relevant skill inventory | Session lists Google Drive/Slides, imagegen, Tavily, Composio, Vercel and security skills; local `.agents/skills` has Tavily skills | Inventory only; none was needed to implement this documentation-only phase. No presentation skill was found in the available catalog |
| SQL tests | `db/tests/006_base_fixture.sql`, `006_assertions.sql`, `007_assertions.sql`; Docker executable exists, `psql` absent | Docker socket access was denied; no database tests/migrations were run against shared or hosted state |

Read-only n8n search on 2026-10-15 returned active `06_proposal_generation` (`WZmKWIoyOeqKEdbn`), active `07_job_runner` (`zmS9cdIWyLRBg3zb`, last saved 2026-10-13), active `09_actions` (`VP8TbYQVyHunpCTs`), and active `wf5_api` (`HFwm7nYrcDS4adfZ`, six triggers), alongside an inactive `wf5_api` draft (`0mNs0bVednnezQkb`). RAG search and knowledge upload/ingestion also appeared active. `availableInMCP` was false for runner/actions: search visibility is not permission to execute them. Active status does not prove a successful proposal run or that an unpublished draft matches the active revision.

[Truth.md](../../Truth.md), [live overview](../live-overview.md), [pipeline rollout](../pipeline-rollout.md), and [opportunities notes](../opportunities.md) contain dated evidence of intake/research/matching and opportunities. Some earlier paragraphs still describe absent jobs/actions or an unpublished proposal workflow. Prefer actual code and later dated evidence; preserve historical entries. The recorded renderer-token mismatch and missing live proposal/download evidence have not been retested or resolved by Phase 0. Hosted SQL fixes mentioned in Truth.md are not all represented by separate committed migrations, so migration 006 must not be assumed to reproduce the current database exactly.

## Official Canva paths, verified 2026-10-15

`https://mcp.canva.com/mcp` is a documented usable endpoint for the waitlist/CIMD access path, subject to OAuth and client eligibility. The current quickstart directs self-service Developer Portal clients to `https://api.canva.com/connect/v1/mcp`. Direct connectivity to either endpoint was not tested here; the successful hosted connector read is separate evidence. Developer Portal setup needs an app, MCP enabled, client credentials and registered redirect URL; the CIMD path uses allowlisting. See the [official quickstart](https://www.canva.dev/docs/apps/quickstart/). Recheck the access path at Phase 8 rather than hardcode one universal endpoint.

Each runtime user needs Canva OAuth and their own permissions. Development connector authorization cannot be copied into n8n or Vercel. Some brand/template functions require a paid plan; the relevant user's subscription and edit rights remain unverified. See [Canva access and permissions](https://www.canva.dev/docs/apps/mcp/access/). Canva Dev MCP for SDK assistance is also distinct from design-operation MCP.

The official [design import overview](https://www.canva.dev/docs/apps/rest-apis/reference/design-imports/) explicitly lists `.pptx` and imports into editable designs. For private generated artifacts, prefer the REST binary import path in Phase 8: [create design import job](https://www.canva.dev/docs/apps/rest-apis/reference/design-imports/create-design-import-job/) documents `POST https://api.canva.com/rest/v1/imports`, an octet-stream body, `Import-Metadata` and `design:content:write`. [Get import job](https://www.canva.dev/docs/apps/rest-apis/reference/design-imports/get-design-import-job/) documents `GET /rest/v1/imports/{jobId}` with the same scope; poll within a bounded retry budget to a terminal status, persist provider IDs, and use returned design URLs only after success.

Runtime REST access requires a registered application, authorized redirect, server-held client secret, Authorization Code with PKCE, and secure token lifecycle. Refresh tokens rotate and are single-use, so concurrent refresh needs serialization. See [official authentication](https://www.canva.dev/docs/apps/rest-apis/authentication/). This is proposed integration work for Phase 8, not configured functionality.

The official [MCP import-from-URL tool](https://www.canva.dev/docs/apps/mcp/tools/import-design-from-url/) accepts public HTTPS PowerPoint inputs and returns job status/design URLs; it excludes private/local/agent-generated files. The hosted schema also exposes a `design_file` field with runtime path conversion but has conflicting descriptive restrictions. Do not rely on that extension without a supported Phase 8 test. Do not publish private proposals just to satisfy URL import. Import editability, fonts and layout parity need real tests; documented support is not proof that every object remains editable. Manual Canva upload remains the fallback.

## Proposed interfaces and integration points

These are documentation proposals, not added schemas, routes, tables, or agents. All sub-workflows preserve `{schema_version, job_id, lead_id, operation, input, result, warnings}` with one explicit result object. Carry proposal identity, revision and validated ownership inside typed input/result and persisted context; retain internal fencing tokens for worker writes.

| Proposed contract | Essential boundary and reuse |
| --- | --- |
| `ProposalRequest` | Proposal ID, owner/workspace, lead ID, title, private RFP reference, client/bidder profile IDs, language, desired size, template version, instructions and scoped idempotency key; validate in n8n before queue acknowledgement |
| `CompanyProfile` | Separate bidder/client role, verified identity, supported facts and asset/source registry; never derive official branding from current demo SVG |
| `RFPAnalysis`, `Requirement` | Versioned source file/hash, extracted pages/sections, stable requirement IDs, mandatory flag, dates, criteria and unknowns; extend persisted judgments without renumbering identities on revision |
| `ProposalStrategy`, `SlideContent` | Strategy and writing agents exchange bounded validated records with claim/evidence and requirement IDs; no generated prices, capabilities, or certifications without sources |
| `PresentationDesign` | Versioned tokens, layout family and branding rules, separate from content; implement Appendix A families in Phase 5 |
| `ComplianceResult` | Requirement-to-slide mapping and `Covered` / `Partially Covered` / `Missing` / `Requires User Input`; retain existing support statuses separately because evidence support is not response completeness |
| `GeneratedArtifact` | Extend bundle/artifact identity with proposal revision, template version, checksums, MIME, private path, preview/QA references and optional verified Canva design ID/URL |
| `WorkflowState` | Reuse durable job states `queued/running/completed/failed`; add persisted stages/checkpoints for future agents and exports. Missing stage output cannot be inferred from elapsed time |

Proposed application-facing service operations: create/list/read proposal, request a generation revision, poll job, retry allowed failed stages, and download an authorized artifact. Reuse `actions/generate`, `actions/retry` and artifact proxies where compatible, with additive versioned n8n endpoints. Domain mutations and authorization-dependent reads run through n8n and SQL; the dashboard validates transport and displays results. Introduce no runnable agent until its phase.

The renderer should eventually consume validated `SlideContent` plus `PresentationDesign` and return deterministic bytes/diagnostics; it must never choose bid strategy or silently rewrite facts. The optional Canva adapter should expose availability/authorization, import start/status and verified design access, with its state independent of successful PPTX delivery. Email remains draft-only; neither acceptance nor generation authorizes sending/submission.

## Phase 1 implementation decisions and handoff

1. Add versioned proposal contracts and runtime validation in n8n, with matching thin dashboard types only where needed. Reuse existing envelopes and SQL functions; do not assume npm imports work in Code nodes.
2. Add an additive migration after 007 for proposal requests, immutable input/revision snapshots and owner relationships to jobs/artifact bundles. Preserve existing lead/job UUIDs and legacy team data. Inspect deployed definitions and reconcile the recorded matching fixes before selecting exact DDL. A new explicit revision produces a new artifact bundle; retries reuse the same revision/job/path. Correct the current generation export's constant bundle version `1` when revision support is implemented.
3. The shared team password cannot satisfy Phase 1's per-user unauthorized-access criterion. Preferred identity path is Supabase Auth, using the existing Supabase project, subject to confirming its configuration. Verify identity server-side, propagate a trusted subject over authenticated server-to-n8n transport, and check ownership on every proposal/job/artifact operation and Storage signing. Scope job keys by owner/workspace. Never accept an owner ID supplied by an untrusted browser as authority. Do not treat n8n's service credentials or database `scope='team'` as user authorization. Unowned legacy records remain team-only until explicitly mapped. No auth provider/session was installed here.
4. Continue private Supabase Storage. Reuse stable provider IDs and paths; add separate owner/proposal/revision namespaces for RFP originals and previews as needed, without relocating old knowledge files. Future RFP uploads must be distinct from CV/expertise/project ingestion. Preserve the effective 4 MB proxy limit until a supported transfer path is designed.
5. Reuse SQL atomic claims, leases, checkpoint completion and three-attempt recovery. Extend transactional stage guards for proposal ownership/revisions; persist before 202. Never advance `proposal_ready` until required artifacts pass the agreed checks. Treat structural verification and later visual QA as different evidence.
6. Phase 1 validation should cover create/read/list ownership, foreign proposal/job/download access denial, conflicting and concurrent idempotency, legal/illegal state transitions, lease fencing, migration upgrade and artifact revision uniqueness on a disposable database. Real AI, new rendering, Canva setup and proposal UI stay outside Phase 1.

## Risk and dependency register

| Risk / uncertainty | Impact and next evidence needed | Phase / owner |
| --- | --- | --- |
| Individual identity and ownership absent | Cannot pass private per-user access checks with shared password; confirm Auth config and test end-to-end ownership enforcement | 1 / Dhiya |
| Hosted schema differs from committed migration | Replay may omit recorded matching fixes; inspect definitions and add reproducible additive migration | 1 / Dhiya + Nour |
| Credential mismatch and live export evidence absent | Active workflow is insufficient; align renderer credential and record real authenticated generation/download checks when authorized | 6, 10 / Firas + Dhiya |
| PPTX visual renderer absent | Cannot claim Appendix A visual QA, overflow or font correctness; select supported rendering environment and secondary viewer | 6 / Firas |
| Current design hardcoded, small fonts, shrink behavior | Existing assessment deck does not meet Appendix A; implement token/layout contracts and bounded QA later | 5–6 / Firas |
| PDF composed separately from PPTX | PDF parsing gives no PPTX layout parity; inspect both artifacts independently | 6 / Firas |
| Provider availability/cost and grounding | Exported GLM/Gemini/Tavily config does not verify quota; bound calls and test unsupported/malicious evidence | 2–4 / Firas + Nour |
| RFP references and stable IDs incomplete | Existing manual requirements and knowledge extraction are not full cited RFP analysis; preserve page/section mapping and revision identity | 2 / Dhiya + Nour |
| Brand identity provisional | Ask in Phase 3 which OliveSoft is bidder; current SVG/palette is not official evidence | 3 / Firas |
| Canva runtime OAuth/entitlements absent | Developer read access does not authorize app imports; register client, obtain user OAuth, test import and layout | 8 / Dhiya + Firas |
| Private file import tool restrictions | Do not expose private content publicly; use supported binary REST import or manual upload | 8 / Firas |
| Stale docs / duplicate webhook owners | Read active revisions before deployment; preserve old routes and historical evidence | 1, 10 / Dhiya |
| Disposable SQL environment unavailable here | Docker socket denied and no psql; arrange disposable database for Phase 1 tests without shared-volume reset | 1 / Dhiya |

## Validation evidence and review boundary

Existing renderer `npm test` passed 2/2 tests: generated PPTX ZIP/CRC and expected OOXML files, PDF parse/page count and byte metadata; rejected unresolved tags and an unsupported claim. These tests do not render slides or prove PowerPoint opening/edit fidelity. `node n8n/tests/opportunity_scan.assertions.js` passed provider-failure, pagination/lot handling and rejection of invented requirement quotes. Dashboard `npm run typecheck` passed (exit 0). Production build result and final documentation checks are recorded in the Phase 0 working log.

No application code, migration, workflow, credentials, deployment, design, account configuration, or production data was changed. No Phase 1 work began. Review this report and the ownership/schema dependencies before authorizing Phase 1; release gates in Truth.md remain open.
