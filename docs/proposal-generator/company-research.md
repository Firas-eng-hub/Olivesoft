# Company research and brand intelligence — Phase 3

Local implementation; review and hosted verification pending. [Workflow 18](../../n8n/workflows/18_company_research.json) is separate from legacy lead research, ingestion and generation. Its import-free [service](../../n8n/contracts/company-research.js) populates `CompanyProfile`; [migration 010](../../db/migrations/010_company_research.sql) persists separate owner-scoped client and bidder registries. It requires Phase 1 migration 008; Phase 2/009 is not a prerequisite. There is no orchestrator, writing, scoring, slide design, generation or proposal-job transition.

## Capability and source decisions

Inspected actual workflow 02: it uses Tavily search at a fixed provider endpoint plus a GLM researcher, but its claims are prospect-only and no brand registry exists. Reuse the provider/credential pattern, not that workflow's shared prospect output or its model. The installed Tavily integration skill and current official [Extract API](https://docs.tavily.com/documentation/api-reference/endpoint/extract) document `POST https://api.tavily.com/extract`, `results[].raw_content`, `images` and per-URL `failed_results`; these inform the export. Runtime authentication is an n8n Header Auth credential, independent of development MCP or CLI access. No new packages execute in production Code nodes. Available development tools include web access, Composio and Canva; none is required or called by the application. Canva setup remains Phase 8.

The user confirmed `https://www.olivesoft.fr/en` as the intended OliveSoft website and explicitly confirmed OliveSoft is the bidder. See the [real source/asset evidence](olivesoft-source-registry.json). On 2026-10-15 the public HTML referenced `/sites/default/files/olivesoft-logo_0.svg`; direct HTTPS retrieval returned a 17,940-byte SVG, SHA-256 `fa87557e048187c4544b6785506bedf5b60cac26b43ea3416cc3d6a1c62a27cf`, width 490, height 118. XML metadata was inspected; this was not visual QA. No logo bytes are committed or activated. The inspected file is temporary and may disappear. This establishes a genuine page-referenced asset retrieval, not reuse permission, an approved variant, or a hosted execution. No authoritative brand kit was established in this inspection. HTML links to Raleway, Open Sans and Rubik are website observations only. Appendix A's proposed colors remain provisional; no approved font/color tokens have been inferred.

## Explicit research API

After importing/binding/publishing the reviewed workflow, call `POST /webhook/olivesoft/v1/proposals/company-research` with server-only `api-key`, an individual Supabase `Authorization: Bearer …` token, and JSON. No dashboard route/UI was added; UI is Phase 7. Keep credentials out of files and shell history.

Synthetic example (fixture domains, not live companies):

```json
{
  "proposalId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "role": "client",
  "expectedName": "Synthetic Buyer",
  "officialUrl": "https://buyer-fixture.org/",
  "identityConfirmed": true,
  "pages": ["https://buyer-fixture.org/about"],
  "facts": [{
    "url": "https://buyer-fixture.org/about",
    "quote": "Synthetic Buyer operates a public services portal."
  }],
  "brand": [],
  "manualLogo": null
}
```

The caller must review the official company/domain and select exact quotations. `expectedName` must exactly match the selected role's immutable proposal request name. Equal client/bidder names are held with `COMPANY_IDENTITY_CONFLICT`. A profile is bound to `<proposal UUID>:<role>`; source and asset IDs use that namespace. The database locks the parent proposal during saves and rejects sharing the other role's domain. If related companies legitimately share a domain or name, obtain distinct confirmed identities and a reviewed exception in a later change; do not bypass these checks. Identity verification means **user-confirmed domain plus a retrieved excerpt containing the exact company name**, not verification of legal registration. Branding/facts are withheld when that evidence is absent. A name abbreviation mismatch needs manual review.

The [structured demonstration](../../n8n/tests/fixtures/company/separate-profiles.json) contains two separate synthetic profiles with different IDs, domains, facts, and source/asset namespaces. It is generated from mocks, not a live execution.

One call researches one role. Repeat for `bidder` with its own name, domain, evidence and assets. Owner-scoped reads use the same endpoint with `{"operation":"get","proposalId":"UUID"}` and return `{proposalId, profiles:{client:…, bidder:…}}`. Missing roles are absent, never copied from the other company. Success uses `{schema_version, job_id:null, lead_id:null, operation:"company_research", input, result, warnings}`. Missing/foreign proposals both return 404; authentication failure is 401 and unavailable Auth/persistence is 503. Registry reads are separate from the existing foundation snapshot.

Input supports at most three explicit URLs on exactly the confirmed hostname, twelve selected facts and twelve brand entries. HTTPS, no credentials/ports/fragments, no IP literals, and conservative public hostname forms are required. Fetches go only to the fixed Tavily endpoint; URLs from page text never become tool calls. No direct application fetch of company hosts, image candidates or arbitrary redirects occurs. Tavily operates the external retrieval boundary; provider DNS/redirect behavior is not independently audited here. Only exact requested result URLs are accepted; failures, duplicate results, missing text and pages beyond 32,000 characters become explicit unknowns. A provider error produces a persisted partial/neutral profile and generic warning, not invented facts or leaked provider diagnostics. HTTP calls have finite timeouts and redirects disabled at the provider endpoint. The request is capped at 210,000 characters; saved registry at 512 KiB. These are application checks, not a claim that the HTTP node streams or caps provider responses before parsing.

