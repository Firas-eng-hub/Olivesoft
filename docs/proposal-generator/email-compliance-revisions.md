# Phase 9: email, compliance and revisions

Phase 9 is implemented locally and awaits review. No email or tender is sent. Phase 10 has not begun.

## Runtime and deployment

Business logic is in the import-free `n8n/contracts/proposal-review.js`, embedded in the inactive, credential-free `23_proposal_review.json`. The dashboard only transports authenticated commands and displays saved results. The workflow verifies the individual Supabase bearer identity using the existing Auth node before calling backend-only SQL functions. No email-provider integration, send route, mailto action or submission node exists.

Apply additive migration `013_proposal_review.sql` after 008–012 to Supabase, using the established backend role. Import workflow 23 and bind its Webhook Header Auth, Supabase Auth HTTP-header and Supabase PostgreSQL credentials using the same names/bindings as workflows 16/22. Inspect and publish the production `/webhook/olivesoft/v1/proposals/review` endpoint. Enable server-only `OLIVESOFT_N8N_PROPOSAL_REVIEW=1` in the existing dashboard deployment after checking bindings. Leave the flag off until deployment. Existing delivery configuration and renderer requirements still apply. No hosted writes or publication were performed in this phase.

`node n8n/scripts/export_proposal_review.js` reproduces the export. n8n Code nodes use standard globals only. Supabase production and disposable local PostgreSQL testing remain distinct.

## Commands and stored results

The thin `/api/proposals/review` proxy accepts GET `?proposalId=<uuid>` and POST:

```json
{
  "operation": "revise",
  "proposalId": "<uuid>",
  "expectedVersion": "<32-character content comparison token>",
  "idempotencyKey": "<unique request key>",
  "slideId": "slide-2",
  "title": "Proposed response",
  "body": ["Feasibility and supporting bidder evidence require confirmation."]
}
```

GET computes and persists a deterministic report with the exact current content token and current ready PPTX ID. The token is an MD5 comparison of PostgreSQL's canonical JSON serialization, used for optimistic concurrency, never authentication or artifact integrity. Existing SHA-256 download verification remains intact. A changed content token or artifact during review persistence returns 409 and requires refresh.

The report lists **every extracted requirement**, its mandatory/optional/unknown flag, original source IDs/excerpts/line references, linked slide IDs, status and explanatory gap note. The four-status domain contract is retained. No row is automatically `Covered`: the current source-extractive writer does not produce verified requirement-specific fulfillment assessments. Quoted RFP requirements and manual claims are `Requires User Input`; an absent slide is `Missing`; linked bidder evidence without an unresolved-response flag is at most `Partially Covered`. General bidder facts do not prove fulfillment. Full semantic assessment and verifying that the source extractor found every actual RFP requirement need human review.

Consistency checks expose duplicate slide IDs, empty content, density, broken source IDs, unknown requirement IDs, mismatched requirement evidence, unverified edits, original source/content warnings and missing current PPTX. These are bounded content checks, not exhaustive semantic, legal or visual validation.

The English/French plain-text draft contains a subject, proposal title, client and bidder identity, clarification invitation and sender placeholders. It records the same content token and artifact ID as the report. Subject newlines are stripped. Recipient is unset, attachments are empty and `draftOnly` is true. The user must resolve gaps, fill recipient/sender details and manually attach the current PPTX before use. Sending or tender submission requires separate explicit authorization. HTML is unnecessary for this plain-text draft.

## Selective revision

The UI refreshes only compliance/email on request; this invokes no agents or renderer. Selected-slide revisions accept a title up to 120 characters and 1–5 body items totaling at most 65 words. Structured chart/table/diagram slides are read-only through this editor. Other slides, requirements, source analysis, profiles and strategy remain unchanged. Manual text loses its old evidence/source attribution and is marked unverified; original requirement citations remain in the matrix.

A proposal-first database lock serializes revision/delivery claims. Revisions require a matching content token and reject a running delivery. An immutable history row retains previous content and delivery metadata; same-command replay succeeds once, changed-command reuse conflicts. Saving updates the existing content-ready result/checkpoint and invalidates delivery and review state atomically. No prior storage object or artifact is deleted. The user explicitly clicks **Generate Proposal** to regenerate design/render/upload; the existing content-ready job returns its saved result without rerunning extraction, research, strategy or writing. New artifacts have distinct IDs. The UI displays only the current artifact where the new snapshot field is available; old deployment snapshots retain prior behavior. Historical artifact access remains owner-controlled by the existing download API.

## Verification and remaining gates

Run:

```bash
node --test --test-isolation=none n8n/tests/*.test.js dashboard/tests/*test.cjs
bash db/tests/run_proposal_review.sh
npm run typecheck --prefix dashboard
npm run build --prefix dashboard
npm test --prefix renderer
```

The SQL runner creates and removes its own disposable Docker container/volume, installs fixtures and migrations 008–014, and runs the actual exported 19/22/23 graphs with mocked Auth/GLM/Storage and the real PPTX renderer. It checks matrix/draft output, owner/role denial, replay/conflict, stale edits/reports, running-generation fencing, unchanged slides/strategy, archived history and regenerated artifact identity without additional model calls. `phase9/review.sample.json` demonstrates output, not a real tender assessment. Phase 7's existing regression checks also run; its original artifacts are preserved.

Hosted migration 013, workflow 23 binding/publication, flag/deployment, real two-account behavior and providers/storage remain unverified. Browser interaction and rendered PowerPoint visual review are not claimed by these tests. Review/acceptance boxes remain open.

