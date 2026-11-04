# Future features and deferred security work

Items left over from the 2026-11-04 security audit and remediation (PR #48). Each says why it was not done and what finishing it takes. The full audit status is in `security-remediation-plan.md`.

## Needs an owner action first

| Item | Why it is open | To finish |
|---|---|---|
| Apply migration 038 (`db/migrations/038_knowledge_doc_type_guard.sql`) | The tool-level apply request was declined automatically in the audit session. The same rule is already enforced in the n8n upload workflow, so this is defense in depth. A live check found 58 documents and no `doc_id` shared across asset types. | Paste the file into the Supabase SQL Editor and run it. Then mark it applied in `security-remediation-plan.md`. |
| Rotate the n8n `api-key`, ideally with one key per webhook family | The same key is stored in n8n and in Vercel (`OLIVESOFT_N8N_UPLOAD_API_KEY`). Changing one side alone breaks the dashboard. Nothing found shows the key was exposed. | Create the new key(s) in n8n and set the same value in Vercel at the same moment. Keep the old key valid until the dashboard is confirmed working. |
| Authenticated smoke test after the database lockdown | The audit session did not hold the webhook key. The job runner kept succeeding and n8n lists no failed execution, but no authenticated intake was sent. | Add one test tender in the dashboard and confirm it appears. Load the Overview and Knowledge pages. |
| Check access to the four opportunity objects before 2026-11-04 | They were readable with the public anon key until migration 036. The Supabase log API only reaches back 24 hours. | In the Supabase dashboard, look at the longest API-log retention available for anon requests to `opportunity_candidates`, `opportunity_acceptances`, `opportunity_profiles` and `opportunity_assessments`. |
| Upgrade the n8n instance | The audit reported version 2.43.7 and four newer releases. | Upgrade on the Azure host, then re-run the n8n security audit. |
| Browser CI job failing on `next/font/google` | `main` has failed this check on its last three commits. It is a font fetch in `npm run build`, not part of the security fixes. The push run of PR #48 passed, so it may be flaky. | Re-run the job. If it keeps failing, self-host the fonts or pin the `next/font` setup in `dashboard/app/layout.tsx`. |

## Deferred code and workflow work

| Item | Why it is open | To finish |
|---|---|---|
| Ship the tender-outline "Covered" rule to live | Live workflow 19 does not contain the tender outline (template 2.1.0) yet, so the status fix is repo-only. The classic rule live already needs a citation and a supported judgment. | When the tender outline is rolled out, import the repo export of 19. Re-check first that the export does not revert the live `systemMessage` expression or the `errorWorkflow` setting. |
| Mirror the extraction checks in SQL | Workflow 14 now binds labels, mandatory flags and relevance to the quote, but `record_discovered_opportunity` (migration 021) still only re-checks lengths and the quote. | Add the stem-overlap and modal-word checks to the function in a new migration, with a test. |
| Make the proposal review gate real | `userReviewRequired` and `userEdited` are advisory: generate and download never check them. | Store the content version a human approved and require it in workflows 22 and 24. Add the `snapshot.version` vs `expectedVersion` comparison in the workflow 23 Code node. |
| Compute the quality checks instead of hard-coding them | `proposal-agents.js` sets `sourceReferencesValid`, `numbersSupported` and `mandatoryRepresented` to `true`. | Derive each from the validated content. |
| Wider output screening | Bare domains and Tunisian phone formats are not blocked, because they would drop legitimate text such as tool names or amounts. | Use context-aware rules, for example a domain list from the client's own profile. |
| Global request budgets | The dashboard budgets on `/api/tenders` and `/api/discovery` are in memory per instance. | Use a shared store (for example Vercel KV or Upstash) so the budget holds across instances. |
| Scope the knowledge deletes by asset type | The Qdrant delete filter and the version grouping in workflow 03 still use `doc_id` only. The upload guard and migration 038 stop cross-type reuse. | Add `asset_type` to the Qdrant payload and filter on it, after checking existing points. |
| Narrow the Canva download host pin | The pin accepts any `*.canva.com` host. n8n keeps no execution history for workflow 28, so the real export host could not be confirmed. | Record a real export URL and narrow the pin to that host. |
| HAICOP detail fetch options | Redirects are followed and the response size is not capped. | Set no redirects, a size cap and a final-host check, then verify against the live site. |
| Migration 030 (`olivesoft_n8n` role and policies) | The role does not exist live, so 030 as written cannot be applied. Migration 036 closed the anon/authenticated exposure instead. | Decide whether the n8n database login should become a dedicated role. If so, revise 030 for the real login and test it on a throwaway database. |
| Fix the generator-idempotency test | `n8n/tests/knowledge_ingestion.test.js` fails on a clean `main`: the committed exports carry different line endings than the generators write, and workflow 04 has drifted. | Normalise line endings in the exporters, re-export 03, 04, 05, 11 and 12, and re-run the test. |
| Reconcile `workflow-ids.json` with live n8n | It lists workflow 06 as active, but it is inactive live. | Update the file from the live workflow list. |
