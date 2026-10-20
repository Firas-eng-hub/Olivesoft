// Disposable benchmark orchestration. No ambient DB/n8n credentials or production URLs are used.
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {matchMetrics}=require('../contracts/match-metrics');
const {documentMap,benchmarkQueries,scoreRetrieval,thresholdCandidate}=require('./rag_benchmark');
const corpus=path.join(__dirname,'../../fixtures/corpus');
const configurations=[{id:'A',strategy:'dense',top_k:5},{id:'B',strategy:'dense',top_k:10},{id:'C',strategy:'balanced',top_k:5},{id:'D',strategy:'hybrid',top_k:5}];
function loadFixtures() {
  const tenders=JSON.parse(fs.readFileSync(path.join(corpus,'labels/match_matrix.json'))).tenders;
  for(const t of tenders) {
    const file=fs.readdirSync(path.join(corpus,'tenders')).find(f=>f.startsWith(t.tender_id+'_')&&f.endsWith('.json'));
    const source=JSON.parse(fs.readFileSync(path.join(corpus,'tenders',file)));
    if(source.requirements.length!==t.requirements.length||t.requirements.some((r,i)=>r.text!==source.requirements[i].text))throw Error('Tender labels differ from source fixtures');
    t.source=source;
  }
  return tenders;
}
async function runMatching(adapter,tenders,mapping,config,runId=randomUUID()) {
  if(adapter.disposable!==true)throw Error('A disposable adapter is required');
  const created=[],predictions=[];
  try {
    for(const t of tenders) {
      const id=randomUUID();created.push(id); // Remember before the write, including ambiguous transport failures.
      const requirements=t.requirements.map(r=>({label:r.text,quote:r.text,mandatory:false,kind:'skill'}));
      await adapter.createLead({id,namespace:'codex-match:'+runId,title:t.source.title,status:'researched',is_test:true,
        raw_payload:{...t.source,benchmark_run:runId},extracted:{requirements}});
      await adapter.match({schema_version:1,job_id:null,lead_id:id,operation:'requirement_matching',input:{retrieval:config},result:null,warnings:[]});
      predictions.push({tender_id:t.tender_id,...await adapter.readLead(id)});
    }
    return {run_id:runId,configuration:config,raw_predictions:predictions,metrics:matchMetrics(tenders,predictions,mapping)};
  } finally {
    // Adapter must apply all three predicates: ID in this list, run namespace, is_test=true.
    if(created.length)await adapter.deleteLeads(created,'codex-match:'+runId);
  }
}
function localUrl(value) {
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.username||url.password)throw Error('Only a loopback disposable endpoint is allowed');
  return url;
}
function dockerAdapter(container,baseUrl) {
  const base=localUrl(baseUrl);
  if(!/^olivesoft-[a-z0-9-]*test[a-z0-9-]*$/.test(container))throw Error('Expected a namespaced test container');
  const dockerArgs=['--host=unix:///var/run/docker.sock'];
  const label=execFileSync('docker',[...dockerArgs,'inspect','--format','{{index .Config.Labels "olivesoft.disposable"}}',container],{encoding:'utf8'}).trim();
  if(label!=='true')throw Error('Container lacks olivesoft.disposable=true');
  const sqlLiteral=x=>"'"+String(x).replace(/'/g,"''")+"'";
  const sql=query=>{
    const value=execFileSync('docker',[...dockerArgs,'exec','-i',container,'psql','-h','127.0.0.1','-U','postgres','-d','postgres','-X','-At','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8',timeout:30000});
    return value.trim()?JSON.parse(value.trim().split('\n').find(l=>l.startsWith('{')||l.startsWith('['))??'null'):null;
  };
  const post=async(route,body)=>{
    const response=await fetch(new URL(route,base),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(1200000)});
    if(!response.ok)throw Error('Disposable n8n endpoint failed: '+response.status);
    const result=await response.json();if(result.error||result.result?.stage==='failed')throw Error('Disposable matcher failed');return result;
  };
  const adapter={disposable:true,
    createLead:async lead=>sql(`INSERT INTO public.leads(id,title,source,raw_payload,extracted,relevance_score,status,is_test) VALUES(${sqlLiteral(lead.id)}::uuid,${sqlLiteral(lead.title)},${sqlLiteral(lead.namespace)},${sqlLiteral(JSON.stringify(lead.raw_payload))}::jsonb,${sqlLiteral(JSON.stringify(lead.extracted))}::jsonb,0,'researched',true) RETURNING json_build_object('id',id);`),
    match:body=>post('/webhook/codex-match-benchmark',body),
    readLead:async id=>sql(`SELECT json_build_object('requirement_judgments',coalesce((SELECT json_agg(j) FROM public.requirement_judgments j WHERE lead_id=${sqlLiteral(id)}::uuid),'[]'::json),'matches',coalesce((SELECT json_agg(m) FROM public.matches m WHERE lead_id=${sqlLiteral(id)}::uuid),'[]'::json),'coverage',(SELECT fit_score FROM public.opportunity_profiles WHERE lead_id=${sqlLiteral(id)}::uuid));`),
    deleteLeads:async(ids,namespace)=>{
      const owned=`SELECT id FROM public.leads WHERE id IN (${ids.map(id=>sqlLiteral(id)+'::uuid').join(',')}) AND source=${sqlLiteral(namespace)} AND is_test=true`;
      sql(`BEGIN; DELETE FROM public.requirement_judgments WHERE lead_id IN (${owned}); DELETE FROM public.matches WHERE lead_id IN (${owned}); DELETE FROM public.leads WHERE id IN (${owned}); COMMIT;`);
    },
    search:body=>post('/webhook/codex-rag-benchmark',body),
  };
  return adapter;
}
function oneOffWorkflow(matcherId,searchId) {
  if(typeof matcherId!=='string'||typeof searchId!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(matcherId)||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(searchId))throw Error('Invalid isolated workflow IDs');
  const w={name:'Codex disposable benchmark bridge',active:false,settings:{executionOrder:'v1',saveDataSuccessExecution:'none'},nodes:[],connections:{}};
  for(const [name,id] of [['match',matcherId],['rag',searchId]]) {
    const trigger=name+' benchmark',unwrap='Unwrap '+name,call='Execute '+name,respond='Return '+name;
    w.nodes.push({id:trigger,name:trigger,type:'n8n-nodes-base.webhook',typeVersion:2,position:[0,0],parameters:{httpMethod:'POST',path:'codex-'+name+'-benchmark',responseMode:'responseNode'}},
      {id:unwrap,name:unwrap,type:'n8n-nodes-base.code',typeVersion:2,position:[200,0],parameters:{jsCode:'return [{json:$json.body}];'}},
      {id:call,name:call,type:'n8n-nodes-base.executeWorkflow',typeVersion:1.2,position:[400,0],parameters:{workflowId:{__rl:true,mode:'id',value:id},options:{waitForSubWorkflow:true}}},
      {id:respond,name:respond,type:'n8n-nodes-base.respondToWebhook',typeVersion:1.4,position:[600,0],parameters:{respondWith:'json',responseBody:'={{ JSON.stringify($json) }}',options:{}}});
    for(const [a,b] of [[trigger,unwrap],[unwrap,call],[call,respond]])w.connections[a]={main:[[{node:b,type:'main',index:0}]]};
  }
  return w;
}
function recommend(ablations) {
  const a=ablations.find(x=>x.configuration.id==='A');
  if(!a||ablations.some(x=>x.status!=='measured'))return {strategy:'dense',top_k:5,score_threshold:null,reason:'Ablations are unverified; preserve baseline'};
  const winners=ablations.filter(x=>x.configuration.id!=='A'&&x.configuration.strategy!=='hybrid'&&
    x.retrieval.mrr>a.retrieval.mrr&&x.matching.metrics.evidence_recall>a.matching.metrics.evidence_recall&&
    x.retrieval.max_top_score_negative<=a.retrieval.max_top_score_negative);
  winners.sort((x,y)=>y.matching.metrics.evidence_recall-x.matching.metrics.evidence_recall||y.retrieval.mrr-x.retrieval.mrr);
  return {strategy:'dense',top_k:5,score_threshold:null,candidate:winners[0]?.configuration??null,
    reason:winners.length?'Candidate requires post-merge owner approval; production default unchanged':'No measured comparable candidate passes all gates'};
}
async function runAblations(adapter,mapping) {
  const tenders=loadFixtures(),labels=JSON.parse(fs.readFileSync(path.join(corpus,'labels/queries.json'))),ablations=[];
  for(const configuration of configurations) {
    const matching=await runMatching(adapter,tenders,mapping,configuration),rows=[];
    for(const q of benchmarkQueries(labels,mapping,configuration))rows.push(await adapter.search(q));
    ablations.push({configuration,status:'measured',matching,retrieval:scoreRetrieval(rows,labels.queries.length+labels.no_match.length),raw_retrieval:rows,threshold:thresholdCandidate(rows)});
  }
  return {mode:'disposable',ablations,recommendation:recommend(ablations)};
}
async function main() {
  const argv=process.argv.slice(2),get=k=>{const i=argv.indexOf(k);return i>=0?argv[i+1]:undefined;};
  if(argv.includes('--generate-workflow')) {
    process.stdout.write(JSON.stringify(oneOffWorkflow(get('--matcher-id'),get('--search-id')),null,2)+'\n');return;
  }
  if(!argv.includes('--run')) {
    const ablations=configurations.map(configuration=>({configuration,status:'unverified',reason:'Requires disposable n8n, Gemini embeddings, judge and indexed Qdrant; no live requests performed'}));
    console.log(JSON.stringify({mode:'offline-preflight',labelled_requirements:loadFixtures().reduce((n,t)=>n+t.requirements.length,0),ablations,recommendation:recommend(ablations)},null,2));return;
  }
  if(!argv.includes('--container')||!argv.includes('--n8n-url')||!argv.includes('--document-map'))throw Error('--run requires --container, --n8n-url and --document-map');
  const mapping=JSON.parse(fs.readFileSync(get('--document-map')));
  const result=await runAblations(dockerAdapter(get('--container'),get('--n8n-url')),mapping);
  console.log(JSON.stringify(result,null,2));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={configurations,loadFixtures,runMatching,localUrl,oneOffWorkflow,recommend,runAblations};
