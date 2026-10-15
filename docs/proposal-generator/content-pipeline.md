# Phase 4: proposal strategy and content pipeline

Status: implemented locally, awaiting review. Workflow `19_proposal_content` is an **inactive, credential-free export**. No hosted migration, publication or real model execution is claimed. Supabase is production; PostgreSQL containers are disposable tests only. See [plan.md](../../plan.md#phase-4) and [sample structured proposal](../../n8n/tests/fixtures/content/representative.proposal.json).

The central n8n workflow requires persisted Phase 2 RFP analysis and separate Phase 3 client/bidder profiles. It does not rerun research: those independent inputs can be prepared in either order before generation. It freezes their current snapshots on the first successful claim, then runs a strategist and writer with the existing GLM/OpenAI-compatible model pattern. Neither agent has tools, memory, raw upload bytes, user instructions, assets, credentials or lease tokens. A bounded evidence catalog is their only factual input. Company facts require a confirmed identity and role-specific supporting sources. Source registries remain untrusted data.

Strategy chooses and orders objectives, requirements and proposed actions. Writing selects evidence and sequence using approved editorial headings. This is **extractive authoring**, not unrestricted narrative generation: exact source excerpts, attributed company claims, and explicitly proposed action phrases produce concise content. Arbitrary model prose is rejected. This limits expressiveness, but prevents fabricated prices, certifications, staff, capabilities or delivery promises from becoming published claims. A requirement's presence is not proof that the bidder meets it. Every response remains `Requires User Input`; detailed compliance judgments and user-controlled revisions belong to Phase 9.

The runtime contract is embedded verbatim from [proposal-content.js](../../n8n/contracts/proposal-content.js) into Code nodes; no npm imports execute in n8n. [proposals.ts](../../n8n/contracts/proposals.ts) defines strategy/writer selections, structured output and content state handoffs. Output preserves `{schema_version, job_id, lead_id, operation, input, result, warnings}`. The result contains actual content-job state, checkpoint, structured strategy/slides, requirement representation, source registry and timestamped execution trace.

## API and persistence

Use the published production endpoint after deployment: `POST /webhook/olivesoft/v1/proposals/content`. Header Auth uses the existing internal `api-key`; `Authorization: Bearer <individual Supabase access token>` is verified with Supabase Auth. Actor identity comes only from that successful non-anonymous user response. Never expose the internal key to a browser. This phase adds no dashboard route or creation UI.

```json
{"operation":"run","proposalId":"<owned proposal UUID>","idempotencyKey":"unique-content-key-01"}
```

`get` takes only `operation` and `proposalId`. `retry` uses the same proposal ID and original key. Keys are unique per owner across proposals. Malformed commands return 400, unknown/foreign proposals 404, unavailable Auth 503, missing dependencies or conflicting keys 409. A completed replay returns the same persisted result with no model calls. An in-flight duplicate returns 202 with real persisted state. An initial run waits for the content pipeline and returns 200 on completion; this is not an asynchronous queue acknowledgment. If a proxy/client times out, poll `get` before retrying. Failed/expired work requires explicit `retry`; no scheduler is installed.

[Migration 011](../../db/migrations/011_proposal_content.sql) adds a private `content_runs` table and invoker-rights backend functions. It reuses the existing owner checks, parent-row locking, idempotency, five-minute leases, fencing tokens and three-attempt recovery pattern. Content jobs are separate from Phase 1's placeholder foundation jobs, preserving those APIs and their `foundation_ready` meaning. Read actual content status from this endpoint; the legacy proposal snapshot continues to report its foundation status. Browser roles cannot read the frozen context/tokens or call worker functions. Backend DB credentials need the same trusted privileges used by existing private proposal workflows; do not grant these functions to `anon` or `authenticated`.

Stages are `strategy → writing → checking → content_ready`, with `failed` explicit. Validated strategy and writing outputs persist before the next stage. Retry reuses frozen inputs and any validated strategy checkpoint; writing is regenerated. Fencing rejects stale or expired workers. Each agent is limited to one iteration, two node attempts, a 40-second model timeout and no nested model retries. Workflow timeout is 240 seconds, below its lease. Model-format/content-validation failures are recorded with a fixed sanitized error; they require an explicit job retry rather than an unbounded repair loop. SQL outages or process termination can leave a running lease: `get` exposes its persisted stage, lease expiry and explicit retry eligibility, and an explicit retry can reclaim it after five minutes. No provider exception text or credential is persisted in the trace.

Input changes do not silently change a retry. A different generation key conflicts with the existing run for this revision. Explicit revision/regeneration support remains later work.

## Bounded content checks

The catalog caps 400 items, 90,000 JSON characters and 4,000 characters per source-backed item. Model outputs cap 100,000 characters. Checks reject invented/duplicate IDs, missing requirements (including every mandatory requirement), cross-role identities/sources, quarantined references, unsupported excerpts, arbitrary fields, non-JSON output, unused strategy objectives/actions, over 60 slides, over five body lines, and over 65 body words per slide. A small instruction-pattern denylist supplements the closed output vocabulary; it is not a claim of general prompt-injection detection.

Long evidence excerpts are shortened to 24 words with an ellipsis for display. Full text and source IDs remain alongside each body item; the output warns when shortening occurs. Original evidence language is preserved; editorial headings and pending-response labels follow English/French request language. Desired slide count is advisory, with mismatches visible. General qualifications/pricing always require owner confirmation. Missing identity/brand metadata and extraction warnings remain visible.

There is no slide layout, template resolver, font/color decision, logo placement, PPTX/PDF, Canva, visual QA, email draft or tender submission. `checks.visualQA` is explicitly `not-performed`.

## Setup and verification

1. Review and apply migrations 008–011 to the intended Supabase schema; 009 depends on Supabase Storage. Validate migrations on a disposable database first. Never reset shared volumes.
2. Regenerate with `node n8n/scripts/export_proposal_content.js` and import `n8n/workflows/19_proposal_content.json`.
3. Bind the webhook to the existing internal Header Auth credential; bind `Verify Supabase user` to the existing `OliveSoft Supabase Auth` Header Auth (`apikey`). Bind all SQL nodes to `Postgres account`. Bind both model nodes to the existing Z.ai OpenAI-compatible credential with its configured provider base URL; model ID is `glm-5.3`, matching the existing research export. Do not create an OpenAI-default credential for a Z.ai model. Verify model availability/quota at deployment.
4. Retain disabled success/error/manual execution storage, disabled highlighted agent data and disabled streaming. Tokens exist transiently during Auth validation and must not enter saved executions.
5. Publish only after binding, then record real two-account denials, sourced model output, failure/retry and persistence readback. Local mocks do not satisfy these hosted gates.

n8n node configuration and full SDK graph validation passed during development (31 executable/model nodes). The SDK emitted one generic-auth setup warning because the credential-free graph lacks bindings; reuse the existing Header Auth credential as above. Nothing was created or published on hosted n8n.

Commands:

```bash
node --test --test-isolation=none n8n/tests/proposal_content.test.js
bash db/tests/run_proposal_content.sh
./dashboard/node_modules/.bin/tsc --noEmit --skipLibCheck --target ES2022 n8n/contracts/proposals.ts
```

The database runner owns one temporary `postgres:16-alpine` container, no host ports or shared volumes; it removes its own anonymous volume on exit. Integration executes the exported Code/If/Postgres graph against real SQL with mocked Auth/LLM, including dependency denial, owner denial, replay, eight concurrent claims, invalid stage transitions, stale fences, checkpoint reuse, three-attempt cap and SQL-outage recovery. It writes temporary evidence to `/tmp/olivesoft-phase4-evidence.json`. The [committed local trace](content-local-evidence.json) records the actual disposable-database run. The committed sample is synthetic fixture output, not a real provider or hosted run. No visual-quality claim follows from these checks.
