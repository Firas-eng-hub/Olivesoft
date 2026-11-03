// Orchestration (D1-D6, A7 action): rewrites the 07, 08, 09, 15, 17, 22, 24 and 25 exports in place and
// sets the error workflow (10) on the Claude-owned exports. Requires migrations 025-027 before publishing.
// Idempotent: run `node n8n/scripts/orchestration_workflows.js` and commit the regenerated exports.
// D4: 24 -> 17/22 use Execute Workflow instead of HTTP calls to the hosted n8n URL; 17 and
// 22 gain an internal entry that feeds the same validation as their webhook; 22 -> 19 stays HTTP on the instance's own origin.
// D2: 07 no longer routes proposal jobs to legacy 06 (the 06 export is kept unchanged as history).
const K = require('./claude_n8n_kit');
const { IDS, WORKSPACE_BEARER, find, has, upsert, remove, connect, code, sql, gate, callWorkflow, webhook, respond } = K;

// ---------- 24 accept and generate: mode draft|accepted, idempotent claim, Execute Workflow ----------
const VALIDATE_LEAD = `const j=$json;const id=String(j.lead_id??'');
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('INVALID_LEAD');
// 15 (accept, retry) sends {lead_id}; 07 sends the job envelope with mode draft or accepted.
const mode=String(j.mode??j.input?.mode??'accepted');
if(!['draft','accepted'].includes(mode))throw Error('INVALID_MODE');
return [{json:{lead_id:id.toLowerCase(),mode,job_id:typeof j.job_id==='string'?j.job_id:null}}];`;
const PLAN = `const v=$('Validate lead').first().json,s=$json.seed??{};
if(s.ok!==true)return [{json:{lead_id:v.lead_id,mode:v.mode,ok:false,code:String(s.code??'SEED_FAILED')}}];
const prefix=v.mode==='draft'?'draft':'lead';
return [{json:{lead_id:v.lead_id,mode:v.mode,ok:true,proposal_id:s.proposal_id,rfp_text:s.rfp_text,need_rfp:s.rfp_status!=='analyzed',operation:s.delivery_state==='failed'?'retry':'generate',
 rfp_key:prefix+'-rfp-'+v.lead_id,generation_key:prefix+'-gen-'+v.lead_id,filename:(v.mode==='draft'?'draft-offer-':'offer-')+v.lead_id+'.txt'}}];`;
const OFFER_REQUEST = `const p=$('Plan generation').first().json;
return [{json:{authorization:${JSON.stringify(WORKSPACE_BEARER)},proposalId:p.proposal_id,idempotencyKey:p.rfp_key,filename:p.filename,text:p.rfp_text}}];`;
const GENERATION_REQUEST = `const p=$('Plan generation').first().json;
return [{json:{authorization:${JSON.stringify(WORKSPACE_BEARER)},operation:p.operation,proposalId:p.proposal_id,idempotencyKey:p.generation_key}}];`;
const READY = `const p=$('Plan generation').first().json;
return [{json:{lead_id:p.lead_id,mode:p.mode,proposal_id:p.proposal_id,operation:p.operation}}];`;
// One explicit result object for 07 (shared envelope); 15 ignores it (it does not wait).
const ENVELOPE = `const v=$('Validate lead').first().json,j=$json,claim=j.claim,m=j.mark??claim??{};
const existing=claim?.proceed===false;
return [{json:{schema_version:1,job_id:v.job_id,lead_id:v.lead_id,operation:'proposal_generation',input:{mode:v.mode},
 result:{state:m.state??'failed',stage:m.stage??null,proposal_id:m.proposal_id??null,code:m.error??null,existing},
 warnings:existing?['GENERATION_ALREADY_'+String(m.state??'').toUpperCase()]:[]}}];`;
const MARK = (state, stage) => `SELECT public.lead_generation_mark_kind(($1::jsonb->>'lead_id')::uuid,$1::jsonb->>'mode',${state},${stage}${stage === "'failed'" ? ",$1::jsonb->>'code'" : ''}) AS mark;`;
const WITH_MODE = "={{ JSON.stringify({...$json,mode:$('Validate lead').first().json.mode}) }}";

