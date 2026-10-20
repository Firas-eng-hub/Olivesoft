-- 020: When content generation fails, workflow 19 records a bounded diagnostic in the run trace:
-- the failing step, validator feedback (our own codes and messages) and model output sizes.
-- Provider error messages and tokens are never stored; the detail is capped at 8 KB.
CREATE OR REPLACE FUNCTION public.proposal_content_diagnose(p_job uuid, p_token uuid, p_detail jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r proposal_private.content_runs%ROWTYPE;
BEGIN
 SELECT * INTO r FROM proposal_private.content_runs WHERE id=p_job FOR UPDATE;
 IF r.id IS NULL OR r.state<>'running' OR p_token IS NULL OR r.lease_token IS DISTINCT FROM p_token
  OR jsonb_typeof(p_detail) IS DISTINCT FROM 'object' OR octet_length(p_detail::text)>8192 THEN
  RETURN jsonb_build_object('recorded',false); END IF;
 UPDATE proposal_private.content_runs SET trace=trace||jsonb_build_array(jsonb_build_object('stage','diagnostic','at',clock_timestamp(),'detail',p_detail)),
  updated_at=now() WHERE id=r.id;
 RETURN jsonb_build_object('recorded',true);
END $$;
REVOKE ALL ON FUNCTION public.proposal_content_diagnose(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
