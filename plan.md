# AI RFP Proposal Generator — Codex Implementation Plan

## Operating rules for Codex

This is an **existing application**, not a greenfield project. Preserve current functionality and follow repository instructions (including `AGENTS.md`). The developer will authorize **one phase at a time**. **Never begin the next phase without an explicit instruction.** the main database is on supabase the local postgres one is for testing

For each phase:
1. Read this `plan.md`, applicable repository instructions, and relevant code.
2. Check git status; do not overwrite unrelated changes.
3. Execute only the phase named in the user's message.
4. Use existing framework, libraries, patterns, storage, auth, and job infrastructure where suitable.
5. Inspect actual available skills/MCP tools; do not invent capabilities or assume Canva is connected.
6. Run relevant tests and report evidence, not unverified claims.
7. Update the phase checklist, decisions, files changed, test results, blockers, and handoff notes in `plan.md`.
8. Stop and await approval for the next phase.

**Core architectural rules:** Keep AI reasoning/research/writing in specialized agents; keep PPTX rendering, validation, persistence, and state transitions deterministic wherever possible. Never invent RFP requirements, bid qualifications, prices, certifications, logos, or company facts. Treat uploads and external research as untrusted content. Email sending and tender submission require explicit user approval. **Canva MCP is not configured**; Canva must remain optional, and a working PPTX must be available without it. Separate Codex development-time MCP access from production application integration and authentication.

## Phases at a glance

| Phase | Goal | Prerequisite | Status |
|---|---|---|---|
| 0 | Repository, skills, MCP and Canva capability discovery | None | [ ] |
| 1 | Data contracts, persistence, artifact storage and workflow state | 0 | [ ] |
| 2 | RFP ingestion, extraction and compliance baseline | 1 | [ ] |
| 3 | Company intelligence, brand assets and verified sources | 1 | [ ] |
| 4 | Strategy, content generation and agent orchestrator | 2, 3 | [ ] |
| 5 | Reusable corporate design system and slide model | 4 | [ ] |
| 6 | PPTX generation, rendering, validation and repair | 5 | [ ] |
| 7 | Frontend creation, progress and artifact experience | 1, 6 | [ ] |
| 8 | Canva configuration and optional integration | 6, 7 | [ ] |
| 9 | Email drafts, comprehensive compliance review and revisions | 4, 7 | [ ] |
| 10 | End-to-end testing, security, docs and deployment readiness | 0–9 | [ ] |

Status key: `[ ]` not started; `[x]` accepted. For an in-progress phase, record its status in the phase log below. Phase 2 and 3 may be developed independently after Phase 1, but still require explicit authorization.

---

## Phase 0 — Discovery and architecture decisions

**Scope:** Inspect repository layout, README, `AGENTS.md`, dependency manifests, routes, services, AI integrations, authentication, persistence, storage, background jobs, frontend conventions, tests, and git status. Discover installed Codex skills and MCP tools, including PPTX capabilities. Research official Canva integration paths and determine whether Canva MCP can be configured for development and what is needed for **runtime** application access. **Do not make functional product changes.**

**Deliverables:** `docs/proposal-generator/architecture.md` (or closest existing docs convention), capability matrix, current-system map, proposed interfaces and integration points, high-level risk/dependency register, phase 1 implementation decisions. Record whether `https://mcp.canva.com/mcp` is usable **after verifying current official documentation**; do not assume support for PPTX import or editing.

**Acceptance criteria:** Documentation references actual files and tools; identifies reusable components; distinguishes development MCP from production integration; enumerates uncertainties; existing build/tests remain unaffected.

**Stop:** Present findings and wait for Phase 1 authorization.

## Phase 1 — Domain model and workflow foundation

**Scope:** Introduce minimally invasive typed schemas / interfaces for `ProposalRequest`, `CompanyProfile`, `RFPAnalysis`, `Requirement`, `ProposalStrategy`, `SlideContent`, `PresentationDesign`, `ComplianceResult`, `GeneratedArtifact`, and `WorkflowState`. Add proposal persistence, user ownership/access controls, artifact storage strategy, and task/job state transitions. Prefer existing database, migrations, and queue patterns. Avoid introducing real AI agents yet.

**Deliverables:** Models, validation, migrations if needed, repository/service layer, workflow state machine and focused tests.

**Acceptance criteria:** Can create/read/list a proposal and track authorized state changes; unauthorized access blocked; no fake progress; tests pass.

**Stop:** Document APIs/schema and wait for Phase 2.

## Phase 2 — RFP document ingestion and analysis

**Scope:** Secure upload/validation of supported RFP files, extract structured text with page/section references where feasible, and create an RFP analysis agent/service to extract objectives, mandatory/technical requirements, evaluation criteria, dates, deliverables, constraints and unknowns. Create initial requirement-to-response mapping schema. Documents must be treated as untrusted data.

**Deliverables:** Ingestion path, analysis module, extracted requirement records, source citations and fixtures/tests.

**Acceptance criteria:** A representative RFP can be uploaded and analyzed; requirements are traceable to their source; missing facts are flagged, never invented; malicious instructions inside documents cannot override agent instructions.

**Stop:** Show sample structured output and wait for Phase 3.

## Phase 3 — Company research and brand intelligence

**Scope:** Build target-client and bidder-company research modules with strict separation. Inspect existing web/research capabilities; use official sources when possible. Record URLs and access dates for factual claims; retrieve genuine logo assets and verified brand guidelines where available. Provide explicit manual/neutral fallback when unavailable, with safe handling of external content and asset rights.

**Deliverables:** `CompanyProfile` population, asset/source registry, verified brand metadata, tests using mocks/fixtures.

**Acceptance criteria:** Client and bidder identities cannot be mixed; unsupported facts/logos never presented as verified; unavailable data reported accurately.

**Stop:** Demonstrate separate profiles and wait for Phase 4.

## Phase 4 — Orchestration, proposal strategy and writing

**Scope:** Create central orchestrator and specialized strategy/writing agents using tools actually present. RFP and company research may run concurrently when independent. Build explicit dependencies, typed handoffs, idempotency, retries, error states, and persisted progression. Produce concise slide-ready content with evidence mapping. Implement bounded content checks, without pretending a complete slide-quality QA system exists yet.

**Deliverables:** Runnable content pipeline returning a structured proposal and slide outline; execution trace; unit/integration tests; actual workflow status.

**Acceptance criteria:** A valid request produces coherent, sourced, structured slide content; mandatory requirements are represented; unknown pricing/capabilities are not invented; agent errors are recoverable or clearly marked.

**Stop:** Provide a sample structured result and wait for Phase 5.

## Phase 5 — Corporate templates and visual specification

**Scope:** Build persistent, versioned corporate templates with colors, typography, logo rules, spacing, layouts, headers/footers, diagrams, tables and charts. Distinguish base template, bidder profile, client profile and proposal content. Create a presentation layout resolver that maps each slide to an approved layout. Keep design choices editable and reusable.

**Deliverables:** Template schema, seeded professional template, layout definitions, branding merge rules, slide specification contract, tests.

**Acceptance criteria:** Two proposals can use the same base template with separate content/brands; templates have explicit versions; layout rules are deterministic and inspectable. The OliveSoft visual-quality specification in Appendix A is implemented as configurable tokens and layout contracts, with a design-spec demonstration for all required layout families. Brand identity remains provisional until confirmed by the user.

**Stop:** Present generated slide specifications and wait for Phase 6.

## Phase 6 — Editable PPTX and visual QA

**Scope:** Inspect and use an available PPTX skill/library appropriate to the repo. Generate editable PowerPoint text, shapes and diagrams where possible. Implement structural validation (integrity, missing assets, bounds, empty slides, ordering), render slides if tooling exists, inspect visual issues, and perform a **bounded** repair loop. Keep PPTX working independently of Canva.

**Deliverables:** Real `.pptx` artifact, previews if supported, validator reports, repair workflow and realistic fixture presentations.

**Acceptance criteria:** Generated PPTX opens; approved template is reflected; no known broken images/overflows; failures reported; validation claims match checks actually run. The measurable visual QA gates and review protocol in Appendix A are enforced where tooling permits. If visual rendering is unavailable, explicitly identify that limitation rather than claiming perfection.

**Stop:** Report location of tested PPTX artifact and wait for Phase 7.

## Phase 7 — Application UI and user workflow

**Scope:** Using existing frontend conventions, add form for title, RFP upload, target client, bidder, language, desired size, template and instructions. Implement `Generate Proposal`, real backend progress/status display, proposal history, artifact access, previews if available, user warnings and safe regeneration controls. No hardcoded Canva link; show disabled/unconfigured state for Canva until integrated.

**Deliverables:** Connected UI routes/components, backend/API integration, ownership checks, tests.

**Acceptance criteria:** User can run end-to-end RFP-to-PPTX through the app, see genuine states and download/access results; another user's private files are inaccessible.

**Stop:** Provide local test steps and wait for Phase 8.

## Phase 8 — Canva MCP / production integration

**Scope:** Canva MCP is **not yet configured**. Recheck official Canva documentation and actual available tools. Determine whether development-time Codex MCP (potential endpoint `https://mcp.canva.com/mcp`, subject to verification) supports desired operations. Separately determine production OAuth/API or runtime MCP access. Configure only using supported methods; request user authorization for OAuth. Implement adapter for availability, authorization state, PPTX import/design creation, import-status verification, and real editable design URL if supported. Handle async import, retries, and partial failure. If programmatic import is not supported, provide an honest manual import flow instead.

**Deliverables:** Canva adapter/interface, config documentation, verified connection and import tests when credentials exist; disabled/unconfigured state otherwise.

**Acceptance criteria:** No fabricated URLs, no assumed MCP method names, no secrets in repo, and app still delivers PPTX if Canva fails. `Open in Canva` appears only for an actual verified editable design URL.

**Stop:** Clearly report integrated vs blocked capabilities; await Phase 9.

## Phase 9 — Email draft, detailed compliance and revision loop