## Authorized deployment follow-up — 2026-10-15

Migration 013 is now applied to Supabase, with [permissions readback](phase9/hosted-migration.json). Workflow [23_proposal_review](https://dhiya-gvhtdshje3f0ehht.swedencentral-01.azurewebsites.net/workflow/Z9o3eoHvDVpvFq1t) is credential-bound and published; [workflow evidence](phase9/cloud-workflows.json) also confirms 16–22 already match local runtime graphs. The [access-denial smoke check](phase9/cloud-smoke.json) only proves the production route rejects missing API keys, not an authenticated business run.

The existing `OLIVESOFT_N8N_UPLOAD_API_KEY`, `OliveSoft Supabase Auth` and `Postgres account` n8n credentials were reused. Phase 9 does not need an SMTP, Gmail or other email sending credential.

Vercel dashboard project `olivesoft` needs server-only `OLIVESOFT_N8N_PROPOSAL_FOUNDATION=1`, `OLIVESOFT_N8N_RFP_INGESTION=1`, `OLIVESOFT_N8N_PROPOSAL_DELIVERY=1` and `OLIVESOFT_N8N_PROPOSAL_REVIEW=1`, plus the existing upload URL/API key/team-password settings. Local testing needs those settings in ignored `dashboard/.env.local`. The separate renderer project `olivesoft-og6r` needs its existing `OLIVESOFT_RENDERER_TOKEN` matching n8n's renderer credential. No database/model/service secret belongs in browser code.

Vercel team/project access returned HTTP 403; deployment/env/local-secret setup awaits user authorization of the proper team connection. Redeploying an old build alone does not upload the local Phase 9 source. Current-source dashboard/renderer deployment and authenticated owner/revision/download checks remain outstanding. Previous not-deployed statements above describe the initial implementation state.

### Vercel connection and requested Git deployment

The user authorized Vercel access and chose hosted testing. Dashboard production flags for foundation, RFP ingestion, delivery and review are now set to `1`; existing secret variables are retained. Both projects are Git-connected to `Firas-eng-hub/Olivesoft`, production branch `main`, roots `dashboard`/`renderer`. The user explicitly requested pushing the current work to `main`. No Composio workbench source upload succeeded and no temporary asset-reconstruction helpers are included in Git. Local secrets were not copied: Vercel's sensitive values were not returned even after explicit authorization. The Git-triggered production builds and hosted route checks are the remaining deployment checks; source staging and local key configuration are unnecessary for hosted testing.

### Frontend account sign-in correction

The user explicitly requested removing the raw-token connection field. The dashboard now uses normal account email/password sign-in through its server-only session endpoint, configured with the existing `OLIVESOFT_SUPABASE_URL` and `OLIVESOFT_SUPABASE_ANON_KEY` from `n8n/.env`. Sessions stay in HttpOnly cookies; neither project keys nor access/refresh tokens are returned to frontend JavaScript. n8n verifies the forwarded user bearer and retains all owner checks. No workflow graph or database ownership contract changed. Existing confirmed Auth accounts are required; the project key alone never acts as a user. Seven new tests cover session confidentiality, provider verification/denial, origin checks, payload preservation and sign-out.

### Proposal editing/export/acceptance correction

The private workspace now saves/analyzes the RFP without generating a deck. Click **Accept opportunity and generate** to start delivery. **Edit proposal slides** is expanded by default; save the selected revision, then explicitly generate again. Both current PPTX and PDF downloads appear after successful delivery. Core PPTX text/shapes remain editable in PowerPoint; the PDF is a fixed document. The legacy intelligence studio's **Accept and generate** saves acceptance and calls the existing durable proposal queue. Migration 015 rejects queue requests without a saved acceptance; retrying the confirmation reuses the same job. That legacy path produces its existing evidence-based exports; the private workspace remains the content-level revision interface. Acceptance guidance is saved for review, not applied by the evidence-only writer.

Migration 014 adds PDF IDs and metadata to private delivery. Workflow 22 uploads PPTX and PDF sequentially and publishes neither until both uploads succeed. Both downloads retain owner checks, exact fixed-bucket paths, file signatures and SHA-256 verification. The PDF is independently drawn from the same prepared design specification; it is not a PowerPoint-rendered preview or a claim of pixel parity. Existing PPTX-only runs remain available; save a selected revision and explicitly generate again to obtain both formats.

The user deferred DeepSeek setup; no DeepSeek key or provider change is required for this correction. The current GLM provider remains in place. Production uses the existing Vercel renderer URL, not a local renderer. Local automated graph/UI checks use boundary fixtures and local renderer code; deployed renderer evidence is recorded separately after the Git build. The live worker now polls every minute; it previously polled every three days. Phase 10 and acceptance gates remain untouched.

The corrections were pushed as `8822a67` and both production Vercel projects reached READY. Workflow 22 is published with the added PDF Storage node bound to the existing Storage credential. A real hosted renderer check via the existing n8n renderer credential produced a valid 15-slide PPTX and 15-page PDF; see [deployed renderer evidence](phase9/deployed-renderer-followup.json). The local ignored renderer token is stale (401); no live credential change is needed. Temporary test workflow/execution was removed. [Production route checks](phase9/production-followup-check.json) and [live sign-in browser checks](phase9/deployed-browser-followup.json) passed. Full authenticated user generation/edit/download remains unverified.
