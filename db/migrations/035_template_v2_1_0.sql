-- 035: OliveSoft template 2.1.0 (tender outline: candidate, compliance matrix with evidence, service levels, team,
-- governance, quality, references, risks, price schedule and "why us") becomes the default for new proposals.
-- Delivery accepts 1.0.0, 2.0.0, 2.0.1 and 2.1.0; existing proposals keep rendering with their own version.
-- The lead status functions also return the [fields] a ready deck still needs (delivery QA, fieldsToComplete).
-- Apply after 034. Function bodies are patched in place, as in 018 and 034.
DO $$
DECLARE f record; def text; patched text;
BEGIN
 FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f'
   AND p.proname IN ('proposal_delivery_begin','proposal_seed_from_lead','proposal_seed_draft_from_lead')
 LOOP
  def:=pg_get_functiondef(f.oid);
  patched:=replace(def,
   $q$'olivesoft-corporate@2.0.0','olivesoft-corporate@2.0.1')$q$,
   $q$'olivesoft-corporate@2.0.0','olivesoft-corporate@2.0.1','olivesoft-corporate@2.1.0')$q$);
  patched:=replace(patched,
   $q$'templateVersion','olivesoft-corporate@2.0.1'$q$,
   $q$'templateVersion','olivesoft-corporate@2.1.0'$q$);
  -- Overloads that delegate (no literal version) are left as they are; the checks below assert the result.
  IF patched<>def THEN EXECUTE patched; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='proposal_delivery_begin' AND pg_get_functiondef(p.oid) LIKE '%olivesoft-corporate@2.1.0%') THEN
  RAISE EXCEPTION '035: delivery does not accept 2.1.0';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='proposal_seed_from_lead' AND pg_get_functiondef(p.oid) LIKE $q$%'templateVersion','olivesoft-corporate@2.1.0'%$q$) THEN
  RAISE EXCEPTION '035: lead seeds do not default to 2.1.0';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f' AND pg_get_functiondef(p.oid) ~ $q$'templateVersion','olivesoft-corporate@2\.0\.[01]'$q$) THEN
  RAISE EXCEPTION '035: a seed still defaults to a 2.0.x template';
 END IF;
END $$;

-- The return type changes, so both functions are dropped and recreated; grants are restored as they were.
DROP FUNCTION IF EXISTS public.lead_proposal_status(uuid[]);
CREATE FUNCTION public.lead_proposal_status(p_leads uuid[])
 RETURNS TABLE(lead_id uuid, proposal_id uuid, language text, state text, stage text, error text, attempts integer, rfp_status text,
  delivery_state text, delivery_stage text, delivery_error text, pptx_artifact_id uuid, pdf_artifact_id uuid, updated_at timestamptz, fields_to_complete jsonb)
 LANGUAGE sql STABLE SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT g.lead_id, p.id, p.request->>'language',
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state='failed' OR r.status='failed' THEN 'failed' ELSE g.state END,
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state IS NOT NULL THEN d.stage ELSE g.stage END,
    coalesce(d.error, r.error, g.error), g.attempts, r.status, d.state, d.stage, d.error,
    CASE WHEN d.state='ready' THEN d.artifact_id END, CASE WHEN d.state='ready' THEN d.pdf_artifact_id END,
    greatest(g.updated_at, d.updated_at, r.updated_at),
    CASE WHEN d.state='ready' AND jsonb_typeof(d.qa->'fieldsToComplete')='array' THEN d.qa->'fieldsToComplete' END
  FROM proposal_private.lead_generations g
  LEFT JOIN proposal_private.proposals p ON p.id=g.proposal_id
  LEFT JOIN proposal_private.rfp_ingestions r ON r.proposal_id=p.id
  LEFT JOIN proposal_private.delivery_runs d ON d.proposal_id=p.id
  WHERE g.lead_id = ANY(p_leads)
$function$;

DROP FUNCTION IF EXISTS public.lead_draft_status(uuid[]);
CREATE FUNCTION public.lead_draft_status(p_leads uuid[])
 RETURNS TABLE(lead_id uuid, proposal_id uuid, language text, state text, stage text, error text, attempts integer, rfp_status text,
  delivery_state text, delivery_stage text, delivery_error text, pptx_artifact_id uuid, pdf_artifact_id uuid, updated_at timestamptz, fields_to_complete jsonb)
 LANGUAGE sql STABLE SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT g.lead_id, p.id, p.request->>'language',
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state='failed' OR r.status='failed' THEN 'failed' ELSE g.state END,
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state IS NOT NULL THEN d.stage ELSE g.stage END,
    coalesce(d.error, r.error, g.error), g.attempts, r.status, d.state, d.stage, d.error,
    CASE WHEN d.state='ready' THEN d.artifact_id END, CASE WHEN d.state='ready' THEN d.pdf_artifact_id END,
    greatest(g.updated_at, d.updated_at, r.updated_at),
    CASE WHEN d.state='ready' AND jsonb_typeof(d.qa->'fieldsToComplete')='array' THEN d.qa->'fieldsToComplete' END
  FROM proposal_private.lead_drafts g
  LEFT JOIN proposal_private.proposals p ON p.id=g.proposal_id
  LEFT JOIN proposal_private.rfp_ingestions r ON r.proposal_id=p.id
  LEFT JOIN proposal_private.delivery_runs d ON d.proposal_id=p.id
  WHERE g.lead_id = ANY(p_leads)
$function$;
-- Same privileges as migration 030: no PUBLIC, anon or authenticated execution; the n8n role (030) and
-- Supabase's service_role keep access where those roles exist.
REVOKE ALL ON FUNCTION public.lead_proposal_status(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_draft_status(uuid[]) FROM PUBLIC, anon, authenticated;
DO $$ DECLARE role text; BEGIN
 FOREACH role IN ARRAY ARRAY['olivesoft_n8n','service_role'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role) THEN
   EXECUTE format('GRANT EXECUTE ON FUNCTION public.lead_proposal_status(uuid[]) TO %I',role);
   EXECUTE format('GRANT EXECUTE ON FUNCTION public.lead_draft_status(uuid[]) TO %I',role);
  END IF;
 END LOOP;
END $$;
