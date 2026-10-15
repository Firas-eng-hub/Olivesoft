# Proposal foundation — Phase 1

Implemented 2026-10-15; review and hosted verification pending. Production persistence remains **Supabase PostgreSQL**, with private Supabase Storage planned for files. Docker PostgreSQL is exclusively a disposable test fixture. No hosted SQL, account configuration, n8n publication, generation, or ingestion was performed.

## Boundaries and model contracts

[Typed contracts](../../n8n/contracts/proposals.ts) define all ten requested models: `ProposalRequest`, `CompanyProfile`, `RFPAnalysis`, `Requirement`, `ProposalStrategy`, `SlideContent`, `PresentationDesign`, `ComplianceResult`, `GeneratedArtifact`, and `WorkflowState`. `Proposal` and the shared workflow envelope complete the foundation. Unknown business facts remain nullable; company roles and evidence IDs are explicit. Later-phase contracts are types only: no research, extraction, writing, template seeding, compliance computation, or rendering was added.

[Import-free validation](../../n8n/contracts/proposal-validation.js) validates the implemented commands and initial request. SQL independently validates persisted requests, ownership and transitions. RFP attachment must be `null` in this phase. A supplied template version is a request preference, not an approved or installed template. Revision is immutable at `1`; regeneration/version creation is reserved for the later revision workflow.

[Migration 008](../../db/migrations/008_proposal_foundation.sql) adds:

| Table in `proposal_private` | Purpose |
| --- | --- |
| `proposals` | Owner FK to `auth.users`, immutable request snapshot, scoped create key/hash, status, revision and timestamps |
| `jobs` | One logical foundation task per proposal; persisted state/stage, three-attempt budget, fencing token, five-minute lease, checkpoint and bounded diagnostic |
| `command_keys` | Durable queue/retry replay aliases scoped to owner; keys cannot be reused for another proposal/operation |
| `events` | Transactional state-transition history |
| `artifacts` | Owner/proposal FK, revision, kind, private bucket/path, MIME, size, checksum and verification metadata; no file is generated or registered by Phase 1 |

The service/repository layer is `public.proposal_foundation_api(actor, operation, input)`, called by the authenticated n8n repository node in one SQL transaction. Private helper functions validate and serialize persisted data. All public service/worker functions use invoker rights and revoke execution from `PUBLIC`, `anon` and `authenticated`. Direct authenticated reads are owner-filtered by RLS; clients have no mutation grants. The private schema must remain outside Supabase's exposed PostgREST schemas. Backend credentials are trusted and must stay in n8n.

The existing `pipeline_jobs` patterns are reused: durable acceptance, scoped uniqueness/advisory locking, fenced leases, checkpoints and bounded attempts. New tasks are stored privately rather than added to that table: `08_read_api.json` lists legacy jobs without individual ownership, and the active runner routes existing proposal jobs into generation. Using those paths would expose private requests/metadata or start work beyond Phase 1. No existing workflow/table was changed and no parallel generation worker was introduced. Later orchestration can connect to these private tasks after explicit authorization and ownership review.

## Identity and API

The dashboard [proposal route](../../dashboard/app/api/proposals/route.ts) and [transport proxy](../../dashboard/lib/proposal-proxy.ts) use the existing server-side n8n configuration. New flag `OLIVESOFT_N8N_PROPOSAL_FOUNDATION=1` enables this route independently of the legacy proposal-generation flag. With the flag unset, it returns 503 and makes no upstream call. Existing demo and team-password routes are unchanged.

Every new request needs an **individual Supabase access token** in `Authorization: Bearer …`. The dashboard sends that token and its server-only `api-key` to n8n. n8n calls the project's fixed `GET /auth/v1/user` endpoint, using a separate `apikey` credential; it accepts only HTTP 200 with a valid user UUID and explicit `is_anonymous: false`. Anonymous users, missing/invalid tokens and Auth outages fail closed before SQL. The actor comes exclusively from that verified response. Body fields cannot set owner, state, worker token, or completion. A team password alone cannot access these records.

