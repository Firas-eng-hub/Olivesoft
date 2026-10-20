-- 023: keep which deadline a discovered notice carries (Part 1 follow-up, 2026-10-20).
-- Negotiated procedures and competitive dialogues publish only a deadline for requests to participate,
-- so 9 of 50 IT notices were held as NO_DEADLINE. The scan now sends that date with
-- deadline_kind='request' (or 'tender_earliest' when lots differ); the lead keeps it in raw_payload.
BEGIN;
ALTER TABLE public.opportunity_candidates
  ADD COLUMN IF NOT EXISTS deadline_kind text
  CHECK (deadline_kind IS NULL OR deadline_kind IN ('tender', 'tender_earliest', 'request'));

DO $$
DECLARE def text; patched text;
BEGIN
  def := pg_get_functiondef('public.record_discovered_opportunity(jsonb)'::regprocedure);
  patched := replace(def, $q$  v_deadline date;
  v_reason text;$q$, $q$  v_deadline date;
  v_kind text := CASE WHEN p_candidate->>'deadline_kind' IN ('tender','tender_earliest','request') THEN p_candidate->>'deadline_kind' END;
  v_reason text;$q$);
  patched := replace(patched, $q$status, language, it_relevant, review_reason)$q$,
                              $q$status, language, it_relevant, review_reason, deadline_kind)$q$);
  patched := replace(patched, $q$v_language, v_relevant, v_reason)$q$,
                              $q$v_language, v_relevant, v_reason, CASE WHEN v_deadline IS NOT NULL THEN v_kind END)$q$);
  patched := replace(patched, $q$    deadline = coalesce(excluded.deadline, c.deadline),$q$,
                              $q$    deadline = coalesce(excluded.deadline, c.deadline),
    deadline_kind = CASE WHEN excluded.deadline IS NULL THEN c.deadline_kind ELSE excluded.deadline_kind END,$q$);
  patched := replace(patched, $q$'language',v_language));$q$,
                              $q$'language',v_language,'deadline_kind',v_kind));$q$);
  IF (length(patched) - length(def)) < 300 OR position('deadline_kind = CASE' IN patched) = 0
     OR position($q$'deadline_kind',v_kind$q$ IN patched) = 0 OR position('v_kind text' IN patched) = 0
     OR position('review_reason, deadline_kind)' IN patched) = 0 THEN
    RAISE EXCEPTION '023: record_discovered_opportunity not fully patched';
  END IF;
  EXECUTE patched;
END $$;
COMMIT;
