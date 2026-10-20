-- 022: test leads can be hidden from the dashboard without deleting them (Part 1 review, 2026-10-20).
-- Read APIs (08 List Leads, 15 opportunities) filter is_test; flagging rows is a separate, reviewed step.
BEGIN;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
COMMIT;