This follows Supabase's [server-verified user lookup](https://supabase.com/docs/reference/javascript/auth-getuser) and [RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security), checked 2026-10-15. No JWT is decoded and trusted locally; no new login UI or auth provider is installed. Existing Supabase users can call the API with their valid access tokens after the deployment steps below. Token issuance/account onboarding and a connected UI remain unverified hosted dependencies.

| Dashboard API | n8n command | Outcome |
| --- | --- | --- |
| `GET /api/proposals?limit=50&offset=0` | `list` | Owner-only list, stable created-time/UUID order; limit 1–100, offset 0–100000 |
| `GET /api/proposals?id=UUID` | `get` | Owner-only persisted snapshot, including jobs/artifact metadata |
| `POST /api/proposals` with command below | `create` | 201 on first persistence; identical scoped key/body returns 200; conflicting body returns 409 |
| `POST /api/proposals` with `queue` | `queue` | Draft → queued, 202 after transaction; replay returns 200 |
| `POST /api/proposals` with `retry` | `retry` | Failed → queued, same task/checkpoint/attempt budget; replay returns 200 without requeueing again |

Example create body (synthetic identities):

```json
{
  "operation": "create",
  "input": {
    "idempotencyKey": "caller-stable-create-key",
    "request": {
      "schemaVersion": 1,
      "title": "Example tender response",
      "clientName": "Example buyer",
      "bidderName": "Example bidder",
      "language": "en",
      "desiredSlideCount": 10,
      "templateVersion": "unapproved-v1",
      "instructions": "",
      "rfpArtifactId": null
    }
  }
}
```

Queue/retry body: `{"operation":"queue","input":{"proposalId":"UUID","idempotencyKey":"caller-stable-queue-key"}}`. Use `retry` with a new stable key for a failed task. POST commands are transport operations, not a UI or ingestion API. Responses contain actual persisted state and no percentage or simulated timers. Foreign and nonexistent IDs both return 404; invalid input 400; invalid transitions/key conflicts/retry exhaustion 409; unavailable identity/persistence 503. The proxy caps request bytes at 16 KiB and upstream response bytes at 2 MiB, rejects redirects and sanitizes unexpected upstream failures to 502. Large lists may need smaller limits when requests include long instructions.

## State and worker foundation

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> queued: owner queues
  queued --> running: privileged claim
  running --> failed: fenced failure or exhausted expired lease
  failed --> queued: owner retries within budget
  running --> running: expired lease reclaimed with new token
  running --> foundation_ready: fenced initialization complete