function patch24(w) {
  remove(w, 'Mark seeding');
  find(w, 'Accept flow contract').parameters.content = '## 24 accept and generate\nStarted by 15 after acceptance or retry (mode accepted) and by 07 for the automatic first draft above 70% (mode draft).\n'
    + '1. Claim: lead_generation_claim returns a running or ready proposal instead of starting again (idempotent Accept, migration 027).\n'
    + '2. Seed the draft or accepted proposal of the lead.\n3. Ingest the lead-derived offer text through 17 (Execute Workflow).\n'
    + '4. Generate PPTX + PDF through 22 (Execute Workflow).\nReturns one envelope {schema_version, job_id, lead_id, operation, input, result, warnings}.';
  find(w, 'Validate lead').parameters.jsCode = VALIDATE_LEAD;
  upsert(w, sql('Claim generation', "SELECT public.lead_generation_claim(($1::jsonb->>'lead_id')::uuid,$1::jsonb->>'mode') AS claim;", '={{ JSON.stringify($json) }}', [880, 0]));
  upsert(w, gate('Claimed?', '={{ $json.claim?.proceed === true }}', [990, 200]));
  const seed = find(w, 'Seed proposal');
  seed.parameters.query = "SELECT public.proposal_seed_from_lead(($1::jsonb->>'lead_id')::uuid,$1::jsonb->>'mode') AS seed;";
  seed.parameters.options.queryReplacement = "={{ JSON.stringify($('Validate lead').first().json) }}";
  find(w, 'Plan generation').parameters.jsCode = PLAN;
  find(w, 'Mark rfp').parameters.query = MARK("'running'", "'rfp'");
  // The HTTP nodes are replaced in place (same name and id) by Execute Workflow nodes.
  upsert(w, code('Build offer request', OFFER_REQUEST, [2200, -200]));
  upsert(w, callWorkflow('Ingest offer text', IDS.rfp, [2200, 0], { onError: 'continueRegularOutput', alwaysOutputData: true }));
  find(w, 'Ready to generate').parameters.jsCode = READY;
  find(w, 'Mark generating').parameters.query = MARK("'running'", "'generating'");
  upsert(w, code('Build generation request', GENERATION_REQUEST, [3300, -200]));
  upsert(w, callWorkflow('Generate proposal', IDS.delivery, [3300, 0], { onError: 'continueRegularOutput', alwaysOutputData: true }));
  const result = find(w, 'Mark result');
  result.parameters.query = "SELECT public.lead_generation_mark_kind(($1::jsonb->>'lead_id')::uuid,$1::jsonb->>'mode',$1::jsonb->>'state',$1::jsonb->>'stage') AS mark;";
  result.parameters.options.queryReplacement = WITH_MODE;
  const failed = find(w, 'Mark failed');
  failed.parameters.query = MARK("'failed'", "'failed'");
  failed.parameters.options.queryReplacement = WITH_MODE;
  upsert(w, code('Return generation envelope', ENVELOPE, [4400, 0]));
  connect(w, 'Validate lead', 'Claim generation');
  connect(w, 'Claim generation', 'Claimed?');
  connect(w, 'Claimed?', 'Seed proposal', 'Return generation envelope');
  connect(w, 'Mark rfp', 'Build offer request');
  connect(w, 'Build offer request', 'Ingest offer text');
  connect(w, 'Ingest offer text', 'Check offer text');
  connect(w, 'Mark generating', 'Build generation request');
  connect(w, 'Build generation request', 'Generate proposal');
  connect(w, 'Generate proposal', 'Check generation');
  connect(w, 'Mark result', 'Return generation envelope');
  connect(w, 'Mark failed', 'Return generation envelope');
  return K.withErrorWorkflow(w);
}

// ---------- 17, 22: internal entries ----------
const INTERNAL_17 = `// Called by 24: the same upload 17's webhook receives (text/plain body, workspace bearer, proposal and key headers).
const j=$json;
return [{json:{headers:{authorization:String(j.authorization??''),'x-proposal-id':String(j.proposalId??''),'idempotency-key':String(j.idempotencyKey??''),
 'x-rfp-filename':String(j.filename??''),'content-type':'text/plain; charset=utf-8'},body:String(j.text??'')}}];`;
