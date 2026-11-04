-- 037: pin search_path on the application functions that had none (Supabase security advisor 0011, 24 findings).
-- All of them are SECURITY INVOKER, so this is hygiene rather than a privilege fix: an unpinned path lets a caller
-- who can create objects in an earlier schema shadow a table or function the body uses without qualifying.
-- public functions resolve public, then extensions (pgcrypto digest, uuid-ossp); proposal_private functions also
-- resolve their own schema first. pg_catalog is always searched first; pg_temp is last so temp objects cannot shadow.
-- Idempotent: only functions with no search_path setting are touched. Applied live on 2026-11-04.
--
-- Rollback for one function: alter function <schema>.<name>(<args>) reset search_path;

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as sig, n.nspname as schema_name
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'proposal_private')
      and p.prokind in ('f', 'p')
      and p.proname <> 'touch_updated_at'
      and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
  loop
    execute format('alter function %s set search_path = %s',
      fn.sig,
      case fn.schema_name
        when 'proposal_private' then 'proposal_private, public, extensions, pg_temp'
        else 'public, extensions, pg_temp'
      end);
  end loop;
end $$;