**Scope:** Implement professional submission email **draft only**, with subject, text/HTML when needed. Produce a requirements compliance matrix (`Covered`, `Partially Covered`, `Missing`, `Requires User Input`) linked to proposal slides. Add content-level consistency checks and user-controlled revision/regeneration of affected steps. No automatic sending or tender submission.

**Deliverables:** Draft email, compliance report, gaps/warnings UI and selective regeneration tests.

**Acceptance criteria:** Every mandatory requirement is accounted for; content issues visible; email agrees with current proposal; sending requires separate explicit authorization.

**Stop:** Demonstrate outputs and wait for Phase 10.

## Phase 10 — Hardening, end-to-end tests and handoff

**Scope:** Full happy-path, incomplete-RFP, misleading-doc, Canva-unconfigured, Canva-failed, unauthorized-user, large-file, retry and duplicate-request cases. Security review (prompt injection, secrets, access control), performance checks, logging/observability, deployment variables and operational docs. Preserve existing functionality.

**Deliverables:** Automated tests and results, setup/runbook, sample data, documented caveats and release checklist.

**Acceptance criteria:** Verified end-to-end generation from request to PPTX; optional Canva path accurately represented; key failure modes tested; no unsupported production-ready claims.

**Stop:** Final evidence-based delivery report.

---

## Working log (Codex maintains after each authorized phase)

### Phase 0
- Status: Discovery and architecture deliverables prepared on 2026-10-15; awaiting user/peer review. Phase 0 acceptance remains `[ ]` in the phase table because `[x]` means accepted. Phase 1 has not started.
- Files changed: added `docs/proposal-generator/architecture.md`; updated this Phase 0 log and the discovery checklist/session log in `Truth.md`. Initial git status contained only this user-provided untracked `plan.md`; preserved all later phase definitions. No functional product changes. The build regenerated `dashboard/next-env.d.ts`; restored its original references afterward.
- Decisions: reuse n8n agents/orchestration, Supabase PostgreSQL/private Storage, durable SQL jobs, existing Next.js proxies and deterministic PptxGenJS/pdf-lib renderer. Document additive proposal/revision/ownership contracts; shared team-password access is insufficient for per-user ownership. Prefer a verified individual identity path using the existing Supabase project in Phase 1. Keep Canva optional and separate from development tooling; use supported authenticated binary REST import for private generated files in Phase 8.
- Capability evidence: current read-only Canva search succeeded with `items: []` for OliveSoft, establishing limited development connector access despite the original unconfigured assumption; import/edit/export and application OAuth remain unverified. Official Canva quickstart documents `https://mcp.canva.com/mcp` for waitlist/CIMD clients and `https://api.canva.com/connect/v1/mcp` for self-service Developer Portal clients. Neither endpoint was directly tested. Current n8n searches confirmed active proposal/runner/actions/read workflows; no execution or mutation occurred. See the architecture report for source links, actual tool names, current-system map and capability matrix.
- Tests: `dashboard/npm run typecheck` passed (exit 0); `dashboard/npm run build` passed (exit 0, includes typecheck and successful page generation); `renderer/npm test` passed 2/2; `node n8n/tests/opportunity_scan.assertions.js` passed. Final documentation whitespace/link/scope checks are recorded below. The first build's session was lost on server restart; reran it and captured a successful completion in `/tmp/olivesoft-phase0-build.log` (local temporary evidence). Renderer tests check archive/PDF structure and rejected inputs, not slide visual quality.
- Blockers/uncertainties: individual auth/ownership absent; hosted SQL matching fixes not fully represented by committed migrations; historical renderer-token mismatch and live proposal/download gate remain unverified; no LibreOffice/PowerPoint renderer for PPTX visual QA; bidder identity/official brand assets provisional; runtime Canva client, OAuth and permissions unconfigured. SQL tests not run: no `psql`, Docker socket access denied. These do not prevent delivery of Phase 0 documentation; they constrain later implementation/testing. No shared database or credentials changed.
- Review checklist (leave open until reviewed):
  - [ ] Accept file/tool-backed system map, reusable components and capability matrix in `docs/proposal-generator/architecture.md`.
  - [ ] Accept separation of development MCP access from runtime OAuth, verified official Canva paths, and documented import/visual-validation limitations.
  - [ ] Review proposed interfaces, Phase 1 ownership/revision/job/storage decisions and dependency register.
  - [ ] Accept baseline checks and documentation-only scope; authorize Phase 1 separately if desired.
- Handoff to next phase: after explicit authorization, inspect deployed schema and auth configuration, implement additive contracts/persistence and trusted ownership, reuse durable job transitions, and run disposable-database/access-control tests. Do not add AI agents, rendering changes, Canva setup or Phase 7 UI during Phase 1. Stop here awaiting Phase 0 review and Phase 1 authorization.
- Final documentation validation: `git diff --check` passed; explicit whitespace and relative-link checks passed for the untracked architecture report and plan; scope check confirmed no tracked dashboard/renderer/SQL/workflow changes, and Phase 1–10 logs all remain `Not started`.

### Phase 1
- Status: Authorized and implemented locally on 2026-10-15; review and hosted verification pending. The phase-table acceptance box remains open until review. Phase 2 has not started.
- Files changed: `n8n/contracts/proposals.ts` (all ten requested models and shared envelope), `n8n/contracts/proposal-validation.js`, `n8n/scripts/export_proposal_foundation.js`, credential-free inactive `n8n/workflows/16_proposal_foundation.json`, and `n8n/tests/proposal_foundation.test.js`; additive `db/migrations/008_proposal_foundation.sql`, `db/tests/008_auth_fixture.sql`, `008_assertions.sql`, `008_concurrency.py`, and `run_proposal_foundation.sh`; `dashboard/app/api/proposals/route.ts`, `dashboard/lib/proposal-proxy.ts`, `dashboard/tests/proposal-proxy.test.cjs`, and `dashboard/.env.example`; `docs/proposal-generator/foundation.md`, Phase 1 handoff note in `architecture.md`, workflow inventory in uppercase `Plan.md`, this working log, and `Truth.md` checklist/session log. Preserved existing Phase 0 work. Restored build-generated `dashboard/next-env.d.ts` references; no existing workflow or renderer changed.
- Decisions: production persistence remains Supabase PostgreSQL; local PostgreSQL is testing only, as reiterated by the user. Use individual server-verified Supabase user tokens, never the shared team password or a body owner ID, for private proposals. Reuse the existing durable queue patterns in isolated private tables because the legacy job list is team-wide and its runner starts generation. SQL owns create/read/list, scoped idempotency, queue/retry, transactional events, lease fencing and bounded worker transitions. No AI worker or schedule is introduced; `foundation_ready` means initialization only, never a generated deck. RFP attachment remains null, revision starts at 1, later-phase contracts are type-only, and private artifact metadata/path constraints are installed without generating or uploading files.
- Tests: dashboard `npm run typecheck` and `npm run build` passed (exit 0, new API route included). New direct Node tests passed 7/7 (proxy transport/auth/error/size checks and n8n validation/identity/export checks). Existing renderer tests passed 2/2 and opportunity assertions passed. Fresh disposable PostgreSQL 16.15 applied migrations 006–008; existing 006/007 assertions and new 008 service/RLS/ownership/invalid-input/replay/state/lease/artifact checks passed. Eight concurrent clients each tested create, queue and claim: one logical proposal/task/active claim; expired recovery and three-attempt exhaustion passed. Existing 006 assertion data is rolled back before 007 because its fixture requires empty leads; the initial combined run exposed that harness precondition and it was corrected. n8n validated all nine runtime node configurations and the SDK graph (valid, 9 nodes); one generic-credential creation warning is documented with manual existing-credential binding instructions. Logs: `/tmp/olivesoft-phase1-{typecheck,build,sql}.log` (local only). Final whitespace/link/export-drift/scope checks are recorded below.
- Blockers and limits: no migration was applied to hosted Supabase; workflow 16 is an inactive unbound export, not live execution evidence. Hosted Auth schema/settings, real two-account token checks, n8n credential binding/publication and the dashboard foundation flag/redeploy remain required before live use. The private artifact bucket is a documented strategy and is not provisioned; ingestion, signing/download and generation stay in their later phases. No UI or token-issuance flow was added. The initial test image download exhausted the nearly full workspace disk; removed only that task-downloaded image and reused the existing Alpine image. No shared volumes, hosted data or secrets were changed.
- Review checklist (leave open until reviewed):
  - [ ] Review all ten model contracts, strict initial-request validation and additive Supabase migration.
  - [ ] Review create/read/list ownership and RLS, private job/artifact boundaries and server-verified identity flow.
  - [ ] Review replay/concurrency, legal and illegal transitions, stale-worker fencing and foundation-only completion semantics.
  - [ ] Complete the documented hosted migration/credential/two-account checks before enabling the new API; accept Phase 1 separately from live release readiness.
- Handoff to next phase: read `docs/proposal-generator/foundation.md` for APIs, schemas, production deployment prerequisites and exact test commands. Phase 2 requires separate explicit authorization; only then add secure RFP upload/extraction and analysis on top of these owner-scoped records. Do not run the legacy generation pipeline for foundation tasks.
- Final validation: `git diff --check`, explicit documentation whitespace/local-link checks (including untracked files), byte-identical workflow regeneration, and scope checks passed. Existing n8n workflows, renderer and UI components remain unchanged; Phase 2–10 logs remain `Not started`. Task-owned disposable databases were removed. Final typecheck after restoring the generated Next.js reference file passed.

