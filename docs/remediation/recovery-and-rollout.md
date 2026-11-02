# Production remediation — review and rollout

Implementation is prepared locally. Production release remains blocked. Keep the shared-password login and the exact `10 * 1024 * 1024` byte tender limit. Authentication changes, account/password lifecycle, rate limiting, signed sessions, persistence, sign-out and browser protections remain deferred blockers.

## Review groups

1. Dashboard identity and polling: details are held separately from the pipeline list and fetched by ID. An explicit missing ID never selects another lead. One visibility-aware scheduler refreshes list and details, deduplicates reads and fences stale responses around mutations. The acceptance dialog captures its lead; unavailable details disable submission. Known acceptance conflict codes retain distinct messages.
2. Recovery/security: `db/baseline/005_application.sql` is a **candidate**, reconstructed from existing contracts, not an inventory of production. `db/migration-manifest.json` orders full filenames, including both 023 files. Migration 030 enables RLS and removes browser/public access to application tables, views and functions (extension objects excluded). Existing private owner-read contracts remain. The dedicated `olivesoft_n8n` role gets backend policies and grants, plus only the Auth identity columns and pgcrypto digest access required by current functions; identify the actual n8n database login and grant membership before applying. Existing owner/backend grants are retained. Future migrations must explicitly restrict new objects. The baseline requires review against the live schema before use for production recovery.
3. Private tender upload: migration 031 and inactive workflow 27 implement initiation, completion and abandoned-object cleanup. Browser bytes bypass dashboard Functions; JSON manual tender intake remains supported. Deploy the database/workflow before the dashboard. Workflow 17 remains the extraction/intake implementation; workflow 27 downloads and validates the persisted object before calling it. Completion accepts only an upload ID. Persisted metadata, actual size, MIME/extension/signature and SHA-256 must agree. Storage disallows overwrite; expiry is checked by the database. A completion lease fences concurrent workers, replay returns its original lead/job, and an intake committed before acknowledgment is recovered by its stable key. Cleanup waits three hours after intent expiry, beyond the validity of a capability reissued just before expiry. Completed source objects are also cleaned; metadata and intake provenance remain.
4. Operations/CI: modern Tavily HTTP tools expose a 30-second timeout and at most three attempts per invocation; agent iterations remain six. This is **not** a three-request bound for the whole research job. The existing job fencing/attempt policy remains. Workflows 07/08/15/25 save no success or error payloads; sanitized job/error records remain the bounded diagnostic channel. Workflow 15's invalid HTTP status expressions now use numeric 409/400. The local 07 export already dispatches draft/proposal jobs to 24 rather than retired 06; live verification is outstanding.

## Deployment inventory and public configuration

`live-workflow-inventory.json` records the read-only MCP inventory and available graph versions observed in this session. Graphs for 07 and 15 are denied by MCP; no current graph/publication claim is made for them. Previously recorded historical executions do not substitute for a new controlled run. No deployed workflows were changed or republished in this session.

`n8n/deploy/production.json` contains public origins and workflow IDs. Validate with `node scripts/validate-deployment.mjs n8n/deploy/production.json`. For another environment, supply its own origins and **all** dependency IDs, then render inactive imports with `node scripts/validate-deployment.mjs CONFIG OUTPUT_DIRECTORY`. No `$env` expressions are introduced; Azure denies them. Rebind credentials in n8n, never in exports. Review graph drift before publication; record active version ID and a post-publication export separately from local export metadata. Require the existing review rotation (Dhiya → Firas → Nour → Dhiya) and lead review for release, and make all three Verification jobs required in branch protection. The workflow file alone cannot enforce repository settings.

Workflow 27 credential bindings:

- Both webhooks: existing `OLIVESOFT_N8N_UPLOAD_API_KEY` Header Auth.
- All SQL nodes: the existing Postgres credential, checked against the backend role.
- Sign upload capability, Download persisted object, Delete expired object: `OliveSoft Supabase Storage` Header Auth.
- Existing tender intake: the webhook Header Auth credential, never the Storage service credential.

Verify Storage CORS for the dashboard origin and PUT/Content-Type/x-upsert. Supabase signed upload capabilities are valid for two hours; the intent also expires after two hours, and completion enforces that independently. Browser receives only the capability, upload ID and expiry. No service key or workspace password goes to Storage. A failed or interrupted upload can be retried with the same file, metadata and request key while the intent is valid. An expired intent requires a new request key. Never log signed capabilities.

