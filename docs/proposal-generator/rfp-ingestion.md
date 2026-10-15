# RFP ingestion and analysis — Phase 2

Implemented locally on 2026-10-15; review and hosted verification pending. This phase adds upload, extraction, analysis and an initial response mapping to the [Phase 1 foundation](foundation.md). It does not research companies, generate content/slides, assess bidder capabilities, or start the legacy proposal pipeline.

## Supported documents and analysis behavior

The supported format is **UTF-8 `.txt`, `text/plain`, 1–262144 actual bytes**. An optional `charset=utf-8` MIME parameter is accepted. Multipart uploads, PDF, DOCX, archives, OCR, HTML and other encodings are unsupported and rejected. Convert source documents to text manually before uploading; this conversion was not implemented or tested here. The official [n8n Extract From File documentation](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.extractfromfile/) exposes other extraction formats, but that capability alone does not establish this workflow's format support.

The [import-free service](../../n8n/contracts/rfp-analysis.js) validates measured bytes, MIME/extension agreement, a conservative ASCII basename, metadata, UTF-8 round trips and control characters. It rejects common disguised binary/document signatures, empty text, more than 4000 split lines and individual lines exceeding 4000 characters. Analysis JSON is bounded to 1.5 MiB before Storage; SQL independently caps persistence at 2 MiB. Large/complex sources can fail analysis visibly and never register an artifact as successfully analyzed.

`conservative-sections-v1` is a deterministic analysis **service**, with no language-model provider or autonomous tools. It recognizes English/French headings and explicit field labels for objectives, technical/mandatory requirements, evaluation criteria, dates, deliverables and constraints. It copies source wording rather than paraphrasing or inventing facts. Requirement obligation is `true` for explicit mandatory language/mandatory headings, `false` for explicitly optional language, and `null` when unspecified. Every requirement and extracted fact carries source IDs.

Citations contain artifact ID, exact line excerpt, section and line numbers. Page is `null` for ordinary text; explicit form-feed characters (`\f`) establish page boundaries, with line numbering restarting per page. These are text-file pages, not inferred PDF pages. Headers are represented by citation section labels. Unrecognized body lines are retained with `unclassifiedSourceIds` and a review warning. This is a conservative baseline, not exhaustive semantic understanding of arbitrary procurement prose, tables or multiline requirements.

Only one unambiguous, explicitly labelled, valid ISO submission date is normalized into `deadline`. Other dates remain quoted facts; conflicting, missing, impossible or unresolved submission dates produce `null` and an unknown. Budget remains `null`; original budget wording is retained and amount/currency confirmation is explicitly requested. Dates without a stated time/timezone do not gain an invented time. Evaluation scores remain quoted text rather than inferred weights.

Uploads are always untrusted data. No uploaded text is evaluated, interpolated into SQL, sent to a model, used as a URL, or allowed to choose tools, credentials, workflow transitions or storage paths. A heuristic flags suspicious instruction lines and retains them as quarantined evidence, excluding them from extracted facts/requirements. This heuristic is not the security boundary: instruction execution is absent even when a malicious line evades detection. The heuristic can flag legitimate wording and requires human review. Any future model-backed analysis or writing must re-establish its own instruction/data boundary; this phase does not prove a future agent safe.

The typed `RequirementResponseBaseline` creates one entry per requirement with `Requires User Input`, `response: null` and `slideIds: []`. This is an unassessed mapping schema, not Phase 9 coverage assessment. No bidder qualifications, prices or compliance claims are inferred.

## API and persistence

Create a proposal with the existing authenticated foundation API, then:

```bash
# Supply an individual Supabase user access token through the caller's environment.
# PROPOSAL_ID must be an existing proposal owned by that verified user.
curl --request POST 'http://localhost:3000/api/proposals/rfp' \
  --header "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  --header 'Content-Type: text/plain; charset=utf-8' \
  --header "X-Proposal-Id: ${PROPOSAL_ID}" \
  --header 'X-Rfp-Filename: tender.txt' \
  --header 'Idempotency-Key: caller-stable-rfp-key' \
  --data-binary @n8n/tests/fixtures/rfp/representative.txt
```

Run this example from the repository root with the dashboard running separately. The [dashboard route](../../dashboard/app/api/proposals/rfp/route.ts) and [proxy](../../dashboard/lib/rfp-proxy.ts) only transport bounded bytes and explicit headers. They need server-side `OLIVESOFT_N8N_RFP_INGESTION=1` plus existing n8n origin/API-key configuration. Leave the flag unset until hosted checks pass. The foundation flag must also be enabled to use its dashboard create/read APIs. User interface work remains Phase 7.

The production n8n endpoint is `POST /webhook/olivesoft/v1/proposals/rfp`, protected by the existing server-only `api-key`. It verifies the individual's bearer token against the fixed Supabase Auth endpoint, rejects anonymous/malformed/unavailable identities and obtains the actor exclusively from that response. A team password cannot substitute for individual ownership. SQL denies foreign/nonexistent proposals with the same 404 before any Storage write.

[Migration 009](../../db/migrations/009_rfp_ingestion.sql) adds a private ingestion record with original text, SHA-256 over exact UTF-8 bytes, stable artifact ID, filename, analysis, real status, bounded attempts and fenced lease. It provisions `olivesoft-proposal-private` as a private, TXT-only bucket with a 256 KiB per-file limit if absent; an existing bucket's configuration is preserved, and a public bucket aborts migration. Every reservation rechecks the private flag. No browser Storage policies are created. Backend credentials must be able to read Storage bucket metadata.