### Phase 2
- Status: Authorized and implemented locally on 2026-10-15; review and hosted verification pending. The phase-table acceptance box remains open because `[x]` means accepted. Phase 3 has not started.
- Files changed: added `n8n/contracts/rfp-analysis.js`, extended `n8n/contracts/proposals.ts`, added exporter `n8n/scripts/export_rfp_ingestion.js` and credential-free inactive workflow `n8n/workflows/17_rfp_ingestion.json`; additive `db/migrations/009_rfp_ingestion.sql`, `db/tests/009_storage_fixture.sql`, `009_assertions.sql`, `run_rfp_ingestion.sh`; thin `dashboard/app/api/proposals/rfp/route.ts`, `dashboard/lib/rfp-proxy.ts`, separate server-only ingestion flag in `.env.example`; unit/graph integration and proxy tests plus representative, incomplete French and malicious fixtures and full sample JSON; `docs/proposal-generator/rfp-ingestion.md`, uppercase `Plan.md` workflow inventory, this log and `Truth.md`. Preserved pre-existing uncommitted Phase 0/1 work and all existing workflow/renderer/UI behavior. Restored the build-generated Next.js reference file to its initial contents.
- Decisions: business logic stays in n8n. Supported upload is UTF-8 `.txt` / `text/plain`, measured at 1–262144 bytes, with conservative filename/encoding/signature checks; PDF/DOCX/OCR are unsupported. A deterministic, import-free analysis service recognizes English/French sections and copies exact wording; no model/tools execute document instructions. Sources retain section/line references and explicit form-feed pages; unknown pages remain null. Missing/ambiguous facts and unclassified text are flagged. Suspicious instruction lines are quarantined for review; the heuristic is not the security boundary. Unspecified obligation levels are null; budget stays null with an explicit confirmation request. Initial mappings remain `Requires User Input` with no response/slides/coverage claim.
- Persistence/security: Supabase remains production; Docker PostgreSQL is disposable testing only. Verified individual identity and owner-scoped SQL precede Storage writes. Migration 009 provisions a private TXT bucket if absent and rejects public configuration; no browser object policies are installed. Exact UTF-8 SHA-256, stable paths, one immutable source per revision, fenced five-minute leases, three-attempt retry budget and same-request replay are persisted. Storage acknowledgement and SQL quote/reference validation precede artifact registration. Safe `rfpIngestion` snapshots extend foundation reads; the initial request/hash and foundation task/status stay unchanged. No generation, research, email, Canva, UI flow or production writes were added.
- Tests: dashboard typecheck and production build passed; 16 Node tests passed (9 new Phase 2 tests plus 7 Phase 1 regression tests); existing renderer tests passed 2/2 and opportunity assertions passed. Disposable 008 regression and 009 SQL/role checks plus exported Code-node/graph integration cover representative/malicious upload, source quotes, actual hashes, owner/anonymous/invalid-identity denials, replay/conflicts, private-bucket checks, Storage failure/retry, stale/expired leases, retry exhaustion and rejected invented quotes. Concurrent reservation and replay/finalization checks are included. Auth and Storage are explicit local fakes; this is not a hosted n8n/Supabase run. Test-driven corrections fixed a PL/pgSQL source alias collision, aligned lock ordering and preserved whitespace in exact quotes. Final validation evidence is appended below.
- Blockers/limits: hosted 008/009 application, real Supabase Auth/accounts/Storage checksum readback, existing Storage policy review, n8n node-version/helper validation, credential rebinding/publication and dashboard deployment flag remain unverified. TXT-only, section-based analysis is conservative and requires human review; it does not claim exhaustive interpretation of arbitrary documents. Storage/SQL are separate transactions; failed finalization can leave a private unregistered object, with same-path recovery or documented administrator cleanup. Large analysis lists may require small limits due to the existing 2 MiB proxy cap. `verifiedAt` reflects ingestion/Storage acknowledgement, not independent file readback or malware scanning.
- Review checklist:
  - [ ] Review supported-format/analysis limits, sample structured output and cited requirements.
  - [ ] Review migration 009, owner/private-Storage boundaries, immutable attachment pointer and failure/retry semantics.
  - [ ] Complete the documented hosted two-account upload/readback/replay/failure checks before enabling the API.
- Handoff to next phase: see `docs/proposal-generator/rfp-ingestion.md` for APIs, fixture output, credentials, deployment steps and reproducible tests. Full sample: `n8n/tests/fixtures/rfp/representative.analysis.json` (synthetic artifact ID/timestamp); five requirements, three evaluation criteria, two deliverables, deadline `2026-12-01`, unknown budget and one retained unclassified line. Phase 3 requires separate explicit authorization; stop here without company research or brand intelligence.
- Final validation: the final clean disposable 008/009 run passed, including whitespace-preserving quotes, eight concurrent reservations (one claim/seven in-progress responses), replay/finalization racing, real PostgreSQL role denials and task-container cleanup. All 16 Node tests, final dashboard typecheck, production build, renderer 2/2 and opportunity assertions passed. Byte-identical workflow regeneration, exact structured-sample comparison, `git diff --check`, explicit whitespace/relative-link checks for untracked files and Phase 3 scope checks passed. No hosted execution, accepted gate or production-ready claim was recorded.

### Phase 3
- Status: Not started
- Files changed:
- Decisions:
- Tests:
- Blockers:
- Handoff to next phase:

### Phase 4
- Status: Not started
- Files changed:
- Decisions:
- Tests:
- Blockers:
- Handoff to next phase:

### Phase 5
- Status: Authorized and implemented locally on 2026-10-15; awaiting user/peer review. Phase-table and Appendix A acceptance boxes remain `[ ]` because local implementation does not establish acceptance. Phase 6 has not started.
- Scope/decisions: persistent Git-backed template registry pins `olivesoft-corporate@1.0.0` by exact version and SHA-256; new versions are explicit reviewed files, with no `latest` alias or runtime template editor. Implemented Appendix A's provisional eight-color palette, light/dark contrast pairs, Arial with configurable fallback names, 16:9 grid, title/body/table/caption scales, margins, spacing, header/footer, restrained hero motif, native-editable element intent, role-specific logo variants/clear space/contain-only sizing, and all 15 semantic layout families. Explicit provisional bidder overrides cannot use client identity or overwrite arbitrary tokens; client branding stays separate. The import-free n8n resolver binds existing content unchanged, preserves sources/requirements/evidence/notes, validates structured diagrams/timelines/tables/charts/references, rejects density/capacity failures instead of truncating/shrinking, and emits review warnings without fabricated QA scores. `design_spec_ready` is returned metadata only, not a persisted job/proposal state transition.
- Files changed: `n8n/templates/registry.json`, `n8n/templates/olivesoft/1.0.0.json`, `n8n/contracts/presentation-design.{js,ts}`, optional reviewed asset metadata in `n8n/contracts/proposals.ts`, `n8n/scripts/presentation-template-registry.js`, `n8n/scripts/export_presentation_design.js`, `n8n/scripts/generate_design_samples.js`, inactive credential-free `n8n/workflows/20_presentation_design.json`, `n8n/tests/presentation_design.test.js`, four `n8n/tests/fixtures/design/{all-families,separate-brand}.{input,spec}.json` samples, `docs/proposal-generator/design-system.md`, uppercase `Plan.md` inventory, this log and `Truth.md`. Earlier uncommitted Phase 0–4 work was preserved; dashboard, existing renderer, SQL and workflows 00–19 were not edited.
- Tests: nine new focused design tests and all 39 combined Phase 1–5/dashboard proxy tests passed using `node --test --test-isolation=none`. Tests cover all-family sample equality, version/hash resolution, separate proposal/profile/brand snapshots, contrast/type/geometry failures, synthetic light/dark logo approval/rights/role/checksum/aspect/minimum sizing, content/source/requirement preservation, structured-data rejection, sourced chart values, unchanged 11-slide Phase 4 fixture and execution of the actual exported Code node with the shared envelope. Export regeneration is byte-identical. Isolated TypeScript contract compilation and existing opportunity scan assertions passed; final JSON/whitespace/link/scope checks are recorded below. An initial footer geometry check caught an insufficient bottom margin and was corrected. The test runner denied child-process spawning (`EPERM`); export reproducibility now runs the development exporter directly. No dashboard edits, DB changes or production calls required builds/SQL tests. Renderer tests were not run because they generate PPTX/PDF.
- Demonstration: `all-families.spec.json` contains 15 inspectable specifications, including cover, executive, architecture with visible conceptual label, estimated/undated timeline, deliverables table, risk and closing. OliveSoft bidder identity is confirmed, but all tender/client/reference content is explicitly synthetic and no logo is activated. `separate-brand.spec.json` uses the same template version with distinct synthetic bidder/client IDs, content, provisional palette/font overrides and French table headers. Charts are contract-tested with synthetic numbers; the sample benefits slide uses qualitative cards with no fictional business metrics.
- Blockers/limits: official palette/fonts/logo rules and genuine asset reuse remain unapproved. Templates and resolved tokens are persistent repository configuration; runtime template CRUD/spec persistence is not introduced. Workflow 20 is an internal inactive sub-workflow with no webhook/auth boundary, networking, rendering or deployment; its real Code body was exercised locally, but hosted import/execution remains unverified. Existing Phase 1–4 hosted/provider gaps remain. Font availability/fallback, wrapping/overflow, rendered logo placement, diagram/chart appearance and human visual review are deliberately unverified; specification bounds/contrast checks do not prove slide visual quality. Caller approval metadata and supplied content/data remain subject to trusted upstream ownership/evidence review. Format support is explicitly 16:9 only in this version.
- Review/handoff checklist (leave open until reviewed):
  - [ ] Accept the seeded provisional template, token/typography/grid choices and all 15 layout contracts in `docs/proposal-generator/design-system.md`.
  - [ ] Review separate bidder/client branding, approved variant/sizing rules and explicit omission of the genuine unapproved logo.
  - [ ] Review both sample specification sets, content/evidence preservation and the nine focused / 39 combined passing tests.
  - [ ] Confirm official brand assets/rules or explicitly retain the provisional palette and omitted-logo fallback; authorize Phase 6 separately when ready.
- Final verification: all 39 combined tests, TypeScript contract compilation, opportunity scan assertions and `git diff --check` passed. Explicit JSON/whitespace/newline checks passed for 16 contract/config/sample/documentation files; all new design-system and plan relative links resolve. Existing uppercase `Plan.md` end-of-file formatting was preserved. Phase 6 log remains `Not started`; git status confirms no renderer or existing workflow edits.
- Stop: Phase 5 only. No PPTX/PDF generation, render/preview/visual QA implementation, renderer edits, uploads, Canva, UI work or Phase 6 work was started. Await Phase 5 approval.

