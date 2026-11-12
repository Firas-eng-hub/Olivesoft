# OliveBranch API reference

Updated 2026-11-04 against pulled source `9b1ea2e`. Contracts describe the repository; the [current-system guide](current-system.md) separately identifies actual UI callers and published-state differences. Read-only workflow observations do not establish successful production requests. Sources: [route handlers](../dashboard/app/api/), [transport adapters](../dashboard/lib/), [workflow exports](../n8n/workflows/), [runtime contracts](../n8n/contracts/), and [SQL migrations](../db/migrations/). See [architecture](ARCHITECTURE.md) and [test evidence](test-report.md).

## Transport and authentication

Dashboard paths are relative to the Next.js origin. n8n paths below include the actual production `/webhook/` prefix, relative to the n8n origin. Paths are mixed: `/webhook/lead` is not `/webhook/olivesoft/v1/lead`. Editor `/webhook-test/` URLs are not production contracts.

- **Team**: `x-olivesoft-upload-password` on dashboard requests. The server validates it and forwards `api-key` using `OLIVESOFT_N8N_UPLOAD_API_KEY`; the key never goes to the browser.
- **Session**: `/api/proposals/*` uses the `olivesoft_proposal_session` cookie issued by the session endpoint. It lasts 12 hours, is HttpOnly, SameSite=Strict, scoped to `/api/proposals`, and Secure in production. Non-GET/HEAD session requests require `Origin` equal to the dashboard origin. The browser does not supply an n8n key or raw bearer.
- **N8n**: every listed webhook has n8n Header Auth (`api-key`). Proposal webhooks 16–19, 22–23 and 28 also validate `Authorization: Bearer <20–8192 permitted characters>`. They currently resolve a fixed workspace actor; this is not live per-user Supabase authentication.
- Unless noted, bodies are JSON. Dashboard validation errors use `{error:"…"}` or `{code:"…"}` depending on the route family; the shapes are not interchangeable. Responses disable caching on authenticated paths. Upstream HTML, SQL errors and service credentials must not be relayed.

## Dashboard routes (25 files, 32 HTTP operations including private-upload routes below)

In the table, n8n destinations omit only the `/webhook/` prefix. Common Team failures: 503 configuration missing, 401 access denied, 502 upstream/invalid response; route-specific statuses follow. Session routes also have 401 `UNAUTHORIZED`, 403 `INVALID_ORIGIN`, or 503 `SIGN_IN_UNAVAILABLE` before their proxy runs. Unsupported HTTP methods are handled by Next.js.

