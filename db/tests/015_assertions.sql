-- Run after the legacy fixtures, 006/007 and 015 on a disposable database.
BEGIN;
DO $$
DECLARE a record; q record;
BEGIN
 SELECT * INTO a FROM public.queue_tender_intake('test','accept-gate-intake','{"title":"Acceptance gate","organization":"Synthetic Buyer","summary":"Synthetic acceptance test","source":"manual","requirements":["Documented delivery approach"]}'::jsonb);
 UPDATE public.leads SET status='matched' WHERE id=a.lead_id;
 INSERT INTO public.requirement_judgments(lead_id,requirement_id,label,mandatory,status,evidence_match_ids,evidence_quote) VALUES(a.lead_id,'R-01','Documented delivery approach',true,'unknown','{}','');
 SELECT * INTO q FROM public.queue_pipeline_proposal('test','accept-gate-proposal',a.lead_id);
 IF NOT q.conflict OR q.job_id IS NOT NULL THEN RAISE EXCEPTION 'Unaccepted opportunity queued generation'; END IF;
 INSERT INTO public.opportunity_acceptances(lead_id,comments,priorities,exclusions) VALUES(a.lead_id,'Explicit test acceptance','','');
 SELECT * INTO q FROM public.queue_pipeline_proposal('test','accept-gate-proposal',a.lead_id);
 IF q.conflict OR q.job_id IS NULL OR q.state<>'queued' THEN RAISE EXCEPTION 'Accepted opportunity did not queue'; END IF;
 PERFORM public.queue_pipeline_proposal('test','accept-gate-proposal',a.lead_id);
 IF (SELECT count(*) FROM public.pipeline_jobs WHERE lead_id=a.lead_id AND operation='proposal')<>1 THEN RAISE EXCEPTION 'Acceptance replay duplicated generation'; END IF;
END $$;
ROLLBACK;
