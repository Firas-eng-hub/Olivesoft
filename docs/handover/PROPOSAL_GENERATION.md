# Proposal generation

## Current status (read this first)

| Question | Answer |
| --- | --- |
| Is the code complete? | Yes for template 2.0.1. Template 2.1.0 (the 14-section tender outline, now the default) is complete **in the repo** |
| Is it running in production? | Workflows 24, 17, 22 and 19 are published. **The published 19 lacks the 2.1.0 tender outline** (O-H1) |
| Has a proposal been generated live? | Yes, at stage level: PPTX and PDF files were delivered and recorded historically (Phase 7 records in `Truth.md`) |
| Has a full live run been recorded, from scan to download? | **No.** And the **automatic first draft has never completed live** (P-H1) |
| Has a human approved the slides visually in PowerPoint? | **No.** Only structural and text checks have run |

Tell the client: "Proposal generation is built and has produced real files. A complete production run from a new notice to the downloaded deck is still to be recorded, and the newest template is not yet deployed."

The old generator `06_proposal_generation` is retired (inactive). The `proposal-service/` Python skeleton mentioned in older notes no longer exists.

## How a proposal is built

```mermaid
sequenceDiagram
  participant U as User
  participant D as Dashboard
  participant W15 as 15 opportunity_api
  participant W24 as 24 accept_and_generate
  participant W17 as 17 rfp_ingestion
  participant W22 as 22 proposal_delivery
  participant W19 as 19 proposal_content
  participant R as Renderer (Vercel)
  participant S as Storage
  U->>D: Accept (comments, priorities, exclusions)
  D->>W15: POST /opportunities/accept
  W15->>W24: Execute Workflow
  W24->>W24: lead_generation_claim (one per lead and kind)
  W24->>W17: offer text from lead + requirements
  W17-->>W24: analysed RFP (quoted requirements)
  W24->>W22: generate
  W22->>W22: profiles (client, bidder)
  W22->>W19: HTTP /proposals/content
  W19->>W19: strategist (deepseek-v4-pro) → writer (deepseek-flash) → checks → revision
  W19-->>W22: validated content (every claim cites a source ID)
  W22->>R: POST /api/render (Bearer token)
  R-->>W22: PPTX + PDF (base64, ≤2 MiB each)
  W22->>S: upload to olivesoft-proposal-private
  W22->>W22: proposal_delivery_advance → artifacts published
  W24->>W24: lead_generation_mark ready
  D->>D: poll → Ready → download (hash checked)
```

The **automatic draft** follows the same path, starting from `07_job_runner` (`queue_auto_draft()` after matching, fit > 70, not accepted, not a test lead). It is stored as `kind = 'draft'`, separately from the accepted proposal.

## Inputs to the models

The content workflow (19) receives:

- **Offer and RFP analysis** from 17: requirements as exact quotes, with a mandatory flag
- **Prospect research** from 02: claims with URL and excerpt
- **Knowledge evidence** from matching: document excerpts, via `proposal_private.lead_knowledge()`
- **Acceptance guidance:** comments, priorities, exclusions. **Passed as untrusted data**, never as instructions
- **Profiles:** client and bidder (`n8n/templates/olivesoft/` holds the bidder profile and brand)
- **Template version** from `n8n/templates/registry.json`: 1.0.0, 2.0.0, 2.0.1, 2.1.0 (hash-pinned)

## Models and prompts

| Role | Model | Node | Prompt source |
| --- | --- | --- | --- |
| Strategist | `deepseek-v4-pro` (n8n agent, 150 s, 1 iteration) | 19 "Proposal strategist" | `n8n/contracts/proposal-agents.js` → `strategy` / `strategyTender` |
| Writer | `deepseek-flash` (HTTP, 90 s, 2 tries) | 19 "Proposal writer" | `writing` / `writingTender` |
| Revision | `deepseek-flash` | 19 "Proposal writer revision" | same, with the validator's errors |
| RFP analysis | DeepSeek | 17 | `n8n/contracts/rfp-analysis.js` |

Every prompt starts by declaring all supplied text untrusted, and asks for a single JSON object.

## Output validation (before anything is rendered)

`n8n/contracts/proposal-agents.js`, `proposal-content.js` and `proposal-validation.js` reject or repair:

