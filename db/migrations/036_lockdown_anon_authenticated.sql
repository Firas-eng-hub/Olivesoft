-- 036: close the public schema to the PostgREST roles anon and authenticated.
-- Applied to the live project on 2026-11-04 as Supabase migration "lockdown_anon_authenticated_public_schema"
-- after a read-only check showed that anon could read opportunity_candidates, opportunity_acceptances,
-- opportunity_profiles and opportunity_assessments (no RLS, full table grants) and run seven public functions.
-- Everything application-side goes through n8n, which does not use these roles, and the dashboard never uses
-- the anon key. Idempotent. Migration 030 remains the fuller candidate (olivesoft_n8n role and policies);
-- this file is the minimal sweep that is live now.
--
-- Rollback (only if a caller turns out to depend on these roles; it reopens the exposure):
--   grant select, insert, update, delete on all tables in schema public to anon, authenticated;
--   grant usage, select on all sequences in schema public to anon, authenticated;
--   grant execute on all functions in schema public to public, anon, authenticated;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

alter table public.opportunity_candidates enable row level security;
alter table public.opportunity_acceptances enable row level security;

-- Objects created later start closed instead of inheriting Supabase's open defaults.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;
