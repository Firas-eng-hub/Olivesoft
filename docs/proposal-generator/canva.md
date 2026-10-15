# Phase 8 — Optional Canva integration

Implemented locally on 2026-10-15. The user explicitly chose **keep Canva unconfigured for this phase**. No OAuth, design creation, upload, account changes or production integration was attempted. Phase 9 remains unauthorized.

## Actual capability and configuration boundary

Current tools expose `canva_search_designs`, `canva_get_design`, `canva_get_design_pages`, `canva_create_design` and `canva_import_design_from_url` (hosted `mcp__codex_apps__` names). Visibility is not evidence of authorization. Phase 0 recorded a successful empty search; this phase did not retest the account following the user's choice. No import/edit capability is verified.

The [official quickstart](https://www.canva.dev/docs/apps/quickstart/) was rechecked on 2026-10-15: Developer Portal clients use `https://api.canva.com/connect/v1/mcp`; waitlist clients use `https://mcp.canva.com/mcp`. Personal assistant clients may already offer the Canva connector. To configure later, connect Canva through the client's supported connector/settings flow and complete the Canva sign-in/consent screen yourself. For a custom MCP client, follow the quickstart's access-specific setup and registered redirect configuration. Do not paste client secrets or tokens into chat, Git or dashboard settings. After configuration, authorize a read-only search before testing any upload.

The [documented MCP URL import](https://www.canva.dev/docs/apps/mcp/tools/import-design-from-url/) is for public HTTPS files. Its current hosted schema additionally exposes `design_file` with runtime conversion, while its description excludes local/private/agent-generated files. That extension is unverified; we do not use it or publish private proposal files to work around the restriction.

Production app authorization is separate. [REST authentication](https://www.canva.dev/docs/apps/rest-apis/authentication/) requires a registered app and redirect, user OAuth authorization code with PKCE, server-held client credentials, state verification and token lifecycle management. Refresh tokens rotate and require serialized refresh. The development connector cannot supply runtime credentials. Required scopes for this adapter are `design:content:write` for import/status and `design:meta:read` for design verification. Future n8n credentials should be named `OliveSoft Canva OAuth`; never export credential values. Multi-user deployment needs per-user credential selection and owner binding, not one shared Canva account.

## Adapter and integration contract

[canva.js](../../n8n/contracts/canva.js) is import-free source for credential-bound n8n HTTP Request/Code nodes. It is deliberately **not wired to a workflow or exposed by an application endpoint** while unconfigured. There is no dashboard enable flag that implies runtime availability. It provides:

- `canvaAvailability`: unconfigured, authorization required, missing scopes or available, based on trusted runtime credential state. Development MCP availability never enables it.
- `canvaRequest`: fixed documented [binary import](https://www.canva.dev/docs/apps/rest-apis/reference/design-imports/create-design-import-job/), [import status](https://www.canva.dev/docs/apps/rest-apis/reference/design-imports/get-design-import-job/) and [Get design](https://www.canva.dev/docs/apps/rest-apis/reference/designs/get-design/) requests. Authorization is injected by the HTTP node credential, never returned in the request descriptor. Standard Buffer provides UTF-8 title Base64; no npm imports are required.
- `canvaImportResult`: async pending/failure states, provider job identity validation and every design ID when Canva splits an import. Success alone does not expose a URL.
- `canvaVerifiedDesign`: validates a matching authenticated Get design response and its actual HTTPS Canva edit URL. Never synthesize an edit URL from an ID. This validates provider metadata, not visual fidelity or independent browser editing.
- `canvaRetryDecision`: at most six GET attempts with 2–60-second delays. Call only after an in-progress status or retriable transport response. Pause for explicit resumption after budget exhaustion. Do not repeat an ambiguous POST: a timeout/5xx may have created a design already. Reauthorize after 401/403.

Before enabling runtime import, an n8n caller must authenticate the Supabase user and authorize the existing private artifact using the Phase 7 ownership path; retrieve and verify its bytes/digest, then supply trusted metadata and the private binary property. A browser-provided `verified` flag is never authority. Preserve `{schema_version, job_id, lead_id, operation, input, result, warnings}` with one explicit result when wiring a sub-workflow. Keep the original successful PPTX and its delivery state independent from Canva.

Remaining runtime wiring is blocked on configured OAuth: persist an owner/proposal/artifact-bound optional Canva run with the provider job ID immediately after POST; serialize starts and refresh; resume GET polling without re-uploading; verify all split design IDs; retain verified designs if another verification fails and report a partial result. Persist sanitized codes, never provider error text/tokens. An ambiguous POST needs reconciliation/manual intervention, not automatic re-import. These persistence and credential bindings are handoff requirements, **not implemented or live-tested functionality**. No SQL migration or hosted workflow was added for an unconfigured integration.

Returned edit URLs are temporary (currently documented as 30 days) and account-specific. Refresh Get design before presenting an old link; never reuse across owners. `Open in Canva` may appear only after authenticated verification for that owner and artifact. The current UI has no such link.

## Working fallback and acceptance checks

For a ready proposal, the workspace instructs the user to download the existing PPTX, sign into their own Canva account and upload it as a new design. It does not collect a pasted URL or imply that a manual upload was verified. Canva failure/unavailability cannot remove the PPTX.

Mock/contract tests: `node --test n8n/tests/canva.test.js`. These cover unavailable authorization/scopes, binary metadata, async and split results, failures, ID mismatch, unsafe URL rejection, bounded retries and uncertain POST behavior. They do not prove Canva accepted a PPTX.

Before acceptance, configure and authorize the user's connection, then separately configure production OAuth and runtime wiring; import a synthetic private fixture, record real job/design readback and verify the returned link in that same account. Compare representative cover, table, architecture and timeline pages against original PPTX previews, checking fonts/layout and selectable core elements. Real import, browser editing, visual parity, user ownership and runtime recovery tests remain blocked/unverified. Keep explicit parity warnings until reviewed. No Phase 8 acceptance gate is marked complete.
