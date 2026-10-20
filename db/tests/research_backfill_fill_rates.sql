-- A8 research backfill gate (read-only). Run after the one-off backfill, against the database the owner chose:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/tests/research_backfill_fill_rates.sql
-- Cohort = pipeline leads + top 20 by fit (the same text as COHORT_SQL in n8n/scripts/research_backfill.js),
-- measured on each lead's latest prospect. Fails when the sector fill rate is below 70%, when fewer than 60% of
-- the leads have at least one cited fact, or when any claim is uncited. A revenue range for 30% is a target (NOTICE).
DO $fill$
DECLARE r record;
BEGIN
WITH ranked AS (
  SELECT l.id AS lead_id, a.fit_score, EXISTS(SELECT 1 FROM public.opportunity_pipeline p WHERE p.lead_id=l.id) AS in_pipeline,
    row_number() OVER (ORDER BY a.fit_score DESC NULLS LAST, l.updated_at DESC, l.id) AS fit_rank
  FROM public.leads l JOIN public.opportunity_assessments a ON a.lead_id=l.id
  WHERE NOT l.is_test AND l.status IN ('matched','proposal_ready') AND a.fit_score IS NOT NULL
), cohort AS (
  SELECT lead_id, fit_score, in_pipeline, fit_rank FROM ranked WHERE in_pipeline OR fit_rank<=20
), latest AS (
  SELECT c.lead_id, p.sector, p.revenue_range, p.projects, p.partners, p.needs, p.evidence FROM cohort c
  LEFT JOIN LATERAL (SELECT pr.sector, pr.revenue_range, pr.projects, pr.partners, pr.needs, pr.evidence
    FROM public.prospects pr WHERE pr.lead_id=c.lead_id ORDER BY pr.created_at DESC, pr.id DESC LIMIT 1) p ON true
), cited AS (
  -- A citation counts only with an https URL and a verbatim excerpt of at least 20 characters.
  SELECT l.lead_id, coalesce(array_agg(e.value->>'url') FILTER (WHERE e.value->>'url' ~ '^https://' AND length(coalesce(e.value->>'excerpt',''))>=20), '{}') AS urls,
    count(*) FILTER (WHERE e.value IS NOT NULL AND (coalesce(e.value->>'url','') !~ '^https://' OR length(coalesce(e.value->>'excerpt',''))<20)) AS bad_citations
  FROM latest l LEFT JOIN LATERAL jsonb_array_elements(coalesce(l.evidence,'[]'::jsonb)) e(value) ON true GROUP BY l.lead_id
), facts AS (
  SELECT l.lead_id,
    l.sector IS NOT NULL AS has_sector,
    l.revenue_range IS NOT NULL AS has_revenue,
    (l.sector IS NOT NULL OR l.revenue_range IS NOT NULL OR jsonb_array_length(coalesce(l.projects,'[]'))>0 OR jsonb_array_length(coalesce(l.partners,'[]'))>0
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(l.needs,'[]')) n(value) WHERE n.value->>'source'='public')) AS has_cited_fact,
    c.bad_citations
    + (CASE WHEN l.sector IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(l.evidence,'[]')) e(value)
        WHERE (e.value->>'field'='sector' OR e.value->>'field' IS NULL) AND e.value->>'url'=ANY(c.urls)) THEN 1 ELSE 0 END)
    + (CASE WHEN l.revenue_range IS NOT NULL AND NOT (l.revenue_range->>'source_url' = ANY(c.urls)) THEN 1 ELSE 0 END)
    + (SELECT count(*) FROM jsonb_array_elements(coalesce(l.projects,'[]')||coalesce(l.partners,'[]')) f(value)
        WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(f.value->'source_urls','[]')) s WHERE s = ANY(c.urls)))
    + (SELECT count(*) FROM jsonb_array_elements(coalesce(l.needs,'[]')) n(value) WHERE n.value->>'source'='public'
        AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(n.value->'source_urls','[]')) s WHERE s = ANY(c.urls))) AS uncited
  FROM latest l JOIN cited c USING (lead_id)
)
SELECT count(*) AS leads,
  round(100.0*count(*) FILTER (WHERE has_sector)/nullif(count(*),0),1) AS sector_pct,
  round(100.0*count(*) FILTER (WHERE has_cited_fact)/nullif(count(*),0),1) AS cited_fact_pct,
  round(100.0*count(*) FILTER (WHERE has_revenue)/nullif(count(*),0),1) AS revenue_pct,
  coalesce(sum(uncited),0) AS uncited_claims
INTO r FROM facts;
  RAISE NOTICE 'research backfill: % leads, sector % %%, cited fact % %%, revenue range % %%, uncited claims %',
    r.leads, r.sector_pct, r.cited_fact_pct, r.revenue_pct, r.uncited_claims;
  IF r.leads = 0 THEN RAISE EXCEPTION 'research backfill gate: empty cohort'; END IF;
  IF r.uncited_claims > 0 THEN RAISE EXCEPTION 'research backfill gate: % uncited claim(s)', r.uncited_claims; END IF;
  IF r.sector_pct < 70 THEN RAISE EXCEPTION 'research backfill gate: sector % %% is below 70 %%', r.sector_pct; END IF;
  IF r.cited_fact_pct < 60 THEN RAISE EXCEPTION 'research backfill gate: cited fact % %% is below 60 %%', r.cited_fact_pct; END IF;
  IF r.revenue_pct < 30 THEN RAISE NOTICE 'research backfill target missed: revenue range % %% is below 30 %%', r.revenue_pct; END IF;
END $fill$;