| Methods | Dashboard path | Auth | Inputs and successful output | n8n destination; additional failures |
| --- | --- | --- | --- | --- |
| POST | /api/tenders | Team | Tender fields below; optional `idempotency-key`. Returns `{leadId,jobId}` 202 with async intake, otherwise `{leadId}` 201 | `olivesoft/v1/intake` when `OLIVESOFT_N8N_ASYNC_INTAKE=1`, else `tenders`; 400 invalid input/key, 409 conflicting key **File branch:** a `multipart/form-data` request (`file` = PDF, DOCX or TXT, 1 byte to 10 MB, extension, MIME type and signature must agree, plus `title`, `organization`, `summary`, optional `deadline`) goes to `olivesoft/v1/tenders/file`; 400 invalid file or details, 413 size, 415 type, 422 `OCR_REQUIRED` (scanned PDF), `EMPTY_TEXT` or `MISSING_REQUIREMENTS`, 409 `KEY_CONFLICT`. |
| GET | /api/overview | Team | Optional `?id=UUID`: `{lead}`; otherwise mapped `{leads,jobs}` | Detail: `lead?id=…` and `olivesoft/v1/pipeline`; list: `olivesoft/v1/pipeline` plus `jobs`; 400 bad UUID, 404 detail absent. Job-read failure alone leaves jobs empty |
| GET | /api/discovery | Team | `?source=ted` or `tavily`; returns suggestion `{items:[…]}` | `tenders/discover/ted` or `tenders/discover/tavily`; 400 invalid source |
| GET | /api/opportunities | Team | `{items:[…]}` including deadlineKind, reviewReason, leadId, fitScore, assessment, pipelineIncluded | `olivesoft/v1/opportunities` and `olivesoft/v1/pipeline` |
| POST | /api/opportunities/review | Team | `{candidateId,input:{title,organization,summary,deadline,requirements}}`; optional `idempotency-key`; 202 `{leadId,jobId}` | `olivesoft/v1/opportunities/review`; requires async intake flag; 400 invalid fields, 409 conflict; current local workflow 15 uses numeric conflict/error statuses, but its live graph is inaccessible |
| POST | /api/opportunities/accept | Team | `{leadId,comments?,priorities?,exclusions?}`; 200 `{lead_id,accepted_at}` | `olivesoft/v1/opportunities/accept`; 400 validation, 409 not assessed; starts generation asynchronously |
| POST | /api/opportunities/pipeline | Team | Exactly `{candidateId:UUID}`; 200 `{lead_id,pipeline_included,already_added,http_status}` | `olivesoft/v1/opportunities/pipeline`; 400 invalid, 404 absent, 409 expired/needs details |
| GET, POST | /api/leads/[id]/canva | Team | Requires `OLIVESOFT_N8N_CANVA=1`, else 503. GET (optional `?variant=draft`; `?check=1` also asks Canva whether the design changed since the last import or update and adds `remoteChanged`) returns Canva status `{state, designCurrent, editUrl, lastSyncedAt, errorCode, current:{revision,source}}`. POST `{operation:"open"\|"sync", variant?}` with `idempotency-key`; 202 while n8n imports or syncs, 200 when nothing was needed, 409 `CANVA_BUSY`/`PROPOSAL_NOT_READY`/`CANVA_DESIGN_MISSING` | GET `lead?id=…`, then `olivesoft/v1/proposals/canva` with the server-supplied workspace bearer; only an https Canva design link reaches the browser |
| GET, POST | /api/leads/[id]/proposal | Team | GET requires `?kind=pdf\|pptx`, optional `disposition=inline`; returns bytes. POST has no required body; 202 generation receipt | GET `lead?id=…`, then `olivesoft/v1/proposals/workflow` download using server-supplied workspace bearer. POST `olivesoft/v1/opportunities/proposal/retry`; 400 invalid ID/kind, 404 not ready, POST 409 not accepted |
| GET | /api/artifacts/[id] | Team | Legacy artifact UUID; bytes with attachment filename and validated MIME | `artifact/download?id=…`, then signed private Storage fetch; 400 bad UUID, 404 not ready |
| GET | /api/knowledge/status | Public | 200 `{configured:boolean}`; presence check only, not upstream health | None; does not disclose values |
| POST | /api/knowledge/upload | Team | Multipart fields `file`, `kind=cv\|expertise\|project\|client\|tool`; 201 `{status,docId,version,storagePath,bucket,indexing:"pending"}` | `olivesoft/v1/knowledge/upload` as raw bytes/headers; 400 bad form, 413 size, 415 type/signature, 504 timeout |
| GET | /api/knowledge/documents | Team | 200 `{items:[{id,docId,kind,name,version,state,storagePath,uploadedAt}]}`; maps stack→expertise | `knowledge/documents` |
| POST | /api/actions/retry | Team | `{leadId}`, optional `idempotency-key`; 202 `{jobId}` | `olivesoft/v1/actions/retry`; async-intake flag required; 400 invalid, 409 retry conflict |
| POST | /api/leads/[id]/research | Team | Optional `idempotency-key`; 202 `{jobId,status,existing}` (a repeated click returns the queued or running job) | `olivesoft/v1/actions/research`; 400 invalid id or key, 409 opportunity not yet queued or a test lead, 502 upstream |
| POST | /api/leads/[id]/draft | Team | Optional `idempotency-key`; 202 `{jobId,status}` | `olivesoft/v1/actions/draft/retry`; 400 invalid, 409 only a failed automatic draft can be retried (queued, running or ready drafts are refused) |
| POST | /api/actions/generate | None | Always 410 `{code:"MOVED_TO_ACCEPT",error:"…"}` | None; retired in favor of acceptance |
| GET, POST, DELETE | /api/proposals/session | Public/session | GET `{authenticated}`; POST exactly `{password}`; DELETE clears session, returns `{authenticated:false}` | None; same-Origin on POST/DELETE; 400 invalid JSON/shape, 401 invalid password, 403 Origin, 415 MIME, 503 unavailable |
| GET, POST | /api/proposals | Session | GET `?id=UUID` or `?limit=50&offset=0`; POST foundation command; returns snapshot or `{items}` | POST `olivesoft/v1/proposals`; `OLIVESOFT_N8N_PROPOSAL_FOUNDATION=1`; 400/401/404/409/413/503 relayed; POST also 415 MIME |
| POST | /api/proposals/rfp | Session | Raw UTF-8 TXT; `x-proposal-id`, `x-rfp-filename`, `idempotency-key`; returns ingestion snapshot | `olivesoft/v1/proposals/rfp`; `OLIVESOFT_N8N_RFP_INGESTION=1`; 400/401/404/409/413/415/503 relayed |
| GET, POST | /api/proposals/workflow | Session | GET `?proposalId=UUID`; POST `{operation:"generate"\|"retry",proposalId,idempotencyKey}`; status/generation | POST `olivesoft/v1/proposals/workflow`; `OLIVESOFT_N8N_PROPOSAL_DELIVERY=1`; 400/401/404/409/503 relayed, local 413/415, 502 `WORKFLOW_UNAVAILABLE_REFRESH_STATUS` |
| GET | /api/proposals/download | Session | `?proposalId=UUID&artifactId=UUID`; verified PDF/PPTX bytes | POST `olivesoft/v1/proposals/workflow` operation `download`, then private Storage; delivery flag; 400/401/404/409/503 relayed, 502 `ARTIFACT_UNAVAILABLE` |
| GET, POST | /api/proposals/review | Session | GET `?proposalId=UUID`; POST revision command below; review or save receipt | POST `olivesoft/v1/proposals/review`; `OLIVESOFT_N8N_PROPOSAL_REVIEW=1`; 400/401/404/409/503 relayed, local 413/415 |

