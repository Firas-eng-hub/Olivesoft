-- 027: automatic draft above 70%, one draft per lead, research refresh jobs, idempotent Accept claims,
-- draft|accepted proposals, job trace (stage, execution id, timestamp) and the simulated feed intake.
BEGIN;
CREATE FUNCTION pg_temp.fit_lead(p_score integer, p_test boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE lead uuid;
BEGIN
  INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status,deadline,is_test)
  VALUES('Fit '||p_score,'manual','{"organization":"Agence Test","language":"fr"}',jsonb_build_object('title','Fit '||p_score,'summary','Plateforme de données pour une agence publique.',
    'requirements',(SELECT jsonb_agg('Exigence '||i) FROM generate_series(1,10) i)),0,'matched',current_date+30,p_test) RETURNING id INTO lead;
  INSERT INTO public.requirement_judgments(lead_id,requirement_id,label,mandatory,status,evidence_match_ids)
  SELECT lead,'R-'||lpad(i::text,2,'0'),'Exigence '||i,false,CASE WHEN i*10<=p_score THEN 'supported' ELSE 'unsupported' END,
    CASE WHEN i*10<=p_score THEN ARRAY[gen_random_uuid()] ELSE '{}'::uuid[] END FROM generate_series(1,10) i;
  RETURN lead;
END $$;
DO $$
DECLARE high uuid; boundary uuid; low uuid; test_lead uuid; accepted uuid; detected uuid; r record; j public.pipeline_jobs%ROWTYPE;
  c jsonb; draft jsonb; acc jsonb; key text; t jsonb;
