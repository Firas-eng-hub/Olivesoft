# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current tree

- The plan file is `plan.md` (lowercase).
- The dashboard no longer has a demo mode. Without the server env vars, or if the connection check fails, it shows an "unavailable" screen with a retry button. It never falls back to synthetic data or browser storage (`dashboard/tests/live-only.browser.cjs` enforces this).
- `dashboard/scripts/generate_demo_artifacts.py` no longer exists. `dashboard/scripts/generate_corpus.py` is there.
- Tests do exist. They use the built-in `node:test` runner and add no framework (see below).
- Beyond the three upload variables (`OLIVESOFT_UPLOAD_TEAM_PASSWORD`, `OLIVESOFT_N8N_UPLOAD_URL`, `OLIVESOFT_N8N_UPLOAD_API_KEY`), more env flags gate features one by one: `OLIVESOFT_N8N_ASYNC_INTAKE`, `OLIVESOFT_N8N_PROPOSALS`, `OLIVESOFT_N8N_PROPOSAL_FOUNDATION`, `OLIVESOFT_N8N_RFP_INGESTION`, `OLIVESOFT_N8N_PROPOSAL_DELIVERY`, `OLIVESOFT_N8N_PROPOSAL_REVIEW`, `OLIVESOFT_SUPABASE_URL`, `OLIVESOFT_SUPABASE_ANON_KEY`. `dashboard/.env.example` gives the live check each flag needs before it is enabled.

## Tests

```bash
# Everything local: unit suites + typecheck + doc links; --db adds every db/tests/run_*.sh, --browser the Playwright checks.
# Writes sanitized evidence to .test-evidence/<timestamp>/ (or --output DIR, which must be new)
bash scripts/test-all.sh [--db] [--browser]

# n8n Code-node logic and exported workflow graphs (run from repo root)
node --test n8n/tests/*.test.js
node --test n8n/tests/proposal_content.test.js      # single file

# Dashboard server libs (TS transpiled on the fly with dashboard's typescript; needs dashboard/node_modules)
node --test dashboard/tests/*.test.cjs

# Renderer
cd renderer && npm ci && npm test

# DB migrations + workflow integration against a throwaway Docker postgres:16-alpine
bash db/tests/run_proposal_delivery.sh               # one run_*.sh per phase
```

- `*.browser.cjs` files are Playwright scripts. Playwright is not a dependency, so set `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` to run them.
- `n8n/tests/*.integration.js` run only through `db/tests/run_*.sh`. Each script starts a disposable container (`--pull=never`, so the image must already be local), applies the migrations it needs in order, then runs the real exported workflow graph with mocked auth and LLM.

## Architecture

There are three deployables:

1. **n8n** (hosted on Azure) holds all business logic. Workflows `00`–`25` in `n8n/workflows/` are grouped into these families:
   - intake, job runner and read/actions APIs (`00`, `07`, `08`, `09`)
   - discovery and opportunities (`01`, `13`–`15`, `25`)
   - research, RAG and matching (`02`–`05`, `11`, `12`)
   - the proposal-generator pipeline (`16`–`24`): foundation → RFP ingestion → company research → content → design → render → delivery → review → accept-and-generate

   n8n is backed by Supabase Postgres (`db/migrations/NNN_*.sql`, which are applied manually; the migration number is also the "phase" used by tests and docs), private Supabase Storage, and Qdrant for retrieval.
2. **dashboard/** is a thin Next.js app. Its `app/api/*` routes are server-side proxies (`lib/*-proxy.ts`, `lib/n8n-server.ts`) that add the n8n API key and forward to the production webhooks under `/webhook/olivesoft/v1/...`. The team-password session is an HttpOnly cookie (`lib/proposal-session.ts`). UI components live in `components/`.
3. **renderer/** is a separate Vercel project (root `renderer`, Node 22). It turns n8n's validated payload into an editable PPTX (PptxGenJS) and a PDF (pdf-lib). It rejects unresolved tags and claims that lack verbatim evidence. It makes no business decisions. n8n calls it with the `OliveSoft Proposal Renderer` header-auth credential.

### Workflow JSON is generated for most of the pipeline

- `n8n/contracts/*.js` hold the pure JS logic, such as `proposal-content.js`, `rfp-analysis.js`, `company-research.js` and `proposal-validation.js`. The exporters in `n8n/scripts/export_*.js` (and `part1_workflows.js` for `02`/`05`/`07`/`14`) inline that source into Code nodes. They then write the workflow JSON with deterministic node IDs (sha256 of the name). Some exporters clone nodes from other exports, for example delivery reuses identity nodes from `16`.
- To change those workflows, edit the contract or exporter, run `node n8n/scripts/<exporter>.js`, and commit both the source and the regenerated JSON. A hand edit to a generated JSON is lost the next time the exporter runs.
- Tests load contracts with `new Function(source + 'return {...}')()` to mirror the no-imports Code-node runtime. Contracts must therefore stay self-contained, with no `require` or `import`.
- n8n Code nodes also have no `URL` or `URLSearchParams` global (`URL is not defined`, probed live on the Azure instance); `Buffer` and `TextEncoder` exist. Parse links with a pattern (`canvaUrl` in `n8n/contracts/canva.js`). `n8n/tests/canva.integration.js` shadows both so a Node-only global cannot hide the failure.
- `docs/proposal-generator/workflow-ids.json` maps exports to live n8n workflow IDs. Live Supabase project and endpoint URLs are public config inside the exports; keys live only in n8n credentials.

### Where status lives

`Truth.md` is the progress checklist and session log. `docs/proposal-generator/execution-plan-v2.md` covers the proposal-generator phases. `docs/live-overview.md` and `docs/opportunity-discovery/pipeline-deployment.md` record what has passed live checks. `REVIEW.md` maps the work against the CSTAM specification book (`olive soft specification book.pdf`).