const INTERNAL_BODY = (keys) => `// Called by another workflow: the same request its webhook receives, limited to the fields the validator accepts.
const j=$json,body={};
for(const k of ${JSON.stringify(keys)})if(j[k]!==undefined)body[k]=j[k];
return [{json:{headers:{authorization:String(j.authorization??'')},body}}];`;

const patch17 = w => K.withErrorWorkflow(K.internalEntry(w, { validate: 'Validate upload', build: INTERNAL_17, position: [0, 260] }));
const patch19 = w => K.withErrorWorkflow(w);
// 19 stays webhook-only (its export must not carry an Execute Workflow integration, see proposal_content.test.js),
// so 22 keeps its HTTP call to 19 but derives the n8n origin from the running instance instead of a host literal.
// n8n expressions have no URL constructor (new URL(...) throws 'URL is not a constructor'), so the origin is cut from the
// resume URL ('https://host/webhook-waiting/<id>?signature=...') with plain string handling.
const CONTENT_URL = "={{ $execution.resumeUrl.split('/webhook-waiting/')[0] + '/webhook/olivesoft/v1/proposals/content' }}";
// Tender outline (template 2.1.0): the renderer gets the short running header written with the content, and the
// list of [fields] to fill in is kept in the delivery QA, which the dashboard shows and offers as a_completer.md.
const DELIVERY_EDITS = [
  ['Design input', 'proposal:{id:p.id,title:c.request.title,', 'proposal:{id:p.id,title:c.request.title,...($json.result.headerTitle?{headerTitle:$json.result.headerTitle}:{}),'],
  ['Design input', 'contentWarnings:$json.result.warnings,', 'contentWarnings:$json.result.warnings,fieldsToComplete:$json.result.fieldsToComplete??[],'],
  ['Validate rendered artifact', "contentWarnings:$('Design input').first().json.contentWarnings}", "contentWarnings:$('Design input').first().json.contentWarnings,fieldsToComplete:$('Design input').first().json.fieldsToComplete??[]}"],
];
function patch22(w) {
  K.internalEntry(w, { validate: 'Validate request', build: INTERNAL_BODY(['operation', 'proposalId', 'idempotencyKey', 'artifactId']), position: [0, 260] });
  find(w, 'Run existing content').parameters.url = CONTENT_URL;
  for (const [name, from, to] of DELIVERY_EDITS) {
    const n = find(w, name);
    if (!n.parameters.jsCode.includes(to)) {
      if (!n.parameters.jsCode.includes(from)) throw Error(`22: ${name} has no "${from}"`);
      n.parameters.jsCode = n.parameters.jsCode.replace(from, to);
    }
  }
  return K.withErrorWorkflow(w);
}

// ---------- 07 job runner: draft above 70%, research refresh, generation through 24 only ----------
const ONE_OF = (name, values, position) => ({ id: K.uuid(name), name, type: 'n8n-nodes-base.if', typeVersion: 2.2, position, parameters: {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    conditions: values.map(v => ({ id: K.uuid(name + v).replace(/-/g, ''), leftValue: '={{ $json.operation }}', rightValue: v, operator: { type: 'string', operation: 'equals' } })),
    combinator: 'or' }, options: {} } });
