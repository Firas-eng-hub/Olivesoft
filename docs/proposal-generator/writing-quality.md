# Writing quality of generated proposals (workflow 19)

`agentQuality(result, {language, clientName, corpus})` in `n8n/contracts/proposal-agents.js` scores a
`cited-agent-writing-v2` result from 0 to 100. It runs inside `agentWrite` (stored as `result.checks.quality`).
`n8n/scripts/score_content_runs.js` runs it on stored runs. The score is deterministic and needs no LLM call.

## Penalties

| Metric | What it catches | Penalty |
|---|---|---|
| `degraded` | items dropped, sections skipped or default titles from the final pass (`WRITING_DEGRADED`, excluding `:SHORTENED`) | 3 each, max 30 |
| `shortened` | items cut at a clause or word boundary by `agentShorten` | 1 each, max 8 |
| `pendingResponses` | requirement rows left as "Réponse … à préparer par OliveSoft" | 4 each, max 20 |
| `riskSlide` | no risk slide | 5 |
| `repetition` | highest token Jaccard between executive, solution, methodology and timeline | 5 above 0.20, 10 above 0.35 |
| `buyerFocus` | share of executive and context items that name the buyer or cite an offer, client or prospect source | 5 below 0.75, 10 below 0.50 |
| `anglicisms` | English jargon in a French deck that the offer itself does not use | 2 each, max 10 |
| `duplicateTitles` | identical slide titles | 3 each, max 9 |
| `genericTitles` | fallback titles from `AGENT_TITLES` | 2 each, max 6 |
| `countMismatch` | a title that announces a count different from its items ("Quatre briques" over 3) | 5 each, max 10 |

## Baseline before the changes (live runs, 2026-10-29 to 2026-11-02)

Run `7e72f645` (Musée de l'Armée CRM, stored anonymized in `n8n/tests/fixtures/agents/live-run-crm.json`) scores **11/100**:
20 degraded items, 7 of 7 responses pending, no risk slide, buyerFocus 0.4, 4 anglicisms (`customer 360`,
`journey`, `business`, `reporting`), 2 duplicate titles, 2 count mismatches.

The other four recent runs show the same pattern in their warnings:

| Run | Buyer | Degraded entries | Risk slide | Notes |
|---|---|---|---|---|
| `9c2b0e91` | Musée de l'Armée | 8 | skipped | 1 of 7 responses pending |
| `de5c4cbf` | Bordeaux Métropole Energies | 11 | skipped | 7 of 18 responses pending |
| `f3b62895` | AP-HP | 3 | kept, title "Trois risques" over 2 rows | 2 of 2 responses pending |
| `93b5046a` | Région Nouvelle-Aquitaine | 12 | skipped | "Trois projets comparables" over 2 items |

Most of the loss came from the final pass: a text over its character limit fell back to the strategy draft,
which was also too long, so the item was dropped. Response cells were limited to 60 characters.

## Changes

- The final pass cuts over-long text with `agentShorten` (sentence end, then clause break, then last whole word; it never adds words, so cited numbers stay valid) before it falls back or drops the item.
- Response cells stay at 60 characters (`AGENT_SECTIONS.responses.chars`). A 90-character limit passed the filler-word fit test but overflowed live (CNRS run, 2026-11-03): with three rows of real French text and long labels, 66 characters already overflow. `renderer/agents-fit.test.js` now also renders three realistic rows at the limit. Risk cells stay at 42 because 50 already overflows the risk table.
- Agent D receives `limits` per section and builds the argument from 3 win themes (buyer need, OliveSoft answer, proof). Each narrative section has its own job, and a vendor is named only when the offer names it.
- Agent E receives `offerJargon` and rules for French register, titles and counts, plus a before/after example.
- First-pass feedback now also covers anglicisms outside the offer, duplicate titles, title counts and repetition between sections. In the final pass, anglicisms become `STYLE_REVIEW` and a wrong count falls back to the default title.
- Continuation response tables are titled "… (1/3)".

## Scoring stored runs

Export a projection with the Supabase SQL editor (read-only), save it as JSON, then run
`node n8n/scripts/score_content_runs.js runs.json`:

```sql
with r as (select id, result from proposal_private.content_runs
  where result->>'method'='cited-agent-writing-v2' order by created_at desc limit 5)
select jsonb_agg(jsonb_build_object('id', r.id,
  'client', trim(split_part(r.result->'slides'->0->'body'->>1, '·', 2)),
  'offerTerms', '[]'::jsonb,  -- or the anglicisms found in the rfp source excerpts
  'result', jsonb_build_object('warnings', r.result->'warnings', 'slides', r.result->'slides',
    'sources', (select jsonb_agg(jsonb_build_object('id', s->>'id', 'role', s->>'role'))
                from jsonb_array_elements(r.result->'sources') s)))) from r;
```

## After the changes (live, 2026-11-03)

Run `f24e304d` (CNRS Délégation Paris-Centre, workflow 19 imported the same day) scores **78/100**: nothing dropped,
4 items shortened, a risk slide with "Deux risques" over 2 rows, no anglicisms, no duplicate or generic titles,
repetition 0.13. What it still loses: 2 of 6 responses pending (the knowledge base has no MCO/TMA reference, raised as
open questions) and buyerFocus 0.4 (the executive cites OliveSoft projects rather than the buyer's goals).

Its first render failed with `TEXT_OVERFLOW` because responses were then allowed 90 characters; they are back to 60
and the content was regenerated. The Musée de l'Armée proposal has not been regenerated yet.
