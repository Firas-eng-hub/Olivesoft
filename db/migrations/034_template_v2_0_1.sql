-- 034: OliveSoft brand template 2.0.1 (2.0.0 plus the approved OliveSoft logo) becomes the default for new proposals.
-- Delivery accepts 1.0.0, 2.0.0 and 2.0.1; existing proposals keep rendering with their own version.
-- Apply after 018 and 027 (proposal_seed_draft_from_lead). Function bodies are patched in place, as in 018.
DO $$
DECLARE f record; def text; patched text;
BEGIN
 FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f'
   AND p.proname IN ('proposal_delivery_begin','proposal_seed_from_lead','proposal_seed_draft_from_lead')
 LOOP
  def:=pg_get_functiondef(f.oid);
  patched:=replace(def,
   $q$NOT IN ('olivesoft-corporate@1.0.0','olivesoft-corporate@2.0.0')$q$,
   $q$NOT IN ('olivesoft-corporate@1.0.0','olivesoft-corporate@2.0.0','olivesoft-corporate@2.0.1')$q$);
  patched:=replace(patched,
   $q$'templateVersion','olivesoft-corporate@2.0.0'$q$,
   $q$'templateVersion','olivesoft-corporate@2.0.1'$q$);
  -- Overloads that delegate (no literal version) are left as they are; the checks below assert the result.
  IF patched<>def THEN EXECUTE patched; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='proposal_delivery_begin' AND pg_get_functiondef(p.oid) LIKE '%olivesoft-corporate@2.0.1%') THEN
  RAISE EXCEPTION '034: delivery does not accept 2.0.1';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='proposal_seed_from_lead' AND pg_get_functiondef(p.oid) LIKE $q$%'templateVersion','olivesoft-corporate@2.0.1'%$q$) THEN
  RAISE EXCEPTION '034: lead seeds do not default to 2.0.1';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f' AND pg_get_functiondef(p.oid) LIKE $q$%'templateVersion','olivesoft-corporate@2.0.0'%$q$) THEN
  RAISE EXCEPTION '034: a seed still defaults to 2.0.0';
 END IF;
END $$;