const JOB = "$('Claim job').first().json";
const GENERATION_REQUEST_07 = `const j=$json,mode=j.operation==='draft'?'draft':'accepted';
return [{json:{schema_version:1,job_id:j.id,lead_id:j.lead_id,operation:'proposal_generation',mode,input:{mode},result:null,warnings:[]}}];`;
const REFRESH_REQUEST = `const j=$('Claim job').first().json;
return [{json:{schema_version:1,job_id:j.id,lead_id:j.lead_id,operation:'prospect_research',input:{refresh:true},result:null,warnings:[]}}];`;
// Stage, execution id and time are kept on the job (checkpoint) and in pipeline_stage_results (D6).
const CHECKPOINT = (stage) => `SELECT public.complete_pipeline_stage(($1::jsonb->>'job')::uuid,($1::jsonb->>'token')::uuid,'${stage}',$1::jsonb->'result','completed',true) AS committed;`;
// n8n ends an expression at the first '}}', so nested object literals close with '} }'.
const STAGE_RESULT = (result) => `={{ JSON.stringify({job:${JOB}.id,token:${JOB}.lease_token,result:{...${result},execution_id:String($execution.id),at:$now.toISO()} }) }}`;
const FAILURE = "UPDATE public.pipeline_jobs q SET state=CASE WHEN q.attempts>=3 THEN 'failed' ELSE 'queued' END,stage='stage_failed',error=jsonb_build_object('message',left(coalesce(NULLIF($1::jsonb->>'message',''),'Job stage failed'),300),'execution_id',$1::jsonb->>'execution_id'),next_retry_at=now()+make_interval(mins=>power(2,LEAST(q.attempts,3))::int),lease_until=NULL,lease_token=NULL,updated_at=now() WHERE q.id=($1::jsonb->>'job')::uuid AND q.lease_token=($1::jsonb->>'token')::uuid RETURNING q.id,q.state,q.attempts;";
const FAILURE_INPUT = `={{ JSON.stringify({job:${JOB}.id,token:${JOB}.lease_token,execution_id:String($execution.id),message:$json.result?.code?('Generation failed: '+$json.result.code):$json.error?.message??$json.message??(${JOB}.operation==='research'?'Research refresh wrote no new prospect':'Generation did not start')}) }}`;

function patch07(w) {
  remove(w, 'Proposal job?');
  upsert(w, ONE_OF('Generation job?', ['proposal', 'draft'], [-336, 240]));
  find(w, 'Prepare proposal request').parameters.jsCode = GENERATION_REQUEST_07;
  const run = find(w, 'Run proposal generation');
  run.parameters.workflowId.value = IDS.accept;
  run.alwaysOutputData = true;
  upsert(w, gate('Generation started?', "={{ ['ready','running'].includes($json.result?.state) }}", [208, 400]));
  upsert(w, sql('Checkpoint generation', CHECKPOINT('generation'), STAGE_RESULT('$json.result'), [432, 352]));
  upsert(w, sql('Record job failure', FAILURE, FAILURE_INPUT, [432, 640]));
  upsert(w, ONE_OF('Research job?', ['research'], [-160, 720]));
  upsert(w, code('Prepare refresh request', REFRESH_REQUEST, [64, 720]));
  upsert(w, callWorkflow('Run research refresh', IDS.research, [288, 720], { onError: 'continueErrorOutput', alwaysOutputData: true }));
  upsert(w, sql('Check refreshed prospect', "SELECT EXISTS(SELECT 1 FROM public.prospects p WHERE p.lead_id=($1::jsonb->>'lead_id')::uuid AND p.created_at>=($1::jsonb->>'since')::timestamptz) AS refreshed, $1::jsonb->>'lead_id' AS lead_id;",
    `={{ JSON.stringify({lead_id:${JOB}.lead_id,since:${JOB}.updated_at}) }}`, [512, 720]));
  upsert(w, gate('Prospect refreshed?', '={{ $json.refreshed === true }}', [736, 720]));
  upsert(w, sql('Checkpoint refresh', CHECKPOINT('research_refresh'), STAGE_RESULT('{lead_id:$json.lead_id,refreshed:true}'), [960, 640]));
  upsert(w, sql('Queue automatic draft', 'SELECT * FROM public.queue_auto_draft($1::uuid);', `={{ ${JOB}.lead_id }}`, [672, -208], { onError: 'continueRegularOutput' }));
  connect(w, 'Claim job', 'Generation job?');
  connect(w, 'Generation job?', 'Prepare proposal request', 'Research job?');
  connect(w, 'Research job?', 'Prepare refresh request', 'Inspect lead before resume');
  connect(w, 'Prepare refresh request', 'Run research refresh');
  connect(w, 'Run research refresh', 'Check refreshed prospect', 'Record job failure');
  connect(w, 'Check refreshed prospect', 'Prospect refreshed?');
  connect(w, 'Prospect refreshed?', 'Checkpoint refresh', 'Record job failure');
  connect(w, 'Run proposal generation', 'Generation started?', 'Record job failure');
  connect(w, 'Generation started?', 'Checkpoint generation', 'Record job failure');
  // D1: after matching succeeds, a lead above 70% in the pipeline gets its first draft with no click.
  connect(w, 'Checkpoint matched', 'Queue automatic draft');
  find(w, 'Runner contract').parameters.content = 'Polls one durable job each minute (SKIP LOCKED, 20-minute lease token; a stale worker cannot checkpoint). '
    + 'intake/retry: research (02) then matching (05) as separate checkpoints; after matching, queue_auto_draft queues one draft job when the fit is above 70%. '
    + 'draft and proposal jobs run 24 (mode draft or accepted), never legacy 06. research jobs re-run 02 for one lead (Refresh research). '
    + 'Checkpoints keep stage, execution id and time. Generated by n8n/scripts/orchestration_workflows.js.';
  return K.withErrorWorkflow(w);
}

