# Canva round-trip (Phase 8 / execution plan Step 11)

**Status (2026-11-03):** live. Migration 032 is applied, workflow `28_canva` (`5WSlRtSK5wFjkBoF`) is published with the OAuth2 credential `canva`, and the dashboard shows the controls. The first real import (2026-11-03 12:01 UTC) created the design in Canva but the workflow then failed with `CANVA_REQUEST_FAILED`: n8n Code nodes have **no `URL` constructor** (`URL is not defined`, probed live), which the edit-link check used. Fixed by `canvaUrl()` in the contract and patched into the live workflow (ten Code nodes, same text as the repo export). A regression test now runs the contract and every Code node with `URL` and `URLSearchParams` hidden. **Scenario D (edit, close the window, changes appear) and Scenario E (revoked credential) still need a live run.**

**Detecting edits made in Canva (migration 033, applied to Supabase and added to the live workflow 28 on 2026-11-03):** Canva has no webhook for personal designs, so the dashboard asks. `GET /api/leads/[id]/canva?check=1` makes n8n read the design (one `GET /v1/designs/{id}`) and compare Canva's own `updated_at` (Unix seconds) with `canva_designs.remote_updated_at`, recorded when the design was imported and again just before every export. When Canva is newer the panel shows "Canva has newer changes than this preview" and turns **Mettre à jour depuis Canva** into the primary button; one click runs the sync. The panel checks every 15 seconds while the tab is visible, when the tab regains focus, and four more times in the 16 seconds after the Canva window closes (Canva saves a moment after an edit). A link refresh keeps the baseline, so edits made before the link was renewed still show as pending. Nothing is claimed without a baseline: a design opened before this feature answers `remoteKnown: false` and the panel says changes are not tracked yet until the next update from Canva records one. In the live workflow the two new Code nodes embed only the three contract functions they use, and `Verify design` carries the patched function; the repo export embeds the whole contract in every node, so a future full re-import aligns them. Unknown: whether Canva's export itself bumps `updated_at`; if it does, the first check after a sync would show a false change and the baseline must be read after the export instead.

**Window behaviour:** *Modifier dans Canva* opens a separate pop-up window inside the click (so the browser allows it), shows a holding page while the deck is imported, then loads the design in Canva's editor. Canva cannot be embedded in a frame, so a window is the closest to "inside the app". Closing that window does not sync by itself any more: the panel looks for the changes made in it and offers the update button. A blocked pop-up falls back to a link.

## What it does

Under a ready proposal (accepted or draft), the workspace offers:

- **Modifier dans Canva.** n8n imports the current private PPTX into the company Canva account, waits for the import, reads the design back and stores its verified edit link. The panel then shows **Ouvrir dans Canva**.
- **Synchroniser depuis Canva.** n8n exports the design as PPTX and PDF, checks both files, stores them privately as a new artifact revision (`/<revision>/` path, `source='canva'`) and repoints the proposal's current PPTX/PDF to them. The inline preview and both downloads then serve the Canva version. Earlier files stay as history. The compliance review cache is cleared, so the panel shows "Review stale".

Canva is optional. Every failure is recorded as a sanitized `errorCode` on the Canva row; the delivered PPTX/PDF and the delivery state are never touched.

## Canva API facts used (canva.dev, rechecked 2026-11-02)

| Need | Endpoint | Scope | Notes |
|---|---|---|---|
| Import PPTX | `POST /rest/v1/imports` | `design:content:write` | Raw bytes, `Content-Type: application/octet-stream`, `Import-Metadata: {"title_base64","mime_type"}` (title ≤ 50 chars). 20 req/min per user |
| Import status | `GET /rest/v1/imports/{jobId}` | `design:content:write` | `in_progress` / `success` with `result.designs[]` (usually one; large imports split) / `failed` |
| Design and edit link | `GET /rest/v1/designs/{id}` | `design:meta:read` | `urls.edit_url` is valid 30 days and only for the requesting user |
| Export | `POST /rest/v1/exports` `{design_id, format:{type:"pptx"\|"pdf"}}` | `design:content:read` | 75 exports per 5 min and 500 per day per user. `license_required` if the design uses premium content the account lacks |
| Export status | `GET /rest/v1/exports/{id}` | `design:content:read` | `job.urls[]`, download links valid 24 h on `export-download.canva.com` |
| Token check | `GET /rest/v1/users/me` | none | Used once for the credential check |

OAuth: authorization code with PKCE (S256), authorize `https://www.canva.com/api/oauth/authorize`, token `https://api.canva.com/rest/v1/oauth/token` with client Basic auth. Access tokens last about 4 hours. **Refresh tokens are single-use and rotate.** A private integration requires Canva Enterprise; this project uses an unreviewed public integration owned by the company account.

## Configuration (done 2026-11-02)

