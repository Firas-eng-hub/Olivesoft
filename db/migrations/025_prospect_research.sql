-- 025: agentic prospect research (workflow 02, n8n/contracts/prospect-research.js).
-- * revenue_estimate arrives as a sourced range {min,max,currency,year,basis,source_url} or null. The numeric
--   column cannot hold it, so it is kept in prospects.revenue_range; revenue_estimate stays for legacy numbers.
-- * Every research run inserts a new prospect row, so a refresh is visible and history is kept; readers take
--   the latest row per lead (created_at, then id).
-- * The database re-checks the n8n validator: a sector, project, partner, public need or revenue range is kept
--   only when one of the stored citations backs it. Nothing uncited is persisted.
-- Apply after 006 (persist_prospect) on a schema that has public.prospects. Additive; existing rows are kept.
BEGIN;

ALTER TABLE public.prospects
  ADD COLUMN IF NOT EXISTS revenue_range jsonb,
  ADD COLUMN IF NOT EXISTS research jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.prospects DROP CONSTRAINT IF EXISTS prospects_revenue_range_shape;
ALTER TABLE public.prospects ADD CONSTRAINT prospects_revenue_range_shape CHECK (revenue_range IS NULL OR (
  jsonb_typeof(revenue_range)='object' AND jsonb_typeof(revenue_range->'min')='number' AND jsonb_typeof(revenue_range->'max')='number'
  AND (revenue_range->>'min')::numeric > 0 AND (revenue_range->>'min')::numeric <= (revenue_range->>'max')::numeric
  AND revenue_range->>'currency' ~ '^[A-Z]{3}$' AND revenue_range->>'year' ~ '^(19|20)[0-9]{2}$'
  AND revenue_range->>'basis' IN ('revenue','annual_budget','operating_budget') AND revenue_range->>'source_url' ~ '^https://'));
CREATE INDEX IF NOT EXISTS prospects_lead_latest_idx ON public.prospects (lead_id, created_at DESC, id DESC);

-- Latest prospect per lead: the one row every reader uses.
CREATE OR REPLACE VIEW public.latest_prospects AS
SELECT DISTINCT ON (p.lead_id) p.* FROM public.prospects p ORDER BY p.lead_id, p.created_at DESC, p.id DESC;
REVOKE ALL ON public.latest_prospects FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.persist_prospect(p_payload jsonb)
RETURNS TABLE(lead_id uuid) LANGUAGE plpgsql AS $$
DECLARE
  v_lead uuid := (p_payload->>'lead_id')::uuid;
  v_sources jsonb := '[]'::jsonb;
  v_urls text[];
  v_sector text;
  v_range jsonb := p_payload->'revenue_estimate';
  v_projects jsonb;
  v_partners jsonb;
  v_needs jsonb;
  v_warnings jsonb := CASE WHEN jsonb_typeof(p_payload->'warnings')='array' THEN p_payload->'warnings' ELSE '[]'::jsonb END;
  v_filled integer;
