# OliveSoft

**Full documentation:** [current system and every feature](docs/current-system.md) · [documentation index](docs/README.md). Updated 2026-11-04 after pulling `origin/main` (`9b1ea2e`) and checking actual UI callers plus the connected n8n inventory. The guide distinguishes wired features, published workflows, dated live results, prepared work and unresolved checks.

**Current gaps observed:** the file picker calls the prepared private-upload workflow 27, which was not returned by the visible live inventory; published content workflow 19 lacks the newer local template 2.1.0 outline. Do not infer complete production support from the current frontend controls. See the guide for scope and evidence.

OliveSoft finds public tenders, researches buyers, matches requirements against internal CVs/projects/capabilities, and prepares evidence-backed PowerPoint and PDF proposals. A Next.js dashboard displays persisted results; business decisions and orchestration live in n8n and PostgreSQL. The renderer creates editable native PPTX content and PDF files.

For the Phase 2 submission, [docs/SUBMISSION.md](docs/SUBMISSION.md) maps every required item to its file. Start with the [architecture and pipeline diagrams](docs/ARCHITECTURE.md), [API reference](docs/api-reference.md), [frontend guide](docs/frontend.md), and [test report with local evidence](docs/test-report.md). Existing production observations are dated historical records, not a fresh deployment verification.

## Try the live application (for evaluators)

| | |
| --- | --- |
| **Home (feature tour)** | https://olivesoft-lime.vercel.app/ |
| **Dashboard** | https://olivesoft-lime.vercel.app/workspace |
| **Proposal workspace** | https://olivesoft-lime.vercel.app/proposals |
| **Password** | `azerty123` (team access; type it when the page asks for it) |

This is the deployed application, connected to the live n8n workflows, database and vector store. The knowledge base is synthetic (55 documents); the tenders are real public notices detected by the daily scan.

**A quick tour (about 5 minutes)**

The home page presents every feature; **Open workspace** leads to the dashboard and its password prompt.

1. **Opportunities**: the notices detected from TED, BOAMP, Find a Tender and HAICOP, with their fit score. A notice that is incomplete is held for review with its reason.
2. **Pipeline**: only leads with a fit above 70%. Open the Austrian motorway operator (ASFINAG, 80%): the **research** tab shows the sector, revenue range, projects and partners, each with its source; the requirement matrix shows, for every requirement, supported, partial, unsupported or unknown with the evidence quote.
3. **Knowledge**: the five document families (CVs, projects, stacks, clients, tools).
4. **Proposals**: ready decks (for example Austria and the Netherlands) with preview and PPTX/PDF download. The proposal workspace link above also lets you review and edit the slides.
5. **Add opportunity**: add a tender by hand or from a PDF/DOCX/TXT file.

Please note:
- **Accepting an opportunity starts a real generation** (language-model calls, one to three minutes) and creates a proposal for that lead.
- Nothing is ever sent by e-mail; the e-mail text in the review panel is only a draft.
- If the page shows "unavailable" or a retry state, wait a minute and retry; the backend runs on hosted services.
- The password is a shared demonstration password for evaluators.

## Current behavior

The dashboard requires a configured backend and shared team access. Missing configuration or connection failure shows an unavailable/retry state; there is no seeded demo fallback. The main workspace uses a team-password header; the separate proposal workspace uses a shared-password HttpOnly session cookie. Per-user accounts are not enabled.

Scheduled discovery queues complete relevant notices and holds incomplete ones for review. Eligible matches with fit strictly above 70% enter the pipeline automatically; users may add lower-scoring opportunities manually. For a matched lead above 70% that has not been accepted, the job runner queues one automatic first draft (a proposal of kind `draft`, never more than one per lead); the guards were verified live, but a first automatic draft has not been seen end to end yet because both qualifying leads were accepted before the feature existed. Explicit acceptance starts the accepted proposal (idempotent: a second accept returns the running or ready proposal), and ready private artifacts can be previewed/downloaded. Research is done by an agent with Tavily search and extract tools; every kept fact carries a verbatim cited excerpt. The retired dashboard generation endpoint returns 410; the legacy workflow 06 was deactivated on 2026-10-20. Tender files (PDF, DOCX or TXT; private direct-upload transport prepared in workflow 27, existing extraction at `POST /tenders/file`) can be added as opportunities and scanned PDFs are refused with `OCR_REQUIRED`; the proposal-side RFP upload accepts UTF-8 TXT only.

| Source | Current use |
| --- | --- |
| TED | Scheduled French-buyer IT notices (main CPV 72/48); separate interactive discovery |
| BOAMP | French notices, excluding JOUE duplicates in the adapter |
| Find a Tender | England OCDS feed adapter |
| HAICOP | Tunisia notices/detail pages with French/Arabic matching |
| Tavily / SerpApi | Interactive discovery/search and fallback; not scheduled country collection |
| Manual | Explicit JSON opportunity intake, PDF/DOCX/TXT tender files, TXT proposal RFP upload, and a manual simulated feed (workflow 26, test leads only) |