1. Canva Developer Portal: integration with the three scopes above and the n8n callback `https://<n8n host>/rest/oauth2-credential/callback` as redirect URL.
2. n8n: generic **OAuth2 API** credential named **`canva`** (grant type PKCE, the two URLs above, scope `design:content:read design:content:write design:meta:read`, authentication Header), connected with the company Canva account. Only the name is recorded here.
3. Check: a temporary inactive workflow called `GET /v1/users/me` through `canva` and got **HTTP 200 with a team user**. The workflow was deleted afterwards. No design was created.

## Implementation

- [n8n/contracts/canva.js](../../n8n/contracts/canva.js): import-free functions inlined into the Code nodes: request builders for import/export, result parsers (split imports and multi-file exports are refused), verified `https://www.canva.com/design/…` edit links, an import-free SHA-256 and file signature checks, and bounded retry decisions. An ambiguous POST (timeout/5xx) is never repeated automatically.
- [db/migrations/032_canva_designs.sql](../../db/migrations/032_canva_designs.sql): `proposal_private.canva_designs` (RLS, backend-only) and `public.canva_api(actor, proposal, operation, input)`.
  - `get/open/sync` claim a 10-minute lease. Only **one live Canva run at a time across all proposals**, because the shared credential's refresh token rotates.
  - `open` returns a fresh current design without a run, re-reads an old link (`refresh`), resumes polling an interrupted import of the same PPTX (`poll`) or imports again (`import`). An import whose POST outcome was unknown is never resumed as a poll.
  - `sync` requires a design made from the current files. A regeneration during the sync makes it fail with `CANVA_SYNC_STALE` instead of overwriting newer files.
  - Artifacts accept revisions above 1 under `/<revision>/` with `source in ('generated','canva')`.
- [n8n/scripts/export_canva.js](../../n8n/scripts/export_canva.js) generates [28_canva.json](../../n8n/workflows/28_canva.json): webhook `POST /webhook/olivesoft/v1/proposals/canva`, workspace identity from 16, answers 202 before any Canva call, then polls with 3-second waits. Deploy bindings by node: Canva HTTP nodes → `canva`, Storage nodes → `OliveSoft Supabase Storage`, Postgres → `Postgres account`, webhook → the existing webhook header auth.
- Dashboard: [canva route](../../dashboard/app/api/leads/[id]/canva/route.ts), [lib/canva-proxy.ts](../../dashboard/lib/canva-proxy.ts) (transport only; only https Canva design links reach the browser) and [CanvaActions.tsx](../../dashboard/components/workspace/CanvaActions.tsx). The download proxy now accepts any positive revision folder.

## Tests (local, 2026-11-02)

- `node --test n8n/tests/canva.test.js`: 8/8 (export parsing, SHA-256 against `node:crypto`, signatures, retry rules).
- `db/tests/032_canva_assertions.sql`: leases, busy refusal, resume, refresh, revision repointing, history, stale sync, browser-role denial. Passed alone and after the full 006–029 chain.
- `n8n/tests/canva.integration.js`: runs the exported graph against disposable PostgreSQL with Canva and Storage doubles: open, no-op reopen, sync to revision 2 with matching digests, replay, revoked token (401), split import, unknown POST then explicit retry. Docker runner: `bash db/tests/run_canva.sh`. Without Docker, use a local throwaway cluster: `OLIVESOFT_CANVA_PG_PORT=<port> node n8n/tests/canva.integration.js`.
- `dashboard/tests/canva-proxy.test.cjs` plus the revision-folder download test; dashboard typecheck and production build.

These use doubles. They prove neither that Canva accepts our PPTX nor that Canva's export keeps the layout.

## Rollout and acceptance (each step needs the user's go-ahead)

1. Apply 032 to Supabase (after main's 030/031) and read back the table, function grants and the relaxed artifact checks.
2. Import `28_canva`, bind the credentials above, publish, and check that the production webhook returns 403 without the API key.
3. Set `OLIVESOFT_N8N_CANVA=1` in the dashboard's Vercel project and deploy.
4. **Scenario D:** accepted proposal → Modifier dans Canva → edit one slide title → Synchroniser → the preview and both downloads show the edit, and the DB shows revision 2 with `source='canva'`. Record the IDs in `docs/proposal-generator/phase8/canva-live.json`.
5. **Scenario E:** disconnect `canva` in n8n → Modifier dans Canva shows the authorization error inline, and the PPTX/PDF still download.
6. Compare representative imported pages (cover, table, timeline) with the PPTX for font and layout drift before calling the round-trip accepted.

Known limits: a regeneration or slide revision after a sync replaces the Canva files with a fresh render, and the old design then reads "out of date" until it is opened again. Edit links expire after 30 days and are refreshed on open. Files over the dashboard function's response limit may not download through Vercel.
