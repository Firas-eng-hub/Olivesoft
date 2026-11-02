-- Candidate additive hardening. Review against schema inventory and identify the n8n login first.
-- Existing backend grants/owners are preserved. Grant the actual n8n login membership in olivesoft_n8n
-- before deploying if it is not the table owner. Never grant this role to anon/authenticated.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='olivesoft_n8n') THEN CREATE ROLE olivesoft_n8n NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA public, proposal_private, auth, extensions TO olivesoft_n8n;
GRANT SELECT(id,is_anonymous) ON auth.users TO olivesoft_n8n;
GRANT EXECUTE ON FUNCTION extensions.digest(bytea,text) TO olivesoft_n8n;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT c.oid::regclass AS name,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','proposal_private') AND c.relkind IN ('r','p','v','m','S')
 AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.objid=c.oid AND d.classid='pg_class'::regclass AND d.deptype='e') LOOP
   IF r.relkind='S' THEN
     EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM PUBLIC,anon,authenticated',r.name);
     EXECUTE format('GRANT USAGE,SELECT ON SEQUENCE %s TO olivesoft_n8n',r.name);
   ELSE
     -- Private owner-read policies remain for the deferred per-account UI contract.
     IF r.name::text NOT LIKE 'proposal_private.%' THEN
       EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC,anon,authenticated',r.name);
     END IF;
     EXECUTE format('GRANT ALL ON TABLE %s TO olivesoft_n8n',r.name);
     IF r.relkind IN ('r','p') THEN
       EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',r.name);
       EXECUTE format('CREATE POLICY n8n_backend_access ON %s TO olivesoft_n8n USING (true) WITH CHECK (true)',r.name);
     END IF;
   END IF;
 END LOOP;
 FOR r IN SELECT p.oid::regprocedure AS name FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','proposal_private') AND p.prokind='f'
 AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.objid=p.oid AND d.classid='pg_proc'::regclass AND d.deptype='e') LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',r.name);
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO olivesoft_n8n',r.name);
 END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public,proposal_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
COMMIT;