### Phase 6
- Status: Authorized Phase 6 implemented locally on 2026-10-15, with visual acceptance blocked by unavailable PPTX rendering. Phase-table and Appendix A acceptance boxes remain `[ ]`; local checks are not acceptance. Phase 7 has not started.
- Files changed: additive `renderer/design.js`, generated `renderer/design-runtime.cjs`, `renderer/design.test.js`, fixture generator and independent ZIP/XML validator under `renderer/scripts/`; `renderer/service.js` dispatch and README; `n8n/scripts/export_presentation_renderer.js`, inactive credential-free `n8n/workflows/21_presentation_render.json`; `docs/proposal-generator/pptx-qa.md` and six artifact/spec/report files in `docs/proposal-generator/phase6/`; uppercase `Plan.md` inventory, this log and `Truth.md`. No dashboard, database, prior workflow or template changes.
- Decisions: reuse installed PptxGenJS 4.0.1 and existing fontkit/font files; no applicable local PPTX skill, new library, Canva calls or runtime connector dependency. Resolve canonical design input with the Phase 5 n8n contract and hash-pinned provisional template 1.0.0; export that exact contract into the independently deployed renderer. Generate native editable text/shapes/connectors/tables/charts, preserve sources/requirement IDs in notes and sidecars. Keep legacy PPTX/PDF behavior. New path returns PPTX plus explicit QA metadata; it does not claim the legacy PDF is a slide preview.
- Repair and gates: two bounded preflight passes per element select configured DejaVu Sans fallback, insert measured word wraps and expand text frames into free vertical space without lowering font sizes or altering content. Unresolved overflow, missing glyphs or selected logos without asset bytes produce failure diagnostics and no file. Contrast, template/version, geometry and source bindings are checked. ZIP CRC, internal relationships/assets, slide count/order, native shape bounds and required content (including linked chart labels) are checked. Reports distinguish structural-only success from visual approval and leave rubric scores null.
- Artifacts: `docs/proposal-generator/phase6/representative-rfp.pptx` contains 11 slides from the unchanged Phase 4 sourced synthetic RFP fixture with its separate company profiles; `all-families.pptx` demonstrates all 15 semantic layout families. Their `.qa.json` and `.spec.json` sidecars save matching hashes/sizes, template version, source references, actual fonts, repair history and per-slide diagnostics. No preview/contact sheet exists.
- Tests: 38 combined Phase 1–5/renderer checks passed before the final two Phase 6 cases were added; renderer suite then passed 8/8 (six Phase 6 plus two legacy checks). Independent Python ZIP/XML validation passed for both decks: all XML parsed, internal targets resolved, all source title/body text preserved, native shape transforms in bounds. Final verification is appended below. An initial chart test exposed the validator reading only slide XML; fixed it to follow both absolute and relative chart relationships and inspect cached labels. Synthetic approved-logo missing-byte and exported Code-node envelope/failure cases pass. No dashboard edits, so dashboard typecheck/build were not required; no database behavior changed.
- Blockers/limits: no PowerPoint/LibreOffice/soffice or other PPTX renderer; PDF utilities cannot render PPTX and Docker access is denied. Opening in a presentation application, full-resolution preview/contact-sheet inspection, rendered clipping/text comparison, recipient font fallback, secondary-renderer parity and visual scoring remain unverified. Fonts are selected/measured but not embedded. Brand tokens remain provisional; no approved logo is used and actual logo-byte rendering is unsupported/fails explicitly. Workflow 21 is inactive/unbound; deploy/rebind/import/live execution and private Storage registration of these new artifacts/QA sidecars remain unverified. No shared resources changed and no submission-ready claim.
- Review/handoff checklist:
  - [ ] Review renderer, workflow adapter, real decks, QA/source sidecars and bounded preflight limitations.
  - [ ] Approve template/brand assets or retain the provisional fallback; provide an approved asset-byte path before selecting logos.
  - [ ] Open/render both decks with a real PPTX renderer; save every preview/contact sheet, inspect all full-size slides, compare rendered text and record diagnostics/rubric scores. Cap further render/regeneration repair attempts at two and surface unresolved issues.
  - [ ] Verify recipient font substitution and secondary-renderer parity when available; deploy/bind workflow 21 and record hosted evidence before treating it as live.
- Final verification: all 40 combined Phase 1–5/renderer tests passed, including the six Phase 6 cases and two legacy renderer cases; final standalone renderer run passed 8/8. Both final PPTX artifacts passed independent ZIP/XML/relationship/content/bounds checks. Generated runtime/workflow reproducibility, matching artifact/report hashes, zero failure diagnostics in both reports, relative documentation links and `git diff --check` passed. No rendered or hosted evidence was inferred.
- Stop: Phase 6 only. Phase 7 UI, triggers, frontend progress/history/download work and Canva integration have not begun.

### Phase 7
- Status: Authorized application UI and user workflow implemented locally on 2026-10-15; acceptance remains pending. Hosted prerequisite migrations are now applied and workflows imported following the user's in-session feedback. Phase-table `[ ]` means awaiting acceptance, not an unreported completion claim. Phase 8 has not started.
- Files changed: `/proposals` route and `ProposalWorkspace`/scoped CSS, existing dashboard navigation link, thin workflow/download proxies and routes, server-only delivery flag example, meaningful proxy/browser tests; migration 012, disposable integration runner and actual exported-graph/PPTX test; delivery exporter/workflow 22 and reproducible canvas grouping metadata for workflow exports 16–22; three equivalent SHA-256 calls in migrations 008–010 for hosted compatibility; `docs/proposal-generator/application-ui.md`, Phase 7 local/cloud/schema evidence and synthetic artifact/QA/design files, uppercase `Plan.md` workflow inventory, this working log and `Truth.md`. Preserved all pre-existing Phase 6 work and did not change renderer behavior or start Canva integration.
- UI decisions: preserve the existing dashboard/demo experience; add a separate individual-account private workspace. Collect title, TXT RFP, target client, bidder, English/French, desired slide count, pinned provisional template and instructions. Reuse individual Supabase bearer tokens in memory only; no browser Storage persistence or team-password substitution. Show actual saved RFP/delivery states, timestamps, paginated history, source/content/QA warnings, structural-only download status and unavailable previews. Canva is disabled/unconfigured with no URL. Instructions are saved but not executed by the existing bounded agents; source quotations retain their original language and slide count is a preference. Interrupted creation reuses frozen input/key; retries are explicit and capped; a new version creates a separate proposal without overwriting existing files.
- Backend decisions: all orchestration, profile fallback, state transitions and artifact publication remain in n8n/SQL. Preserve reviewed role-specific profiles; populate only missing profiles with the existing neutral/unverified fallback. Workflow 22 reuses the existing content pipeline and deterministic renderer, persists `profiles → content → render → upload → ready` with ten-minute fenced leases, and registers the private PPTX only after successful upload. Replays do not regenerate. Each retry gets a distinct immutable object UUID, preventing stale workers from overwriting newer ready files. Persist QA/source-bearing design input; expose a new owner-authorized signer/download transport instead of the legacy shared-team artifact route. Proxy validates fixed private-bucket path, byte count, ZIP signature and SHA-256, bounds reads and rejects redirects.
- Hosted database: initial read-only check proved credentials in ignored `n8n/.env` worked as `postgres` and proposal schema/functions were absent. Preflight found pgcrypto in `extensions`; replaced the three `public.digest` assumptions with equivalent built-in SHA-256 calls and tested that layout locally. Applied migrations 008–012 in one transaction; readback confirms nine RLS tables, eleven invoker-rights backend functions inaccessible to `anon`/`authenticated`, a private bucket with TXT/PPTX MIME support and 2 MiB renderer limit, and unauthenticated 401 responses. No Auth users or proposal data were created. Exact migration hashes/readback: `docs/proposal-generator/phase7/hosted-migrations.json`.
- Cloud n8n: user explicitly requested adding the new workflows. All seven 16–22 imports are saved as inactive, credential-bound cloud drafts with readback of parameters/connections/credentials/settings and canvas groups. Reused existing API-key, Postgres, Storage, Tavily, renderer and GLM credentials. Created missing `OliveSoft Supabase Auth` via the verified admin API from the ignored anon key, limited to the fixed project hostname. Values never entered Git or tool output. Links/IDs and bindings are recorded in `phase7/cloud-workflows.json`. No cloud workflow was activated or executed. Remaining collapsed-canvas size recommendations are advisory; groups validated without removals/skips and runtime graphs match the exports.
- Tests: 44 combined contract/proxy tests passed, including five meaningful new delivery proxy cases; renderer 8/8 passed; opportunity scan assertions passed. Dashboard typecheck and production build passed. Disposable PostgreSQL 16 applied 008–012 with Supabase-like extension placement; executed actual exported 19/22 graphs with the real local PPTX renderer and mocked Auth/GLM/Storage, testing persisted stages, private artifact/QA/source registration, foreign reads/actions/signing, browser-role denial, idempotent replay, eight-way claim, storage/render/SQL failures, three-attempt limit, expired leases and stale fences. A real synthetic PPTX and matching QA/design evidence were saved. Playwright passed disabled/unconfigured state, real unauthenticated API denial, create/upload/generate, returned status/warnings, explicit retry without polling-triggered retries, actual fixture download bytes, safe new-version preparation, disconnect and mobile overflow checks; proposal API responses were explicit UI fixtures. Desktop screenshot inspected. All seven credential-bound import graphs passed SDK validation; workflow 22's 33 nodes passed native config validation after correcting two hidden empty header collections. Final export/diff/check results are appended below.
- Blockers/limits: hosted workflow publication, updated renderer deployment/token verification, dashboard deployment/flags and actual two-account Auth/Storage/GLM-to-PPTX executions remain unverified. Imported drafts and applied schema do not establish a working hosted endpoint. Sign-in/account provisioning and token refresh remain external. TXT-only ingestion and evidence-only authoring retain earlier-phase limits. No real PowerPoint/LibreOffice rendering, preview/contact sheet, actual approved logos or visual acceptance is available. Private orphan objects after interrupted uploads need later operator cleanup. No email, detailed compliance, selective revision engine or Canva work was added.
- Review/handoff checklist:
  - [ ] Review the Phase 7 UI, private delivery contract, migration evidence, cloud drafts, real synthetic deck and local/mock boundaries.
  - [ ] Deploy/verify the updated renderer; publish reviewed private workflows and record actual production webhook executions with real Auth/Storage/model boundaries.
  - [ ] Enable dashboard server flags, verify two individual accounts and owner-denied artifact access, and open/render the downloaded PPTX before marking the user journey accepted.
  - [ ] Confirm template/brand reuse and retain explicit warnings until visual acceptance; keep Canva unconfigured until separately authorized Phase 8.
