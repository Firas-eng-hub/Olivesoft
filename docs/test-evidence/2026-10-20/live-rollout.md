# Live rollout of the merged work (2026-10-20)

Everything below was done on the production instance with the owner's approval, one step at a time, with a drift check before each workflow replacement and a saved copy of each live definition.

## Database
| Migration | Result |
|---|---|
| 025 prospect research | applied (plus dropping the live-only unique indexes `prospects_lead_uq` and `prospects_lead_id_key`, which blocked one row per research run) |
| 026 lead knowledge with prospect | applied |
| 027 orchestration jobs | applied (first attempt failed on a carriage-return handling issue of the SQL editor; the file was rewritten with `E'\r'` escapes) |
| 028 cross-source dedup | applied; 103 fingerprints, 73 lead-source rows backfilled |
| 029 client and tool asset types | applied; the base schema only allowed `cv`, `project`, `stack` |

## Workflows
| Workflow | Live id | Result |
|---|---|---|
| 02 prospect research | qcN9uUV2kKWmfsO7 | published, then republished with the URL sandbox fix (PR #27) |
| 07 job runner, 24 accept and generate | zmS9cdIWyLRBg3zb, XSTtG2HuhwsrXG1V | published |
| 08 read API, 09 actions, 17 RFP ingestion, 19 content, 22 delivery, 25 pipeline | HFwm7nYrcDS4adfZ, VP8TbYQVyHunpCTs, ZTWLq7L4KEivVa0B, Yg1Afj2FQsICaJ01, THlIjhYIJAdwVSZ8, KcJx8sBYnu7gO0rS | published; 17 and 22 needed the editor group "Return persisted result" removed because the new "Internal call?" node split it |
| 26 simulated feed | uXGX8cBcvj6hFAYy | created, inactive (manual trigger) |
| 04 RAG search | xQWRueCw6zpLkfCT | published (strategies dense, balanced, hybrid; default unchanged) |
| 05 requirement matching | 9RXlfrAqDJlMfke0 | published (retrieval config input) |
| 11 RAG evaluation | HEZQc2ELKZTASdGb | published (inactive) |
| 12 knowledge upload, 03 knowledge ingestion | dvXGNUUukgVpkZgL, 1nspjntygwd5WWej | replaced with the `main` versions (forced; live had drifted behind the repo). 03 needed one more fix: an expression with `}}` inside `{{ }}` |
| 06 proposal generation (legacy) | WZmKWIoyOeqKEdbn | **deactivated**; nothing called it and it has no external trigger |
| 01 tender detection (legacy) | hiy8UJ2hy94RQCJo | **left active**: it exposes `POST /webhook/tenders`, which the dashboard's "Add opportunity" still uses unless the async intake flag is set in Vercel |

## Automatic draft guards (live)
`queue_auto_draft` was called for four leads. None created a job.

| Lead | Result |
|---|---|
| Austria, fit 80% (already accepted) | `ALREADY_ACCEPTED` |
| Netherlands, fit 67% | `FIT_NOT_ABOVE_70` |
| Unknown id | `LEAD_NOT_FOUND` |
| Simulated test lead | `TEST_LEAD` |

**Not yet seen live:** an automatic draft produced end to end. Both real leads above 70% (Austria 80%, Germany 75%) were accepted before the feature existed, so none qualifies today. The next scan that yields an unaccepted lead above 70% will exercise it; its job and execution IDs should be added to `docs/ARCHITECTURE.md` then.

## Known gaps left open
- The new ingestion workflow does not write `chunk_count`, and superseded document versions stay in `knowledge_documents` after a re-index (the points are correctly removed from Qdrant).
- The new 03 no longer routes `.md` uploads, although the upload workflow still accepts them.
- Other Code nodes call `new URL` (00 intake, 18 company research, "Neutral profiles" in 22). The n8n Code sandbox has no `URL` global, so these may fail on valid input; not yet checked.
- One-off workflows created for the runs (`oneoff_*`) are inactive and should be archived from the n8n UI.

## Later the same day
- **Workflow 23 (proposal review)** was published with the layout-capacity check from PR #28 (drift-checked: no drift). A slide edit that its layout cannot draw is refused with `400 {code:"REVISION_LAYOUT_CAPACITY",family,min,max}` instead of being saved and failing at regeneration.
- **`errorWorkflow` was missing on eleven live workflows** (03, 04, 08, 09, 11, 12, 17, 19, 22, 23, 25) although every export sets it to the error handler `3qyIiBfrSWIGE0PD` (workflow 10). My deploy script had copied the setting from the live workflow instead of from the export, so it was never added. It is now applied: all 16 published workflows (02, 03, 04, 05, 07, 08, 09, 11, 12, 17, 19, 22, 23, 24, 25, 26) carry it. Only the setting changed; nodes were identical to their exports.
