-- 028: cross-source deduplication of discovered opportunities (H3).
-- * opportunity_candidates.fingerprint = md5(normalized title | normalized buyer | deadline). Normalization folds
--   case and diacritics, turns punctuation and apostrophes into spaces, drops FR/EN/DE stopwords and buyer legal
--   suffixes. No deadline, or a title shorter than 8 characters after normalization, means no fingerprint, so
--   vague notices never collapse.
-- * When a candidate from another source (BOAMP and TED, ...) has the same fingerprint and already has a lead
--   holding no notice from this source yet,
--   record_discovered_opportunity links the new candidate to that lead instead of creating a second one, under a
--   fingerprint lock in the same transaction. Same-source notices keep their own per-source dedup (UNIQUE source,
--   external_id) and are never linked by fingerprint.
-- * public.opportunity_lead_sources keeps the provenance: every (source, external_id, url) that found a lead.
-- Known limit: titles that differ in wording between sources (e.g. TED titles prefixed by place and CPV label)
-- get different fingerprints and stay separate leads. Apply after 021, 023 (both) and 024.
BEGIN;

CREATE OR REPLACE FUNCTION public.opportunity_norm(p_text text, p_buyer boolean DEFAULT false)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  WITH folded AS (
    SELECT ' ' || btrim(regexp_replace(regexp_replace(
      translate(lower(coalesce(p_text,'')),
        'àáâãäåāăąçćčďèéêëēĕėęěìíîïīĭįıñńňòóôõöøōŏőùúûüūŭůűųýÿžźżšśřŕľĺłţťğ',
        'aaaaaaaaacccdeeeeeeeeeiiiiiiiinnnooooooooouuuuuuuuuyyzzzssrrlllttg'),
      '(ß)','ss','g'), '[^a-z0-9]+', ' ', 'g')) || ' ' AS t
  ), words AS (
    SELECT regexp_replace(t, ' (?:de|du|des|la|le|les|l|d|et|en|au|aux|pour|sur|a|un|une|the|of|and|for|in|on|to|an|der|die|das|und|fur|von|zu|im)(?= )', '', 'g') AS t
    FROM folded
  )
  SELECT btrim(regexp_replace(
    CASE WHEN p_buyer THEN regexp_replace(t, ' (?:sa|sas|sasu|sarl|eurl|gie|epic|epa|gmbh|ag|kg|plc|ltd|llc|inc|spa|srl|bv|nv)(?= )', '', 'g') ELSE t END,
    '\s+', ' ', 'g'))
  FROM words
$$;

CREATE OR REPLACE FUNCTION public.opportunity_fingerprint(p_title text, p_buyer text, p_deadline date)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,public AS $$
  SELECT CASE WHEN p_deadline IS NULL OR length(public.opportunity_norm(p_title)) < 8 OR length(public.opportunity_norm(p_buyer, true)) < 2
              OR public.opportunity_norm(p_buyer, true) IN ('review source','unknown buyer') THEN NULL
    ELSE md5(public.opportunity_norm(p_title) || '|' || public.opportunity_norm(p_buyer, true) || '|' || to_char(p_deadline,'YYYY-MM-DD')) END
$$;

ALTER TABLE public.opportunity_candidates ADD COLUMN IF NOT EXISTS fingerprint text;
UPDATE public.opportunity_candidates SET fingerprint = public.opportunity_fingerprint(title, organization, deadline);
CREATE INDEX IF NOT EXISTS opportunity_candidates_fingerprint_idx ON public.opportunity_candidates (fingerprint) WHERE fingerprint IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.opportunity_lead_sources (
  lead_id uuid NOT NULL REFERENCES public.leads(id),
  candidate_id uuid NOT NULL REFERENCES public.opportunity_candidates(id),
  source text NOT NULL,
  external_id text NOT NULL,
  source_url text NOT NULL,
  match text NOT NULL CHECK (match IN ('origin','fingerprint')),
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, external_id)
);
CREATE INDEX IF NOT EXISTS opportunity_lead_sources_lead_idx ON public.opportunity_lead_sources (lead_id);
ALTER TABLE public.opportunity_lead_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.opportunity_lead_sources FROM PUBLIC;
INSERT INTO public.opportunity_lead_sources(lead_id,candidate_id,source,external_id,source_url,match)
SELECT c.lead_id,c.id,c.source,c.external_id,c.source_url,'origin' FROM public.opportunity_candidates c WHERE c.lead_id IS NOT NULL
ON CONFLICT DO NOTHING;