Configuration: all n8n proxies require the three live transport variables described in [architecture](ARCHITECTURE.md). Feature flags supplement these; they do not bypass authentication. Generic foundation proxy body/response bounds are 16 KiB/2 MiB; workflow/review bounds are also 16 KiB/2 MiB. These proxies allowlist service statuses and return sanitized 502 codes for unexpected upstream status, parse failure, redirect, timeout or oversized response. A 502 on generation should be followed by status refresh because the server may already have persisted work.

### Tender, acceptance, upload and download constraints

Tender/dashboard review fields: title 4–100 characters; organization 2–80; summary 12–700; 1–50 explicit requirement strings, each 4–500. Tender deadline is optional, review deadline required; dashboard routes validate a real ISO `YYYY-MM-DD`. Tender source is `manual|ted|tavily|serpapi`; optional source URL must be HTTPS, at most 1,000 characters. Official BOAMP/England/HAICOP intake is performed by the scan, not through that manual source enum. The dashboard forwards `sourceUrl` as `source_url`.

The dashboard generates an intake/review/retry key when the header is missing; supply a stable 8–200-character `idempotency-key` yourself for replay. n8n receives it as `idempotency_key`. Acceptance guidance limits: comments 4,000 characters, priorities/exclusions 2,000 each. Acceptance returns a saved receipt, not finished file bytes. Repeated acceptance can invoke 24 more than once, but migration 027 generation claims fence duplicate processing per lead/kind and return the running/ready proposal. This is not a general exactly-once guarantee across external services.

