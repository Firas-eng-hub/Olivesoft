# Live baseline: accept → automatic proposal (2026-10-19)

First real end-to-end proposal generated in production through the dashboard accept flow.

## Run
- **Offer:** "Modernisation plateforme de données cloud". Lead `bf42ab26-d132-4517-91cb-fe5d0be3d249`, status `matched`, fit score 100 %.
- **Trigger:** dashboard Pipeline → offer → Edit acceptance → **Accept and generate** (team password lock screen only). Workflow 15 then started 24.
- **Proposal:** `639b6087-1696-451d-a81b-fa3d66db9346`, workspace actor `00000000-0000-4000-8000-000000000001`, language `fr` (detected).
- **n8n executions of 24:** 16884, 16890 and 16898, plus a later retry that completed generation. Workflows 16–23 do not save executions (workspace bearer); proof is the DB rows below.

## Timeline (UTC, from `delivery_runs.trace` / `content_runs.trace`)
| Time | Stage |
|---|---|
| 21:16:53 | 24 run 16884: proposal seeded, then the offer text was rejected by 17 (`INVALID_UPLOAD`) |
| 21:18:34 | 17 fixed: webhook v2.1 ignores the v1 `binaryData` option; body now read as binary or text |
| 21:20:10 | Retry: offer text analysed by 17 (3 requirements, deadline parsed) |
| 21:20:25 | Delivery `profiles` → `content` |
| 21:20:26 | Content: strategy (deepseek-v4-pro) |
| 21:20:31 | Content: writing (deepseek-flash) |
| 21:20:46 | Content: checking → `content_ready` (7 slides) |
| 21:20:46 | Delivery `render` (Vercel renderer) |
| 21:20:50 | Delivery `upload` |
| 21:20:51 | Delivery **`ready`** |

Generation time from analysed offer to ready files: **about 26 s**.

## Artifacts (`proposal_private.artifacts`, bucket `olivesoft-proposal-private`)
| Kind | Size | SHA-256 (prefix) | Verified | In storage |
|---|---|---|---|---|
| rfp (offer text) | 307 B | 507ebcc9c731 | yes | yes |
| pptx | 105 099 B | 38b99700c945 | yes | yes |
| pdf | 20 645 B | 09e799ba691a | yes | yes |

Template: `olivesoft-corporate@1.0.0` (provisional).

## Defects found and fixed during the run
1. **17 `Validate upload`:** the text body was not read on webhook v2.1. It now accepts binary or text, rebuilds the binary for storage, and returns a fixed reason code.
2. **24 response handling:** HTTP responses were read as streams, then as `body` instead of `data` in text mode. It now parses `data`, and success follows the HTTP code (17: 200/201; 22: 200 = ready, 202 = running).
3. **The lead status was left as `failed`/`GENERATION_200`** by the pre-fix run although delivery was ready. It was corrected with `lead_generation_mark(...,'ready','ready')`.

## Not yet verified
- PPTX/PDF download and the inline preview in the Proposals tab, done by the user in the browser.
- Content quality. It is still the extractive pipeline (two LLM calls that pick IDs). The multi-agent content (Step 7: template v2, strategy and writing agents, compliance, email, Canva) comes next.
