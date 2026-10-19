-- Proposal generation without per-user Supabase accounts (temporary until app-wide auth).
-- The dashboard gates access with the team password; n8n acts as one fixed workspace actor.
-- Real Supabase users keep working, so app-wide auth can be restored without another rewrite.
BEGIN;

CREATE TABLE IF NOT EXISTS proposal_private.workspace_actors(
  id uuid PRIMARY KEY,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE proposal_private.workspace_actors ENABLE ROW LEVEL SECURITY;
INSERT INTO proposal_private.workspace_actors(id,label)
  VALUES('00000000-0000-4000-8000-000000000001','OliveSoft workspace')
  ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION proposal_private.actor_allowed(p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'pg_catalog' AS $$
  SELECT p_actor IS NOT NULL AND (
    EXISTS(SELECT 1 FROM proposal_private.workspace_actors WHERE id=p_actor) OR
    EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_actor AND u.is_anonymous IS NOT TRUE))
$$;

-- Workspace-owned rows have no auth.users row.
ALTER TABLE proposal_private.proposals DROP CONSTRAINT IF EXISTS proposals_owner_id_fkey;
ALTER TABLE proposal_private.command_keys DROP CONSTRAINT IF EXISTS command_keys_owner_id_fkey;

-- Rewrite the actor check in place in every proposal function, keeping the deployed bodies intact.
DO $$
DECLARE f record; def text; changed text;
BEGIN
  FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public' AND p.prosrc LIKE '%FROM auth.users WHERE id=p_actor%' LOOP
    def := pg_get_functiondef(f.oid);
    changed := regexp_replace(def,
      'EXISTS\(SELECT 1 FROM auth\.users WHERE id=p_actor AND is_anonymous IS (NOT TRUE|FALSE)\)',
      'proposal_private.actor_allowed(p_actor)', 'g');
    IF changed = def THEN RAISE EXCEPTION 'actor check not rewritten in %', f.oid::regprocedure; END IF;
    EXECUTE changed;
  END LOOP;
  IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='public' AND p.prosrc LIKE '%FROM auth.users WHERE id=p_actor%') THEN
    RAISE EXCEPTION 'auth.users actor checks remain';
  END IF;
END $$;

COMMIT;