Knowledge upload supports 1 byte–4 MiB PDF/DOCX/TXT, matching extension/MIME plus PDF/ZIP signatures; rejects declared multipart requests above 4 MiB + 256 KiB. It is separate from RFP upload, which supports **TXT only**, 1 byte–256 KiB, valid UTF-8 and a safe `.txt` filename. RFP headers use an 8–120-character `[A-Za-z0-9_-]` key. PDF/DOCX RFP intake and OCR are not implemented.

Downloads are served as bytes, not arbitrary URL redirects. The new proposal download validates exact private bucket/path, UUIDs, kind/MIME, size ≤25 MiB, signature and SHA-256. The legacy artifact download verifies allowed bucket/origin, metadata, size and signatures but does not verify SHA-256. `disposition=inline` is supported by the accepted-lead GET route, usually for PDF preview.

## n8n webhook inventory (31 nodes including two private-upload nodes below)

All rows require N8n Header Auth; **+Bearer** marks the additional proposal bearer-shape check. Read responses are 200 unless stated. Framework/SQL execution errors may produce n8n error responses; those are not a stable documented JSON contract. Response fields below are summaries of the actual response nodes/functions.

| Method | n8n path | Workflow/auth | Request → response; status and replay behavior |
| --- | --- | --- | --- |
| POST | /webhook/olivesoft/v1/intake | 00 | Tender + `idempotency_key` → 202 `{job_id,lead_id,status}`. 400 INVALID_TENDER/INVALID_SOURCE_URL, 409 IDEMPOTENCY_CONFLICT. Same scoped key+payload reuses receipt; changed payload conflicts |
| POST | /webhook/tenders | 01 legacy | Title, organization (or organisation), summary, optional deadline/source → `{lead_id,status}`. Export node is named “Respond 201” but sets no response code, so defaults to 200; direct insert has no request-key contract. Export does not match all recorded live validation behavior |
| GET | /webhook/leads | 08 | No input → `{items:[lead rows]}`, latest 200; excludes is_test. Includes judgments/assessment/acceptance/proposal status |
| GET | /webhook/lead | 08 | `?id=UUID` → raw lead with matches, judgments, research_evidence, artifacts and proposal, or `{error:"lead not found"}` at default 200. Malformed direct IDs reach SQL cast errors; dashboard validates first |
| GET | /webhook/jobs | 08 | No input → `{items:[job rows]}`, latest 100 non-test leads |
| GET | /webhook/artifact | 08 legacy | `?id=UUID` → ready, verified legacy artifact metadata; missing wrapper can return `{error:"artifact not found"}` at default 200; malformed IDs reach SQL |
| GET | /webhook/artifact/download | 08 legacy | `?id=UUID` → `{id,kind,mime_type,size_bytes,signed_url}`; missing/invalid ID 404 ARTIFACT_NOT_FOUND; 60-second private signing |
| GET | /webhook/knowledge/documents | 08 | No input → `{items:[{id,doc_id,asset_type,title,version,state,storage_path,created_at}]}`; latest version per doc, latest 200 |
| POST | /webhook/olivesoft/v1/actions/retry | 09 | `{lead_id,idempotency_key}` → 202 `{job_id,status}`; 400 INVALID_RETRY, 409 RETRY_CONFLICT. Atomic retry queue keyed by scope/key |
| POST | /webhook/olivesoft/v1/actions/research | 09 | `{lead_id,idempotency_key}` (UUID, key 8-200 characters) → 202 `{job_id,status,existing}`; 400 invalid, 409 lead not queued or a test lead. Queues one run of 02 for the lead through job runner 07; a repeat returns the queued or running job (`queue_pipeline_research`) |
| POST | /webhook/olivesoft/v1/actions/draft/retry | 09 | `{lead_id,idempotency_key}` → 202 `{job_id,status}`; 409 when there is no failed draft to reset. Resets the single automatic-draft job of the lead (`queue_draft_retry`) |
| POST | /webhook/olivesoft/v1/tenders/file | 17 | Raw body (PDF, DOCX or TXT, at most 10 MB) with headers `api-key`, `content-type`, `x-tender-filename`, `idempotency-key` (8-120 characters) and `x-tender-meta` (base64url JSON `{title,organization,summary,deadline}`). Extracts text (PDF and DOCX natively, no OCR), asks the model for requirements and keeps only those whose quote appears verbatim in the file, then queues the lead through `queue_tender_intake`. Refusals: 415 `UNSUPPORTED_FILE`, 400 `INVALID_FILE` / `INVALID_METADATA`, 413 `FILE_SIZE`, 422 `OCR_REQUIRED` / `EMPTY_TEXT` / `MISSING_REQUIREMENTS`, 409 `KEY_CONFLICT` |
| POST | /webhook/olivesoft/v1/actions/generate | 09 legacy | `{lead_id,idempotency_key}` → 202 `{job_id,status}`; 400 INVALID_GENERATION, 409 GENERATION_CONFLICT; assessment/judgment/acceptance gates; still available in export although dashboard route is retired |
| POST | /webhook/olivesoft/v1/knowledge/upload | 12 | Raw bytes, `content-type`, `content-length`, `x-olivesoft-kind`, `x-olivesoft-filename`, optional `x-olivesoft-doc-id` → 201 `{status,doc_id,version,bucket,storage_path,indexing:"pending"}`; 400 invalid. 4 MiB; cv/expertise/project/client/tool (expertise maps to stack); direct workflow also accepts Markdown. Allocates next version, stores then asynchronously starts 03; no upload-key replay guarantee |
| GET | /webhook/tenders/discover/ted | 13 | No input → suggestion `{source,items,…}`; live provider availability unverified here; no persistence; read may perform paid/provider calls |
| GET | /webhook/tenders/discover/tavily | 13 | No input → suggestion `{source,items,…}`; SerpApi fallback on search failure; no intake |
| GET | /webhook/olivesoft/v1/opportunities | 15 | No input → `{items:[candidate/assessment rows]}` including review reason and acceptance; deduplicated list view |
| POST | /webhook/olivesoft/v1/opportunities/review | 15 | `{candidate_id,idempotency_key,input:{title,organization,summary,deadline,requirements}}` → 202 `{job_id,lead_id,status}`. INVALID_REVIEW and CANDIDATE_CONFLICT return numeric 400/409 in the current export; live graph not rechecked. SQL uses atomic candidate completion/key checks |
| POST | /webhook/olivesoft/v1/opportunities/accept | 15 | `{lead_id,comments?,priorities?,exclusions?}` → 200 `{lead_id,accepted_at}`; 400 INVALID_ACCEPTANCE, 409 NOT_ASSESSED; saves acceptance then launches 24 without waiting. The webhook may start 24 repeatedly; its generation claim reuses/fences work per lead/kind |
| POST | /webhook/olivesoft/v1/opportunities/proposal/retry | 15 | `{lead_id}` → 202 `{lead_id,state:"queued"}`; 400 INVALID_ACCEPTANCE (shared rejection node), 409 NOT_ACCEPTED. Requires acceptance; starts 24, whose seed/delivery reuse stored state |
| POST | /webhook/olivesoft/v1/proposals | 16 +Bearer | Foundation command below → snapshot/list; create 201, replay/get/list 200, queued work 202. 400 INVALID_REQUEST, 401 UNAUTHORIZED, 404 NOT_FOUND, 409 key/state/retry conflict, 413 request too large |
| POST | /webhook/olivesoft/v1/proposals/rfp | 17 +Bearer | Raw TXT and RFP headers → ingestion snapshot; 201 analyzed, 200 completed replay; 400 INVALID_UPLOAD with reason, 413 FILE_SIZE, 415 UNSUPPORTED_FILE, 404 NOT_FOUND, 409 RFP_CONFLICT/INGESTION_IN_PROGRESS/RETRY_LIMIT, 503 INGESTION_FAILED/STORAGE_NOT_PRIVATE. Same key+hash reuses source; changed input conflicts |
| POST | /webhook/olivesoft/v1/proposals/company-research | 18 +Bearer | Company request or `{operation:"get",proposalId}` → profile or `{proposalId,profiles}` 200. 400 INVALID_REQUEST/INVALID_PROFILE, 401, 404, 409 COMPANY_IDENTITY_CONFLICT/COMPANY_DOMAIN_CONFLICT; upsert per proposal/role, no command key |
| POST | /webhook/olivesoft/v1/proposals/content | 19 +Bearer | `{operation:"run"\|"retry"\|"get",proposalId,idempotencyKey?}` → shared content envelope with result/state/trace; 200 complete/get, 202 running, 400/401/404/409, 503 failures. Key required for run/retry, absent for get; scoped replay, three-attempt leases, explicit retry |
| POST | /webhook/olivesoft/v1/proposals/workflow | 22 +Bearer | Delivery command below → generation/get/download metadata; 200 ready/get/download, 202 running, 400/401/404/409, 503 failed/unavailable. Idempotent scoped run key; retry required after failure/expiry, maximum three attempts |
| POST | /webhook/olivesoft/v1/proposals/canva | 28 +Bearer | `{operation:"get"\|"check"\|"open"\|"sync", proposalId, idempotencyKey?}` (key required for open/sync; `check` is read-only and reads the design once). Claims a lease in `canva_api` and answers 202 before any Canva call; 200 get/replay/fresh design, 400, 401, 404, 409 busy/not ready/no current design, 503 persistence. Failures are recorded as sanitized `errorCode`; delivered PPTX/PDF are never removed |
| POST | /webhook/olivesoft/v1/proposals/review | 23 +Bearer | Review command below → report 200 or `{saved:true,regenerationRequired:true}`; replay `{saved:true,replayed:true}`. 400 invalid/density, 401, 404, 409 content/version/running conflict, 503 service error |
| GET | /webhook/olivesoft/v1/pipeline | 25 | No input → `{items:[lead rows],pipeline_lead_ids:[UUID]}`. View includes explicit additions/acceptances or eligible fit >70; no generation |
| POST | /webhook/olivesoft/v1/opportunities/pipeline | 25 | `{candidate_id:UUID}` → 200 `{lead_id,pipeline_included:true,already_added,http_status:200}`; 400 INVALID_REQUEST, 404 NOT_FOUND, 409 EXPIRED/NEEDS_DETAILS. One addition row per lead; repeat returns already_added |

