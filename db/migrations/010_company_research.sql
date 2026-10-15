-- Phase 3 only. Supabase production; additive owner-scoped registry, no job transitions.
BEGIN;
CREATE TABLE proposal_private.company_profiles (
 proposal_id uuid NOT NULL, owner_id uuid NOT NULL, role text NOT NULL CHECK(role IN ('client','bidder')),
 profile jsonb NOT NULL CHECK(octet_length(profile::text)<=524288), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(proposal_id,role), FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id)
);
ALTER TABLE proposal_private.company_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_owner_read ON proposal_private.company_profiles FOR SELECT TO authenticated USING(owner_id=auth.uid());
REVOKE ALL ON proposal_private.company_profiles FROM PUBLIC,anon,authenticated;
GRANT SELECT ON proposal_private.company_profiles TO authenticated;

CREATE FUNCTION public.company_research_context(p_actor uuid,p_proposal uuid,p_role text,p_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE p proposal_private.proposals%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND is_anonymous IS FALSE) THEN
  RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
 SELECT * INTO p FROM proposal_private.proposals WHERE id=p_proposal AND owner_id=p_actor;
 IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
 IF p_role IS NULL AND p_name IS NULL THEN
  RETURN jsonb_build_object('http_status',200,'body',jsonb_build_object('proposalId',p.id,'profiles',
   coalesce((SELECT jsonb_object_agg(role,profile) FROM proposal_private.company_profiles WHERE proposal_id=p.id),'{}'::jsonb)));
 END IF;
 IF p_role IS NULL OR p_role NOT IN ('client','bidder') OR p_name IS DISTINCT FROM p.request->>(p_role||'Name') OR
    lower(trim(p.request->>'clientName'))=lower(trim(p.request->>'bidderName')) THEN
  RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','COMPANY_IDENTITY_CONFLICT')); END IF;
 RETURN jsonb_build_object('proceed',true,'name',p_name,'role',p_role,'proposalId',p.id);
END $$;