- Final verification: corrected a canvas-metadata reproducibility regression in exporters 16–21; final combined contract/proxy rerun passed 44/44 and dashboard typecheck passed; prior final application build, browser flow and 8/8 renderer checks passed. Hosted migration hashes still match the applied files. All seven final cloud runtime graphs, credential bindings, execution-data settings and canvas groups match their credential-free Git exports; cloud drafts remain inactive. Documentation links, delivery export/group regeneration and `git diff --check` passed. Restored the build-generated `next-env.d.ts` references to their initial values.
- Hosted activation follow-up (2026-10-15, explicitly authorized): published all workflows 16–22 using their inspected draft version IDs. Readback confirmed seven active published graphs, bound credentials and disabled execution-data saving. Checked seventeen existing active workflows for webhook collisions (none); all five production proposal webhook URLs returned HTTP 403 without an API key. Evidence: `docs/proposal-generator/phase7/cloud-activation.json`; refreshed current cloud-state evidence and runbook. Credential-free exports remain inactive for safe import, with their runtime graph unchanged. No database, Vercel, generation or Phase 8 action occurred. Remaining blockers are renderer/dashboard deployment and actual two-account Auth/Storage/model/PPTX validation; workflow publication is no longer a blocker. Documentation/metadata-only local changes: `git diff --check` required; no application build needed.
- Stop: Phase 7 only. Local test/setup steps and exact remaining hosted gates are in `docs/proposal-generator/application-ui.md`. Phase 8 remains not started.

### Phase 8
- Update 2026-11-02 (user-requested full round-trip, one company Canva account): the user created the Canva integration and the n8n OAuth2 credential `canva`, which was checked with a read-only `users/me` call (HTTP 200). Implemented migration 030, workflow `27_canva` (generated by `n8n/scripts/export_canva.js`), the `/api/leads/[id]/canva` route and the Modifier/Synchroniser dans Canva controls. A sync stores the Canva PPTX/PDF as a new artifact revision and repoints the current files. Contract, SQL, exported-graph integration, proxy tests, typecheck and build pass locally. Not live: 030 unapplied, 27 unpublished, `OLIVESOFT_N8N_CANVA` unset; Scenarios D/E and visual parity are unverified. Details in `docs/proposal-generator/canva.md`. Acceptance remains `[ ]`.
- Status: Optional Canva adapter and manual fallback implemented locally on 2026-10-15; awaiting review. The user explicitly chose “Keep Canva unconfigured for this phase.” No live Canva authorization/import or acceptance is claimed; phase-table acceptance remains `[ ]`. Phase 9 has not begun.
- Files changed: added `n8n/contracts/canva.js`, `n8n/tests/canva.test.js` and `docs/proposal-generator/canva.md`; added ready-artifact manual upload/parity guidance to `dashboard/components/ProposalWorkspace.tsx`; updated this working log and the Phase 8 checklist/session log in `Truth.md`. Preserved all pre-existing uncommitted Phase 6–7 and other work. Restored build-generated `dashboard/next-env.d.ts` references to their initial values.
- Decisions: rechecked official Canva quickstart, REST authentication, binary import/status, Get design and MCP URL-import documentation. Actual available hosted Canva tools are listed in the runbook; tool visibility does not prove authorization. Development MCP access stays separate from production per-user OAuth. Keep app unconfigured with no fabricated URL or Open in Canva action. A dependency-free n8n adapter prepares fixed REST requests, distinguishes authorization/scopes, normalizes async/split import outputs, verifies matching authenticated design metadata/edit URLs and provides bounded GET retry decisions. Ambiguous POST outcomes never automatically retry. No network call, credentials, workflow deployment, migration or account changes occurred. Adapter remains unwired pending configured OAuth; n8n ownership/persistence/credential integration requirements are documented explicitly, not claimed implemented. PPTX delivery remains independent.
- Tests: six focused Canva contract tests passed, covering unavailable auth/scopes, binary metadata, async/split/failure results, job/design mismatch, unsafe edit URLs, bounded retries and ambiguous uploads; full combined contract/proxy regression results recorded below. Dashboard typecheck and production build passed; renderer 8/8 passed, preserving PPTX delivery. Adapter source executes in an isolated import-free Code-node-style context. Tests use synthetic provider responses and establish no real Canva import or visual fidelity. Documentation links and final whitespace checks recorded below.
- Blockers: user's Canva MCP connection intentionally left unconfigured; runtime registered OAuth client/redirect, user consent, per-user token lifecycle and credential binding absent. Durable owner/artifact-bound Canva runs and actual HTTP-node wiring remain deferred until that configuration is available. Real import/status/design readback, browser editing and representative-page/font/layout parity are unverified; prior PPTX visual-renderer limitations remain. Manual upload guidance is available, but this workspace cannot verify a manual import.
- Review/handoff checklist:
  - [ ] Review adapter, focused tests, manual fallback and configuration runbook in `docs/proposal-generator/canva.md`.
  - [ ] When the user chooses to configure Canva, complete client OAuth and a read-only connection check; separately configure production OAuth, owner-bound n8n persistence/HTTP wiring and credential refresh serialization.
  - [ ] Record actual private synthetic PPTX import/job/design results, recovery/two-owner tests and representative visual/editability comparison before enabling Open in Canva or accepting Phase 8.
- Final verification: 50/50 combined contract/proxy tests and renderer 8/8 passed; dashboard typecheck/build passed. `node --check n8n/contracts/canva.js`, documentation-link checks and `git diff --check` passed. Phase 9/10 working logs remain unchanged and the workspace contains no Open in Canva link. No browser or actual Canva import/visual test was run.
- Handoff: Phase 8 only; no Phase 9 email, detailed compliance or revision-loop implementation. Await explicit authorization for any later phase.

### Phase 9
- Status: Email drafts, conservative detailed compliance and selective slide revision implemented locally on 2026-10-15; awaiting review. Acceptance remains `[ ]`; no hosted execution, sending or tender submission is claimed. Phase 10 has not begun.
- Files changed: added import-free `n8n/contracts/proposal-review.js`, exporter/inactive credential-free workflow `23_proposal_review.json`, backend-only migration `013_proposal_review.sql`, unit/export/SQL/actual-graph tests, review proxy route and `ProposalReviewPanel.tsx`; extended the existing workflow transport, private workspace and integration harness; added server-only review flag, `docs/proposal-generator/email-compliance-revisions.md` and synthetic `phase9` outputs. Updated uppercase `Plan.md` workflow inventory and `Truth.md` checklist/session log. Preserved pre-existing uncommitted work and Phase 7 artifacts; restored build-generated `dashboard/next-env.d.ts` references.
- Decisions: n8n owns all review/draft/revision logic. Plain-text English/French drafts use current frozen request identity and current content/artifact references; no recipient, attachment, send action or submission endpoint. Every extracted requirement has a matrix row with mandatory state, sources/line excerpts and linked slides; quoted RFPs/manual prose cannot prove compliance. Status contract retains Covered/Partially Covered/Missing/Requires User Input; automatic Covered is deliberately unavailable without a verified fulfillment assessment. Bounded consistency checks expose missing/broken evidence, density, unresolved source facts and unverified edits; semantic completeness requires human review.
- Revision behavior: optimistic content token, proposal-first locks, immutable previous-content/delivery history and idempotent command replay; reject stale edits, changed-key replays and running deliveries. Edit only one unstructured slide title/body (up to five items/65 words), preserve other slides/strategy/profiles/extraction, remove false source attribution and mark manual content unverified. Saving atomically invalidates current delivery/review. User explicitly regenerates design/render/upload from saved content_ready; writing agents are not rerun. Prior private objects remain historical; UI shows current artifact with migration 013 snapshot metadata. Compliance/email refresh invokes no agents or renderer.
- Tests: 57/57 combined contract/proxy tests and renderer 8/8 passed; dashboard typecheck and production build passed, with final component race-guard changes typechecked. Disposable PostgreSQL 16 migrations 008–013 and actual exported 19/22/23 graph tests passed with real PPTX rendering and mocked Auth/GLM/Storage. Checked owner/role denial, complete extracted-requirement matrix, draft/current-artifact agreement, selected-slide preservation, history, replay/conflict, stale edits/reports, running-generation fencing and new-PPTX regeneration with zero additional model calls. Existing delivery retry/eight-way-claim/fence regressions passed. Final evidence rerun, syntax/export/documentation/diff checks are recorded below. No browser interaction or presentation-application visual test was performed.
- Demonstration: `docs/proposal-generator/phase9/review.sample.json` contains the current synthetic submission draft and five extracted requirement rows, conservatively requiring user input. The matching revised PPTX and revision evidence are saved by the focused integration runner; `delivered.pptx`/design/QA/local-evidence sidecars demonstrate its delivery regression fixture. These are local synthetic artifacts, not proof of real bidder qualifications or hosted execution.
- Blockers: migration 013 is not applied to Supabase; workflow 23 is not credential-bound/published; review flag/dashboard deployment and real two-account/Auth/Storage/provider checks remain unverified. Existing hosted renderer/dashboard and visual/font/brand review gates remain open. No browser tooling was available in the inspected local paths; browser verification is not claimed. Source extraction can omit actual requirements, and no exhaustive semantic compliance or automatic qualification approval is claimed. Canva remains unconfigured.
- Review checklist:
  - [ ] Review draft/email, matrix/gap semantics, manual revision provenance and the synthetic regenerated PPTX/evidence.
  - [ ] Deploy migration 013/workflow 23/server-only flag and verify real owner isolation, persistence and current artifact/draft behavior before accepting Phase 9.