**Historical defect, fixed in current source:** workflow 15's candidate conflict/invalid-review nodes now use numeric 409/400. November 2 remediation records the correction; the live graph was inaccessible, so deployment of this fix is unverified. Legacy 01's response label is still not evidence of HTTP 201.

### Foundation command and response

`POST /webhook/olivesoft/v1/proposals` receives `{operation,input}`. Strict runtime validation rejects unknown fields.

| Operation | Input | Behavior |
| --- | --- | --- |
| create | `{idempotencyKey,request}` | Key 8–200 characters, scoped by actor; same request returns existing snapshot, changed request under key conflicts |
| get | `{proposalId}` | UUID; snapshot or 404 |
| list | `{limit,offset}` | Integer limit 1–100, offset 0–100000; `{items:[snapshot,…]}` |
| queue, retry | `{proposalId,idempotencyKey}` | Scoped command ledger and state/retry checks; foundation jobs, not a substitute for delivery workflow 22 |

Request fields: `schemaVersion:1`, title/clientName/bidderName (1–120 characters each), `language:"en"|"fr"`, `desiredSlideCount` integer 1–60, `templateVersion` (1–80), `instructions` (0–4000), `rfpArtifactId:null`. Snapshot fields include `id`, `ownerId`, `revision`, `request`, `status`, timestamps, `jobs`, `artifacts` and, after ingestion, `rfpIngestion`. Exact nested types are in [`proposals.ts`](../n8n/contracts/proposals.ts).