Facts are exact selected excerpts, attributed to the official source, not model paraphrases. Every accepted fact/brand item carries source IDs; sources record requested URL, access timestamp, role, raw bounded excerpt and `trust: untrusted-external-data`. Brand entries contain `{url, quote, kind, value}` where kind is `color`, `font` or `guideline`. The selected value must occur literally in the exact supporting quote; colors must be six-digit HEX. `verified:true` here means **user-reviewed official excerpt matched**, not independent semantic/legal verification. A reviewer is responsible for selecting a statement that actually establishes the brand rule. Raw source text is never executed or sent to a model. A heuristic omits recognizable instruction-like quotes; security does not depend on that heuristic because there is no instruction interpreter. Later agents must preserve this data boundary.

## Asset registry and manual/neutral fallback

Provider image URLs on the confirmed hostname are registered as **unverified candidates**, with source ID and unknown rights. They may depict partners, icons or unrelated images; they are not approved logos. Off-domain/CDN links are omitted conservatively. URLs are not downloaded by the production workflow and never become an automatic logo. Font files are never fetched or packaged.

When no safely retrievable, approved logo is available, `manualLogo` can carry `{url, pageUrl, rights, bytesBase64}` for a user-supplied PNG of at most 128 KiB and dimensions 1–2048. The source page must have been retrieved for this confirmed company. The importer checks canonical base64, PNG signature, IHDR metadata and IEND marker; this is a bounded format sanity check, **not full image decoding, a malware scan or proof that those bytes came from that URL**. SQL records a SHA-256 content digest. Manual bytes and rights statements stay private; they remain `verified:false`, `manual-review-required`, `user-upload-not-independently-retrieved`. SVG/HTML/font uploads are rejected. The real OliveSoft SVG above is inspection evidence, not a supported PNG upload or automatic runtime asset.

All profiles retain an explicit neutral fallback with `logo:null`, empty colors/fonts and manual-review unknowns. Source-backed brand metadata is available separately for later reviewed design decisions; nothing in Phase 3 applies a palette or inserts a logo. Rights remain unknown unless explicitly supplied, and a supplied statement is not independently verified. Obtain an approved asset/usage guide from the owner rather than generating/redrawing a logo. No uploaded asset is published by this phase.

The registry stores one current snapshot per proposal/role; an explicit new research call replaces that role only, including a partial result if the provider now fails. This is intentional and visible. Immutable research history, orchestration, automated retries and downstream invalidation belong to later authorized work. There are no fake job/progress updates. Private table RLS allows owner reads only; backend functions are invoker-rights and revoked from browser roles. An individual Auth user ID is obtained before SQL, never from request fields.

## Verification and deployment handoff

```bash
node n8n/scripts/export_company_research.js
node --test --test-isolation=none n8n/tests/company_research.test.js n8n/tests/proposal_foundation.test.js n8n/tests/rfp_ingestion.test.js dashboard/tests/proposal-proxy.test.cjs dashboard/tests/rfp-proxy.test.cjs
bash db/tests/run_company_research.sh
cd dashboard
npm run typecheck
```

The SQL runner creates and removes only its named disposable PostgreSQL 16 container with no mounts or host ports. It applies 008, the existing foundation assertions and 010. The graph harness executes actual exported Code nodes, branches and SQL; Auth and Tavily responses are explicit fakes. Coverage includes separate profiles/claims, role/name/domain conflicts, owner/RLS denials, no provider call before identity/ownership checks, rejected invented quotes and verified-logo flags, provider failure, manual PNG digest and unchanged proposal jobs. Unit fixtures cover injection, URL forms, ambiguous/oversized responses, fonts/colors and neutral fallbacks. These checks do not prove real Azure n8n execution, provider service behavior or Supabase Auth.

Before deployment:

1. Review/apply 008 and 010 to Supabase; keep `proposal_private` outside exposed schemas and backend service functions unavailable to browser roles. No hosted migration was executed in this phase.
2. Import workflow 18 inactive. Bind webhook Header Auth to the existing `api-key`; `Verify Supabase user` to `OliveSoft Supabase Auth` (publishable/anon `apikey`); SQL nodes to `Postgres account`; `Extract official sources` to the existing Tavily credential with `Authorization: Bearer …`. No credential values, `$env`, or npm imports are embedded. Provider runtime availability remains unverified.
3. Verify deployed node versions, Code-node `URL`/`Buffer` availability, HTTP options and webhook path collisions; publish only after review. Leave execution-data saving/pinning disabled because requests contain user tokens and may include private uploaded bytes.
4. Record real two-account ownership checks and both distinct company runs, provider failure and persistence readback. Confirm official company roles, asset permissions and approved brand rules with the owner. Development-time public asset retrieval is not this live evidence.

Phase 4 has not begun. Review, hosted migration/binding/publication, runtime checks, approved logo/brand rules remain handoff items.