// ---------- 09 actions: refresh research, retry draft ----------
const VALIDATE_ACTION = `const b=$json.body??$json;const id=String(b.lead_id??''),key=String(b.idempotency_key??'');
return [{json:{valid:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)&&key.length>=8&&key.length<=200,lead_id:id,idempotency_key:key}}];`;
function action(w, { prefix, path: route, query, conflict, queued, invalid, y }) {
  const n = (s) => `${s} ${prefix}`;
  upsert(w, webhook(`POST /actions/${route}`, `olivesoft/v1/actions/${route}`, [-600, y]));
  upsert(w, code(n('Validate'), VALIDATE_ACTION, [-370, y]));
  upsert(w, gate(n('Valid'), '={{ $json.valid }}', [-150, y]));
  upsert(w, sql(n('Queue'), query, '={{ JSON.stringify($json) }}', [100, y - 100]));
  upsert(w, gate(n('Refused'), conflict, [320, y - 100]));
  upsert(w, respond(n('Respond refused'), queued.refused, 409, [550, y - 20]));
  upsert(w, respond(n('Respond queued'), queued.ok, 202, [550, y - 180]));
  upsert(w, respond(n('Respond invalid'), invalid, 400, [100, y + 130]));
  connect(w, `POST /actions/${route}`, n('Validate'));
  connect(w, n('Validate'), n('Valid'));
  connect(w, n('Valid'), n('Queue'), n('Respond invalid'));
  connect(w, n('Queue'), n('Refused'));
  connect(w, n('Refused'), n('Respond refused'), n('Respond queued'));
}
function patch09(w) {
  action(w, { prefix: 'research', path: 'research', y: 1080,
    query: "SELECT job_id,state,conflict,existing FROM public.queue_pipeline_research('team',$1::jsonb->>'idempotency_key',($1::jsonb->>'lead_id')::uuid);",
    conflict: '={{ $json.conflict === true }}',
    queued: { ok: '={{ JSON.stringify({job_id:$json.job_id,status:$json.state,existing:$json.existing===true}) }}',
      refused: '={{ JSON.stringify({code:"RESEARCH_CONFLICT",message:"Research can be refreshed once the lead is past detection; test leads are excluded and a request key belongs to one lead.",job_id:$json.job_id}) }}' },
    invalid: '={{ JSON.stringify({code:"INVALID_RESEARCH",message:"A lead UUID and an idempotency key (8-200 characters) are required.",job_id:null}) }}' });
  action(w, { prefix: 'draft retry', path: 'draft/retry', y: 1620,
    query: "SELECT job_id,state,requeued,reason FROM public.queue_draft_retry(($1::jsonb->>'lead_id')::uuid);",
    conflict: '={{ $json.requeued !== true }}',
    queued: { ok: '={{ JSON.stringify({job_id:$json.job_id,status:$json.state}) }}',
      refused: '={{ JSON.stringify({code:"DRAFT_NOT_RETRYABLE",reason:$json.reason,message:$json.reason==="NO_DRAFT"?"This lead has no automatic draft.":"The draft is queued, running or ready; only a failed draft can be retried.",job_id:$json.job_id}) }}' },
    invalid: '={{ JSON.stringify({code:"INVALID_DRAFT_RETRY",message:"A lead UUID and an idempotency key (8-200 characters) are required.",job_id:null}) }}' });
  find(w, 'Retry action contract').parameters.content = 'Authenticated POST /webhook/olivesoft/v1/actions/{retry,generate,research,draft/retry}. Requires migrations 006 and 027. '
    + 'research queues one Refresh research job (07 re-runs 02); draft/retry resets the one failed draft job. Rebind Postgres account and OLIVESOFT_N8N_UPLOAD_API_KEY.';
  return K.withErrorWorkflow(w);
}