### Company, delivery and revision commands

Company research accepts `{proposalId,role,expectedName,officialUrl,identityConfirmed,pages,facts,brand,manualLogo}`. Role is `client|bidder`; pages ≤3 distinct HTTPS URLs on the confirmed official hostname; facts/brand ≤12 each. Facts contain `{url,quote}` with 20–1000-character exact excerpts. Brand entries add `{kind:"color"|"font"|"guideline",value}` contained in the excerpt. `manualLogo` is null or a bounded user-provided PNG with URL, provenance page, rights statement and base64 bytes; it remains manual-review-required. The total serialized request is capped at 210,000 characters. No autonomous company discovery or LLM is involved. See [`company-research.js`](../n8n/contracts/company-research.js) for URL/PNG checks.

Delivery 22 accepts exactly one of:

```json
{"operation":"get","proposalId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}
```

```json
{"operation":"generate","proposalId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","idempotencyKey":"local-example-generation-01"}
```

`retry` uses the same fields and original key. Download uses `{operation:"download",proposalId,artifactId}`. Keys match `[A-Za-z0-9_-]{8,120}`. A get returns `{proposal,generation}`; generation fields include `jobId`, key, state/stage, attempts, retryAllowed, timestamps, trace, error, QA and artifact IDs when ready. Download metadata includes `{id,proposalId,path,sha256,sizeBytes,mimeType,signedUrl}`; the dashboard fetches and verifies bytes. Run conflicts include IDEMPOTENCY_CONFLICT, EXPLICIT_RETRY_REQUIRED_OR_EXHAUSTED, RFP_OR_TEMPLATE_NOT_READY and stale leases. A generation HTTP request can do substantial work before returning; an accepted-lead request delegates asynchronously through 24.

