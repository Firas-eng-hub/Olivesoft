-- Schema and effective privileges only; no application rows or credential values.
SELECT current_database(),current_user,version();
SELECT n.nspname,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','proposal_private','storage') ORDER BY 1,2;
SELECT * FROM pg_policies WHERE schemaname IN ('public','proposal_private','storage') ORDER BY schemaname,tablename,policyname;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.prosecdef,p.proacl,pg_get_functiondef(p.oid)
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','proposal_private') AND p.prokind='f' ORDER BY 1,2,3;
SELECT r.rolname,n.nspname,c.relname,
 has_table_privilege(r.rolname,c.oid,'SELECT') AS can_select,
 has_table_privilege(r.rolname,c.oid,'INSERT,UPDATE,DELETE') AS can_write
 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE r.rolname IN ('anon','authenticated','olivesoft_n8n') AND n.nspname='public' AND c.relkind IN ('r','p','v') ORDER BY 1,2,3;
SELECT r.rolname,n.nspname,p.oid::regprocedure,has_function_privilege(r.rolname,p.oid,'EXECUTE')
 FROM pg_roles r CROSS JOIN pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE r.rolname IN ('anon','authenticated','olivesoft_n8n') AND n.nspname IN ('public','proposal_private') AND p.prokind='f'
 AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.objid=p.oid AND d.classid='pg_proc'::regclass AND d.deptype='e') ORDER BY 1,2,3;
