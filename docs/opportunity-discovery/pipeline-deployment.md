# Opportunity pipeline deployment

Updated on 2026-10-20. At the user’s explicit request, migration 024 is applied live and n8n workflow 25 is published (`KcJx8sBYnu7gO0rS`, version `7f47afc7-660c-4429-987c-1c8528235cb8`). The frontend changes are included in this Git release at the user’s request; GitHub reports both Vercel deployments successful for feature commit `681e1cd`; the production site serves the new Add to pipeline code and its new private route returns 401 without a password. See [git-release.json](git-release.json). Vercel MCP previously returned team-scope 403. The country scanner remains published and unchanged by this pass. Hosted evidence: [pipeline-live.json](pipeline-live.json).

Every opportunity has an Add to pipeline control. Existing members show In pipeline; expired notices cannot be added. Incomplete notices open the existing review form before their manual addition is saved. A completed RAG match strictly above 70% appears automatically; 70%, lower scores and pending assessments stay in Opportunities unless explicitly added. Manual additions below 70% are allowed, as requested. Existing and future explicit acceptances also remain deliberate manual choices. Adding to pipeline does not accept the opportunity or start a proposal.

The rule is computed by the PostgreSQL view `public.opportunity_pipeline` from persisted judgments/status and manual additions. Assessment intake still runs for candidates outside the visible pipeline. The frontend displays database membership and does not calculate pipeline eligibility. Test leads and expired automatic matches are excluded. Manual additions are idempotent and stored separately in `opportunity_pipeline_additions` with RLS and backend-only access.

Deploy in this order:

1. Migration `db/migrations/024_opportunity_pipeline.sql` is already applied after migration 023 to the existing database. It adds one table, one view and one function; it does not reset or delete leads. The transaction preserves accepted opportunities as manual additions. This migration passed disposable PostgreSQL checks and was applied live in execution `18163`; do not reapply it blindly.
2. Workflow `25_opportunity_pipeline` (`KcJx8sBYnu7gO0rS`) is now published in n8n; verify its active version before the Git frontend release. Its two webhook nodes use existing credential `OLIVESOFT_N8N_UPLOAD_API_KEY`; its database nodes use `Postgres account`. The local import export is credential-free and inactive. Confirm GET `/webhook/olivesoft/v1/pipeline` and POST `/webhook/olivesoft/v1/opportunities/pipeline` reject unauthenticated requests, then verify authenticated list/add/replay and incomplete/expired cases.
3. Release the reviewed Git changes to the Vercel production branch through the repository's review process, with project root `dashboard`. Existing server-only Vercel configuration is sufficient. The new frontend depends on step 2; releasing it first will cause overview reads to fail. There is no new environment variable or browser secret.
4. In the live dashboard, verify the Opportunities list, a manual low-fit addition, In pipeline after refresh, a completed score above 70% automatically appearing, and an exact 70% opportunity staying out until manually added. Verify adding never calls the acceptance endpoint. Check pipeline totals/overview and review details outside the pipeline. Record execution IDs and browser evidence before sign-off.

Validation completed locally:

- `npm run typecheck` and `npm run build` passed.
- `node dashboard/tests/opportunity-pipeline.test.cjs` passed 3 authorization/input/transport/error tests.
- `bash db/tests/run_country_sources.sh` passed disposable PostgreSQL migration checks, 0/69/70/71/100% boundaries, pending/expired/test lead exclusion, manual low-fit override, replay, incomplete/missing notices, and no acceptance/proposal side effect. It also executes the actual exported workflow SQL; only the unrelated proposal-status function is stubbed in the disposable schema.
- All six n8n node configurations and the full SDK graph validated through MCP; credential bindings and the final published version read back successfully.
- `dashboard/tests/opportunity-pipeline.browser.cjs` passed with explicit browser API fixtures at 1360px and 375px: 2 manual additions, 1 reviewed incomplete notice, 0 acceptance calls, no page errors, and no horizontal overflow. These fixtures are UI evidence, not a hosted integration run. Screenshots: `pipeline-desktop.png` and `pipeline-mobile.png`.

Browser command (use an existing Playwright installation and Chromium):

```bash
PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_PATH=/path/to/chrome \
  node dashboard/tests/opportunity-pipeline.browser.cjs
```

Regenerate workflow 25 with `node n8n/scripts/export_opportunity_pipeline.js`. Roll back the frontend to restore the previous display; the additive membership table and published read workflow can remain. Peer review and authenticated real-account browser verification remain open; the Git deployment and public production route checks passed.

Hosted rollout verification: migration execution `18163` confirmed RLS and denied `anon`/`authenticated` direct access. Transaction `18172` verified manual addition of a real 0% match, idempotent replay, and no acceptance/proposal effects, then rolled the addition back. Authenticated API execution `18210` returned 10 pipeline items (9 existing manual choices and 1 automatic qualifier), safe replay 200, invalid-input 400 and missing-opportunity 404. Both production routes reject unauthenticated calls with 403. An initial malformed-ID 500 was corrected and the final query passed both hosted and disposable checks. These API checks do not claim the new frontend is deployed.