The browser now uses `/api/tenders/uploads` and `/api/tenders/uploads/complete`. The legacy multipart tender route remains for compatibility; its bytes still cannot exceed the hosting provider's body limit. It is not the dashboard's 10 MiB transport. See [Vercel request limits](https://vercel.com/docs/functions/limitations), [Supabase capability creation](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl) and [signed uploads](https://supabase.com/docs/reference/javascript/storage-from-uploadtosignedurl).

## Production schema inventory and access evidence

Run `pg_dump --schema-only --no-owner` through the approved database connection into a restricted evidence location. Run `db/maintenance/inventory_access.sql` on the same connection to capture ACLs, policies, function definitions, effective role access and current database identity. No row data or credentials belong in Git. Compare against the candidate baseline, including constraints, indexes, triggers and unversioned knowledge registry columns. Inspect the actual n8n login and grants; disabled RLS alone does not prove anonymous access.

After review/application, attempt actual table reads and function calls using anon and authenticated JWTs through Supabase REST and require denial. Include Storage anonymous list/download denial. Exercise authenticated n8n intake, research, matching and generation with the actual backend credential. Record response codes and execution IDs. Local role tests passed, but no deployed schema/grants inventory or anonymous production access test was obtained here.

## Recovery rehearsal and backup coverage

`bash db/tests/run_recovery.sh` rebuilds an empty isolated database using the manifest plus explicit stand-ins for Supabase provider schemas. It tests anonymous denial and backend operation, upload replay/expiry/lease recovery, then dumps/restores synthetic database data into another empty database. The initial measured dump/restore took **3 seconds** and verified its sentinel. This measures a tiny synthetic database only; it is not a production RTO. A final run under concurrent test/build load took **27 seconds**. These measurements vary with local load; repeat evidence is recorded with the verification results.

A full disaster recovery rehearsal still requires:

1. Capture provider backup retention/PITR coverage and most recent restorable timestamp; record measured data loss relative to recovery start. Coverage is **unknown** in this session.
2. Export application data and schema with role/grant inventory. Restore into an empty disposable Supabase project, with matching Auth identities; never reset shared databases or volumes.
3. Independently copy every private Storage object and its bucket/path/MIME/size/SHA-256 manifest. Database backups of Storage metadata do not restore object bytes. Restore bytes and verify hashes plus private access. Coverage and elapsed time are **unmeasured** here.
4. Export n8n workflow graphs plus credential bindings and deployment settings. Back up encrypted n8n credentials and its database/volume through the approved secure channel, together with the matching `N8N_ENCRYPTION_KEY` held separately in a secret manager. Workflow exports contain neither credentials nor the key. Restore into an isolated n8n instance, rebind credentials, and test decryption without printing secrets. These backups/recovery timings are **unverified** here.
5. Restore renderer/dashboard versions and public environment config; verify provider reachability and authenticated hooks. Measure the full journey and recovery elapsed time; obtain owner approval of RPO/RTO against those results before release.

## Operational changes requiring hosting access

Apply editor restrictions at the Azure ingress/identity layer, while keeping `/webhook/olivesoft/v1/*` reachable and Header Auth protected. Include existing legacy production webhook paths used by current integrations; inventory them before changing ingress. Deny editor/API/management paths from untrusted networks and verify from both trusted and untrusted clients. Do not apply a blanket site restriction that blocks webhooks.

Configure n8n SMTP host/port/TLS/sender and credentials through secret settings, send a controlled recovery email and complete the recovery flow for the designated operator. SMTP settings and mailbox access were unavailable here; verification remains open.

Enable execution pruning (`EXECUTIONS_DATA_PRUNE=true`), choose an approved retention window and maximum count (candidate: 168 hours / 10,000), and verify actual settings and pruning behavior. No execution-payload retention for polling workflows; keep bounded sanitized failure metadata only. Database `pipeline_errors` pruning needs an approved retention period and scheduled cleanup; existing history was not deleted.

## Outstanding release evidence

- Reviewed baseline versus deployed schema, actual anon denial and successful backend operations.
- Reviewed deployment drift, workflow 07 dispatch, 27 publication, credentials and Storage CORS; upload capability/expiry/replay and interrupted completion tests on the real services.
- Branch protection and reviewers, restricted editor access, pruning and SMTP recovery.
- Controlled live scan → research → matching → automatic draft → explicit acceptance → generation → both downloads, with execution IDs, timestamps and artifact hashes. No real tenders or paid providers were invoked here.
- Open every generated PPTX slide in a presentation application and inspect full-resolution PDF pages. Archive screenshots/contact sheets and defects. Neither a ZIP/content check nor a PDF render proves native PowerPoint fidelity. No presentation application check was performed here.
- Business matching-quality approval and measured runner capacity; approved recovery objectives and deferred access-control work.

None of these gates is checked by local tests or exports.
