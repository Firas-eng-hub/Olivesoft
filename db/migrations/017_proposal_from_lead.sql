-- Accepting an opportunity generates its proposal automatically (accept -> workflow 24 -> 16/17/22).
-- Links proposal_private proposals to public.leads, seeds them from the lead, and tracks per-lead progress.
BEGIN;

ALTER TABLE proposal_private.proposals ADD COLUMN IF NOT EXISTS lead_id uuid UNIQUE REFERENCES public.leads(id);

CREATE TABLE IF NOT EXISTS proposal_private.lead_generations(
  lead_id uuid PRIMARY KEY REFERENCES public.leads(id),
  proposal_id uuid REFERENCES proposal_private.proposals(id),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','ready','failed')),
  stage text NOT NULL DEFAULT 'seeding' CHECK (stage IN ('seeding','rfp','generating','ready','failed')),
  error text CHECK (error IS NULL OR length(error) <= 200),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE proposal_private.lead_generations ENABLE ROW LEVEL SECURITY;

-- French unless the offer reads clearly as English (user decision: language of the offer, French by default).
CREATE OR REPLACE FUNCTION proposal_private.offer_language(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog' AS $$
  WITH w AS (SELECT regexp_split_to_table(lower(coalesce(p_text,'')), '[^[:alpha:]’'']+') AS word)
  SELECT CASE WHEN count(*) FILTER (WHERE word IN ('the','and','of','for','with','to','services','shall','will','is','are','this'))
              > count(*) FILTER (WHERE word IN ('le','la','les','des','du','de','et','pour','une','un','est','marché','sont','dans','par'))
         THEN 'en' ELSE 'fr' END
  FROM w
$$;

-- One line of source text: no line breaks, bounded for the RFP parser (4000 chars/line).
CREATE OR REPLACE FUNCTION proposal_private.offer_line(p_text text, p_max integer DEFAULT 1500)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog' AS $$
  SELECT left(btrim(regexp_replace(coalesce(p_text,''), '\s+', ' ', 'g')), p_max)
$$;

-- Synthetic RFP text from the lead, in the headings n8n/contracts/rfp-analysis.js already parses.
CREATE OR REPLACE FUNCTION proposal_private.offer_rfp_text(p_lead uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog','public' AS $$
DECLARE l public.leads%ROWTYPE; out text; mand text; other text;
BEGIN
  SELECT * INTO l FROM public.leads WHERE id=p_lead;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT string_agg('- '||proposal_private.offer_line(j.label), E'\n' ORDER BY j.requirement_id) FILTER (WHERE j.mandatory IS TRUE),
         string_agg('- '||proposal_private.offer_line(j.label), E'\n' ORDER BY j.requirement_id) FILTER (WHERE j.mandatory IS NOT TRUE)
    INTO mand, other FROM public.requirement_judgments j WHERE j.lead_id=p_lead AND length(btrim(coalesce(j.label,'')))>0;
  IF mand IS NULL AND other IS NULL AND jsonb_typeof(l.extracted->'requirements')='array' THEN
    SELECT string_agg('- '||proposal_private.offer_line(r.value #>> '{}'), E'\n')
      INTO other FROM jsonb_array_elements(l.extracted->'requirements') r
      WHERE jsonb_typeof(r.value)='string' AND length(btrim(r.value #>> '{}'))>0;
  END IF;
  out := '# '||proposal_private.offer_line(coalesce(l.extracted->>'title', l.title), 400);
  IF length(proposal_private.offer_line(l.extracted->>'summary'))>0 THEN
    out := out||E'\n## Objectives\n'||proposal_private.offer_line(l.extracted->>'summary', 3000); END IF;
  IF mand IS NOT NULL THEN out := out||E'\n## Mandatory requirements\n'||mand; END IF;
  IF other IS NOT NULL THEN out := out||E'\n## Technical requirements\n'||other; END IF;
  IF coalesce(l.deadline::date, (l.extracted->>'deadline')::date) IS NOT NULL THEN
    out := out||E'\n## Dates\nSubmission deadline: '||to_char(coalesce(l.deadline::date,(l.extracted->>'deadline')::date),'YYYY-MM-DD'); END IF;
  IF length(proposal_private.offer_line(coalesce(l.extracted->>'source_url', l.raw_payload->>'source_url')))>0 THEN
    out := out||E'\n## Source\nNotice: '||proposal_private.offer_line(coalesce(l.extracted->>'source_url', l.raw_payload->>'source_url'), 500); END IF;
  RETURN left(out, 250000);
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
  RETURN left(out, 250000);
END $$;

-- Idempotent seed: accepted + matched lead -> one workspace proposal, plus the RFP text to ingest.
CREATE OR REPLACE FUNCTION public.proposal_seed_from_lead(p_lead uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $$
DECLARE l public.leads%ROWTYPE; a public.opportunity_acceptances%ROWTYPE; p proposal_private.proposals%ROWTYPE;
  ws constant uuid := '00000000-0000-4000-8000-000000000001'; req jsonb; res jsonb; notes text;
BEGIN
  IF p_lead IS NULL THEN RETURN jsonb_build_object('ok',false,'code','INVALID_LEAD'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('proposal-from-lead:'||p_lead::text,0));
  SELECT * INTO l FROM public.leads WHERE id=p_lead;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','LEAD_NOT_FOUND'); END IF;
  SELECT * INTO a FROM public.opportunity_acceptances WHERE lead_id=p_lead;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','NOT_ACCEPTED'); END IF;
  IF l.status NOT IN ('matched','proposal_ready') THEN RETURN jsonb_build_object('ok',false,'code','LEAD_NOT_MATCHED'); END IF;
  SELECT * INTO p FROM proposal_private.proposals WHERE lead_id=p_lead;
  IF NOT FOUND THEN
    notes := concat_ws(E'\n',
      CASE WHEN length(btrim(coalesce(a.comments,'')))>0 THEN 'Comments: '||a.comments END,
      CASE WHEN length(btrim(coalesce(a.priorities,'')))>0 THEN 'Priorities: '||a.priorities END,
      CASE WHEN length(btrim(coalesce(a.exclusions,'')))>0 THEN 'Exclusions: '||a.exclusions END);
    IF length(notes)>0 THEN notes := 'Acceptance notes from the OliveSoft team (preferences, not facts):'||E'\n'||notes; END IF;
    req := jsonb_build_object(
      'schemaVersion',1,
      'title',coalesce(nullif(proposal_private.offer_line(coalesce(l.extracted->>'title',l.title),120),''),'Proposal'),
      'clientName',coalesce(nullif(proposal_private.offer_line(coalesce(l.raw_payload->>'organization',l.extracted->>'organization'),120),''),'Client'),
      'bidderName','OliveSoft',
      'language',proposal_private.offer_language(concat_ws(' ',l.title,l.extracted->>'summary')),
      'desiredSlideCount',12,
      'templateVersion','olivesoft-corporate@1.0.0',
      'instructions',left(coalesce(notes,''),4000),
      'rfpArtifactId',NULL);
    IF lower(req->>'clientName')=lower(req->>'bidderName') THEN req := jsonb_set(req,'{clientName}','"Client"'); END IF;
    res := public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','lead-'||p_lead::text,'request',req));
    IF (res->>'http_status')::int NOT IN (200,201) THEN
      RETURN jsonb_build_object('ok',false,'code','PROPOSAL_CREATE_FAILED','detail',res->'body'); END IF;
    UPDATE proposal_private.proposals SET lead_id=p_lead WHERE id=(res->'body'->>'id')::uuid RETURNING * INTO p;
  END IF;
  INSERT INTO proposal_private.lead_generations(lead_id,proposal_id) VALUES(p_lead,p.id)
    ON CONFLICT (lead_id) DO UPDATE SET proposal_id=excluded.proposal_id;
  RETURN jsonb_build_object('ok',true,'lead_id',p_lead,'proposal_id',p.id,'language',p.request->>'language',
    'rfp_text',proposal_private.offer_rfp_text(p_lead),
    'rfp_status',(SELECT status FROM proposal_private.rfp_ingestions WHERE proposal_id=p.id),
    'delivery_state',(SELECT state FROM proposal_private.delivery_runs WHERE proposal_id=p.id));
END $$;

-- Progress written by workflow 24; one row per lead, readable by the dashboard through 08.
CREATE OR REPLACE FUNCTION public.lead_generation_mark(p_lead uuid, p_state text, p_stage text, p_error text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $$
DECLARE g proposal_private.lead_generations%ROWTYPE;
BEGIN
  INSERT INTO proposal_private.lead_generations(lead_id,state,stage,error,attempts)
    VALUES(p_lead,p_state,p_stage,left(p_error,200),CASE WHEN p_stage='seeding' THEN 1 ELSE 0 END)
  ON CONFLICT (lead_id) DO UPDATE SET state=excluded.state,stage=excluded.stage,error=excluded.error,
    attempts=LEAST(proposal_private.lead_generations.attempts+CASE WHEN excluded.stage='seeding' THEN 1 ELSE 0 END,20),
    updated_at=now()
  RETURNING * INTO g;
  RETURN to_jsonb(g);
END $$;

CREATE OR REPLACE FUNCTION public.lead_proposal_status(p_leads uuid[])
RETURNS TABLE(lead_id uuid, proposal_id uuid, language text, state text, stage text, error text, attempts integer,
  rfp_status text, delivery_state text, delivery_stage text, delivery_error text,
  pptx_artifact_id uuid, pdf_artifact_id uuid, updated_at timestamptz)
LANGUAGE sql STABLE SET search_path TO 'pg_catalog','public' AS $$
  SELECT g.lead_id, p.id, p.request->>'language',
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state='failed' OR r.status='failed' THEN 'failed' ELSE g.state END,
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state IS NOT NULL THEN d.stage ELSE g.stage END,
    coalesce(d.error, r.error, g.error), g.attempts, r.status, d.state, d.stage, d.error,
    CASE WHEN d.state='ready' THEN d.artifact_id END, CASE WHEN d.state='ready' THEN d.pdf_artifact_id END,
    greatest(g.updated_at, d.updated_at, r.updated_at)
  FROM proposal_private.lead_generations g
  LEFT JOIN proposal_private.proposals p ON p.id=g.proposal_id
  LEFT JOIN proposal_private.rfp_ingestions r ON r.proposal_id=p.id
  LEFT JOIN proposal_private.delivery_runs d ON d.proposal_id=p.id
  WHERE g.lead_id = ANY(p_leads)
$$;

COMMIT;