- Final verification: final focused SQL/actual-graph evidence rerun passed; `phase9/revised.pptx` is an intact archive containing the edited title, and its report artifact/version matches `revision-evidence.json` (12 model calls before and after; one additional render/upload). Final typecheck, 57/57 combined tests, deterministic credential-free export regeneration, JavaScript syntax, opportunity regression, Phase 10 untouched check and `git diff --check` passed. React review addressed stale asynchronous report loads, effect cleanup, typed props and labelled controls.
- Authorized deployment follow-up (2026-10-15): applied additive migration 013 to the existing Supabase database and read back both RLS-enabled/backend-only tables, invoker-rights functions with browser execution revoked, and current-artifact snapshot field. Compared local 16–22 runtime graphs/settings/credentials with n8n: all already matched, so no existing workflow was overwritten. Created and published `23_proposal_review` (`Z9o3eoHvDVpvFq1t`) with the existing Webhook Header Auth, Supabase Auth and PostgreSQL credentials; readback confirmed active published version `d569f9d0-d85f-4b4d-99fe-ba8603f899df` and disabled execution-data saving. Evidence: `phase9/hosted-migration.json`, `phase9/cloud-workflows.json`, and production access-denial check in `phase9/cloud-smoke.json`. No Auth/proposal rows, model calls, emails or tender submissions were created. The disposable client container/volume was removed. Vercel project/environment requests returned team-scope HTTP 403; no CLI credentials were available and the alternate Composio Vercel connection needs user authorization. Dashboard/renderer deployment, local secret configuration and authenticated hosted owner/artifact/revision checks remain pending; no acceptance gate checked and Phase 10 did not begin.
- Vercel/Git follow-up (2026-10-15): user authorized the Vercel connection, confirmed hosted testing instead of local testing, and explicitly requested pushing to `main`. Verified both Vercel projects link to `Firas-eng-hub/Olivesoft` with production branch `main`; dashboard root is `dashboard`, renderer root is `renderer`. Added the four missing production proposal flags with value 1; existing production secrets were preserved. Vercel sensitive variables are non-readable even after explicit retrieval authorization, so no secret was copied locally. Automatic review rejected staging source in Composio's workbench; no source transfer succeeded. A direct renderer deployment call was cancelled and project readback showed no new deployment. Switching to the requested Git deployment avoids remote source staging and deployment-only asset helpers; no helper files or environment values are committed. Current-source production build verification is pending this push; Phase 10 remains untouched.
- Frontend sign-in correction (2026-10-15, explicitly requested): commit `4872f48` was pushed to main and both Git-triggered Vercel production projects reached READY on that SHA. HTTP checks confirmed `/` and `/proposals` returned 200, and private proposal routes returned 401 without identity. The user then requested removing the raw Supabase-token frontend and using existing environment configuration. Replaced it with account email/password sign-in, a bounded server-only Auth exchange/session-status/sign-out route, and HttpOnly/Secure/SameSite=Strict host-only cookies. All five proposal proxy routes translate cookies to server-side user bearers; n8n identity/owner checks and bearer API compatibility remain intact. Configured Vercel's two server-only Supabase project variables from existing n8n/.env, with no values committed/printed. Verified provider settings HTTP 200/email enabled/confirmation required. Seven new session tests and 64 combined contract/proxy tests, typecheck and production build passed; updated browser fixture/runbooks. No account creation, real user credential login, ownership bypass, workflow mutation or Phase 10 work. Pending this push: verify the corrected production frontend/session route. Existing confirmed accounts remain required; project anon keys are not user tokens and no refresh token is stored.
- Explicit proposal correction follow-up (2026-10-15): user requested fixing overflowing proposal text, usable editing/downloads and generation only after opportunity acceptance; then deferred DeepSeek configuration. Current GLM credential/provider remains unchanged. Fixed both proposal layouts, made selective slide editing visible, separated save/analyze from explicit accept/generate, and connected legacy acceptance to the existing proposal queue with a stable idempotency key. Added backend acceptance enforcement (migration 015), dual private PPTX/PDF registration/current-ID download (migration 014/workflow 22), signature/digest checks and deterministic PDF rendering from the same prepared slide specification. Both uploads must succeed before either artifact is published; revision regeneration reuses persisted content and refreshes both exports. Old PPTX-only runs need a new generation after a saved revision to acquire a PDF; they are not silently rerendered.
- Follow-up verification: 65 contract/proxy tests, renderer 9/9, dashboard typecheck/build, disposable acceptance/replay SQL and actual 19/22/23 graph tests passed, including PDF upload failure after successful PPTX upload, owner denials and selective revision. Browser fixtures passed sign-in, save/analyze without generation, explicit acceptance, visible slide editing, both downloads, retry and mobile overflow checks. Original proposal studio passed long-title bounds at 1360/820/390px; screenshots inspected. UI APIs/Auth/GLM/Storage were mocked for local checks. Actual generated PDF opened with Poppler/text extraction; this is not PowerPoint-rendered parity or visual acceptance.
- Follow-up live configuration: applied additive migrations 014/015 and read back PDF metadata/MIME support, acceptance enforcement and browser-role denial (`phase9/export-followup-migration.json`). Enabled the existing production queue flag `OLIVESOFT_N8N_PROPOSALS=1`. Hosted job runner had drifted to every three days; changed only its schedule to every minute, preserving branches/subworkflow IDs/credentials and verifying active-version readback (`phase9/job-runner-followup.json`). Commit `8822a67` pushed to main; both Git-triggered Vercel projects reached READY on that code SHA. Published workflow 22 with its existing renderer/Storage credentials and verified the active version. Real user account generation/edit/download remains unverified; no sending/submission, accepted gates or Phase 10 work.
- Deployed verification follow-up: both Vercel builds READY (`phase9/git-deployments-followup.json`); production pages/session endpoint 200 and private routes 401 without identity (`phase9/production-followup-check.json`). A temporary unpublished/manual n8n workflow using the existing live renderer credential called the deployed Vercel renderer with the synthetic 15-family fixture: HTTP 200, 15 PPTX slides and 15 PDF pages, both signatures/sizes/SHA-256 checked (`phase9/deployed-renderer-followup.json`). The ignored local renderer token returned 401; live n8n credential works, so no credential was decrypted/rotated. Temporary test workflow/execution removed. Real deployed browser showed normal sign-in, no raw-token field and no mobile overflow (`phase9/deployed-browser-followup.json`). Full authenticated real-account/model/Storage generation/revision/download and PowerPoint visual acceptance remain unverified. No Phase 10 work.
- Handoff: Phase 9 only. Setup, commands, draft-only boundary and exact limitations are in `docs/proposal-generator/email-compliance-revisions.md`. Await explicit Phase 10 authorization.

### Phase 10
- Status: Not started
- Files changed:
- Decisions:
- Tests:
- Blockers:
- Handoff to next phase:

---

### Phase 3
- Status: Company research and brand intelligence implemented and locally verified on 2026-10-15; awaiting review and hosted verification. Phase-table acceptance remains `[ ]` because acceptance is not inferred from local tests. Phase 4 has not begun.
- Scope/decisions: added one explicit owner-authenticated research endpoint, separate client/bidder CompanyProfile namespaces and private registries, reviewed official excerpts with URLs/access timestamps, source-backed color/font/guideline metadata, unverified image candidates and a bounded private PNG manual fallback. Reused n8n Auth/Postgres/Tavily HTTP patterns; production calls only the fixed Tavily Extract endpoint and never directly fetches arbitrary asset URLs. Sources are untrusted data, no external content executes or controls tools. Unknown identity, missing source, provider failure, unsupported claims, absent guidelines and unclear asset rights remain visible; no inferred logo, qualifications or palette is approved. Explicit research replaces only the requested role's current snapshot. No dashboard product changes, model/writing agents, orchestration, design resolver, job transitions or generation.
- Identity/real asset evidence: user explicitly confirmed `https://www.olivesoft.fr/en` as the intended company and OliveSoft as bidder. Public HTML on 2026-10-15 referenced `https://www.olivesoft.fr/sites/default/files/olivesoft-logo_0.svg`; direct HTTPS retrieval measured 17,940 bytes, SHA-256 `fa87557e048187c4544b6785506bedf5b60cac26b43ea3416cc3d6a1c62a27cf`, SVG viewBox `0 0 490 118`. Recorded provenance and temporary inspection-file location, without committing/activating the logo or claiming visual/legal approval. Website font links are observations only; no authoritative brand manual, approved colors/fonts, logo usage rules or reuse permission was established. Appendix A's proposed palette stays provisional.
- Files changed: `n8n/contracts/company-research.js`, additive CompanyProfile/CompanyResearchRequest types in `n8n/contracts/proposals.ts`, `n8n/scripts/export_company_research.js`, `n8n/workflows/18_company_research.json`, migration `db/migrations/010_company_research.sql`, `db/tests/run_company_research.sh`, unit/graph integration tests `n8n/tests/company_research.test.js` and `n8n/tests/company_research.integration.js`, `n8n/tests/fixtures/company/{official,separate-profiles}.json`, `docs/proposal-generator/company-research.md`, `docs/proposal-generator/olivesoft-source-registry.json`, uppercase `Plan.md` workflow inventory, this working log and `Truth.md`. Preserved pre-existing Phase 0–2 uncommitted changes.
- Tests: seven Phase 3 unit tests and all 23 combined Phase 1–3/proxy regression tests passed (`node --test --test-isolation=none …`); `bash db/tests/run_company_research.sh` passed on its task-owned disposable PostgreSQL 16 container, including 008 regression assertions, migration 010, exported Code/branch/SQL graph execution, owner/RLS denials, separate identities/sources/assets, role/name/domain conflicts, no premature provider calls, unsupported quote/verified-logo rejection, partial/provider-failure handling, private manual PNG checksum and unchanged draft status/jobs/artifacts. Auth/Tavily were mocks. Dashboard `npm run typecheck` and isolated TypeScript contract compilation passed. Export reproducibility, registry JSON/real-logo checksum, graph parsing, documentation links and `git diff --check` passed. An initial graph run exposed duplicate validation of a derived domain field; fixed normalization and reran successfully. Workspace disk exhaustion required removing regenerable `.next/cache`, `.next/dev/cache` and compiled `.next/server`/`.next/static` output; no shared database/volumes or authored work were removed. Two follow-up database starts lost their task containers while disk space was insufficient; the final retry after freeing the remaining development cache passed, including reviewed color/font persistence through the graph and SQL.
- Demonstration: `n8n/tests/fixtures/company/separate-profiles.json` contains synthetic client `Synthetic Buyer` and bidder `Synthetic Bidder`, with distinct IDs/domains and separately source-cited exact facts. Every image candidate remains `verified:false`; missing approved assets/guidelines use explicit neutral fallback. `docs/proposal-generator/olivesoft-source-registry.json` is real development-time source retrieval evidence, not a hosted profile execution.
- Blockers/limits: hosted 008/010 migration, credential binding/publication, real Supabase Auth/two-account checks and Tavily runtime execution remain unverified. Manual logo bytes cannot prove the supplied URL served those bytes; they are never automatically verified or used. Runtime SVG/CDN asset downloading is deliberately unsupported without a reviewed safe retrieval boundary; the genuine SVG was retrieved only during development inspection. Approved brand rules/asset permissions require owner input. No full image decode or visual QA is claimed. Registry stores current snapshots rather than immutable history; later agents must preserve untrusted-source boundaries.
- Review/handoff checklist:
  - [ ] Review and accept separate company profiles, source/asset/brand registries, migration and Phase 3 test evidence.
  - [ ] Bind/publish workflow 18 and record real role-separated provider runs, owner denials and persistence readbacks after reviewed Supabase migration.
  - [ ] Obtain approved logo/usage rights and authoritative brand tokens, or explicitly accept neutral/manual fallback.
