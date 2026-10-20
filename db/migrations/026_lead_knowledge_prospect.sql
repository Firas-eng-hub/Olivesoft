-- 026: the proposal agents (workflow 19) can cite the buyer research of workflow 02.
-- proposal_private.lead_knowledge gains `prospect`: the LATEST prospect of the lead and its citations as
-- kb-style sources prospect:1..prospect:12 (one per distinct url+excerpt, in stored order). Older prospect
-- rows are never emitted. items and judgments are unchanged. n8n/contracts/proposal-agents.js lets these
-- sources back only the context and executive (positioning, value points) claims, never team, capabilities
-- or past delivery. Apply after 019 and 025.
BEGIN;

CREATE OR REPLACE FUNCTION proposal_private.lead_prospect(p_lead uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 WITH latest AS (
  SELECT p.* FROM public.prospects p WHERE p.lead_id=p_lead ORDER BY p.created_at DESC, p.id DESC LIMIT 1
 ), cited AS (
  SELECT DISTINCT ON (e.value->>'url', e.value->>'excerpt') e.value, e.ordinality
  FROM latest l CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.evidence)='array' THEN l.evidence ELSE '[]'::jsonb END) WITH ORDINALITY e(value,ordinality)
  WHERE e.value->>'url' ~ '^https://' AND length(coalesce(e.value->>'excerpt',''))>=20 AND length(coalesce(e.value->>'claim',''))>=4
  ORDER BY e.value->>'url', e.value->>'excerpt', e.ordinality
 ), numbered AS (
  SELECT value, row_number() OVER (ORDER BY ordinality) AS n FROM cited ORDER BY ordinality LIMIT 12
 )
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM latest) THEN NULL ELSE jsonb_build_object(
  'organisation',(SELECT org_name FROM latest),
  'sector',(SELECT sector FROM latest),
  'revenueRange',(SELECT revenue_range FROM latest),
  'partial',(SELECT partial FROM latest),
  'retrievedAt',(SELECT retrieved_at FROM latest),
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id','prospect:'||n,'type','prospect','field',value->>'field',
     'title',left(coalesce(value->>'title',''),160),'url',value->>'url','claim',left(value->>'claim',300),
     'excerpt',left(value->>'excerpt',500)) ORDER BY n) FROM numbered),'[]'::jsonb)) END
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
   FROM public.requirement_judgments j WHERE j.lead_id=p_lead),'[]'::jsonb),
  'prospect',proposal_private.lead_prospect(p_lead))
$$;
REVOKE ALL ON FUNCTION proposal_private.lead_knowledge(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION proposal_private.lead_prospect(uuid) FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF to_regrole(role_name) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION proposal_private.lead_prospect(uuid), proposal_private.lead_knowledge(uuid) FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
COMMIT;
