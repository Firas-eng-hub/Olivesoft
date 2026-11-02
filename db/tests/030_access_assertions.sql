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
INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status)
 VALUES('Backend access sentinel','manual','{}','{}',0,'detected');
SELECT count(*) FROM public.leads;
DELETE FROM public.leads WHERE title='Backend access sentinel';
RESET ROLE;
