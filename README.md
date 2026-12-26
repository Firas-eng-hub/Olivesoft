# OliveBranch

**From public tender to evidence-backed proposal.**

OliveBranch helps bid teams discover IT opportunities, research buyers, match requirements against internal knowledge, and prepare editable PowerPoint and PDF proposals for review.

[Watch the demo](https://olivesoft-lime.vercel.app/#demo) · [View the presentation](https://olivesoft-presentation.vercel.app/) · [Open the application](https://olivesoft-lime.vercel.app/) · [Full documentation](docs/current-system.md) · [Documentation index](docs/README.md)

## Project context

OliveBranch is a feature for the startup OliveSoft, built by team **Integrale IT** for the OliveSoft challenge of **CSTAM 3.0** (reference `CSTAM-OliveSoft`: Automated RFP Intelligence and Commercial Proposal Generation System), mentored by Khalil Masmoudi and Bilel Djemel. The demonstration video is on the home page and on [slide 11 of the pitch presentation](https://olivesoft-presentation.vercel.app/#/11). The final-phase technical report is delivered separately from this repository.

**A note on names.** The product is **OliveBranch**. **OliveSoft** is the company it is built for: proposals are written as OliveSoft (bidder, brand template, logo). Technical identifiers created before the rename keep their original names so the live system keeps working: the webhook base `/webhook/olivesoft/v1`, the `OLIVESOFT_*` environment variables, the Qdrant collection `olivesoft_knowledge`, the `olivesoft-*` storage buckets, the n8n credentials named `OliveSoft ...` and the Vercel project names.

## Explore the application

| Area | What you can do |
| --- | --- |
| [Home](https://olivesoft-lime.vercel.app/) | Explore the product tour and illustrative scoring simulator |
| [Team workspace](https://olivesoft-lime.vercel.app/workspace) | Review opportunities, pipeline, research, knowledge, proposals and activity |
| [Proposal studio](https://olivesoft-lime.vercel.app/proposals) | Create a proposal, analyze a TXT RFP, generate files and review supported slide revisions |

The workspace and studio use shared team access. Request the current password from the team. The application requires configured services and does not fall back to seeded demo records when they are unavailable.

**Accepting an opportunity starts real proposal generation.** Email content is a draft only; the application does not send proposals or submit bids.

## Features

### Discover and qualify opportunities

- Collect public notices from **TED**, **BOAMP**, **Find a Tender** and **HAICOP**, covering configured sources in France, England and Tunisia.
- Keep incomplete notices for human review, preserve source links, and deduplicate repeated intake.
- Add opportunities manually and inspect requirement-level evidence before deciding to pursue them.
- Automatically include eligible matches with fit **strictly above 70%** in the pipeline; add lower-scoring opportunities explicitly when needed.

Fit measures evidence coverage, not the probability of winning. Mandatory requirements count twice; supported contributes 1, partial 0.5, and unsupported or unknown 0. Mandatory gaps remain visible even when the overall score is high.

### Research buyers and reuse internal knowledge

- Review buyer sector, sourced revenue/budget ranges, projects, partners and needs, with citations and explicit unknowns.
- Refresh research through an explicit queued action.
- Upload and browse **CVs, project references, expertise/stacks, client portfolios and tools**.
- Search indexed knowledge and inspect saved **supported, partial, unsupported or unknown** judgments with evidence quotes.

### Prepare and review proposals

- Accept an opportunity with comments, priorities and exclusions to start its proposal.
- Follow saved generation progress, retry eligible failures, preview PDF and download private **PPTX/PDF** artifacts.
- Use the separate proposal studio for TXT RFP analysis, proposal history, a compliance report, an email draft and supported selected-slide edits.
- Open ready proposals in **Canva**, detect newer edits and explicitly sync exports back as a new private revision when the integration is enabled.
- Use light or dark appearance, responsive navigation and keyboard/reduced-motion support.

The code also supports one automatic first draft for an eligible unaccepted lead above 70%, a fuller tender outline in template 2.1.0, and a fields-to-complete checklist. Their production evidence limits are listed below.

## How it works

```text
Official notices or manual intake
  → cited buyer research
  → internal knowledge retrieval and requirement matching
  → pipeline qualification and human acceptance
  → cited proposal content
  → editable PPTX and PDF
  → human review, optional Canva editing and manual submission
```

| Component | Responsibility |
| --- | --- |
| Next.js 16 / React 19 dashboard | Display persisted results and submit explicit actions |
| n8n on Azure | Collection, extraction, research, matching and generation orchestration |
| Supabase PostgreSQL | Business data, durable jobs, state transitions, leases and idempotency |
| Private Supabase Storage | Knowledge originals, proposal sources and generated files |
| Qdrant + Gemini embeddings | Document retrieval from internal knowledge |
| DeepSeek + Tavily | Cited content/judgments and public buyer research |
| JavaScript renderer on Vercel | Native editable PowerPoint objects and independently composed PDF output |
| Canva | Optional editing and export round trip |

Business decisions stay in n8n and SQL. The renderer formats validated content; the dashboard displays saved results. The PDF is composed independently and does not establish identical appearance in PowerPoint.

## Current status

**Documentation snapshot: November 4, 2026.** The guide traces actual UI callers and records a read-only n8n inventory plus ten published-graph inspections. Publication, local implementation and successful production execution are reported separately.

| Area | Evidence and remaining limits |
| --- | --- |
| Core pipeline | Discovery, research, matching, reads and accepted-generation workflows are published, with dated live results. A fresh complete scan-to-download production trace remains open. |
| Canva | Current UI wiring and published edit-check branch are confirmed. Imports/syncs are recorded; complete edit/download, revoked-credential and visual-parity acceptance checks remain open. |
| Tender file upload | The current file picker uses prepared private-upload routes. Workflow 27 was not returned by the visible live inventory, so the hosted upload path is not established. |
| Template 2.1.0 | Selected in current frontend code, but the inspected published content graph lacks the newer local tender-outline/fields logic. Complete production support is unverified. |
| Automatic first draft | Implemented with historical eligibility-guard checks; a completed automatic first draft is not established by the reviewed evidence. |
| Release readiness | Peer review, production access/recovery checks, native presentation QA and complete live-journey evidence remain open. |

See the [complete current-system guide](docs/current-system.md) for exact usage, deployment differences and evidence. Its dated observations are not a continuous production-health guarantee.

### Upload contracts

| Purpose | Accepted input | Maximum |
| --- | --- | --- |
| Knowledge library | PDF, DOCX, TXT | 4 MiB |
| Tender opportunity intake | Text-bearing PDF, DOCX, TXT; prepared direct-upload transport | 10 MiB |
| Proposal studio RFP | Valid UTF-8 TXT | 256 KiB |

Tender file extraction rejects scanned PDFs with `OCR_REQUIRED`; OCR is not implemented. An upload receipt does not mean indexing or generation has finished.

## Run locally

Use **Node.js 22.8+** and npm; CI uses Node 22. From the repository root:

```bash
npm ci --prefix dashboard
npm ci --prefix renderer
```

Configure server-only values in an ignored `dashboard/.env.local`:

```dotenv
OLIVESOFT_UPLOAD_TEAM_PASSWORD=
OLIVESOFT_N8N_UPLOAD_URL=
OLIVESOFT_N8N_UPLOAD_API_KEY=
OLIVESOFT_N8N_ASYNC_INTAKE=1
```

The upload URL must be HTTPS and end in `/webhook/olivesoft/v1/knowledge/upload`. The server derives the other webhook destinations from its origin. Use published production webhooks, not n8n editor test URLs.

Then start the frontend:

```bash
npm run dev --prefix dashboard
```

Open `http://localhost:3000`. This starts the frontend only; n8n, databases, vector storage, provider credentials and private buckets must already be configured.

The proposal studio requires `OLIVESOFT_N8N_PROPOSAL_FOUNDATION=1`, `OLIVESOFT_N8N_RFP_INGESTION=1` and `OLIVESOFT_N8N_PROPOSAL_DELIVERY=1`. Review uses `OLIVESOFT_N8N_PROPOSAL_REVIEW=1`; workspace Canva uses `OLIVESOFT_N8N_CANVA=1`. Enable each integration only after its backend dependencies are verified. Flags do not deploy workflows or supply credentials.

Never commit secret values or expose service credentials with a `NEXT_PUBLIC_` prefix. See [configuration and installation](docs/current-system.md#15-installation-and-configuration), [integration bindings](docs/live-overview.md) and [renderer setup](renderer/README.md).

## Verify changes

For unit/contract suites, dashboard type checking and documentation coverage:

```bash
bash scripts/test-all.sh
```

PDF checks require Python 3 and Poppler (`pdftotext`, `pdftoppm`). On Ubuntu, install them with `sudo apt-get install poppler-utils python3`.

Add disposable PostgreSQL checks with Docker:

```bash
docker pull postgres:16-alpine
bash scripts/test-all.sh --db
```

Optional browser checks need Playwright and Chromium. Set `PLAYWRIGHT_MODULE` if Playwright is installed outside the project:

```bash
CHROMIUM_PATH=/usr/bin/chromium bash scripts/test-all.sh --db --browser
```

The harness records source hashes, commands, results and sanitized logs under ignored `.test-evidence/`; `--output DIRECTORY` selects another new directory. Browser APIs and external services use fixtures, so local checks do not establish production health. See [testing and evidence](docs/current-system.md#16-testing-and-evidence) for dated results and limits.

For dashboard edits, run `npm run typecheck --prefix dashboard`. For documentation-only edits, run `git diff --check` and `node scripts/check-docs.mjs`.

### Latest full local run

Run on **November 4, 2026** on `5b58140` with `bash scripts/test-all.sh --db` (browser checks not included).

| Suite | Result |
| --- | --- |
| n8n contracts and workflow graphs | 165/165 passed |
| Renderer | 22/22 passed |
| Dashboard server libraries | 46/46 passed |
| Dashboard type check and documentation check | Passed |
| Disposable database and integration suites | **10/12 passed** |

Two database suites remain open:

- `run_proposal_content` stops at an outdated assertion that reads the strategist prompt from its earlier static location. The test needs updating, and its later scenarios did not run.
- `run_recovery` stops at its access assertion. A function recreated by the latest template migration is missing its permission revoke, so a corrective migration is needed.

## Repository

| Path | Contents |
| --- | --- |
| `dashboard/` | Next.js application, UI components and authenticated server proxies |
| `renderer/` | Separate PPTX/PDF formatting service and output checks |
| `n8n/workflows/` | 29 credential-free workflow exports |
| `n8n/contracts/`, `n8n/scripts/`, `n8n/templates/` | Validation contracts, workflow generators and versioned templates |
| `db/` | Candidate baseline, ordered migrations, disposable tests and maintenance SQL |
| `fixtures/` | Synthetic knowledge and labelled evaluation data |
| `scripts/`, `.github/workflows/` | Verification tooling and CI |
| `docs/` | Feature guide, architecture, API contracts, rollout history and evidence |
| `plan.md`, `Truth.md` | Target architecture and progress/review ledger |

Use [db/migration-manifest.json](db/migration-manifest.json) for full migration filenames and ordering, including both `023_*` files. The reconstructed baseline remains a candidate for review against production. Never run test fixtures or reset volumes on a shared database.

## Documentation

### Client handover (review of 2026-11-12)

Start here if you are taking over the system:

| Document | For |
| --- | --- |
| [Review findings](docs/handover/REVIEW_FINDINGS.md) | Every finding with evidence and severity, must-fix list, known limitations, feature status |
| [Architecture](docs/handover/ARCHITECTURE.md) | Components, data flow, lead and job lifecycles |
| [Frontend](docs/handover/FRONTEND.md) | Pages, components, API routes, authentication, environment variables |
| [n8n workflows](docs/handover/N8N_WORKFLOWS.md) | One section per workflow 00–28, call graph, credential rebinding checklist |
| [Database](docs/handover/DATABASE.md) | Tables, views, functions, ER diagram, RLS, migration order |
| [RAG](docs/handover/RAG.md) | Ingestion, embeddings, Qdrant, retrieval, matching, fit score, evaluation |
| [Discovery and scraping](docs/handover/DISCOVERY_AND_SCRAPING.md) | Sources, schedule, deduplication, limits, legal checks |
| [Proposal generation](docs/handover/PROPOSAL_GENERATION.md) | Agents, prompts, validation, renderer, storage, current status |
| [Security](docs/handover/SECURITY.md) | Threat model, controls, gaps, secrets and rotation, GDPR |
| [Deployment and operations](docs/handover/DEPLOYMENT_AND_OPERATIONS.md) | Fresh install, configuration, deploy, backups, monitoring, troubleshooting, costs |
| [User guide](docs/handover/USER_GUIDE.md) | Non-technical guide for the bid team |

### Project documentation

- [Complete system and feature guide](docs/current-system.md): current usage, workflows, data, configuration, troubleshooting and open work.
- [Documentation index](docs/README.md): all subsystem guides and dated evidence.
- [Architecture](docs/ARCHITECTURE.md), [API reference](docs/api-reference.md) and [frontend guide](docs/frontend.md).
- [RAG evaluation](docs/rag-evaluation.md): retrieval, matching, ablations and reindexing evidence on a small synthetic corpus.
- [Recovery and rollout](docs/remediation/recovery-and-rollout.md): prepared changes, operational dependencies and release gates.
- [Demo script](docs/demo-script.md) and [submission map](docs/SUBMISSION.md).

Progress is tracked in [Truth.md](Truth.md). Dated implementation notes and successful isolated checks do not close peer-review or release gates.
