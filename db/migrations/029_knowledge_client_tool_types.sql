-- 029: the knowledge base accepts client portfolios and tool/accelerator sheets (asset types 'client' and 'tool').
-- The live base schema only allowed cv, project and stack, so registering a client or tool document failed with
-- knowledge_documents_asset_type_check. Workflows 03, 04 and 12 and the dashboard already handle the two new types.
-- matches.asset_type is NOT widened: workflow 05 keeps matching requirements against cv, project and stack only
-- (MATCH_ASSET_TYPES_DEFERRED), so clients and tools never reach that table.
-- Additive and reversible: existing rows (cv, project, stack) satisfy the new check.
BEGIN;
ALTER TABLE public.knowledge_documents DROP CONSTRAINT IF EXISTS knowledge_documents_asset_type_check;
ALTER TABLE public.knowledge_documents ADD CONSTRAINT knowledge_documents_asset_type_check
  CHECK (asset_type IN ('cv','project','stack','client','tool'));
COMMIT;
