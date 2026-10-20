-- User-requested mock cleanup, 2026-10-20. Preserve records and artifacts.
-- Exact fixture identity and original verification intake key prevent hiding user additions.
BEGIN;
UPDATE public.leads l SET is_test = true
WHERE l.id = 'bf42ab26-d132-4517-91cb-fe5d0be3d249'
  AND l.source = 'manual'
  AND NOT l.is_test
  AND EXISTS (
    SELECT 1 FROM public.pipeline_jobs j
    WHERE j.lead_id = l.id AND j.operation = 'intake'
      AND j.idempotency_key = 'codex-live-intake-20260929-4d1bb7b8'
  );
COMMIT;
