# Research backfill: live fill rates (2026-10-20)

Cohort: the 4 pipeline leads plus the top 20 leads by fit. The pipeline leads are also in the top 20, so the cohort is **20 leads**.
Run: `queue_pipeline_research` for each lead, executed by job runner 07 and the agentic workflow 02 (Tavily search and extract, DeepSeek).
Measured on each lead's latest `prospects` row with the logic of `db/tests/research_backfill_fill_rates.sql`.

| Measure | Result | Gate |
|---|---|---|
| Leads in the cohort | 20 | |
| Sector filled | 95.0% (19/20) | ≥ 70% |
| At least one cited fact | 95.0% (19/20) | ≥ 60% |
| Revenue or budget range | 35.0% (7/20) | 30% (target) |
| Past projects | 90.0% | |
| Key partners | 75.0% | |
| Public domain needs | 90.0% | |
| Uncited claims | **0** | 0 |

All gates pass. Every kept claim has an https URL returned by a tool in the same run and a verbatim excerpt of at least 20 characters.

## Per lead (fit, S = sector, R = revenue range, projects/partners/public needs/citations)

| Buyer | Fit | S R | Proj | Part | Needs | Cit |
|---|---|---|---|---|---|---|
| ASFINAG (Austria) | 80 | S R | 5 | 5 | 5 | 19 |
| ProVitako (Germany) | 75 | S - | 4 | 4 | 3 | 12 |
| Espoon kaupunki (Finland) | 69 | S - | 3 | 3 | 4 | 17 |
| Belastingsamenwerking Gouwe-Rijnland (NL) | 67 | S R | 1 | 1 | 2 | 8 |
| ACTION LOGEMENT SERVICES | 65 | S - | 2 | 1 | 3 | 9 |
| Fakultní nemocnice Motol a Homolka | 64 | S - | 1 | 0 | 2 | 7 |
| GIP RECIA | 63 | S - | 4 | 2 | 2 | 13 |
| EDF SA | 57 | S R | 5 | 4 | 3 | 16 |
| GIP MDS | 50 | S R | 5 | 2 | 4 | 20 |
| Valstybinė mokesčių inspekcija (LT) | 50 | S - | 1 | 1 | 1 | 5 |
| France Médias Monde SA | 50 | S - | 4 | 5 | 5 | 17 |
| Direction du Projet d'Agglomération Grand… | 50 | S - | 3 | 5 | 5 | 21 |
| Metsähallitus | 50 | S R | 3 | 4 | 2 | 12 |
| Valgdirektoratet | 50 | - - | 0 | 0 | 0 | 0 |
| Manufacture Tunisienne des Tabacs de Kairouan | 50 | S - | 2 | 0 | 3 | 11 |
| Communauté de communes du Vimeu | 50 | S - | 5 | 5 | 4 | 16 |
| Comité de concertation et de coordination… | 50 | S R | 4 | 4 | 4 | 14 |
| Métropole européenne de Lille | 50 | S - | 5 | 0 | 5 | 17 |
| ALTEMED | 40 | S R | 3 | 4 | 4 | 15 |
| Universiteit Gent | 38 | S - | 0 | 0 | 0 | 2 |

## What happened on the way

- The first run (4 of 20 jobs) produced empty cards: `tool_calls: 6` but `retrieved_urls: 0`, with every citation dropped as "unknown URL".
- Cause: the n8n Code node sandbox has no `URL` global. `prPublicUrl` and `prHost` used `new URL` inside a `try/catch`, so every source was silently rejected. The tests passed because Node has `URL`.
- Fix: URLs are parsed by hand in `n8n/contracts/prospect-research.js`; a new test runs the validator in a bare `vm` context without `URL`. 02 was republished (drift-checked, only the Validate Prospect node changed).
- The other 15 queued jobs were stopped (marked failed) before running; all 20 leads were then re-queued with new idempotency keys and completed.
- Other workflows still call `new URL` in Code nodes (`00_intake`, `18_company_research`, and the "Neutral profiles" node of `22_proposal_delivery`). They have not been checked for this limitation.
