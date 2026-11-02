DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p','v') LOOP
 IF has_table_privilege('anon',r.oid,'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated',r.oid,'SELECT,INSERT,UPDATE,DELETE') THEN
 RAISE EXCEPTION 'Public access remains: %',r.relname; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','proposal_private') AND p.prokind='f'
 AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.objid=p.oid AND d.classid='pg_proc'::regclass AND d.deptype='e')
 AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Public function execution remains'; END IF;
END $$;
-- An actual access attempt, not just inspection of RLS flags.
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM * FROM public.leads; RAISE EXCEPTION 'Anonymous read succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.tender_upload_claim(gen_random_uuid()); RAISE EXCEPTION 'Anonymous function succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE olivesoft_n8n;
DO $$ BEGIN
 IF encode(extensions.digest('test'::bytea,'sha256'),'hex')<>'9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08' THEN RAISE EXCEPTION 'Backend checksum unavailable'; END IF;
 IF NOT proposal_private.actor_allowed('00000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Backend workspace actor denied'; END IF;
 IF NOT proposal_private.actor_allowed('11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Backend real actor denied'; END IF;
END $$;
INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status)
 VALUES('Backend access sentinel','manual','{}','{}',0,'detected');
SELECT count(*) FROM public.leads;
DELETE FROM public.leads WHERE title='Backend access sentinel';
RESET ROLE;