Review 23 get uses `{operation:"get",proposalId}`. It returns version, artifactId, matrix, issues, slides, sources and an **email draft**, never sends mail. Revise uses exactly `{operation:"revise",proposalId,expectedVersion,idempotencyKey,slideId,title,body}`. Version is 32 lowercase hex characters; key uses the same 8–120 pattern; title ≤120 characters; body 1–5 nonempty strings ≤500 each and ≤65 words combined. It archives prior content, clears edited claims' citations, marks Requires User Input and requires regeneration. Optimistic concurrency and command replay protect stale edits; structured slides are not editable by this operation. No regeneration occurs merely from editing or polling. **Layout capacity:** the item count must fit the layout the slide is drawn with (for example an executive slide takes exactly 4 items, a context slide 1 to 2; the table is in `n8n/contracts/proposal-review.js` and is checked against the design resolver by `n8n/tests/proposal_review.test.js`). An edit outside that range is refused with HTTP 400 `{code:"REVISION_LAYOUT_CAPACITY",family,min,max}` and nothing is saved, so this known item-count mismatch is rejected before save. Other renderer/provider failures remain possible. (Before this check a one-item executive edit was saved and every regeneration then failed with `LAYOUT_CAPACITY_SPLIT_REQUIRED`.)

### Sanitized examples

Examples are illustrative; do not submit them to production as a test. URLs, UUIDs, passwords, keys, timestamps and content are synthetic. These show shapes, not observed live responses.

Dashboard manual intake (`POST /api/tenders`, Team header, `idempotency-key: example-intake-001`):

```json
{"title":"Public service portal","organization":"Synthetic Buyer","summary":"Build a bilingual portal for handling public service requests.","requirements":["Provide a bilingual user interface"],"deadline":"2027-12-01","source":"manual"}
```

Async receipt, HTTP 202:

