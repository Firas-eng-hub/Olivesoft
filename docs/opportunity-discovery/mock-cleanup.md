# Live-only frontend cleanup — 2026-10-20

The user requested removing mock data across the frontend, retaining manual additions, then pulling before pushing.

The dashboard no longer imports seed records or browser demo storage, simulates job progress or actions, offers sample PDF/PPTX downloads, or draws an illustrative proposal cover. Missing configuration and failed connection checks show an unavailable screen with retry. Empty live views stay empty. Real manual additions, generated artifacts and automatic scoring rules are preserved. Test fixtures remain isolated under tests and are never application data.

The exact remaining verification lead `bf42ab26-d132-4517-91cb-fe5d0be3d249` was flagged `is_test` through n8n execution **18327**. Its original intake key identifies it as the September verification fixture. The transaction asserted that the row remains stored, disappears from the pipeline, and all other pipeline memberships remain identical: **9 manual, 1 automatic**. The reproducible guarded maintenance SQL is `db/maintenance/hide_verified_mock_lead.sql`; it performs no deletion or schema change. Five previously flagged test leads remain hidden.

Read API workflow `HFwm7nYrcDS4adfZ`, active version **2ec61f36-4433-4368-806b-7524d4b0723c**, now filters flagged leads from job activity and direct lead-detail reads as well as the existing pipeline/list filters. Credentials were preserved; the Git export remains credential-free. Temporary cleanup workflow `vvi2wQO1G0q2dMuh` is archived.

Pulled main through **57f26a8** before pushing; retained its deadline-kind fields/labels and other changes. Final `npm run build` (including typecheck) passed. `live-only.browser.cjs` passed unconfigured/status-failure screens, ignored stale browser demo cache and all six empty live views. Existing `opportunity-pipeline.browser.cjs` passed two manual additions, one review, zero acceptances and desktop/mobile layouts at 1360/375px. Browser API responses are fixtures; authenticated production browser review and peer review remain open.