```

`claim_proposal_foundation_job(job_id)` is worker-only. It returns the existing `{schema_version, job_id, lead_id, operation, input, result, warnings}` envelope with proposal identity and the private lease token in `result`; `lead_id` is null because new private proposals are not implicitly linked to legacy shared leads. Parent then job row locks prevent double claims and deadlocks with retry/completion. Reclaiming an expired lease increments the same three-attempt budget and replaces its token; exhausted expired tasks become failed visibly.

`finish_proposal_foundation_job(job_id, lease_token, success, error)` permits completion/failure only for an active unexpired token. Success writes the fixed initialization checkpoint and `foundation_ready` atomically. Failure requires `{code,message}` with bounded lengths. Completion cannot be rewritten and stale workers cannot commit. All retries reuse the logical task. `foundation_ready` means initialized contracts/state only: it is **not** `proposal_ready`, generated slide content, or a downloadable artifact.

There is deliberately no scheduled worker in this phase. Queuing persists genuine pending work until a later authorized orchestrator claims it. Worker calls were exercised only with synthetic requests in disposable tests; they are not browser operations.

## Artifact storage strategy

Use a separate **private** bucket `olivesoft-proposal-private`; do not reuse public/demo files or the legacy team-wide `olivesoft-proposals` signing API for user-private content. Object keys are constrained to `<owner UUID>/<proposal UUID>/1/<artifact UUID>`. Metadata uses stable IDs, checksum, byte count and verification timestamp. No public or expiring URL is stored as identity.

The bucket is not provisioned and the artifact table remains empty in application use. Secure upload, content validation and file registration arrive with their authorized phases. Before enabling them, provision the bucket as private, allow only the documented MIME/size bounds, and implement owner-checked upload/sign/download with no broad authenticated Storage policies. Phase 1's RLS and composite FKs already prevent cross-owner artifact metadata access and mismatched ownership. Null `verified_at` must never be presented as a checked file. Current team download routes cannot discover these private artifacts.

## Review and Supabase deployment handoff

1. Review 008 against the hosted Supabase schema and role grants. It is additive and does not modify the legacy tables/functions or depend on the uncommitted hosted matching fixes. Confirm `auth.users.id`, `auth.users.is_anonymous`, `auth.uid()`, and `anon`/`authenticated` roles exist. Apply the reviewed migration through Supabase's SQL Editor as the migration administrator; local Docker is not a production database. Do not reset shared volumes or migrate legacy records into an owner implicitly. This migration is applied once, not a repeatable reset script.
2. Import [16_proposal_foundation.json](../../n8n/workflows/16_proposal_foundation.json) inactive. Bind `POST proposals` to existing `OLIVESOFT_N8N_UPLOAD_API_KEY` Header Auth (`api-key`). Bind `Verify Supabase user` to a dedicated **existing or manually created** `OliveSoft Supabase Auth` Header Auth (`apikey`, a project publishable/anon key). This is not the Storage secret. Bind the repository node to `Postgres account` pointing to Supabase. Credential values stay out of exports and Git. Azure `$env` expressions are not used.
3. The n8n Postgres backend must have invoker access to the private tables/functions and Auth users needed by the service. With the existing privileged `Postgres account`, verify access; if using a restricted login, grant only the service requirements. Browser roles must not receive service/worker EXECUTE or table mutation privileges. A separate worker login should receive claim/finish rights only when a worker is introduced. Do not expose SQL RPC with a caller-selected actor to browsers.
4. Keep all execution-data saving disabled as exported, and never pin bearer tokens in n8n. Graph validation passed with one generic-credential setup warning: the MCP credential-creation path expects templated auth for **new** generic credentials. This export does not create credentials through MCP; bind an existing Header Auth credential in the n8n UI as above. Token forwarding has a fixed HTTPS destination and redirects disabled.
5. After reviewed publication, verify the production webhook `/webhook/olivesoft/v1/proposals` using two real test accounts: create/list/read, foreign reads/queue/retry, invalid bearer, concurrent replay and pending-state readback. Record execution IDs without persisting tokens. Then enable the dashboard foundation flag and redeploy. Keep legacy generation flags gated; no schema import or active workflow listing counts as a live run.

## Reproducible checks

```bash
# Existing TypeScript compiler; no new framework/dependencies.
cd dashboard
npm run typecheck
npm run build
cd ..
node --test --test-isolation=none dashboard/tests/proposal-proxy.test.cjs n8n/tests/proposal_foundation.test.js
node n8n/tests/opportunity_scan.assertions.js
# Docker only for disposable tests; uses an already available image, no network/volume/port.
bash db/tests/run_proposal_foundation.sh
```

The SQL script creates its own PostgreSQL 16 Alpine container and removes only that container on exit. It applies 006/007 and their existing assertions, rolls back the 006 assertion data because 007 requires an empty fixture, then applies 008 and tests service ownership, RLS, invalid requests, replay, legal/illegal transitions, expired/stale tokens and artifact constraints. Eight simultaneous clients each test create, queue and claim; retry exhaustion and checkpoint truth are checked. Auth is a minimal synthetic fixture, not a running Supabase Auth service. This proves database behavior locally, not hosted authentication or deployment readiness.

The development exporter `node n8n/scripts/export_proposal_foundation.js` deterministically regenerates the credential-free JSON. Its import-free validator is embedded verbatim and checked for drift by tests. No AI/MCP token or npm import is required in production Code nodes.