```json
{"leadId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","jobId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}
```

Foundation create (`POST /api/proposals`, established Session cookie, JSON and same Origin):

```json
{"operation":"create","input":{"idempotencyKey":"example-proposal-001","request":{"schemaVersion":1,"title":"Public service portal","clientName":"Synthetic Buyer","bidderName":"OliveSoft","language":"en","desiredSlideCount":11,"templateVersion":"2.0.0","instructions":"Highlight evidence and unresolved inputs.","rfpArtifactId":null}}}
```

RFP upload is raw text, with `Content-Type: text/plain; charset=utf-8`, `x-proposal-id: aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`, `x-rfp-filename: example.txt`, and `idempotency-key: example-rfp-001`:

```text
Technical requirements:
The portal must provide a bilingual interface.
Dates:
Submission deadline: 2027-12-01
```

Representative service error (HTTP 409):

```json
{"code":"IDEMPOTENCY_CONFLICT"}
```

Session POST is `{ "password": "synthetic-password" }`; response is `{ "authenticated": true }` with a Set-Cookie header. Email/password login is not the current contract.

## Internal sub-workflow and renderer interfaces

The shared envelope is versioned separately from HTTP DTO naming:

```json
{"schema_version":1,"job_id":null,"lead_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","operation":"research","input":{},"result":{},"warnings":[]}
```

Use one explicit result envelope. Do not infer success from an empty sub-workflow result; the worker checks persisted stage. Workflow-specific validators remain authoritative; some legacy entry nodes also accept direct `lead_id`/`id` shapes. Job IDs and lease tokens belong to orchestration, not to AI prompts or browser authority.

| Workflow | Input/result boundary |
| --- | --- |
| 02 | Lead identity → persisted research result and warnings |
| 03 | Stored object identity/version/type/hash/path → extracted, embedded and indexed document state |
| 04 | `input.query` (4–1000 characters), optional `asset_type=cv\|project\|stack`, integer `top_k` 5–20 (default 5) → document-level results with IDs, scores and excerpts |
| 05 | Researched lead → persisted matrix and matching result, preserving unknowns |
| 06 | Legacy proposal job → verified legacy artifact bundle |
| 20 | Design input/template context → validated versioned design specification |
| 21 | `input.design_input` → render files and explicit QA status/warnings |
| 24 | Lead/job envelope, accepted or draft kind → claimed generation → 17/22 through internal sub-workflow calls; not a public webhook |

Renderer `/api/render` is outside n8n: GET is a health response, POST requires server-held renderer Bearer auth and consumes `{job_id,lead_id,design_input}` (legacy payloads also exist). It returns deterministic files/QA, or failure codes such as RENDERER_LOAD_FAILED and render validation errors. It stores no accepted-lead state itself. See the [renderer README](../renderer/README.md) and [`service.js`](../renderer/service.js).


## Private tender upload transport (UI wired; publication not established)

| Method | Path | Contract |
| --- | --- | --- |
| POST | /api/tenders/uploads | Team-password authenticated metadata and idempotency key; returns a private Storage upload capability, ID and expiry. No file bytes. |
| POST | /api/tenders/uploads/complete | Team-password authenticated upload ID only; returns the original persisted lead/job. |
| POST | /webhook/olivesoft/v1/tenders/uploads/initiate | Header Auth; workflow 27 persists validated intent and signs its generated private path. |
| POST | /webhook/olivesoft/v1/tenders/uploads/complete | Header Auth; workflow 27 resolves intent, downloads/verifies actual bytes and invokes workflow 17. |

The current Add opportunity file action uses these routes; workflow 27 was not returned by the connected November 4 inventory. Do not claim the hosted transport works until its workflow/database/CORS dependencies are verified. The browser PUTs directly to the signed Storage URL. Exact maximum: 10,485,760 bytes. Service credentials never reach the browser. See [rollout prerequisites and replay/expiry behavior](remediation/recovery-and-rollout.md).