BEGIN
  IF v_lead IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid prospect payload' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('prospect:' || v_lead::text,0));
  -- Citations: https URL, verbatim excerpt of at least 20 characters and a claim.
  SELECT coalesce(jsonb_agg(s.value),'[]'::jsonb) INTO v_sources
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_payload->'raw'->'sources')='array' THEN p_payload->'raw'->'sources' ELSE '[]'::jsonb END) s(value)
  WHERE jsonb_typeof(s.value)='object' AND s.value->>'url' ~ '^https://' AND length(coalesce(s.value->>'excerpt',''))>=20
    AND length(coalesce(s.value->>'claim',''))>=4;
  v_urls := ARRAY(SELECT DISTINCT s.value->>'url' FROM jsonb_array_elements(v_sources) s(value));
  v_sector := CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(v_sources) s(value) WHERE s.value->>'field'='sector' OR s.value->>'field' IS NULL)
    THEN NULLIF(left(btrim(coalesce(p_payload->>'sector','')),120),'') END;
  -- A revenue range must be coherent and its source_url one of the stored citations.
  IF jsonb_typeof(v_range)='object' THEN
    BEGIN
      IF NOT (jsonb_typeof(v_range->'min')='number' AND jsonb_typeof(v_range->'max')='number'
        AND (v_range->>'min')::numeric > 0 AND (v_range->>'min')::numeric <= (v_range->>'max')::numeric
        AND v_range->>'currency' ~ '^[A-Z]{3}$' AND v_range->>'year' ~ '^(19|20)[0-9]{2}$'
        AND (v_range->>'year')::int <= extract(year FROM now())::int
        AND v_range->>'basis' IN ('revenue','annual_budget','operating_budget')
        AND v_range->>'source_url' = ANY(v_urls)) THEN
        v_range := NULL;
        v_warnings := v_warnings || '["Revenue range rejected by the database check"]'::jsonb;
      ELSE
        v_range := jsonb_build_object('min',(v_range->>'min')::numeric,'max',(v_range->>'max')::numeric,'currency',v_range->>'currency',
          'year',(v_range->>'year')::int,'basis',v_range->>'basis','source_url',v_range->>'source_url');
      END IF;
    EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
      v_range := NULL;
    END;
  ELSE
    v_range := NULL;
  END IF;
  -- Named facts keep only the source URLs that are stored citations; a fact left without one is dropped.
  SELECT coalesce(jsonb_agg(x.v),'[]'::jsonb) INTO v_projects FROM (
    SELECT jsonb_set(e.value,'{source_urls}',to_jsonb(ARRAY(SELECT u FROM jsonb_array_elements_text(e.value->'source_urls') u WHERE u = ANY(v_urls)))) v
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_payload->'past_projects')='array' THEN p_payload->'past_projects' ELSE '[]'::jsonb END) e(value)
    WHERE jsonb_typeof(e.value)='object' AND jsonb_typeof(e.value->'source_urls')='array'
      AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(e.value->'source_urls') u WHERE u = ANY(v_urls))
    LIMIT 5) x;
  SELECT coalesce(jsonb_agg(x.v),'[]'::jsonb) INTO v_partners FROM (
    SELECT jsonb_set(e.value,'{source_urls}',to_jsonb(ARRAY(SELECT u FROM jsonb_array_elements_text(e.value->'source_urls') u WHERE u = ANY(v_urls)))) v
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_payload->'partners')='array' THEN p_payload->'partners' ELSE '[]'::jsonb END) e(value)
    WHERE jsonb_typeof(e.value)='object' AND jsonb_typeof(e.value->'source_urls')='array'
      AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(e.value->'source_urls') u WHERE u = ANY(v_urls))
    LIMIT 5) x;
  -- Tender needs come from the notice; public needs need a citation like any claim.
  SELECT coalesce(jsonb_agg(e.value),'[]'::jsonb) INTO v_needs
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_payload->'domain_needs')='array' THEN p_payload->'domain_needs' ELSE '[]'::jsonb END) e(value)
  WHERE (jsonb_typeof(e.value)='string') OR (jsonb_typeof(e.value)='object' AND (coalesce(e.value->>'source','tender')='tender'
    OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(e.value->'source_urls')='array' THEN e.value->'source_urls' ELSE '[]'::jsonb END) u WHERE u = ANY(v_urls))));
  v_filled := (v_sector IS NOT NULL)::int + (v_range IS NOT NULL)::int + (jsonb_array_length(v_projects)>0)::int
    + (jsonb_array_length(v_partners)>0)::int
    + (EXISTS(SELECT 1 FROM jsonb_array_elements(v_needs) e(value) WHERE e.value->>'source'='public'))::int;
  INSERT INTO public.prospects
    (lead_id,org_name,sector,revenue_estimate,revenue_range,projects,partners,needs,evidence,partial,warnings,research,retrieved_at,created_at,updated_at)
  VALUES(v_lead,NULLIF(coalesce(p_payload->'raw'->>'organisation',p_payload->'raw'->>'organization'),''),v_sector,
    CASE WHEN (p_payload->>'revenue_estimate') ~ '^[0-9]+(\.[0-9]+)?$' THEN (p_payload->>'revenue_estimate')::numeric ELSE NULL END,
    v_range,v_projects,v_partners,v_needs,v_sources,
    -- Legacy payloads without a research block keep their own partial flag.
    CASE WHEN p_payload->'raw' ? 'research' THEN v_filled < 3 ELSE coalesce((p_payload->>'partial')::boolean,false) END,
    v_warnings,
    jsonb_build_object('official_domain',p_payload->'raw'->'official_domain','filled_fields',v_filled)
      || CASE WHEN jsonb_typeof(p_payload->'raw'->'research')='object' THEN p_payload->'raw'->'research' ELSE '{}'::jsonb END,
    -- clock_timestamp: two runs in one transaction still order, so "latest" is never ambiguous.
    clock_timestamp(),clock_timestamp(),clock_timestamp());
  RETURN QUERY SELECT v_lead;
END $$;

REVOKE ALL ON FUNCTION public.persist_prospect(jsonb) FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF to_regrole(role_name) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.persist_prospect(jsonb) FROM %I',role_name);
      EXECUTE format('REVOKE ALL ON public.latest_prospects FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
COMMIT;
