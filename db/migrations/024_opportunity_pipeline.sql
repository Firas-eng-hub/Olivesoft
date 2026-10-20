-- Pipeline membership is separate from assessment intake and proposal acceptance.
BEGIN;
CREATE TABLE public.opportunity_pipeline_additions (
  lead_id uuid PRIMARY KEY REFERENCES public.leads(id),
  added_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.opportunity_pipeline_additions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.opportunity_pipeline_additions FROM PUBLIC;

-- Existing explicit acceptances are deliberate choices; retain them as manual additions.
INSERT INTO public.opportunity_pipeline_additions(lead_id,added_at)
SELECT lead_id,accepted_at FROM public.opportunity_acceptances ON CONFLICT DO NOTHING;

CREATE VIEW public.opportunity_pipeline AS
SELECT l.id AS lead_id, (m.lead_id IS NOT NULL OR a.lead_id IS NOT NULL) AS manually_added
FROM public.leads l
LEFT JOIN public.opportunity_pipeline_additions m ON m.lead_id=l.id
LEFT JOIN public.opportunity_acceptances a ON a.lead_id=l.id
LEFT JOIN public.opportunity_assessments p ON p.lead_id=l.id
WHERE NOT l.is_test AND (m.lead_id IS NOT NULL OR a.lead_id IS NOT NULL OR (
  l.status IN ('matched','proposal_ready') AND p.fit_score > 70
  AND (l.deadline IS NULL OR l.deadline >= current_date)));
REVOKE ALL ON public.opportunity_pipeline FROM PUBLIC;

CREATE FUNCTION public.add_opportunity_to_pipeline(p_candidate uuid)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE candidate public.opportunity_candidates%ROWTYPE; resolved uuid; already boolean;
BEGIN
  SELECT * INTO candidate FROM public.opportunity_candidates WHERE id=p_candidate FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('code','NOT_FOUND','http_status',404); END IF;
  IF candidate.status='expired' OR candidate.deadline < current_date THEN
    RETURN jsonb_build_object('code','EXPIRED','http_status',409);
  END IF;
  resolved:=coalesce(candidate.lead_id,(SELECT lead_id FROM public.pipeline_lead_identities WHERE identity='team:'||candidate.source_url));
  IF resolved IS NULL THEN RETURN jsonb_build_object('code','NEEDS_DETAILS','http_status',409); END IF;
  IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id=resolved AND NOT is_test) THEN
    RETURN jsonb_build_object('code','NOT_FOUND','http_status',404);
  END IF;
  SELECT EXISTS(SELECT 1 FROM public.opportunity_pipeline_additions WHERE lead_id=resolved) INTO already;
  INSERT INTO public.opportunity_pipeline_additions(lead_id) VALUES(resolved) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('lead_id',resolved,'pipeline_included',true,'already_added',already,'http_status',200);
END $$;
REVOKE ALL ON FUNCTION public.add_opportunity_to_pipeline(uuid) FROM PUBLIC;
DO $$ DECLARE role_name text; BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
      EXECUTE format('REVOKE ALL ON public.opportunity_pipeline_additions, public.opportunity_pipeline FROM %I',role_name);
      EXECUTE format('REVOKE ALL ON FUNCTION public.add_opportunity_to_pipeline(uuid) FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
COMMIT;
