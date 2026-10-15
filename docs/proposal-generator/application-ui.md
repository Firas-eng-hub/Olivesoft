# Phase 7 application workspace

Implemented locally on 2026-10-15; acceptance is pending. Phase 8 has not started.

Open `/proposals` from the existing dashboard's **Create private proposal** link. The new workspace creates a private request, uploads a supported RFP, explicitly requests generation, displays saved backend states and history, and downloads a checked PPTX through an authenticated server proxy. Existing shared opportunity/demo behavior is preserved.

## User flow

1. Sign in with your account email and password. The server exchanges those credentials with the existing Supabase Auth project and stores the signed session in an HttpOnly, Secure (production), SameSite=Strict, host-only cookie scoped to `/api/proposals`. The browser receives no access/refresh token in JSON and never needs a raw-token field. The shared team password does not replace per-account ownership. Existing confirmed accounts are required; no account is silently created. Sessions expire according to Supabase and require sign-in again; no refresh token is stored.
2. Enter title, target client, bidder, English/French, desired slide count, template and instructions. Select a nonempty UTF-8 `.txt` RFP of at most 256 KiB with a simple filename. PDF/DOCX/OCR are unsupported by the existing ingestion service.
3. Click **Generate Proposal**. The UI creates the persisted request, uploads/analyzes the RFP, then submits the generation action. Interrupted creation keeps its idempotency key and frozen inputs for **Resume same request**. History supports 20 records per page; failed ingestion can be resumed with the original file.
4. Read the real saved RFP/generation state and timestamped trace. Refresh/polling reads the backend; there are no invented percentages, simulated stage timers or automatic retries. A transport timeout instructs status refresh because n8n may still be running.
5. On `ready`, download the PPTX and inspect its saved QA report and warnings. `ready` means stored and structurally checked, **not visually approved or submission ready**. No PPTX slide renderer is available, so no preview/contact-sheet image is fabricated. Canva is explicitly disabled/unconfigured, with no link.
6. Explicitly retry failed/expired generation when the backend permits it (three delivery attempts maximum). **Prepare a new version** copies request fields into a new creation form; it never overwrites a completed proposal or invokes a model by itself. Select/review the RFP and submit to create a separate private proposal. Selective editing/compliance/email are described in the Phase 9 runbook.

The current evidence-only agents retain original-language source quotations. Desired slide count is a preference bounded by evidence requirements. Free-form instructions are saved but are deliberately not executed by the existing agents. The UI states these limitations. Company roles remain separate; generation preserves existing profiles and fills only absent profiles with the existing neutral/unverified fallback. No company facts, prices, qualifications or logos are inferred from the form.

## Backend boundaries

| Dashboard transport | Published n8n endpoint after activation | Responsibility |
| --- | --- | --- |
| Existing `POST/GET /api/proposals` | `/webhook/olivesoft/v1/proposals` | Individual identity, create/list/get |
| Existing `POST /api/proposals/rfp` | `/webhook/olivesoft/v1/proposals/rfp` | Owner check, original TXT storage and analysis |
| `POST /api/proposals/workflow` | `/webhook/olivesoft/v1/proposals/workflow` | Explicit `generate` / `retry` |
| `GET /api/proposals/workflow?proposalId=UUID` | Same, `get` | Owner-scoped proposal plus saved delivery status |
| `GET /api/proposals/download?proposalId=UUID&artifactId=UUID` | Same, `download` | Owner-authorized private signing, then verified binary delivery |

Workflow 22 owns `profiles → content → render → upload → ready` progression. It reuses workflow 19's frozen content, deterministic Phase 5 layout resolution in the Phase 6 renderer, and private Supabase Storage. Business decisions remain in n8n/SQL. Placeholder foundation jobs are not presented as generation jobs.

Migration 012 adds private `delivery_runs`, ten-minute fenced leases, owner-scoped stable keys, three attempts, explicit retries and timestamped traces. A repeated ready/in-flight request returns saved state without model/render/upload calls. Every retry allocates a new immutable artifact UUID/path, preventing a late worker from overwriting a later ready artifact. Metadata is published only after Storage confirms upload; failed/interrupted attempts may leave private unregistered objects requiring later operator cleanup. QA and source-bearing design input are saved privately with the delivery run. Existing content retries retain their original frozen context and checkpoints.

Another account sees the same 404 for foreign/nonexistent proposals and artifacts. Identity comes only from verified non-anonymous Supabase Auth; browser roles cannot execute backend functions or mutate private tables. Downloads never use the legacy shared-team artifact API. The proxy bounds all reads, rejects redirects, checks the exact fixed private-bucket URL and owner/proposal/artifact path, validates byte count and ZIP signature, and computes SHA-256 before sending attachment bytes. It forwards neither user bearer nor internal key to a signed Storage URL. Signed URLs remain server-side.

## Hosted state and setup

**Applied:** migrations 008–012 committed in one transaction on hosted Supabase on 2026-10-15. [Readback and exact migration hashes](phase7/hosted-migrations.json) record nine RLS tables, invoker-rights backend functions with browser execution revoked, private bucket configuration and unauthenticated denial. No Auth users or proposal records were created. Three prior migration hashing expressions now use `pg_catalog.sha256`, preserving bytes/digests while supporting Supabase's `extensions` placement of pgcrypto. The private bucket permits PPTX up to the renderer's 2 MiB limit; TXT validation remains 256 KiB.