## Local setup

Use Node.js 22.8+ and npm for verification (CI uses Node 22); Poppler (`pdftotext`/`pdftoppm`) and Python 3 are required for PDF checks; Bash and Docker are required for the full database test suite. On Ubuntu, install the PDF tools with `sudo apt-get install poppler-utils python3`. Install dependencies:

```bash
npm ci --prefix dashboard
npm ci --prefix renderer
```

Configure server-side values using the names in [dashboard integration](docs/live-overview.md) and [renderer setup](renderer/README.md). Never commit their values:

- `OLIVESOFT_UPLOAD_TEAM_PASSWORD`
- `OLIVESOFT_N8N_UPLOAD_URL` ending in `/webhook/olivesoft/v1/knowledge/upload`
- `OLIVESOFT_N8N_UPLOAD_API_KEY`
- `OLIVESOFT_N8N_ASYNC_INTAKE=1` for the durable intake/retry routes

Proposal workspace flags (`OLIVESOFT_N8N_PROPOSAL_FOUNDATION`, `OLIVESOFT_N8N_RFP_INGESTION`, `OLIVESOFT_N8N_PROPOSAL_DELIVERY`, `OLIVESOFT_N8N_PROPOSAL_REVIEW`) enable their corresponding integrations when set to `1`. They do not supply credentials. Then run:

```bash
npm run dev --prefix dashboard
```

Open `http://localhost:3000`. Creating a local frontend does not provision n8n, databases, provider credentials or private storage. For backend setup, inspect the [workflow inventory](docs/ARCHITECTURE.md#workflow-inventory), rebind credentials by name, and use the API reference's production webhook paths. Workflow exports do not carry their own live IDs and are not deployment proof.

Database migration 006 assumes the existing base tables; this is not an empty-database bootstrap. Disposable test runners supply minimal base/Auth/Storage fixtures. Follow their explicit dependency order: 006/007, acceptance gate 015, proposal foundation 008 onward, then the later additive migrations. There are two `023_*` files (deadline kind and country discovery); both are required for their respective features. Do not apply a naive lexical sort or run test fixtures on a shared database. [The Part 1 runner](db/tests/run_part1.sh) and [country runner](db/tests/run_country_sources.sh) document their distinct test setups.

## Verification

Run unit suites and dashboard type checking from the repository root:

```bash
bash scripts/test-all.sh
```

Run all disposable-database checks after pulling the test image:

```bash
docker pull postgres:16-alpine
bash scripts/test-all.sh --db
```

Optional browser checks need Playwright (available to Node, or selected using `PLAYWRIGHT_MODULE`) and an installed Chromium/browser. They build the dashboard and start two local production servers on ports 3107/3108 with synthetic configuration:

```bash
CHROMIUM_PATH=/usr/bin/chromium bash scripts/test-all.sh --db --browser
```

Use `--output DIRECTORY` to select a new evidence directory. Existing `results.json` is never overwritten. Defaults go under ignored `.test-evidence/`; commands, statuses, versions, source hashes and sanitized logs are recorded. Requested missing prerequisites are reported as blocked and cause a nonzero exit. Browser UI APIs and external integration services are mocked; these are not production checks. See the [test report](docs/test-report.md) for individual commands, outcomes and limits.

Retrieval benchmark on the final index of 55 documents (20 CVs, 15 projects, 6 stacks, 8 clients, 6 tools), 35 labelled queries and 3 no-match queries, 2026-10-20: hit@1 1.00, hit@5 1.00, MRR 1.00, recall@5 0.83, nDCG@5 0.86. Requirement-to-document matching on 3 labelled tenders (24 requirements): accuracy 83.3%, macro-F1 0.79, unknown rate 4%. Four retrieval configurations were compared (dense top 5 and top 10, balanced, hybrid); the production default stays dense top 5. Re-indexing is proven: counts stay stable, the old version's chunks disappear. See [RAG evaluation](docs/rag-evaluation.md) and `docs/benchmarks/`. These are small, team-written fixtures. No paid benchmark or production workflow is rerun by the local test runner.

The project's broader goals remain in [plan.md](plan.md) and recorded progress in [Truth.md](Truth.md). The demo script is [docs/demo-script.md](docs/demo-script.md); the recorded video is supplied separately by the team. Live rollout evidence is in `docs/test-evidence/2026-10-20/`. No complete correlated production trace (scan to deck in one chain of execution IDs) is claimed.


Production remediation is prepared for review; it does not authorize release. See [recovery and rollout](docs/remediation/recovery-and-rollout.md) for the candidate baseline, private 10 MiB uploads, deployment configuration, verification and unresolved access/recovery/live gates. The architecture plan is [plan.md](plan.md) (lowercase filename).
