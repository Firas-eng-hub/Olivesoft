-- Direct browser-to-private-Storage intake; all operations called by authenticated n8n only.
BEGIN;
CREATE TABLE public.tender_upload_intents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL UNIQUE,
 request jsonb NOT NULL, bucket text NOT NULL DEFAULT 'olivesoft-tender-private',
 path text NOT NULL UNIQUE, expires_at timestamptz NOT NULL DEFAULT now()+interval '2 hours',
 lease_token uuid, lease_until timestamptz, response jsonb, cleaned_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tender_upload_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tender_upload_intents FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.tender_upload_intents TO olivesoft_n8n;
CREATE POLICY n8n_backend_access ON public.tender_upload_intents TO olivesoft_n8n USING(true) WITH CHECK(true);
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('olivesoft-tender-private','olivesoft-tender-private',false,10485760,
 ARRAY['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain'])
 ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
CREATE FUNCTION public.tender_upload_begin(p_key text,p_request jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v public.tender_upload_intents; v_id uuid:=gen_random_uuid();
BEGIN
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9_-]{8,200}$' OR p_request IS NULL OR jsonb_typeof(p_request)<>'object'
 OR coalesce(p_request->>'sha256','') !~ '^[0-9a-f]{64}$'
 OR coalesce(p_request->>'size','') !~ '^[0-9]{1,8}$' THEN RETURN '{"http_status":400,"body":{"code":"INVALID_REQUEST"}}'; END IF;
 IF (p_request->>'size')::bigint NOT BETWEEN 1 AND 10485760 THEN RETURN '{"http_status":413,"body":{"code":"FILE_SIZE"}}'; END IF;
 INSERT INTO public.tender_upload_intents(id,key,request,path)
 VALUES(v_id,p_key,p_request,'intents/'||v_id||'/source') ON CONFLICT(key) DO NOTHING;
 SELECT * INTO v FROM public.tender_upload_intents WHERE key=p_key FOR UPDATE;
 IF v.request<>p_request THEN RETURN '{"http_status":409,"body":{"code":"KEY_CONFLICT"}}'; END IF;
 IF v.response IS NOT NULL THEN RETURN jsonb_build_object('http_status',202,'body',v.response); END IF;
 IF v.expires_at<=now() THEN RETURN '{"http_status":410,"body":{"code":"UPLOAD_EXPIRED"}}'; END IF;
 RETURN jsonb_build_object('http_status',200,'intent',to_jsonb(v));
END $$;
CREATE FUNCTION public.tender_upload_claim(p_id uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v public.tender_upload_intents; j public.pipeline_jobs;
BEGIN
 SELECT * INTO v FROM public.tender_upload_intents WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"http_status":404,"body":{"code":"UPLOAD_NOT_FOUND"}}'; END IF;
 IF v.response IS NOT NULL THEN RETURN jsonb_build_object('http_status',202,'body',v.response); END IF;
 -- Recover an intake committed before the previous worker could acknowledge completion.
 SELECT * INTO j FROM public.pipeline_jobs WHERE scope='team' AND operation='intake' AND idempotency_key='upload-'||p_id::text;
 IF FOUND THEN
   UPDATE public.tender_upload_intents SET response=jsonb_build_object('lead_id',j.lead_id,'job_id',j.id,'requirements',jsonb_array_length(coalesce(j.input->'requirements','[]'::jsonb)),'warnings','[]'::jsonb),lease_token=NULL,lease_until=NULL WHERE id=p_id RETURNING * INTO v;
   RETURN jsonb_build_object('http_status',202,'body',v.response);
 END IF;
 IF v.expires_at<=now() THEN RETURN '{"http_status":410,"body":{"code":"UPLOAD_EXPIRED"}}'; END IF;
 IF v.lease_until>now() THEN RETURN '{"http_status":409,"body":{"code":"UPLOAD_BUSY"}}'; END IF;
 UPDATE public.tender_upload_intents SET lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes' WHERE id=p_id RETURNING * INTO v;
 RETURN jsonb_build_object('http_status',200,'intent',to_jsonb(v));
END $$;
CREATE FUNCTION public.tender_upload_finish(p_id uuid,p_token uuid,p_response jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v public.tender_upload_intents;
BEGIN
 SELECT * INTO v FROM public.tender_upload_intents WHERE id=p_id FOR UPDATE;
 IF v.id IS NULL OR v.lease_token IS DISTINCT FROM p_token OR v.lease_until<=now() THEN RETURN '{"http_status":409,"body":{"code":"UPLOAD_LEASE_LOST"}}'; END IF;
 UPDATE public.tender_upload_intents SET response=CASE WHEN p_response ? 'lead_id' AND p_response ? 'job_id' THEN p_response ELSE NULL END,
 lease_token=NULL,lease_until=NULL WHERE id=p_id;
 RETURN jsonb_build_object('http_status',CASE WHEN p_response ? 'lead_id' THEN 202 ELSE 422 END,'body',p_response);
END $$;
REVOKE ALL ON FUNCTION public.tender_upload_begin(text,jsonb),public.tender_upload_claim(uuid),public.tender_upload_finish(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tender_upload_begin(text,jsonb),public.tender_upload_claim(uuid),public.tender_upload_finish(uuid,uuid,jsonb) TO olivesoft_n8n;
COMMIT;