DO $$
DECLARE def text; patched text;
BEGIN
  -- Line endings depend on how the migration files were checked out; anchors compare without CR.
  def := replace(pg_get_functiondef('public.record_discovered_opportunity(jsonb)'::regprocedure), E'', '');
  patched := replace(def, replace($q$  v_intake record;
BEGIN$q$, E'', ''), replace($q$  v_intake record;
  v_fp text;
  v_twin uuid;
BEGIN$q$, E'', ''));
  patched := replace(patched, replace($q$  IF v_reason IS NULL AND v_row.lead_id IS NULL THEN
    SELECT * INTO v_intake$q$, E'', ''), replace($q$  v_fp := public.opportunity_fingerprint(v_row.title, v_row.organization, v_row.deadline);
  UPDATE public.opportunity_candidates SET fingerprint = v_fp WHERE id = v_row.id;
  IF v_reason IS NULL AND v_row.lead_id IS NULL AND v_fp IS NOT NULL THEN
    -- Another source already turned the same notice into a lead: link this candidate to it.
    PERFORM pg_advisory_xact_lock(hashtextextended('discovery-fingerprint:' || v_fp, 0));
    SELECT c.lead_id INTO v_twin FROM public.opportunity_candidates c
      WHERE c.fingerprint = v_fp AND c.source <> v_source AND c.lead_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.opportunity_candidates s WHERE s.lead_id = c.lead_id AND s.source = v_source)
      ORDER BY c.first_seen_at, c.id LIMIT 1;
    IF v_twin IS NOT NULL THEN
      UPDATE public.opportunity_candidates SET lead_id = v_twin, status = 'queued', review_reason = NULL WHERE id = v_row.id;
      INSERT INTO public.opportunity_lead_sources(lead_id,candidate_id,source,external_id,source_url,match)
        VALUES (v_twin, v_row.id, v_source, v_external_id, v_url, 'fingerprint') ON CONFLICT DO NOTHING;
      RETURN QUERY SELECT v_row.id, v_twin, 'queued'::text, NULL::uuid;
      RETURN;
    END IF;
  END IF;
  IF v_reason IS NULL AND v_row.lead_id IS NULL THEN
    SELECT * INTO v_intake$q$, E'', ''));
  patched := replace(patched, replace($q$    UPDATE public.opportunity_candidates SET lead_id = v_intake.lead_id, status = 'queued'
      WHERE id = v_row.id;$q$, E'', ''), replace($q$    UPDATE public.opportunity_candidates SET lead_id = v_intake.lead_id, status = 'queued'
      WHERE id = v_row.id;
    INSERT INTO public.opportunity_lead_sources(lead_id,candidate_id,source,external_id,source_url,match)
      VALUES (v_intake.lead_id, v_row.id, v_source, v_external_id, v_url, 'origin') ON CONFLICT DO NOTHING;$q$, E'', ''));
  IF position('v_twin uuid;' IN patched)=0 OR position('discovery-fingerprint:' IN patched)=0
     OR position($q$'origin') ON CONFLICT DO NOTHING;$q$ IN patched)=0 THEN
    RAISE EXCEPTION '028: record_discovered_opportunity does not match the reviewed contract';
  END IF;
  EXECUTE patched;
END $$;

REVOKE ALL ON FUNCTION public.opportunity_norm(text,boolean), public.opportunity_fingerprint(text,text,date) FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF to_regrole(role_name) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.opportunity_lead_sources FROM %I',role_name);
      EXECUTE format('REVOKE ALL ON FUNCTION public.opportunity_norm(text,boolean), public.opportunity_fingerprint(text,text,date) FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
COMMIT;