- Stop: Phase 3 only. No Phase 4 work was started; await explicit authorization.


### Phase 4
- Status: Orchestration, strategy and extractive writing implemented and locally verified on 2026-10-15; awaiting review and hosted verification. The phase-table checkbox remains `[ ]` because it means accepted. Phase 5 has not begun.
- Scope/decisions: added central owner-authenticated n8n content workflow 19 with specialized GLM strategy/writing steps and strict typed reference selections. Reused the existing Supabase Auth, Postgres and OpenAI-compatible model patterns. Requires persisted Phase 2 analysis and separate Phase 3 profiles; independent research inputs can be prepared in either order, with no automatic research rerun. Frozen evidence snapshots, owner-scoped idempotency, atomic claims, five-minute fencing leases, persisted checkpoints/stage trace, bounded provider attempts, three explicit job attempts and sanitized failure states make progression inspectable. Separate content jobs preserve the Phase 1 foundation job/status contract; `get` returns actual content state, lease expiry and retry eligibility. The dashboard, foundation APIs and legacy renderer are unchanged.
- Writing/check boundaries: agents organize exact evidence excerpts and approved proposed-action phrases rather than publish arbitrary model prose. All requirements, including mandatory ones, must appear with source mappings and a pending bidder response. Unsupported prices, capabilities, certifications, staff and promises cannot be authored through this closed handoff. Desired slide count is advisory. Body density, required evidence, source/role/reference validity, output/context/slide limits and strategy representation are bounded checks, not detailed compliance or visual QA. Source-language excerpts are preserved; English/French headings and response labels are localized. No template, design resolver, logo placement, PPTX/PDF generation, Canva, email or submission work.
- Files changed: added `n8n/contracts/proposal-content.js`, `n8n/scripts/export_proposal_content.js`, `n8n/workflows/19_proposal_content.json`, `db/migrations/011_proposal_content.sql`, `db/tests/run_proposal_content.sh`, `n8n/tests/proposal_content.test.js`, `n8n/tests/proposal_content.integration.js`, `n8n/tests/fixtures/content/representative.proposal.json`, `docs/proposal-generator/content-pipeline.md` and local execution evidence `docs/proposal-generator/content-local-evidence.json`; extended `n8n/contracts/proposals.ts`; updated uppercase `Plan.md` inventory, this working log and `Truth.md`. Preserved pre-existing Phase 0–3 uncommitted changes; no hosted writes or commits.
- Capability evidence: current n8n read-only search confirmed the active legacy `06_proposal_generation` and an inactive older proposal workflow. Actual node discovery/type definitions confirmed Agent 3.1, OpenAI-compatible model 1.3, Postgres 2.7, HTTP Request 4.5 and existing webhook/code/branch nodes. Read SDK patterns and content-generation/persistence guidance. Node and full SDK graph validation passed for 31 executable/model nodes; one generic-auth binding warning remains because exports are credential-free and must reuse the existing Header Auth credential. No development connector is used as a production provider credential.
- Tests: all 30 combined Phase 1–4 and dashboard proxy regression tests passed using `node --test --test-isolation=none …`; seven are new Phase 4 tests and the structured sample is compared exactly to generated fixture output. `bash db/tests/run_proposal_content.sh` passed against task-owned disposable PostgreSQL 16: migrations 008–011, 008/009 regression assertions, real exported Code/If/Postgres graph with mocked Auth/LLM, 11-slide sourced result and timestamped trace, missing-dependency denial, owner/role denials, replay without model calls, eight-way concurrent claim, invalid-stage/stale-token rejection, explicit retry/checkpoint reuse, three-attempt cap, expired-lease reclaim and SQL-outage recovery. Isolated TypeScript contract compilation, export reproducibility, documentation links and `git diff --check` passed. No dashboard edits required a new application build. Initial integration fixtures reused an owner-wide idempotency key across proposals; corrected the fixtures and reran successfully. A container startup then failed under disk pressure; removed only regenerable Next.js development output, Node compile cache and npm download cache, and updated task cleanup to remove its own anonymous Docker volume. No shared volume was reset.
- Demonstration: `n8n/tests/fixtures/content/representative.proposal.json` contains a synthetic 11-slide bilingual-portal proposal outline: source-backed objective, five requirement slides, three explicitly proposed approach steps, separate client and bidder facts, full evidence records, source citations and visible unknowns. Requirement slides say the bidder response/feasibility require confirmation; none claims compliance. `docs/proposal-generator/content-local-evidence.json` records a real local persisted `dependencies_ready → strategy → writing → checking → content_ready` trace with mocked model/Auth boundaries explicitly stated.
- Blockers/limits: reviewed hosted migrations 008–011, credential rebinding/publication, real Supabase Auth/two-account and GLM runtime tests/readbacks remain unverified. Workflow 19 remains inactive and credential-free; no real generation endpoint is claimed. Model availability/quota and semantic quality are not established by mocked selections or SDK validation. Extractive writing is intentionally conservative; evidence translation, unrestricted prose, qualification assessment and detailed compliance are unsupported. An interrupted SQL/process failure stays visible as running until lease expiry, then requires explicit retry. Inputs are immutable per content run; selective revision/regeneration remains later work. Brand approval and visual-quality tooling remain Phase 5/6 concerns.
- Review/handoff checklist:
  - [ ] Review and accept Phase 4 contracts, migration, bounded writing semantics, sample output and local evidence.
  - [ ] Apply reviewed prerequisites/migration 011 to Supabase, bind/publish workflow 19 and record real provider, two-account, replay/retry and status readback evidence.
  - [ ] Review source-language excerpts and resolve bidder pricing/capability/qualification unknowns before treating this outline as a submission-ready proposal.
- Stop: Phase 4 only. Phase 5 design/template/layout work has not started and requires separate explicit authorization.

---

## Reusable phase command

Use this exact structure in Codex, changing only the phase number:

> Read `plan.md` and relevant `AGENTS.md` instructions. Execute **Phase N only**. Inspect the real repository and currently available tools before changing code. Implement only this phase's scope and acceptance criteria. Run relevant tests, update the Phase N checklist and working log in `plan.md`, report files changed, decisions, test results, blockers and handoff. **Do not start Phase N+1.**

## First command to send to Codex

> Read `plan.md` and applicable `AGENTS.md` files. Execute **Phase 0 only**: inspect the existing repository, skills, MCP configuration, PPTX capabilities, and current official Canva integration possibilities. Produce the architecture and capability report specified in Phase 0. Do not implement later phases or make functional application changes. Update `plan.md` and stop for my approval.


---

## Appendix A — OliveSoft-Inspired Visual Quality Specification (Phases 3, 5 and 6)

**Status: Company website and bidder role confirmed by the user on 2026-10-15; design tokens and asset reuse remain provisional.** The confirmed bidder is **OliveSoft, Data & AI Partner, https://www.olivesoft.fr/en**. See the Phase 3 working log and source registry for exact retrieval evidence and limits. Never mix logos or company claims across domains.

### A1. Reference evidence and asset provenance

- Official site: https://www.olivesoft.fr/en (dark navy hero, white bold OliveSoft wordmark, teal/mint stylized leaf mark, data-dot wave imagery; positioning as Data & AI partner).
- Public logo/hero reference image: https://www.olivesoft.fr/sites/default/files/olivesoft-frontal-image.png (visual reference only; do not treat a hero image as a vector brand kit).
- Brand rebranding announcement: https://www.linkedin.com/posts/olivesoft_olivesoft-rebranding-newlogo-activity-7307689697063985153-cv1G (use to avoid outdated logo variants).
- Save approved source URLs, retrieval dates, owner, verification status and usage rights for every asset. Prefer a brand kit or approved logo supplied directly by the user. Do not redraw, generate, approximate, or substitute an official logo.
- Extract precise colors from authenticated brand assets or user-provided guidelines; **the following HEX codes are working design suggestions, NOT verified official brand tokens**.

