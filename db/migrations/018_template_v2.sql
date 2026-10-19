-- 018: OliveSoft brand template 2.0.0 (approved 2026-10-19) becomes the default for new proposals.
-- Delivery accepts both approved versions, and artifacts record the proposal's own template version
-- instead of a hard-coded 1.0.0. Existing 1.0.0 proposals keep rendering with 1.0.0.
DO $$
DECLARE f record; def text; patched text;
BEGIN
 FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f'
   AND p.proname IN ('proposal_delivery_begin','proposal_delivery_advance','proposal_seed_from_lead')
 LOOP
  def:=pg_get_functiondef(f.oid);
  patched:=replace(def,
   $q$p.request->>'templateVersion'<>'olivesoft-corporate@1.0.0'$q$,
   $q$p.request->>'templateVersion' NOT IN ('olivesoft-corporate@1.0.0','olivesoft-corporate@2.0.0')$q$);
  patched:=replace(patched,
   $q$now(),'olivesoft-corporate@1.0.0')$q$,
   $q$now(),(SELECT pr.request->>'templateVersion' FROM proposal_private.proposals pr WHERE pr.id=r.proposal_id))$q$);
  patched:=replace(patched,
   $q$'templateVersion','olivesoft-corporate@1.0.0'$q$,
   $q$'templateVersion','olivesoft-corporate@2.0.0'$q$);
  IF patched=def THEN RAISE EXCEPTION '018: nothing to patch in %', f.oid::regprocedure; END IF;
  EXECUTE patched;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f' AND pg_get_functiondef(p.oid) LIKE $q$%<>'olivesoft-corporate@1.0.0'%$q$) THEN
  RAISE EXCEPTION '018: a 1.0.0-only template check remains';
 END IF;
END $$;
