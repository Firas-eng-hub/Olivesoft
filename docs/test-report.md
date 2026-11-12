# OliveBranch local verification report

**Historical report.** The October 20 results and failures below describe their tested tree. The newer [November 2 verification record](test-evidence/2026-11-02-ci-prerequisites/verification.json) records 149/149 n8n, 19/19 renderer, 40/40 dashboard and all eleven then-available DB suites passing, including review/regeneration after the layout-capacity fix. November 3 additions have further results in [Truth.md](../Truth.md). Use the [current-system guide](current-system.md#16-testing-and-evidence) for evidence dates and present limits; no new product test run is claimed by the November 4 documentation pass.

Verification date: **2026-10-20**. This pass documents the current implementation and fixes local test infrastructure. **The full run is not green:** 112 unit tests pass, all three browser scripts pass, and eight of nine disposable-database suites pass. The review/regeneration suite exposes an existing slide-layout defect. No production workflow, hosted database, or paid provider was called.

## Latest run (supersedes the counts below for the JavaScript suites)

Run on **2026-10-20 at 22:24 UTC** on commit `f799f46` (main after PRs #28 and #29), Windows 11, Node 22. The database suites that need Docker were **not** run in this pass; their 2026-10-20 results further down still stand, including the known failure that PR #28 addresses.

| Suite | Command | Result |
| --- | --- | --- |
| n8n unit and contract tests | `node --test n8n/tests/*.test.js` | **143 tests: 143 pass** on the second and later runs. The **first run on a fresh Windows checkout fails 2** (`knowledge_ingestion` test 34 and `presentation_design` test 73): these tests compare the committed export with the generator output, the generators write LF, and the checkout is CRLF (`core.autocrlf=true`). The first run rewrites those files; runs 2 and 3 passed 143/143. Not a product defect, but it hides real failures behind a rerun. |
| Dashboard | `node --test dashboard/tests/*.test.cjs` | **35 tests: 35 pass** |
| Dashboard types | `npm run typecheck` (in `dashboard/`) | clean |
| Renderer | `npm test` (in `renderer/`) | **19 tests: 18 pass, 0 fail, 1 skipped** (`agents-fit.test.js` is skipped by this command and passes when run alone) |

What changed since the table below was written: the n8n suite grew from 75 to 143 tests (prospect research, orchestration, intake, cross-source dedup, the layout-capacity check of slide edits, the matching and retrieval benchmarks, the research backfill). Two regressions of this day were caught only by live runs, not by the tests, because Node has globals that n8n lacks: the validator of workflow 02 lost every source (no `URL` in Code nodes) and workflow 22 built its content address with `new URL` (not available in expressions). Both are fixed; new tests run that code without `URL`. Code nodes of workflows 00 and 18 still call `new URL` and are not yet fixed.

Benchmark and live-run results are not part of the automated suites; see [RAG evaluation](rag-evaluation.md) and `docs/test-evidence/2026-10-20/` (`research-backfill.md`, `live-rollout.md`).

## Reproduce and identify the tested tree

From the repository root, install dashboard/renderer dependencies, provide Docker and the PostgreSQL image, and make optional Playwright/Chromium available:

```bash
npm ci --prefix dashboard
npm ci --prefix renderer
docker pull postgres:16-alpine
CHROMIUM_PATH=/usr/bin/chromium bash scripts/test-all.sh --db --browser --output .test-evidence/reproduction
```

The recorded run uses [`results.json`](test-evidence/2026-10-20/results.json), which contains exact UTC start/end times, commands, working directories, exit codes, counts, tool versions and source identity. Its source baseline is commit `5a840e0751330cb3f064c9c07411f96de4c9fec9` **plus the uncommitted harness changes in this work**; it is not a test of the clean baseline or a release commit. The run started at 14:12:01 UTC (15:12:01 Africa/Tunis).

The [per-file SHA-256 manifest](test-evidence/2026-10-20/source-files.json) covers executable sources, configuration, SQL, fixtures, fonts and sample assets, including newly added harness files. Its canonical JSON SHA-256 is `b84714e1796a6473697a6694215963393c1b2ef7789b2ac40f8d9c8a541e299a`. Markdown and generated evidence are excluded so this report can be finalized afterward. `results.json` also records a tracked-diff hash and confirms whether tested files remained unchanged during the run. Source identity is the baseline plus manifest, not the baseline SHA alone.

Environment: Linux x64, Node v24.19.0, npm 11.9.0, Docker 28.4.0, PostgreSQL 16 Alpine image ID `sha256:81bd698b4594e751a3269e4dcd3e03a4a0ec0daf7b72e7aa1abd43cce9887542`. [Browser tooling output](test-evidence/2026-10-20/browser-tooling.log) records Playwright and Chromium versions. Docker used the selected machine's local Unix socket. Each DB runner creates/removes its own temporary container, with no shared volumes or exposed database ports.

Default `bash scripts/test-all.sh` runs unit suites, type checking and documentation coverage. `--db` adds all nine `db/tests/run_*.sh` suites. `--browser` verifies tooling, builds the dashboard, and starts two local production servers on 3107/3108 with synthetic configuration. For browsers, use an installed browser via `CHROMIUM_PATH`, or install Playwright's bundled Chromium. `PLAYWRIGHT_MODULE` can select an externally installed Playwright package. No browser dependency is added to the product.

A requested prerequisite that is absent is recorded as **blocked**, never passed; a failure or blocked result makes the runner exit nonzero. Run outputs default to ignored `.test-evidence/`; `--output` selects a new directory and refuses to overwrite an existing results file. The runner removes inherited application/database/provider credentials from child environments, uses synthetic browser configuration, and redacts known secret values and URL credentials from retained logs. Do not add production credentials to these fixture tests.

## Results and evidence

DB runners are assertion scripts/actual-graph harnesses, not Node test-count reporters; their rows intentionally give suite status rather than invented assertion counts. Unit totals include zero skipped/cancelled tests.

| Check | Command (from repo root) | Outcome | Evidence |
| --- | --- | --- | --- |
| n8n unit contracts/exports | `node --test --test-reporter=tap n8n/tests/*.test.js` | **75/75 passed** | [TAP](test-evidence/2026-10-20/n8n.log) |
| Renderer, including agents-fit | `npm test --prefix renderer` | **14/14 passed** | [TAP](test-evidence/2026-10-20/renderer.log) |
| Dashboard proxy/session/membership | `node --test --test-reporter=tap dashboard/tests/*.test.cjs` | **23/23 passed** | [TAP](test-evidence/2026-10-20/dashboard.log) |
| Dashboard type checking | `npm run typecheck --prefix dashboard` | Passed | [Log](test-evidence/2026-10-20/typecheck.log) |
| Documentation inventories | `node scripts/check-docs.mjs` | Passed: 20 route files, 26 HTTP operations, 25 webhook nodes, 26 workflow exports | [Initial check](test-evidence/2026-10-20/documentation.log) |
| Company research DB/graph | `bash db/tests/run_company_research.sh` | Passed | [Log](test-evidence/2026-10-20/run_company_research.log) |
| Country feeds and membership DB | `bash db/tests/run_country_sources.sh` | Passed | [Log](test-evidence/2026-10-20/run_country_sources.log) |
| Part 1 DB, including orphaned 015 | `bash db/tests/run_part1.sh` | Passed | [Log](test-evidence/2026-10-20/run_part1.log) |
| Content DB/current agent graph | `bash db/tests/run_proposal_content.sh` | Passed | [Log](test-evidence/2026-10-20/run_proposal_content.log) |
| Initial delivery DB/real renderer | `bash db/tests/run_proposal_delivery.sh` | Passed | [Log](test-evidence/2026-10-20/run_proposal_delivery.log) |
| Foundation DB/concurrency | `bash db/tests/run_proposal_foundation.sh` | Passed | [Log](test-evidence/2026-10-20/run_proposal_foundation.log) |
| Review/revision/regeneration DB | `bash db/tests/run_proposal_review.sh` | **Failed**, exit 1: LAYOUT_CAPACITY_SPLIT_REQUIRED | [Failure](test-evidence/2026-10-20/run_proposal_review.log) |
| RFP ingestion DB/graph | `bash db/tests/run_rfp_ingestion.sh` | Passed | [Log](test-evidence/2026-10-20/run_rfp_ingestion.log) |
| Workspace actor DB | `bash db/tests/run_workspace_actor.sh` | Passed | [Log](test-evidence/2026-10-20/run_workspace_actor.log) |
| Production dashboard build | `npm run build --prefix dashboard` | Passed | [Build log](test-evidence/2026-10-20/browser-build.log) |
| Browser fixture scripts | `node scripts/test-browser.mjs` (invoked by root runner) | **3/3 scripts passed** | [Browser log](test-evidence/2026-10-20/browser.log) |

The [final documentation check](test-evidence/2026-10-20/documentation-final.log) checks route/method coverage and local link destinations after this report was finalized. Retained logs normalize terminal line endings and trailing spaces without changing outcomes. Markdown whitespace validation is recorded in [diff-check.log](test-evidence/2026-10-20/diff-check.log).

Browser scenarios cover unavailable/missing configuration, stale mock cache removal, six empty views, manual pipeline addition without acceptance, review-before-add, the exact 70% UI boundary fixture, opening acceptance outside pipeline, shared-password workspace login/logout, saving/analyzing without generation, explicit generation/retry, PDF/PPTX fixture downloads, selective editing, and desktop/mobile layout. API responses are mocked except the real local unauthorized-route check. A passing UI fixture for editing does **not** cover the failing real renderer regeneration below.

Content/delivery integrations execute exported workflow Code nodes and actual SQL against the disposable schema. They mock provider/Auth/Storage boundaries, but use the real PPTX/PDF renderer. Scenarios include replay/conflict, other-actor/role denial in SQL fixtures, eight-way atomic claims, lease expiry/stale-token fencing, persisted checkpoints, three-attempt caps, and storage/render/SQL failure recovery. Mocked actor overrides exercise database ownership rules; production currently uses a fixed shared workspace actor, not verified individual accounts.

## Known failures and verification gaps

**Reproducible product failure — revision item count versus selected layout.** Run `bash db/tests/run_proposal_review.sh` after pulling the image. The harness creates a cited proposal, generates a ready deck, then revises its first executive slide with a one-item body. Review accepts the edit, replay/history/version checks pass, and old artifacts become unavailable pending regeneration. Regeneration reuses the saved content and throws `LAYOUT_CAPACITY_SPLIT_REQUIRED` in the real renderer.

The [existing review scenario](../n8n/tests/proposal_review.integration.js) supplies `body:["The bidder must confirm feasibility before commitment."]`. [Review validation](../n8n/contracts/proposal-review.js) allows 1–5 items but does not check layout capacity; the [template's executive family](../n8n/templates/olivesoft/2.0.0.json) requires four. [Design validation](../n8n/contracts/presentation-design.js) enforces that range. This is a successful-save/failed-regeneration mismatch, not missing Docker or a provider outage. The failed suite stops at regeneration: later assertions are **not** counted as passing. Product behavior and the failing edit are left unchanged, as agreed for this documentation pass.

**Static export defects — not exercised against live n8n.** The API reference records workflow 15's two nonnumeric error-status expressions and workflow 01's default-200 response despite its “201” node name. Local graph tests do not execute n8n's Respond to Webhook node itself, so numeric error-status behavior is not verified. These are documented source observations, not newly observed production failures.

**Other limits.** No fresh production browser/API checks, provider-backed matching/RAG benchmark, complete correlated production trace, PowerPoint/LibreOffice visual inspection, or video was performed. The Part 1 Docker fallback is verified; its preserved `PG_BIN` native-binary branch was syntax-checked but not executed here. The documentation checker verifies method/path completeness and local link destinations, not every example against deployed endpoints or every Markdown anchor. Release/peer-review gates remain open.

## Harness corrections and historical evidence

This pass adds a root runner, records TAP counts and source identity, includes the previously omitted renderer agent-fit test, adds Docker fallback for Part 1, runs orphaned acceptance assertions, and redirects generated integration/browser artifacts away from historical samples. Content/delivery/review test schemas now apply the dependencies through migrations 019/020 required by the current exported agent graph. Synthetic provider replies now use cited-agent-v2 and the current HTTP writer response shape. Acceptance notes are tested as untrusted data rather than assumed absent. Browser login fixtures now match the shared-password session contract. No runtime workflow or product route was changed.

Earlier exploratory runs exposed those stale fixtures/schemas before the retained final run. They are not combined into a fabricated pass count. Retained evidence is one final source-manifest run; the known review failure remains visible and causes an overall nonzero exit.

The [historical RAG evaluation](rag-evaluation.md) records hit@5 29/29, hit@1 0.966 and MRR 0.983 from 2026-10-20, run `d68034aa-74e6-47e1-9120-43d8968090aa` (recorded execution 18597). This was not rerun. `Truth.md` notes the temporary workflow/its own execution was deleted; do not present its ID as an execution a reviewer can still open. There is no new requirement-matching precision/recall measurement or re-indexing proof here. Historical production observations and their remaining references are separated in [ARCHITECTURE.md](ARCHITECTURE.md#historical-production-evidence-and-limits).
