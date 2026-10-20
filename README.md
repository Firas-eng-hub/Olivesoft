# OliveSoft

OliveSoft finds public tenders, researches buyers, matches requirements against internal CVs/projects/capabilities, and prepares evidence-backed PowerPoint and PDF proposals. A Next.js dashboard displays persisted results; business decisions and orchestration live in n8n and PostgreSQL. The renderer creates editable native PPTX content and PDF files.

Start with the [architecture and pipeline diagrams](docs/ARCHITECTURE.md), [API reference](docs/api-reference.md), and [test report with local evidence](docs/test-report.md). Existing production observations are dated historical records, not a fresh deployment verification.

## Current behavior

The dashboard requires a configured backend and shared team access. Missing configuration or connection failure shows an unavailable/retry state; there is no seeded demo fallback. The main workspace uses a team-password header; the separate proposal workspace uses a shared-password HttpOnly session cookie. Per-user accounts are not enabled.

Scheduled discovery queues complete relevant notices and holds incomplete ones for review. Eligible matches with fit strictly above 70% enter the pipeline automatically; users may add lower-scoring opportunities manually. Pipeline membership does not generate a draft. Explicit acceptance starts proposal generation, and ready private artifacts can be previewed/downloaded. The retired dashboard generation endpoint returns 410; the legacy workflow-06 path still exists in the job runner. PDF/DOCX uploads are supported for the knowledge base; RFP analysis currently accepts UTF-8 TXT only.

| Source | Current use |
| --- | --- |
| TED | Scheduled French-buyer IT notices (main CPV 72/48); separate interactive discovery |
| BOAMP | French notices, excluding JOUE duplicates in the adapter |
| Find a Tender | England OCDS feed adapter |
| HAICOP | Tunisia notices/detail pages with French/Arabic matching |
| Tavily / SerpApi | Interactive discovery/search and fallback; not scheduled country collection |
| Manual | Explicit JSON opportunity intake and TXT proposal RFP upload |

## Local setup

Use Node.js 20+ and npm; Bash/Python 3 and Docker are required for the full database test suite. Install dependencies:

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

Historical retrieval benchmark: hit@5 29/29 and MRR 0.983 on 2026-10-20, over 29 labelled queries and four negatives. This is retrieval evidence, not measured requirement-to-document matching precision; see [RAG evaluation](docs/rag-evaluation.md). No paid benchmark or production workflow is rerun by the local test runner.

The project's broader goals remain in [plan.md](plan.md) and recorded progress in [Truth.md](Truth.md). A demo video and complete correlated production trace are not supplied by this documentation pass.