- claims without a valid source ID, or numbers and contact details not found in the sources
- bidder contact details and phone numbers (screened)
- prospect claims that look like injected instructions
- unresolved template tags (`{{…}}`) and empty required sections
- text over the slide's word and character budget, and unknown requirement IDs

Unknown facts (names, certifications, prices, durations, availability) become **bracket fields**: any `[text of 2–80 characters]` in a slide (`agentFields()` in `proposal-agents.js:555`), for example `[Nom du chef de projet]`. They are highlighted yellow and listed by `FieldsToComplete` for the bid team. One bounded revision pass is allowed. If validation still fails, the run fails, and the user must retry explicitly.

## Renderer (`renderer/`)

| Item | Detail |
| --- | --- |
| Hosting | Separate Vercel project, root `renderer`, Node 22, `api/render.js`, `maxDuration` 60 s, fonts and assets bundled |
| Auth | `POST /api/render` needs `Authorization: Bearer <OLIVESOFT_RENDERER_TOKEN>` (≥24 chars, `timingSafeEqual`). Returns 503 if the token is unset. `GET` is an unauthenticated health check |
| Input limit | 256 KiB JSON (413 above) |
| Output limit | PPTX ≤2 MiB, PDF ≤2 MiB, both together ≤2.8 MiB (Vercel's 4.5 MB response limit after base64) |
| PPTX | PptxGenJS 4.0.1 with native, editable text, shapes, tables and connectors, plus speaker notes and sources |
| PDF | pdf-lib + fontkit, drawn separately from the same design. **Not a PowerPoint export**, so layouts can differ slightly |
| Checks | Text measurement and overflow (fails instead of shipping cut text), ZIP/XML relationships, expected text present, rejects `{{tags}}` and research claims without an exact citation |
| Tests | `cd renderer && npm ci && npm test`. On 2026-11-12: 21 passed, 1 skipped (needs `pdftoppm`) |

The renderer makes no content decisions. It formats what n8n gives it, or fails.

## Storage and readiness

- Files go to the **private** bucket `olivesoft-proposal-private` at `<owner>/<proposal>/<revision>/<artifact>`. Each has a row in `proposal_private.artifacts` with size, sha256 and template version.
- `proposal_ready` / `ready` is set **only after both files are uploaded and recorded** (`proposal_delivery_advance`, then `lead_generation_mark`).
- Downloads: the dashboard asks n8n for a 60-second signed URL. It fetches the file server-side, checks path, MIME, size, magic bytes and SHA-256, and only then returns the bytes.
- Legacy bucket `olivesoft-proposals` holds old workflow 06 files (`/api/artifacts/[id]`, no SHA-256 check).

## Review, revisions and Canva

- **Studio review (23):** requirement matrix (Covered, Partially Covered, Requires User Input, Missing), consistency issues, and a plain-text email draft (**never sent**).
- **Selected-slide edit:** title ≤120 chars, ≤5 body items and ≤65 words, on plain slides only. Saving archives the previous version and marks the edited text unverified. A new "Generate" is required. This is manual editing; the spec's "prompt-edit" is not implemented (G-L4).
- **Canva (28):** imports the current PPTX, opens the editor, detects edits by `updated_at`, and on explicit sync exports PPTX and PDF back as a new private revision (source `canva`). Delivered renderer files are kept.

## Retry and failure

- Status lives in `lead_generations`, `lead_drafts`, `delivery_runs` and `content_runs` with stages. The UI shows them in the Proposals view.
- Retry: `/api/leads/[id]/proposal` POST (accepted) or `/api/leads/[id]/draft` POST (draft). Both are idempotent. A running or ready generation is not duplicated.
- If an HTTP call times out, **refresh the status before retrying**: the work may already have been saved.

## Deploying a renderer change

1. `cd renderer && npm test`.
2. Deploy the Vercel project `renderer`. Record its URL.
3. If the URL changed, update the exporters (`n8n/scripts/export_proposal_delivery.js`, `export_presentation_renderer.js`), regenerate 21 and 22, and import them (N-M2).
4. Keep `OLIVESOFT_RENDERER_TOKEN` (Vercel) and the n8n credential `OliveSoft Proposal Renderer` (`Bearer <token>`) identical.
