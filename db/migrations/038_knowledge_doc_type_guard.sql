-- 038: a knowledge doc_id belongs to one asset type.
-- Audit lead: the upload workflow derived doc_id from the filename only, so a file of another asset type with the same
-- name slug became the next version of an unrelated document and the ingestion cleanup then deleted the earlier
-- document's vectors. The n8n workflow now refuses that case (migration-free guard in "Next version"); this trigger
-- enforces it in the database as well. Checked live before applying: 58 documents, no doc_id used by two asset types.
-- NOT applied live: the apply request was declined on 2026-11-04, so only the n8n guard is active until this is approved.
--
-- Rollback: drop trigger knowledge_doc_type_guard on public.knowledge_documents;
--           drop function public.knowledge_doc_type_guard();

create or replace function public.knowledge_doc_type_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1 from public.knowledge_documents d
    where d.doc_id = new.doc_id and d.asset_type is distinct from new.asset_type
  ) then
    raise exception 'doc_id % is already used by another asset type', new.doc_id using errcode = '23505';
  end if;
  return new;
end;
$$;

revoke all on function public.knowledge_doc_type_guard() from public, anon, authenticated;

drop trigger if exists knowledge_doc_type_guard on public.knowledge_documents;
create trigger knowledge_doc_type_guard
  before insert on public.knowledge_documents
  for each row execute function public.knowledge_doc_type_guard();
