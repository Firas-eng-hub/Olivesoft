BEGIN;
DO $$
DECLARE score integer; lead uuid; candidate uuid; response jsonb; chosen uuid; counts integer;
BEGIN
  FOREACH score IN ARRAY ARRAY[0,69,70,71,100] LOOP
    INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status,deadline)
    VALUES('Pipeline score '||score,'manual','{}',jsonb_build_object('requirements',(
      SELECT jsonb_agg('Requirement '||i) FROM generate_series(1,100) i)),0,'matched',current_date+30) RETURNING id INTO lead;
    INSERT INTO public.requirement_judgments(lead_id,requirement_id,label,mandatory,status,evidence_match_ids)
    SELECT lead,'R-'||i,'Requirement '||i,false,CASE WHEN i<=score THEN 'supported' ELSE 'unsupported' END,
      CASE WHEN i<=score THEN ARRAY[gen_random_uuid()] ELSE '{}'::uuid[] END FROM generate_series(1,100) i;
    IF EXISTS(SELECT 1 FROM public.opportunity_pipeline WHERE lead_id=lead) IS DISTINCT FROM (score>70) THEN
      RAISE EXCEPTION 'automatic pipeline threshold failed at %',score;
    END IF;
    IF score=69 THEN chosen:=lead; END IF;
    IF score=100 THEN
      UPDATE public.leads SET status='researched' WHERE id=lead;
      IF EXISTS(SELECT 1 FROM public.opportunity_pipeline WHERE lead_id=lead) THEN RAISE EXCEPTION 'unfinished assessment promoted'; END IF;
      UPDATE public.leads SET status='matched',deadline=current_date-1 WHERE id=lead;
      IF EXISTS(SELECT 1 FROM public.opportunity_pipeline WHERE lead_id=lead) THEN RAISE EXCEPTION 'expired notice promoted'; END IF;
    END IF;
  END LOOP;
  INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status)
  VALUES('Pending assessment','manual','{}','{}',99,'researched') RETURNING id INTO lead;
  IF EXISTS(SELECT 1 FROM public.opportunity_pipeline WHERE lead_id=lead) THEN RAISE EXCEPTION 'unknown fit or relevance score promoted'; END IF;
  INSERT INTO public.opportunity_candidates(source,external_id,source_url,title,organization,summary,status,lead_id,deadline)
  VALUES('haicop','manual-pipeline-fixture','https://example.org/manual-pipeline','Pipeline fixture','Public Agency','Software development services.','queued',chosen,current_date+30) RETURNING id INTO candidate;
  response:=public.add_opportunity_to_pipeline(candidate);
  IF response->>'http_status'<>'200' OR NOT EXISTS(SELECT 1 FROM public.opportunity_pipeline WHERE lead_id=chosen AND manually_added) THEN
    RAISE EXCEPTION 'manual low-score override failed';
  END IF;
  response:=public.add_opportunity_to_pipeline(candidate);
  IF response->>'already_added'<>'true' OR (SELECT count(*) FROM public.opportunity_pipeline_additions WHERE lead_id=chosen)<>1 THEN
    RAISE EXCEPTION 'manual addition replay failed';
  END IF;
  IF EXISTS(SELECT 1 FROM public.opportunity_acceptances WHERE lead_id=chosen) OR EXISTS(SELECT 1 FROM public.pipeline_jobs WHERE lead_id=chosen AND operation='proposal') THEN
    RAISE EXCEPTION 'pipeline addition accepted or generated a proposal';
  END IF;
  UPDATE public.leads SET is_test=true WHERE id=chosen;
  IF EXISTS(SELECT 1 FROM public.opportunity_pipeline WHERE lead_id=chosen) THEN RAISE EXCEPTION 'test lead exposed'; END IF;
  UPDATE public.opportunity_candidates SET lead_id=NULL,status='needs_review' WHERE id=candidate;
  response:=public.add_opportunity_to_pipeline(candidate);
  IF response->>'code'<>'NEEDS_DETAILS' THEN RAISE EXCEPTION 'incomplete notice added'; END IF;
  UPDATE public.opportunity_candidates SET deadline=current_date-1 WHERE id=candidate;
  IF public.add_opportunity_to_pipeline(candidate)->>'code'<>'EXPIRED' THEN RAISE EXCEPTION 'expired manual notice added'; END IF;
  IF public.add_opportunity_to_pipeline(gen_random_uuid())->>'code'<>'NOT_FOUND' THEN RAISE EXCEPTION 'missing notice accepted'; END IF;
END $$;
ROLLBACK;