One immutable RFP is allowed per proposal revision. The original proposal request/hash stays unchanged; the attachment is exposed as `rfpIngestion.artifactId` and as a registered `rfp` artifact. Do not interpret the initial `request.rfpArtifactId: null` as the current attachment pointer. Existing `GET /api/proposals?id=UUID` includes the safe `rfpIngestion` snapshot with analysis/status, excluding raw text and lease tokens. The proposal's foundation status/jobs are unchanged. Prefer individual reads or small list limits for large analyses because the existing proxy caps responses at 2 MiB.

Identical filename/key/bytes replay returns 200 without another Storage write; first success returns 201. Different key/filename/content for that revision returns 409. An active lease returns 409 `INGESTION_IN_PROGRESS`; callers should read persisted state. Failed or expired work can be retried with exactly the same request, within three attempts. Leases last five minutes; stale workers cannot finalize. Changing the source requires a later, explicitly authorized revision mechanism.

Storage uses backend Header Auth and the fixed object key `<owner>/<proposal>/1/<artifact>`. Retry upserts use the same immutable bytes/path. Only a 200/201 Storage response confirming the expected `Key` permits finalization. SQL revalidates exact source excerpts, requirement/fact quotes, source references, mapping identity and unassessed status before atomically registering metadata and persisting analysis. The hash is computed from the validated upload, not a filename or declared content length. `verifiedAt` records validated ingestion and Storage acknowledgement; it is not an independent stored-object download/checksum audit or a malware scanner result.

Storage and SQL are separate transactions. A crash or rejected finalization after a successful object upload can leave an unregistered private object. A same-request retry reuses its path. Retry exhaustion is visible; an administrator can inspect failed records and clean only confirmed orphan paths. No automatic deletion of shared objects, scheduler or invented progress was added. Ingestion failures use bounded generic diagnostics; raw upstream SQL/Auth/Storage errors and tokens never reach API responses.

## Sample output

The [representative synthetic RFP](../../n8n/tests/fixtures/rfp/representative.txt) produces five requirements, three quoted evaluation criteria, two deliverables, deadline `2026-12-01`, unknown budget and one unclassified background line. The [full structured fixture](../../n8n/tests/fixtures/rfp/representative.analysis.json) uses a clearly synthetic artifact ID and fixed timestamp; it is not a hosted execution artifact. Selected fields:

```json
{
  "method": "conservative-sections-v1",
  "requirements": [{
    "id": "req-1",
    "text": "The portal must support French and English.",
    "mandatory": true,
    "category": "technical",
    "sourceIds": ["src-2"]
  }],
  "sources": [{
    "id": "src-2",
    "documentId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "page": null,
    "section": "## Technical requirements",
    "lineStart": 5,
    "lineEnd": 5,
    "excerpt": "The portal must support French and English."
  }],
  "deadline": "2026-12-01",
  "budget": null,
  "responseMapping": [{
    "requirementId": "req-1",
    "sourceIds": ["src-2"],
    "status": "Requires User Input",
    "response": null,
    "slideIds": [],
    "note": "Response not assessed in Phase 2."
  }]
}
```

## Validation and hosted handoff

```bash
node n8n/scripts/export_rfp_ingestion.js
node --test --test-isolation=none dashboard/tests/proposal-proxy.test.cjs dashboard/tests/rfp-proxy.test.cjs n8n/tests/proposal_foundation.test.js n8n/tests/rfp_ingestion.test.js
bash db/tests/run_rfp_ingestion.sh
cd dashboard
npm run typecheck
npm run build
```

The SQL script creates/removes only its task-owned PostgreSQL 16 container, without mounts, shared volumes, ports, production accounts or credentials. It applies 008 and its regression assertions, a minimal local Storage metadata fixture, then 009. The graph harness executes the actual exported Code-node bodies, branches and SQL, including representative and malicious uploads, owner denials, replay/conflicts, measured SHA-256, private-bucket enforcement, storage failure/retry, fencing, retry exhaustion and rejected invented quotes. Auth and Storage responses are explicit local fakes. The role assertions test denial of raw text/token reads, forged actor calls and finalization from browser roles. This does not run a real n8n task runner or Supabase Auth/Storage.

Before enabling:

1. Review 008/009 and apply them to hosted Supabase. Keep `proposal_private` outside exposed PostgREST schemas. Confirm browser service-function/mutation grants are absent and existing broad Storage policies do not grant access to this private bucket. The migration does not audit or rewrite policies belonging to other features.
2. Import [workflow 17](../../n8n/workflows/17_rfp_ingestion.json) inactive. Bind `POST RFP` to the existing `api-key` Header Auth credential, `Verify Supabase user` to `OliveSoft Supabase Auth` (`apikey`, publishable/anon key), the two SQL nodes to `Postgres account`, and `Store private source` to `OliveSoft Supabase Storage` (backend Authorization header). Values remain in n8n credentials, never exports or browser variables. No `$env` expressions or npm imports are used in production nodes.
3. Confirm the deployed webhook binary option/helper, Code-node runtime and node versions execute correctly on Azure. Official [Webhook source](https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/Webhook/Webhook.node.ts) and the repository's binary ingestion patterns informed the export; that is not hosted version validation. Check production path collisions, publish this new path, and keep execution-data saving disabled. Never pin real user bearer tokens.
4. Record a production upload, Storage object readback/checksum, persisted analysis, same-request replay, unauthorized second-user access, invalid token and failed-storage recovery using real test accounts. Confirm the bucket is private and guessed/direct object access is denied. Only then enable the dashboard ingestion flag and redeploy.

Hosted migration, workflow binding/publication, real Auth/Storage/two-account checks and deployment remain unverified. PDF/DOCX/OCR and general semantic model analysis are unsupported. Phase 3 remains unstarted and requires separate authorization.
