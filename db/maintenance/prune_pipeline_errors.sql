-- Candidate seven-day diagnostic retention. Review retention before scheduling in n8n.
-- Payloads are bounded on write; delete in bounded batches to avoid large locks.
WITH expired AS (
 SELECT id FROM public.pipeline_errors WHERE created_at<now()-interval '7 days'
 ORDER BY created_at LIMIT 1000 FOR UPDATE SKIP LOCKED
)
DELETE FROM public.pipeline_errors e USING expired WHERE e.id=expired.id;