// ---------- read side: prospect, draft and job trace fields (08, 25), accept response (15) ----------
const PROPOSAL = ' (SELECT to_jsonb(s) FROM public.lead_proposal_status(ARRAY[l.id]) s) AS proposal\n';
const DRAFT = ' (SELECT to_jsonb(s) FROM public.lead_proposal_status(ARRAY[l.id]) s) AS proposal,\n (SELECT to_jsonb(s) FROM public.lead_draft_status(ARRAY[l.id]) s) AS draft\n';
function patch08(w) {
  const list = find(w, 'List Leads');
  list.parameters.query = K.swap(list.parameters.query, PROPOSAL, DRAFT);
  const detail = find(w, 'Lead Detail');
  detail.parameters.query = K.swap(detail.parameters.query,
    ' (SELECT to_jsonb(s) FROM public.lead_proposal_status(ARRAY[l.id]) s) AS proposal\n FROM leads l',
    " (SELECT to_jsonb(s) FROM public.lead_proposal_status(ARRAY[l.id]) s) AS proposal,\n (SELECT to_jsonb(s) FROM public.lead_draft_status(ARRAY[l.id]) s) AS draft,\n"
    + " (SELECT to_jsonb(pr)-'lead_id' FROM public.prospects pr WHERE pr.lead_id=l.id ORDER BY pr.created_at DESC, pr.id DESC LIMIT 1) AS prospect\n FROM leads l");
  const jobs = find(w, 'List Jobs');
  jobs.parameters.query = K.swap(jobs.parameters.query, 'j.attempts, j.error, j.created_at, j.updated_at FROM', 'j.attempts, j.error, j.checkpoint, j.next_retry_at, j.created_at, j.updated_at FROM');
  return K.withErrorWorkflow(w);
}
function patch25(w) {
  const read = find(w, 'Read pipeline');
  read.parameters.query = K.swap(read.parameters.query, PROPOSAL, DRAFT);
  return K.withErrorWorkflow(w);
}
function patch15(w) {
  const save = find(w, 'Save acceptance');
  // D3: the accept response names the proposal that already exists (running or ready) for this lead.
  save.parameters.query = "SELECT a.lead_id,a.accepted_at,a.conflict,(SELECT to_jsonb(s) FROM public.lead_proposal_status(ARRAY[a.lead_id]) s) AS proposal FROM public.accept_opportunity(($1::jsonb->>'lead_id')::uuid,$1::jsonb->>'comments',$1::jsonb->>'priorities',$1::jsonb->>'exclusions') a;";
  find(w, 'Respond accepted').parameters.responseBody = '={{ JSON.stringify({lead_id:$json.lead_id,accepted_at:$json.accepted_at,proposal:$json.proposal??null}) }}';
  return K.withErrorWorkflow(w);
}

// D5: the error handler on every Claude-owned export that runs in production (10 is the handler itself;
// 06 is kept as the unchanged legacy export; 01 is handled with its drift check in intake_workflows.js; 20 and 21
// are sub-workflows of 22, whose error workflow already receives their failures, and 20 is regenerated by its exporter).
const ERROR_ONLY = ['00_intake.json', '13_tender_discovery.json', '16_proposal_foundation.json', '18_company_research.json', '23_proposal_review.json'];
const PATCHES = { '07_job_runner.json': patch07, '08_read_api.json': patch08, '09_actions.json': patch09, '15_opportunity_api.json': patch15,
  '17_rfp_ingestion.json': patch17, '19_proposal_content.json': patch19, '22_proposal_delivery.json': patch22, '24_accept_and_generate.json': patch24,
  '25_opportunity_pipeline.json': patch25, ...Object.fromEntries(ERROR_ONLY.map(f => [f, K.withErrorWorkflow])) };
module.exports = { PATCHES, patch07, patch08, patch09, patch15, patch17, patch19, patch22, patch24, patch25, ERROR_ONLY };
if (require.main === module) for (const [file, fn] of Object.entries(PATCHES)) { K.save(file, fn(K.load(file))); console.log('patched', file); }