### A2. Design concept and brand tokens

**Art direction:** premium Data & AI enterprise consulting; restrained, analytical, modern, high-trust. Not generic startup pitch-deck design. Visually echo OliveSoft's navy plus cyan/green gradient and data-flow vocabulary without copying website screenshots as entire slides. Favor clarity over decoration.

**Provisional palette (requires approval):**

| Token | Proposed HEX | Usage |
|---|---|---|
| `navy.deep` | `#06133A` | Dark covers, dividers, high-impact slides |
| `navy.royal` | `#111E52` | Dark surfaces, secondary dark blocks |
| `teal.primary` | `#10CFC1` | Main accents, selected data points, connectors |
| `mint.secondary` | `#64DDA3` | Sparse highlights, gradient endpoint |
| `paper` | `#F6F8FC` | Light content background |
| `white` | `#FFFFFF` | Text on dark backgrounds, cards |
| `ink` | `#15213D` | Primary text on light backgrounds |
| `gray.muted` | `#5E697E` | Secondary captions on light backgrounds |

- Maintain accessible text/background contrast; for normal text target WCAG AA contrast of >=4.5:1 and for large text >=3:1. Check final foreground/background pairs programmatically where possible; bright mint on white must not be used for body text.
- Prefer flat surfaces; subtle gradients are acceptable only for hero/section layouts. Avoid glowing neon, heavy shadows, glossy 3D icons and arbitrary gradient cards.
- **Default 16:9 widescreen** slide format, unless the tender explicitly requires a different format.
- Fonts: inspect verified brand fonts first. Otherwise use a modern widely available sans-serif with robust PDF/PPTX interoperability (e.g. Aptos/Arial); package no unauthorized font files. Use font substitution tests across renderers.
- Create configuration tokens rather than hardcoding HEX or font names inside slide generation routines.

### A3. Typographic scale and grid (16:9)

Use adjustable template defaults rather than absolute constraints when content/language requires flexibility:

- Slide title: 30–38 pt on standard content slides; cover headline: 42–56 pt.
- Section headline: 38–48 pt.
- Core body: ideally 18–24 pt, never below 16 pt in standard slides.
- Captions/labels: ideally 13–16 pt; minimum 12 pt for secondary labels only, never for crucial contractual content.
- Use 1–2 typeface families max and a controlled hierarchy of weights. Do not place entire paragraphs in all caps.
- Establish margins equivalent to approximately 0.55–0.75 inches on 13.333 × 7.5-inch slides; use consistent columns, baselines, gutters, and alignment anchors.
- Prefer left-aligned paragraphs, purposeful whitespace, and sentence-case titles.
- One primary message per slide. Titles should communicate the takeaway, not merely the topic (e.g. “A unified data layer reduces reporting friction” rather than “Our Solution”).
- Content-density rule: aim for <=45–65 visible body words per standard slide, usually no more than 4–5 main bullets; an exception is permitted for an annex, table or compliance slide if designed intentionally and explicitly flagged for review. Avoid shrinking fonts as the first remedy: split slides or simplify content.
- Any number, claim, partnership or certification must be verified in proposal content, not inferred from decorative design assets.

### A4. Required reusable slide families

Create inspectable, editable layout definitions for at least:

1. **Cover:** deep navy, approved OliveSoft logo, large high-contrast title, concise subtitle, tender/client metadata; optional restrained data-dot wave or geometric signal.
2. **Executive summary:** prominent thesis plus three evidence-backed outcomes, minimal supporting text.
3. **Client context / problem:** clear before-state and business impact, never invent metrics.
4. **Proposed solution:** 2–4 modular pillars or clear visual architecture.
5. **Technical architecture:** native editable boxes, connectors and labels; logical layers, key integration boundaries, legible legends.
6. **Methodology/process:** 3–6 steps with consistent hierarchy and editable connectors.
7. **Timeline / roadmap:** phases, dates, milestones and dependencies; distinguish estimated vs committed dates.
8. **Deliverables matrix:** simple table with scope, ownership, phase and acceptance criteria, when supported.
9. **Benefits / KPIs:** restrained charts or KPI cards; no fake numbers.
10. **Risk and mitigation:** structured risk, likelihood/impact (only if supplied or clearly assessed), mitigation and owner.
11. **Team/governance:** roles and responsibilities, no fabricated staff photos or biographies.
12. **Case study/reference:** only verified references; client permission and confidentiality respected.
13. **Section divider:** deep navy hero variant with restrained teal/mint element.
14. **Closing / next steps:** concise CTA, contact details only if approved.
15. **Appendix / compliance:** dense structured material presented legibly, split into multiple slides as needed.

Avoid monotonous repeats of the same two-column layout. For each slide, choose the layout according to semantic purpose, not arbitrary variation.

### A5. Visual motifs and asset rules

- Use teal-to-mint accents, small data nodes, dotted flow-lines, and geometric paths sparingly (e.g. dividers, hero background, one small visual anchor). Keep data-wave patterns behind high-contrast, uncluttered regions; never run bright patterns behind paragraph text.
- Use genuine brand logo in the correct variant for dark vs light backgrounds. Preserve aspect ratio, clear space and minimum size. Never stretch, recolor or crop logos without brand approval.
- Prefer native PPTX shapes, charts, lines and text for editability. Raster backgrounds are acceptable only for decorative imagery; core content must remain selectable.
- Photos and icons must support the specific story. Do not use irrelevant stock people, abstract AI brains, robots, meaningless dashboards, or fake client screenshots.
- Use sourced diagrams and actual data; visually label conceptual/illustrative diagrams when they are not literal implementation plans.
- Avoid external product/vendor logos unless necessary, verified and permitted.

### A6. Quality gates, scoring, and render-based review

Build validation reports with **hard failures** and **review warnings**, not a vague “design quality: excellent” self-assessment.

**Hard failures:**
- Corrupt PPTX, unavailable slide images/assets, unexpectedly blank slides, or missing required text.
- Visible text clipping/overflow, shapes out of slide bounds, or materially distorted logos.
- Failed required-font fallback resulting in clipped/broken glyphs.
- Any contrast failure affecting essential body content.
- Required claims or tender requirements silently omitted during layout conversion.

**Review warnings:**
- Main content font smaller than 16 pt, caption smaller than 12 pt, or unusually dense slide.
- Inconsistent margins/spacing, near-colliding blocks, awkward line wraps or unexpected layout shifts.
- Unbalanced spacing, excessive repeated layouts, weak chart labels, decorative overuse.
- Excessive dark content slides or difficult-to-read gradients.
- Inconsistency between exported PPTX and Canva import where visually detectable.

**Validation protocol:**
1. Generate presentation from the structured slide model and selected template version.
2. Inspect PPTX structure programmatically (slide count, text presence, bounding boxes, images, content order).
3. Render every slide to an image using a real available renderer.
4. Make a contact sheet and inspect each full-size slide at presentation dimensions; automated vision checks supplement but do not replace human review for complex layouts.
5. Compare rendered text to structured content to detect dropped/truncated elements.
6. Produce per-slide diagnostics with severity, failure reason and recommended fix.
7. Route fixes to content/layout components, then regenerate and render affected slides. Cap retries (e.g. 2 attempts per slide), then surface unresolved issues for manual review.
8. Store preview images, validation report, template version, font fallbacks and source references with each generated artifact.

Define a rubric of 0–5 for typography, alignment, hierarchy, brand consistency, content density, diagram legibility, and editability. This rubric is for explicit reviewer/vision QA scoring and must not be fabricated when no inspection occurs. Treat average >=4/5 as a **review target**, not proof of professional quality or a substitute for hard-failure checks.

### A7. Phase-specific acceptance tests

**Phase 3 (brand intelligence):**
- User explicitly confirmed https://www.olivesoft.fr/en and OliveSoft as bidder on 2026-10-15; acceptance review remains pending.
- [ ] Review logo/color/font evidence and fallback status: genuine page-referenced SVG retrieved and hashed; approved reuse/brand rules unavailable, no official color/font tokens inferred.

**Phase 5 (design system):**

Implemented locally on 2026-10-15; see the Phase 5 working log, [design-system contracts](docs/proposal-generator/design-system.md) and [15-family sample specifications](n8n/tests/fixtures/design/all-families.spec.json). The checkboxes below remain open for acceptance review. Genuine logo activation is blocked on approval; variant/sizing rules are tested with synthetic assets only.
- [ ] A seeded `OliveSoft` template profile exists with the provisional palette clearly labeled as such until approval.
- [ ] Token definitions and layout contracts cover all required slide families.
- [ ] Content-versus-layout separation and bidder-versus-client branding are testable.
- [ ] All logos have light/dark usage rules and validated sizing.
- [ ] Sample slide specs demonstrate cover, executive, architecture, timeline, table, risk, and closing layouts.

**Phase 6 (PPTX and visual QA):**
- [ ] Generate a realistic minimum 10-slide demonstration RFP deck and render all slides, if tooling supports rendering.
- [ ] Confirm editable title/body text and core diagrams where feasible.
- [ ] All slides pass hard-failure validation; unresolved warnings are reported.
- [ ] Inspect full-resolution slide previews and an overview contact sheet.
- [ ] Include evidence of font fallback, overflow and brand-placement testing.
- [ ] Export PPTX and compare with any available secondary renderer to identify platform-specific layout risks.
- [ ] Save approved template version and QA report in artifact metadata.

**Canva parity note (Phase 8):** Importing PPTX into Canva can alter fonts/layouts or editability. If a verified Canva design URL is returned, compare at least representative pages with PPTX previews; warn users of unsupported elements and never silently claim pixel-perfect or fully editable parity.