**Published:** workflows 16–22 are credential-bound and active in cloud n8n following explicit activation authorization on 2026-10-15. [Activation evidence](phase7/cloud-activation.json) records all seven published version IDs, graph/credential/settings readbacks, collision checks across seventeen pre-existing active workflows and HTTP 403 from all five production webhooks without API keys. [Cloud IDs, links, bindings and readbacks](phase7/cloud-workflows.json) verify node parameters, connections, credentials, canvas groups and execution-data settings against the Git exports. Existing credentials were reused by name; missing `OliveSoft Supabase Auth` was securely created with header `apikey` from the ignored local anon key and restricted to the fixed Supabase hostname. No credential value is present in these exports/evidence. The credential-free Git exports retain `active: false` for safe imports. Publication and unauthenticated denial do not establish authenticated generation success.

Before enabling the application:

1. Review the saved workflows and migration evidence. Deploy the Phase 6 renderer implementation at the configured renderer URL; verify its Header Auth credential and real `design_input` behavior. The historical token mismatch and hosted renderer version are not resolved by local tests or workflow imports.
2. Workflows 16–22 are now published. Their production paths have no collisions, and all five public endpoints reject missing API keys with HTTP 403. Internal adapters 20/21 are active for internal use; delivery 22 calls the renderer HTTP endpoint directly. No generation request was submitted during activation.
3. Verify two real individual accounts, including foreign list/read/action/sign/download denial. Exercise genuine Auth, Storage, GLM and renderer requests and save execution/artifact/checksum evidence. Local Auth/GLM/Storage doubles do not prove those credentials or providers work.
4. Set server-only `OLIVESOFT_SUPABASE_URL` and `OLIVESOFT_SUPABASE_ANON_KEY` using the existing `n8n/.env` project configuration for account sign-in. Set the existing three connection variables plus `OLIVESOFT_N8N_PROPOSAL_FOUNDATION=1`, `OLIVESOFT_N8N_RFP_INGESTION=1`, `OLIVESOFT_N8N_PROPOSAL_DELIVERY=1`. Keep flags off until the reviewed backends are ready. Never expose keys through `NEXT_PUBLIC_` variables. Redeploy/restart to expose the workspace's configured state.
5. Open and render the generated deck in a presentation application; retain structural-only status until visual review and brand approval exist.

## Reproducible checks

```bash
npm run typecheck --prefix dashboard
npm run build --prefix dashboard
node --test --test-isolation=none dashboard/tests/*.test.cjs n8n/tests/*.test.js
npm test --prefix renderer
node n8n/tests/opportunity_scan.assertions.js
bash db/tests/run_proposal_delivery.sh
node n8n/scripts/export_proposal_delivery.js
# Canvas metadata can also be reapplied independently:
node n8n/scripts/group_proposal_workflows.js
```

The disposable runner creates/removes only its task-owned PostgreSQL container and volume. It deliberately places pgcrypto in `extensions`, matching hosted Supabase. It executes the actual exported workflows 19/22 and real local PPTX renderer, while Auth, GLM selections and Storage are explicit doubles. It tests persisted stages, source-bearing metadata, owner/role denial, replay, concurrent claims, upload/render/SQL failures, expired leases, stale fencing, immutable retry paths and retry exhaustion. [Local evidence](phase7/local-evidence.json), [delivered deck](phase7/delivered.pptx), [QA report](phase7/qa-report.json) and [design input](phase7/design-input.json) are synthetic fixtures, not a hosted user proposal.

Optional Playwright browser check: install/provide Playwright externally (no production dependency added), start the built dashboard twice on local ports 3107/3108, then run `PLAYWRIGHT_MODULE=/path/to/playwright node dashboard/tests/proposal-workspace.browser.cjs`. Port 3107 needs the three existing connection variables with **synthetic values** and all three proposal flags set to `1`; port 3108 needs delivery disabled. The script mocks all proposal APIs, checks the real unauthenticated server route separately, and verifies form/create/upload/generation, actual returned states, warnings, explicit retry, no automatic retry, PPTX bytes, new-version safety, account sign-in/sign-out and mobile overflow. Desktop/mobile screenshots are temporary test artifacts. This is UI evidence, not a hosted end-to-end run.

Local manual steps after real services are published: start `npm run dev --prefix dashboard`, visit `http://localhost:3000/proposals`, sign in as account A, upload `n8n/tests/fixtures/rfp/representative.txt`, generate and download. Refresh during generation and after reconnect. Sign in as account B and verify A's proposal/artifact IDs return 404. Review warnings and the deck before reuse. Keep Phase 8 unstarted.

## Account sign-in correction — explicitly requested 2026-10-15

The user requested removal of the raw Supabase-token frontend and reuse of existing environment configuration. Added `/api/proposals/session` for password sign-in, provider-verified session status and sign-out. All proposal proxy routes accept the HttpOnly session cookie and translate it to a server-side bearer; n8n continues verifying the actual non-anonymous user and owner. Explicit bearer API clients remain compatible. Cookie-authenticated writes and sign-in/sign-out require a matching Origin; requests and provider responses are bounded and errors sanitized. Project keys remain server-only in Vercel with no `NEXT_PUBLIC_` prefix. The existing project key successfully read Auth settings (HTTP 200), with email enabled and confirmation required. Seven new session tests plus the prior 57 tests passed; full build/typecheck passed. No live account sign-in, password guessing, user creation or email was performed.
