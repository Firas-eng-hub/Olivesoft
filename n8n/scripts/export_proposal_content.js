// Development-only exporter. Production Code nodes embed the import-free service.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..');
const service=fs.readFileSync(path.join(root,'contracts/proposal-agents.js'),'utf8');
const prompts=new Function(service+'\nreturn AGENT_PROMPTS;')();
const foundation=JSON.parse(fs.readFileSync(path.join(root,'workflows/16_proposal_foundation.json')));
const nodes=[],connections={};
function node(name,type,typeVersion,parameters,x,y,extra={}) {
 const id=createHash('sha256').update('content:'+name).digest('hex').slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
 nodes.push({id,name,type:'n8n-nodes-base.'+type,typeVersion,parameters,position:[x,y],...extra});
}
function copy(name,x,y) {const n=foundation.nodes.find(n=>n.name===name);node(name,n.type.split('.').at(-1),n.typeVersion,structuredClone(n.parameters),x,y,n.onError?{onError:n.onError}:{});}
function code(name,jsCode,x,y){node(name,'code',2,{mode:'runOnceForAllItems',jsCode},x,y);}
function gate(name,expression,x,y){node(name,'if',2.3,{conditions:{options:{caseSensitive:true,typeValidation:'strict'},conditions:[{leftValue:expression,rightValue:true,operator:{type:'boolean',operation:'true'}}],combinator:'and'},options:{}},x,y);}
function sql(name,query,queryReplacement,x,y){node(name,'postgres',2.7,{operation:'executeQuery',query,options:{queryReplacement}},x,y,{onError:'continueRegularOutput'});}
function link(a,b,index=0){connections[a]??={main:[]};connections[a].main[index]??=[];connections[a].main[index].push({node:b,type:'main',index:0});}
node('POST proposal content','webhook',2.1,{httpMethod:'POST',path:'olivesoft/v1/proposals/content',authentication:'headerAuth',responseMode:'responseNode',options:{}},0,0,{webhookId:'proposal-content-v1'});
code('Validate request',`
const authorization=String($json.headers?.authorization??'');
const b=$json.body;
const valid=b && ['run','retry','get'].includes(b.operation) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.proposalId??'') &&
 Object.keys(b).sort().join()===(b.operation==='get'?['operation','proposalId']:['idempotencyKey','operation','proposalId']).sort().join() &&
 (b.operation==='get'||/^[A-Za-z0-9_-]{8,120}$/.test(b.idempotencyKey??''));
if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))return [{json:{valid:false,http_status:401,body:{code:'UNAUTHORIZED'}}}];
return [{json:valid?{valid:true,authorization,request:b}:{valid:false,http_status:400,body:{code:'INVALID_REQUEST'}}}];`,230,0);
gate('Valid request?','={{ $json.valid }}',460,0);
copy('Workspace identity',690,0);
code('Validate verified identity',`
const u=$json.body;
if($json.statusCode!==200||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u?.id??'')||u?.is_anonymous!==false){
 const denied=[401,403].includes($json.statusCode)||($json.statusCode===200&&u?.is_anonymous===true);
 return [{json:{valid:false,http_status:denied?401:503,body:{code:denied?'UNAUTHORIZED':'AUTH_UNAVAILABLE'}}}];
}return [{json:{valid:true,actor:u.id}}];`,920,0);
gate('Verified user?','={{ $json.valid }}',1150,0);
sql('Claim content run','SELECT public.proposal_content_begin($1::uuid,$2::uuid,$3::text,$4::text) AS response;',
 "={{ [$json.actor,$('Validate request').first().json.request.proposalId,$('Validate request').first().json.request.idempotencyKey??null,$('Validate request').first().json.request.operation] }}",1380,0);
