-- 019: Agents D (strategy) and E (cited writing) read OliveSoft evidence matched to the offer.
-- The content context gains `knowledge`: the lead's top knowledge-base matches (CVs, projects,
-- stacks) with contact details stripped, plus the per-requirement judgments from matching.
-- Writing accepts the cited-agent-writing-v2 method; the content lease grows to 7 minutes
-- because the strategy agent uses a reasoning model.

CREATE OR REPLACE FUNCTION proposal_private.knowledge_excerpt(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 -- Drop whole lines carrying contact details (email, phone, profile links), then cap the size.
 SELECT left(btrim(regexp_replace(regexp_replace(coalesce(p_text,''),
   '^[^\n]*(@|github\.com|linkedin\.com|\+[0-9]{2,3}[ 0-9]{6,})[^\n]*$','','gn'),
   '\n{2,}',E'\n','g')),1500)
$$;

CREATE OR REPLACE FUNCTION proposal_private.lead_knowledge(p_lead uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 WITH top AS (
  SELECT m.id,'kb:'||m.asset_ref AS kb_id,m.asset_type,m.title,m.score,
   proposal_private.knowledge_excerpt(coalesce(m.evidence->>'text',m.evidence->>'excerpt',m.title)) AS excerpt,
   row_number() OVER (PARTITION BY m.asset_ref ORDER BY m.score DESC) AS dup
  FROM public.matches m WHERE m.lead_id=p_lead AND m.asset_ref ~ '^[A-Za-z0-9._-]{1,120}$'
 ), ranked AS (
  SELECT * FROM top WHERE dup=1 AND length(excerpt)>0 ORDER BY score DESC LIMIT 14
 )
 SELECT jsonb_build_object(
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',kb_id,'type',asset_type,'title',left(title,160),
    'score',round(score::numeric,1),'excerpt',excerpt) ORDER BY score DESC) FROM ranked),'[]'::jsonb),
  'judgments',coalesce((SELECT jsonb_agg(jsonb_build_object('requirementId',j.requirement_id,'label',left(j.label,400),
    'mandatory',j.mandatory,'status',j.status,'quote',left(coalesce(j.evidence_quote,''),400),
    'evidenceIds',coalesce((SELECT jsonb_agg(DISTINCT r.kb_id) FROM top r WHERE r.id = ANY(j.evidence_match_ids)
      AND r.kb_id IN (SELECT kb_id FROM ranked)),'[]'::jsonb)) ORDER BY j.requirement_id)
   FROM public.requirement_judgments j WHERE j.lead_id=p_lead),'[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION proposal_private.lead_knowledge(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION proposal_private.knowledge_excerpt(text) FROM PUBLIC;

DO $$
DECLARE def text; patched text;
BEGIN
 def:=pg_get_functiondef('public.proposal_content_begin(uuid,uuid,text,text)'::regprocedure);
 patched:=replace(def,
  $q$ctx:=jsonb_build_object('request',p.request,'analysis',a,'profiles',profiles);$q$,
  $q$ctx:=jsonb_build_object('request',p.request,'analysis',a,'profiles',profiles,
   'knowledge',CASE WHEN p.lead_id IS NULL THEN jsonb_build_object('items','[]'::jsonb,'judgments','[]'::jsonb) ELSE proposal_private.lead_knowledge(p.lead_id) END);$q$);
 patched:=replace(patched,$q$interval '5 minutes'$q$,$q$interval '7 minutes'$q$);
 IF patched=def OR patched NOT LIKE '%lead_knowledge%' OR patched LIKE $q$%interval '5 minutes'%$q$ THEN
  RAISE EXCEPTION '019: proposal_content_begin not patched'; END IF;
 EXECUTE patched;

 def:=pg_get_functiondef('public.proposal_content_advance(uuid,uuid,text,jsonb)'::regprocedure);
 patched:=replace(def,
  $q$p_value->>'method' IS DISTINCT FROM 'bounded-evidence-writing-v1'$q$,
  $q$coalesce(p_value->>'method','') NOT IN ('bounded-evidence-writing-v1','cited-agent-writing-v2')$q$);
 IF patched=def THEN RAISE EXCEPTION '019: proposal_content_advance not patched'; END IF;
 EXECUTE patched;
END $$;