BEGIN
  high := pg_temp.fit_lead(80); boundary := pg_temp.fit_lead(70); low := pg_temp.fit_lead(40);
  test_lead := pg_temp.fit_lead(90,true); accepted := pg_temp.fit_lead(90);
  INSERT INTO public.opportunity_acceptances(lead_id) VALUES(accepted);
  INSERT INTO public.opportunity_pipeline_additions(lead_id) VALUES(low);
  INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status) VALUES('Detected','manual','{}','{}',0,'detected') RETURNING id INTO detected;
  ASSERT (SELECT fit_score FROM public.opportunity_assessments WHERE lead_id=high)=80 AND (SELECT fit_score FROM public.opportunity_assessments WHERE lead_id=boundary)=70, 'fixture scores';

  -- D1: matched > 70% queues exactly one draft; <= 70%, test, accepted or manual low-fit leads do not.
  SELECT * INTO r FROM public.queue_auto_draft(high);
  ASSERT r.queued AND r.state='queued' AND r.reason IS NULL, 'draft queued above 70%';
  SELECT * INTO r FROM public.queue_auto_draft(high);
  ASSERT NOT r.queued AND r.reason='ALREADY_QUEUED', 'second call is a no-op';
  ASSERT (SELECT count(*) FROM public.pipeline_jobs WHERE lead_id=high AND operation='draft')=1, 'one draft job';
  ASSERT (SELECT input->>'mode' FROM public.pipeline_jobs WHERE lead_id=high AND operation='draft')='draft', 'draft mode input';
  ASSERT (SELECT reason FROM public.queue_auto_draft(boundary))='FIT_NOT_ABOVE_70', '70% is not above 70%';
  ASSERT (SELECT reason FROM public.queue_auto_draft(low))='FIT_NOT_ABOVE_70', 'manual low-fit pipeline lead not drafted';
  ASSERT (SELECT reason FROM public.queue_auto_draft(test_lead))='TEST_LEAD', 'test lead not drafted';
  ASSERT (SELECT reason FROM public.queue_auto_draft(accepted))='ALREADY_ACCEPTED', 'accepted lead not drafted';
  ASSERT (SELECT reason FROM public.queue_auto_draft(detected))='NOT_MATCHED', 'unmatched lead not drafted';
  ASSERT NOT EXISTS(SELECT 1 FROM public.pipeline_jobs WHERE operation='draft' AND lead_id IN (boundary,low,test_lead,accepted,detected)), 'no other drafts';
  BEGIN
    INSERT INTO public.pipeline_jobs(lead_id,operation,idempotency_key,request_hash) VALUES(high,'draft','other-draft-key','x');
    RAISE EXCEPTION 'second draft row accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- 07 claims the draft job; D6: the checkpoint keeps stage, execution id and timestamp.
  UPDATE public.pipeline_jobs SET next_retry_at=now()+interval '1 day' WHERE state='queued' AND NOT (lead_id=high AND operation='draft');
  SELECT * INTO j FROM public.claim_pipeline_job();
  ASSERT j.operation='draft' AND j.lead_id=high AND j.state='running' AND j.lease_token IS NOT NULL, 'draft job claimed: '||coalesce(j.operation,'none');
  ASSERT public.complete_pipeline_stage(j.id,j.lease_token,'draft',jsonb_build_object('lead_id',high,'state','running','execution_id','18620'),'completed',true), 'checkpoint';
  ASSERT (SELECT state='completed' AND stage='completed' AND checkpoint->'draft'->>'execution_id'='18620' FROM public.pipeline_jobs WHERE id=j.id), 'job trace on the job';
  ASSERT (SELECT result->>'execution_id'='18620' AND completed_at IS NOT NULL FROM public.pipeline_stage_results WHERE job_id=j.id AND stage='draft'), 'stage result timestamped';
  SELECT * INTO r FROM public.queue_draft_retry(high);
  ASSERT NOT r.requeued AND r.reason='NOT_FAILED', 'completed draft with no failed generation is not retried';
  UPDATE public.pipeline_jobs SET state='failed',attempts=3 WHERE id=j.id;
  SELECT * INTO r FROM public.queue_draft_retry(high);
  ASSERT r.requeued AND r.job_id=j.id AND (SELECT attempts FROM public.pipeline_jobs WHERE id=j.id)=0, 'explicit retry resets the same draft job';
  ASSERT (SELECT reason FROM public.queue_draft_retry(boundary))='NO_DRAFT', 'retry without draft';

  -- A7: refresh research; a repeated click returns the active job.
  SELECT * INTO r FROM public.queue_pipeline_research('team','research-click-0001',high);
  ASSERT NOT r.conflict AND NOT r.existing AND r.state='queued', 'research queued';
  key := r.job_id::text;
  SELECT * INTO r FROM public.queue_pipeline_research('team','research-click-0002',high);
  ASSERT r.existing AND r.job_id::text=key, 'second click returns the queued job';
  SELECT * INTO r FROM public.queue_pipeline_research('team','research-click-0001',high);
  ASSERT r.existing AND r.job_id::text=key, 'same key returns the same job';
  ASSERT (SELECT conflict FROM public.queue_pipeline_research('team','research-click-0003',test_lead)), 'test lead refused';
  ASSERT (SELECT conflict FROM public.queue_pipeline_research('team','research-click-0004',detected)), 'detected lead refused';
  ASSERT (SELECT conflict FROM public.queue_pipeline_research('team','research-click-0001',low)), 'key reused for another lead';
  ASSERT (SELECT count(*) FROM public.pipeline_jobs WHERE operation='research')=1, 'one research job';

  -- Draft and accepted proposals coexist; accepting keeps the draft as history.
  draft := public.proposal_seed_from_lead(high,'draft');
  ASSERT (draft->>'ok')::boolean AND draft->>'kind'='draft', 'draft seed: '||draft::text;
  ASSERT (SELECT kind FROM proposal_private.proposals WHERE id=(draft->>'proposal_id')::uuid)='draft', 'draft kind stored';
  ASSERT (SELECT request->>'instructions' FROM proposal_private.proposals WHERE id=(draft->>'proposal_id')::uuid)='', 'draft uses default guidance';
  ASSERT public.proposal_seed_from_lead(high,'draft')->>'proposal_id'=draft->>'proposal_id', 'draft seed idempotent';
  ASSERT public.proposal_seed_from_lead(high)->>'code'='NOT_ACCEPTED', 'draft is not an acceptance';
  ASSERT public.proposal_seed_from_lead(boundary,'draft')->>'code'='NOT_DRAFT_ELIGIBLE', 'no draft seed at 70%';
  INSERT INTO public.opportunity_acceptances(lead_id,comments) VALUES(high,'Focus on governance');
  acc := public.proposal_seed_from_lead(high,'accepted');
  ASSERT (acc->>'ok')::boolean AND acc->>'proposal_id'<>draft->>'proposal_id', 'accepted proposal is a new one: '||acc::text;
  ASSERT (SELECT array_agg(kind ORDER BY kind) FROM proposal_private.proposals WHERE lead_id=high)=ARRAY['accepted','draft'], 'draft kept in history';
  ASSERT (SELECT request->>'instructions' FROM proposal_private.proposals WHERE id=(acc->>'proposal_id')::uuid) LIKE '%Focus on governance%', 'accepted guidance';
  ASSERT (SELECT proposal_id::text FROM public.lead_proposal_status(ARRAY[high]))=acc->>'proposal_id', 'accepted status points to the accepted proposal';
  ASSERT (SELECT proposal_id::text FROM public.lead_draft_status(ARRAY[high]))=draft->>'proposal_id', 'draft status points to the draft';
  BEGIN
    UPDATE proposal_private.proposals SET kind='draft' WHERE id=(acc->>'proposal_id')::uuid;
    RAISE EXCEPTION 'two drafts for one lead';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- D3: idempotent Accept. Running (fresh) or ready returns the existing proposal; failed or stale proceeds.
  c := public.lead_generation_claim(high,'accepted');
  ASSERT (c->>'proceed')::boolean, 'first accept proceeds: '||c::text;
  c := public.lead_generation_claim(high,'accepted');
  ASSERT NOT (c->>'proceed')::boolean AND c->>'state'='running' AND c->>'proposal_id'=acc->>'proposal_id', 'second accept returns the running proposal: '||c::text;
  PERFORM public.lead_generation_mark_kind(high,'accepted','failed','failed','GENERATION_503');
  ASSERT (public.lead_generation_claim(high,'accepted')->>'proceed')::boolean, 'failed generation can restart';
  PERFORM public.lead_generation_mark_kind(high,'accepted','ready','ready');
  c := public.lead_generation_claim(high,'accepted');
  ASSERT NOT (c->>'proceed')::boolean AND c->>'state'='ready', 'ready proposal is returned, not regenerated';
  UPDATE proposal_private.lead_generations SET state='running',updated_at=now()-interval '1 hour' WHERE lead_id=high;
  ASSERT (public.lead_generation_claim(high,'accepted')->>'proceed')::boolean, 'stale run can restart';
  ASSERT (public.lead_generation_claim(high,'draft')->>'proceed')::boolean AND NOT (public.lead_generation_claim(high,'draft')->>'proceed')::boolean, 'draft claims are separate and idempotent';
  ASSERT (SELECT state FROM proposal_private.lead_drafts WHERE lead_id=high)='running', 'draft progress row';

  -- Simulated feed: is_test leads in their own scope; reruns return the same job.
  t := '{"title":"Refonte du SI d''intégration","organization":"Agence publique K","summary":"Couche d''API managée et flux temps réel.","requirements":["Conception et déploiement d''API avec MuleSoft"],"deadline":"2026-11-15","source":"manual","source_url":"https://fixtures.olivesoft.invalid/tenders/T-001"}';
  SELECT * INTO r FROM public.queue_test_tender_intake('simfeed-T-001-0123456789abcdef',t);
  ASSERT r.is_test AND NOT r.conflict, 'fixture lead is a test lead';
  key := r.job_id::text;
  ASSERT (SELECT job_id::text FROM public.queue_test_tender_intake('simfeed-T-001-0123456789abcdef',t))=key, 'rerun is idempotent';
  ASSERT (SELECT count(*) FROM public.leads WHERE raw_payload->>'source_url'='https://fixtures.olivesoft.invalid/tenders/T-001')=1, 'one fixture lead';
  ASSERT NOT EXISTS(SELECT 1 FROM public.opportunity_pipeline p WHERE p.lead_id=r.lead_id), 'test lead hidden from the pipeline';
  BEGIN
    PERFORM public.queue_test_tender_intake('team-key-00000001',t);
    RAISE EXCEPTION 'non-fixture key accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.queue_test_tender_intake('simfeed-T-001-0123456789abcdef',jsonb_set(t,'{source_url}','"https://real.example.org/x"'));
    RAISE EXCEPTION 'non-fixture url accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  RAISE NOTICE '027 orchestration assertions passed';
END $$;
ROLLBACK;
