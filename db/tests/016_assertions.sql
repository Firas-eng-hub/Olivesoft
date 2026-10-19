-- Workspace actor: proposals work without an auth.users row; real users still work; others are refused.
DO $$
DECLARE r jsonb; ws uuid:='00000000-0000-4000-8000-000000000001';
  req jsonb:='{"schemaVersion":1,"title":"T","clientName":"Client","bidderName":"OliveSoft","language":"fr","desiredSlideCount":12,"templateVersion":"olivesoft-corporate@1.0.0","instructions":"","rfpArtifactId":null}';
BEGIN
  ASSERT NOT EXISTS(SELECT 1 FROM auth.users WHERE id=ws), 'workspace actor must not be an auth user';
  r:=public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','ws-create-1','request',req));
  ASSERT (r->>'http_status')::int=201, 'workspace actor create: '||r::text;
  r:=public.proposal_foundation_api(ws,'list','{"limit":10,"offset":0}');
  ASSERT jsonb_array_length(r->'body'->'items')=1, 'workspace actor list: '||r::text;
  r:=public.proposal_foundation_api('11111111-1111-4111-8111-111111111111','create',jsonb_build_object('idempotencyKey','user-create-1','request',req));
  ASSERT (r->>'http_status')::int=201, 'real user still allowed: '||r::text;
  r:=public.proposal_foundation_api('33333333-3333-4333-8333-333333333333','list','{"limit":10,"offset":0}');
  ASSERT (r->>'http_status')::int=401, 'anonymous user refused: '||r::text;
  r:=public.proposal_foundation_api('99999999-9999-4999-8999-999999999999','list','{"limit":10,"offset":0}');
  ASSERT (r->>'http_status')::int=401, 'unknown actor refused: '||r::text;
  r:=public.proposal_foundation_api(NULL,'list','{"limit":10,"offset":0}');
  ASSERT (r->>'http_status')::int=401, 'null actor refused: '||r::text;
  ASSERT NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosrc LIKE '%FROM auth.users WHERE id=p_actor%'), 'no direct auth.users actor checks remain';
  RAISE NOTICE '016 workspace actor assertions passed';
END $$;