code('Claim result',"return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];",1610,0);
gate('Run claimed?','={{ $json.proceed === true }}',1840,0);
code('Prepare handoff',service+`
try {
 const c=$json.context,catalog=agentCatalog(c);
 return [{json:{valid:true,catalog,context:c,strategyInput:JSON.stringify(agentStrategyInput(catalog)),strategy:$json.checkpoint.strategy??null}}];
}catch{return [{json:{valid:false}}];}`,2070,0);
gate('Dependencies valid?','={{ $json.valid }}',2300,0);
gate('Strategy checkpoint?','={{ $json.strategy !== null }}',2530,0);
// Agent D (strategy) reasons with deepseek-v4-pro; agent E (writing) and its one revision use deepseek-flash.
function agent(name,prompt,system,model,x,y,{maxTokens,timeout,retry}){
 const modelName=name+' model';
 node(name,'agent',3.1,{promptType:'define',text:prompt,hasOutputParser:false,options:{systemMessage:system,maxIterations:1,returnIntermediateSteps:false,passthroughBinaryImages:false,enableStreaming:false,autoSaveHighlightedData:false}},x,y,{onError:'continueRegularOutput',...(retry?{retryOnFail:true,maxTries:2,waitBetweenTries:1000}:{})});
 nodes.at(-1).type='@n8n/n8n-nodes-langchain.agent';
 node(modelName,'lmChatOpenAi',1.3,{model:{__rl:true,value:model,mode:'id'},responsesApiEnabled:false,options:{temperature:0.2,maxTokens,timeout,maxRetries:0,responseFormat:'json_object'}},x,y+240);
 nodes.at(-1).type='@n8n/n8n-nodes-langchain.lmChatOpenAi';
 connections[modelName]={ai_languageModel:[[{node:name,type:'ai_languageModel',index:0}]]};
}
agent('Proposal strategist',"={{ $('Prepare handoff').first().json.strategyInput }}",prompts.strategy,'deepseek-v4-pro',2760,-120,{maxTokens:16000,timeout:150000,retry:false});
code('Validate strategy',service+`
try {const p=$('Prepare handoff').first().json;return [{json:{valid:true,strategy:agentStrategy(p.catalog,$json.output)}}];}
catch(e){return [{json:{valid:false,error:String(e?.message??e).slice(0,120)}}];}`,2990,-120);
gate('Strategy valid?','={{ $json.valid }}',3220,-120);
const params=(step,value)=>`={{ [$('Claim result').first().json.job_id,$('Claim result').first().json.lease_token,'${step}',JSON.stringify(${value})] }}`;
sql('Save strategy','SELECT public.proposal_content_advance($1::uuid,$2::uuid,$3::text,$4::jsonb) AS response;',params('strategy','$json.strategy'),3450,-120);
code('Strategy saved',"return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];",3680,-120);
gate('Strategy persisted?','={{ $json.proceed === true }}',3910,-120);
code('Writer handoff',service+`
const p=$('Prepare handoff').first().json;
const strategy=p.strategy??$json.checkpoint.strategy;
if(strategy?.method!=='cited-agent-strategy-v2')return [{json:{valid:false}}];
return [{json:{valid:true,catalog:p.catalog,context:p.context,strategy,writingInput:JSON.stringify(agentWritingInput(p.catalog,strategy)),writingSystem:AGENT_PROMPTS.writing}}];`,4140,0);
gate('Writer ready?','={{ $json.valid }}',4370,0);
// Agent E calls DeepSeek directly: the chat-model node cannot disable thinking, and deepseek-flash
// otherwise spends its whole token budget reasoning and returns no text.
function writerCall(name,input,x,y){
 node(name,'httpRequest',4.2,{method:'POST',url:'https://api.deepseek.com/chat/completions',authentication:'predefinedCredentialType',nodeCredentialType:'openAiApi',
  sendBody:true,specifyBody:'json',jsonBody:"={{ JSON.stringify({model:'deepseek-flash',temperature:0.2,max_tokens:8000,response_format:{type:'json_object'},thinking:{type:'disabled'},messages:[{role:'system',content:$('Writer handoff').first().json.writingSystem},{role:'user',content:"+input+"}]}) }}",
  options:{timeout:90000,response:{response:{neverError:true,responseFormat:'json'}}}},x,y,{onError:'continueRegularOutput',retryOnFail:true,maxTries:2,waitBetweenTries:2000});
}
writerCall('Proposal writer','$json.writingInput',4600,0);
code('Validate writing',service+`
const p=$('Writer handoff').first().json;
try {return [{json:agentWrite(p.catalog,p.strategy,String($json.choices?.[0]?.message?.content??$json.output??''),p.context,false)}];}
catch(e){return [{json:{valid:false,error:String(e?.message??e).slice(0,120),feedback:['Return one valid JSON object that follows the schema.']}}];}`,4830,0);
gate('Writing valid?','={{ $json.valid }}',5060,0);
code('Revision handoff',`
const p=$('Writer handoff').first().json;
return [{json:{revisionInput:JSON.stringify({task:'Fix every problem listed in feedback and return the complete JSON object again.',feedback:$json.feedback,previous:String($('Proposal writer').first().json.choices?.[0]?.message?.content??'').slice(0,60000),plan:JSON.parse(p.writingInput)})}}];`,5290,240);
writerCall('Proposal writer revision','$json.revisionInput',5520,240);
code('Validate revision',service+`
const p=$('Writer handoff').first().json;
try {return [{json:agentWrite(p.catalog,p.strategy,String($json.choices?.[0]?.message?.content??$json.output??''),p.context,true)}];}
catch(e){return [{json:{valid:false,error:String(e?.message??e).slice(0,120)}}];}`,5750,240);
gate('Revision valid?','={{ $json.valid }}',5980,240);
sql('Save writing','SELECT public.proposal_content_advance($1::uuid,$2::uuid,$3::text,$4::jsonb) AS response;',params('writing','$json.result'),6210,0);
code('Writing saved',"return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];",6440,0);
gate('Writing persisted?','={{ $json.proceed === true }}',6670,0);
sql('Publish checked content','SELECT public.proposal_content_advance($1::uuid,$2::uuid,$3::text,$4::jsonb) AS response;',params('checking','$json.checkpoint.writing'),6900,0);
code('Collect diagnostic',`
// Bounded failure diagnostic (migration 020): validator feedback and model output sizes only.
const safe=n=>{try{return $(n).first().json;}catch{return null;}};
const model=n=>{const j=safe(n);if(!j)return null;const o=j.output??j.choices?.[0]?.message?.content;const finish=j.choices?.[0]?.finish_reason??null;return {type:typeof o,length:typeof o==='string'?o.length:0,head:typeof o==='string'?o.slice(0,300):null,nodeError:!!j.error,finish,tokens:j.usage?.completion_tokens??null};};
const check=n=>{const j=safe(n);return j?{valid:j.valid??null,error:j.error??null,feedback:(j.feedback??[]).slice(0,15)}:null;};
const detail={dependencies:safe('Prepare handoff')?.valid??null,strategy:model('Proposal strategist'),strategyCheck:check('Validate strategy'),
 writerReady:safe('Writer handoff')?.valid??null,writer:model('Proposal writer'),writing:check('Validate writing'),
 revision:model('Proposal writer revision'),revisionCheck:check('Validate revision')};
let text=JSON.stringify(detail);if(text.length>7000)text=JSON.stringify({...detail,writing:{...detail.writing,feedback:[]},revisionCheck:{...detail.revisionCheck,feedback:[]},truncated:true});
return [{json:{detail:text}}];`,5980,600);
sql('Save diagnostic','SELECT public.proposal_content_diagnose($1::uuid,$2::uuid,$3::jsonb) AS response;',"={{ [$('Claim result').first().json.job_id,$('Claim result').first().json.lease_token,$json.detail] }}",6100,600);
sql('Record content failure','SELECT public.proposal_content_advance($1::uuid,$2::uuid,$3::text,$4::jsonb) AS response;',params('failed',"{}"),6330,600);
code('Format result',`
const r=$json.response??$json;
if(![200,202,400,401,404,409,503].includes(r.http_status)||!r.body)return [{json:{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];
return [{json:{http_status:r.http_status,body:{schema_version:1,job_id:r.body.jobId??null,lead_id:null,operation:'proposal_content',input:{proposalId:$('Validate request').first().json.request?.proposalId??null},result:r.body,warnings:r.body.result?.warnings??[]}}}];`,7130,0);
copy('Respond',7360,0);
node('Setup and boundaries','stickyNote',1,{content:'Agents D and E (Step 7). D: deepseek-v4-pro writes a cited strategy from the offer, acceptance notes and OliveSoft knowledge matches (context.knowledge, migration 019). E: deepseek-flash words it into the fixed template 2.0.0 outline; validator feedback gets one revision, then drafts are used as fallback. Validators drop uncited claims, numbers or prices absent from cited sources, contact details and URLs. Bind models to the deepseek credential. Fenced 7-minute lease, explicit retries <=3. See n8n/contracts/proposal-agents.js.',height:300,width:520},2070,-480);
link('POST proposal content','Validate request');link('Validate request','Valid request?');link('Valid request?','Workspace identity');link('Valid request?','Format result',1);
link('Workspace identity','Validate verified identity');link('Validate verified identity','Verified user?');link('Verified user?','Claim content run');link('Verified user?','Format result',1);
link('Claim content run','Claim result');link('Claim result','Run claimed?');link('Run claimed?','Prepare handoff');link('Run claimed?','Format result',1);
link('Prepare handoff','Dependencies valid?');link('Dependencies valid?','Strategy checkpoint?');link('Dependencies valid?','Collect diagnostic',1);
link('Strategy checkpoint?','Writer handoff');link('Strategy checkpoint?','Proposal strategist',1);
link('Proposal strategist','Validate strategy');link('Validate strategy','Strategy valid?');link('Strategy valid?','Save strategy');link('Strategy valid?','Collect diagnostic',1);
link('Save strategy','Strategy saved');link('Strategy saved','Strategy persisted?');link('Strategy persisted?','Writer handoff');link('Strategy persisted?','Format result',1);
link('Writer handoff','Writer ready?');link('Writer ready?','Proposal writer');link('Writer ready?','Collect diagnostic',1);
link('Proposal writer','Validate writing');link('Validate writing','Writing valid?');link('Writing valid?','Save writing');link('Writing valid?','Revision handoff',1);
link('Revision handoff','Proposal writer revision');link('Proposal writer revision','Validate revision');link('Validate revision','Revision valid?');link('Revision valid?','Save writing');link('Revision valid?','Collect diagnostic',1);
link('Save writing','Writing saved');link('Writing saved','Writing persisted?');link('Writing persisted?','Publish checked content');link('Writing persisted?','Format result',1);
link('Collect diagnostic','Save diagnostic');link('Save diagnostic','Record content failure');
link('Publish checked content','Format result');link('Record content failure','Format result');link('Format result','Respond');
fs.writeFileSync(path.join(root,'workflows/19_proposal_content.json'),JSON.stringify({name:'19_proposal_content',nodes,connections,active:false,pinData:{},settings:{executionOrder:'v1',timezone:'UTC',executionTimeout:360,saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}},null,2)+'\n');

// Keep cloud canvas metadata reproducible after the Phase 7 import.
require('./group_proposal_workflows').groupFile(require('node:path').join(__dirname,'../workflows/19_proposal_content.json'));
