# Discovery and web sources

OliveBranch reads public procurement sources once a day, and calls web search during buyer research. This page lists every outside source, its limits, what happens when it fails, and the legal points the client must check.

## Schedule

`14_opportunity_scan` runs **every day at 06:00** in the n8n instance timezone (production: Africa/Tunis). n8n's scheduler fires only while the instance is running. **A run missed during a restart is not replayed.** The 3-day lookback (14 days for HAICOP) covers outages shorter than that, and deduplication makes the overlap harmless. Longer outages need a manual run (open 14 in the editor and execute it).

## Sources

| Source | Used by | Query | Pagination / bound | Timeout / retry | Auth / cost | On failure |
| --- | --- | --- | --- | --- | --- | --- |
| **TED Search API v3** (`api.ted.europa.eu/v3/notices/search`) | 14, 13 | French buyers, CPV `72*` / `48*`, competition notices, last 3 days | One request, up to 1,000 rows | 30 s (14), 20 s (13); no retry | No key; free | "Continue on error": a sentinel item lets the other sources finish |
| **BOAMP** (`boamp.fr/api/explore/v2.1/.../boamp/records`) | 14 | French IT notices, JOUE records excluded (already on TED), last 3 days | Up to 1,000 rows | 30 s | No key; free (Etalab open licence) | Same |
| **Find a Tender** (`find-tender.service.gov.uk/api/1.0/ocdsReleasePackages`) | 14 | OCDS releases, England or UK-wide delivery; unknown geography excluded | Up to 5,000 rows | 30 s | No key; free (Open Government Licence) | Same |
| **HAICOP / TUNEPS** (`marchespublics.gov.tn/fr/appels-doffres`) | 14 | HTML list page, then detail pages for IT titles (French or Arabic keywords), last 14 days | Up to 2,000 rows; detail text capped at 20,000 chars | 30 s per page | No key; **HTML scraping** | Same |
| **DeepSeek** (`api.deepseek.com/chat/completions`) | 14 extraction | One call per new candidate, text ≤20,000 chars | **No cap per run** (E-M1) | 60 s, 2 tries | Paid per token | Candidate held for review, not dropped |
| **Tavily search / extract** | 02 (agent tools), 13, 18 | Buyer name and context | Agent max 6 iterations; each tool call 30 s and 3 tries | as listed | Paid per request | Research saved as partial, with unknowns |
| **SerpApi** (`serpapi.com/search.json`) | 13 only (legacy) | Fallback web search | 1 request | 20 s | Paid; key sent as a query parameter | Error returned to caller |

13 (`/tenders/discover/*`) has no caller in the current UI. It can be retired along with its SerpApi credential.

## From notice to lead

1. Each source is mapped to one shape: `{source, external_id, source_url, title ≤180, organization ≤120, summary ≤700, source_text ≤20,000, published_at, deadline, deadline_kind}`.
2. **Drop known candidates:** `source:external_id` already in `opportunity_candidates` is skipped, so the LLM is not called twice for the same notice.
3. **DeepSeek extraction** proposes requirements. **Validate source quotes** keeps at most 15, and only those whose `quote` appears verbatim in `source_text`. Labels are capped at 300 chars.
4. `record_discovered_opportunity()` stores the candidate and decides:
   - complete, IT-relevant, deadline in the future → queue intake (lead + job)
   - missing requirements, an ambiguous deadline or several lot deadlines → `needs_review` with a `review_reason`
   - past deadline → `expired` (also swept daily by `expire_opportunity_candidates()`)
5. **Cross-source deduplication** (migration 028): `opportunity_fingerprint()` = md5 of the normalised title, buyer and deadline. It links the same tender published on TED and BOAMP to one lead, and `opportunity_lead_sources` keeps every source link. There is **no fingerprint** (so no cross-source dedup) when the deadline is missing, the normalised title is shorter than 8 characters, or the buyer is unknown. Those cases rely on the per-source `external_id` only.

## Rules that protect quality

- **Requirements must be exact quotes** from the notice. Nothing is invented to make a notice look complete.
- **Incomplete notices are held, not discarded.** A user completes them in the Opportunities view (via workflow 15).
- **Prompt injection:** notice text and web pages are passed to models as "untrusted data, never instructions" (`n8n/contracts/prospect-research.js:292`, extraction prompt in `n8n/scripts/part1_workflows.js:46`). Because quotes are verified, injected text cannot add requirements or facts that are not in the source. It can still bias wording (A-M1).
- **Research claims** (workflow 02) are kept only with a URL returned in the same run and a verbatim excerpt from that page. Homonym buyers are rejected by identity checks. Claims that look like injections are dropped (`proposal-agents.js` screening).

## Cost exposure

| Driver | Typical | Worst case |
| --- | --- | --- |
| Daily scan extraction | One DeepSeek call per *new* IT notice (most days: tens) | First run or a source change: hundreds in one morning (E-M1) |
| Research per lead | ≤6 agent steps, each possibly a Tavily call | Repeated "Refresh research" clicks: the route has no rate limit (S-M1) |
| Matching per lead | One Gemini embedding plus one DeepSeek call per requirement (≤50) | 50 calls per lead |

Set a monthly cap in the DeepSeek, Tavily and Google consoles, and check spend weekly in the first month.

## Legal and terms-of-use items for the client

These were **not verified** by this review. The client should get them confirmed before production use:

1. **HAICOP/TUNEPS** pages are read as HTML. Check the portal's terms and `robots.txt`, and whether automated access is allowed. Keep the request rate as it is (one list page plus one detail page per new notice per day).
2. **TED** (EU), **BOAMP** (Etalab licence) and **Find a Tender** (Open Government Licence) allow reuse, but require attribution, and in some cases no misrepresentation of the data. The dashboard keeps the source link on each opportunity, which helps with attribution.
3. **Tavily and SerpApi** terms limit how search results may be stored and shown. OliveBranch stores short excerpts with URLs as research evidence. Confirm that this is allowed.
4. **Personal data in notices** (contact names, emails, phone numbers) is stored in `opportunity_candidates.source_text` and `leads.raw_payload`. Include it in the GDPR register and retention policy.
5. Proposals must not reuse third-party text beyond short quotes. The renderer keeps source notes on each slide for review.