CREATE FUNCTION public.save_company_profile(p_actor uuid,p_proposal uuid,p_role text,p_name text,p_profile jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE context jsonb; s jsonb; item jsonb; source jsonb; prefix text; i integer;
BEGIN
 -- Serialize both role writes; no role can adopt the other company's confirmed domain.
 PERFORM 1 FROM proposal_private.proposals WHERE id=p_proposal AND owner_id=p_actor FOR UPDATE;
 context:=public.company_research_context(p_actor,p_proposal,p_role,p_name);
 IF context->>'proceed' IS DISTINCT FROM 'true' THEN RETURN context; END IF;
 prefix:=p_proposal::text||':'||p_role;
 IF p_profile IS NULL OR octet_length(p_profile::text)>524288 OR
    p_profile->>'role' IS DISTINCT FROM p_role OR p_profile->>'name' IS DISTINCT FROM p_name OR
    p_profile->>'id' IS DISTINCT FROM prefix OR p_profile->>'method' IS DISTINCT FROM 'reviewed-official-excerpts-v1' OR
    jsonb_typeof(p_profile->'identityVerified') IS DISTINCT FROM 'boolean' OR
    jsonb_typeof(p_profile->'sources') IS DISTINCT FROM 'array' OR
    jsonb_typeof(p_profile->'facts') IS DISTINCT FROM 'array' OR
    jsonb_typeof(p_profile->'assets') IS DISTINCT FROM 'array' OR
    jsonb_typeof(p_profile->'brand') IS DISTINCT FROM 'array' OR
    p_profile->'fallback'->>'mode' IS DISTINCT FROM 'neutral' OR p_profile->'fallback'->'logo' IS DISTINCT FROM 'null'::jsonb THEN
  RAISE invalid_parameter_value; END IF;
 IF p_profile->>'domain' IS NOT NULL AND EXISTS(SELECT 1 FROM proposal_private.company_profiles
   WHERE proposal_id=p_proposal AND role<>p_role AND profile->>'domain'=p_profile->>'domain') THEN
  RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','COMPANY_DOMAIN_CONFLICT')); END IF;
 IF jsonb_array_length(p_profile->'sources')>3 OR jsonb_array_length(p_profile->'facts')>12 OR
    jsonb_array_length(p_profile->'brand')>12 OR jsonb_array_length(p_profile->'assets')>31 OR
    (SELECT count(*)<>count(DISTINCT value->>'id') FROM jsonb_array_elements(p_profile->'sources')) THEN RAISE invalid_parameter_value; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(p_profile->'sources') LOOP
  IF s->>'role' IS DISTINCT FROM p_role OR left(s->>'id',length(prefix)+8) IS DISTINCT FROM prefix||':source-' OR
     s->>'url' IS NULL OR s->>'excerpt' IS NULL OR length(s->>'excerpt') NOT BETWEEN 20 AND 32000 OR
     s->>'retrievedAt' IS NULL OR (s->>'retrievedAt')::timestamptz>now()+interval '5 minutes' OR
     s->>'authority' IS DISTINCT FROM 'user-confirmed-official-domain' OR
     s->>'verification' IS DISTINCT FROM 'provider-extracted' OR
     split_part(substring(s->>'url' FROM 9),'/',1) IS DISTINCT FROM p_profile->>'domain' OR
     left(s->>'url',8)<>'https://' THEN RAISE invalid_parameter_value; END IF;
 END LOOP;
 IF p_profile->>'identityVerified'='true' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_profile->'sources') src
   WHERE position(lower(p_name) IN lower(src->>'excerpt'))>0) THEN RAISE invalid_parameter_value; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements((p_profile->'facts')||(p_profile->'brand')) LOOP
  SELECT value INTO source FROM jsonb_array_elements(p_profile->'sources') WHERE value->>'id'=item->'sourceIds'->>0;
  IF p_profile->>'identityVerified'<>'true' OR source IS NULL OR jsonb_array_length(item->'sourceIds')<>1 OR
     coalesce(item->>'claim',item->>'quote') IS NULL OR
     position(coalesce(item->>'claim',item->>'quote') IN source->>'excerpt')=0 OR
     length(coalesce(item->>'claim',item->>'quote')) NOT BETWEEN 20 AND 1000 THEN RAISE invalid_parameter_value; END IF;
  IF item ? 'kind' AND (item->>'kind' NOT IN ('color','font','guideline') OR item->>'verified'<>'true' OR
     item->>'value' IS NULL OR position(item->>'value' IN item->>'quote')=0) THEN RAISE invalid_parameter_value; END IF;
 END LOOP;
 i:=0;
 FOR item IN SELECT value FROM jsonb_array_elements(p_profile->'assets') LOOP
  IF item->'verified' IS DISTINCT FROM 'false'::jsonb OR item->>'kind' IS DISTINCT FROM 'logo' OR
    item->>'status' NOT IN ('candidate','manual-review-required') OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_profile->'sources') src WHERE src->>'id'=item->>'sourceId') OR
    left(item->>'id',length(prefix)+1) IS DISTINCT FROM prefix||':' THEN RAISE invalid_parameter_value; END IF;
  IF item->>'bytesBase64' IS NOT NULL THEN
   IF item->>'status' IS DISTINCT FROM 'manual-review-required' OR item->>'rights' IS NULL OR
     octet_length(decode(item->>'bytesBase64','base64')) NOT BETWEEN 45 AND 131072 THEN RAISE invalid_parameter_value; END IF;
   p_profile:=jsonb_set(p_profile,ARRAY['assets',i::text,'contentSha256'],to_jsonb(encode(public.digest(decode(item->>'bytesBase64','base64'),'sha256'),'hex')));
  END IF;
  i:=i+1;
 END LOOP;
 INSERT INTO proposal_private.company_profiles(proposal_id,owner_id,role,profile) VALUES(p_proposal,p_actor,p_role,p_profile)
 ON CONFLICT(proposal_id,role) DO UPDATE SET profile=excluded.profile,updated_at=now();
 RETURN jsonb_build_object('http_status',200,'body',p_profile);
EXCEPTION WHEN invalid_parameter_value OR invalid_text_representation OR datetime_field_overflow OR invalid_datetime_format THEN
 RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_PROFILE'));
END $$;
REVOKE ALL ON FUNCTION public.company_research_context(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.save_company_profile(uuid,uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
COMMIT;
