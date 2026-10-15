// Development-only exporter. Production Code nodes embed the import-free service.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..');
const service=fs.readFileSync(path.join(root,'contracts/company-research.js'),'utf8');
const foundation=JSON.parse(fs.readFileSync(path.join(root,'workflows/16_proposal_foundation.json')));
const nodes=[],connections={};
function node(name,type,typeVersion,parameters,x,y,extra={}) {
 const id=createHash('sha256').update('company:'+name).digest('hex').slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
 nodes.push({id,name,type:'n8n-nodes-base.'+type,typeVersion,parameters,position:[x,y],...extra});
}
function copy(name,x,y) {const n=foundation.nodes.find(n=>n.name===name);node(name,n.type.split('.').at(-1),n.typeVersion,structuredClone(n.parameters),x,y,n.onError?{onError:n.onError}:{});}
function code(name,jsCode,x,y){node(name,'code',2,{mode:'runOnceForAllItems',jsCode},x,y);}
function gate(name,expression,x,y){node(name,'if',2.3,{conditions:{options:{caseSensitive:true,typeValidation:'strict'},conditions:[{leftValue:expression,rightValue:true,operator:{type:'boolean',operation:'true'}}],combinator:'and'},options:{}},x,y);}
function sql(name,query,queryReplacement,x,y){node(name,'postgres',2.7,{operation:'executeQuery',query,options:{queryReplacement}},x,y,{onError:'continueRegularOutput'});}
function link(a,b,index=0){connections[a]??={main:[]};connections[a].main[index]??=[];connections[a].main[index].push({node:b,type:'main',index:0});}
node('POST company research','webhook',2.1,{httpMethod:'POST',path:'olivesoft/v1/proposals/company-research',authentication:'headerAuth',responseMode:'responseNode',options:{}},0,0,{webhookId:'company-research-v1'});
code('Validate request',service+`
const authorization=String($json.headers?.authorization??'');
if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))return [{json:{valid:false,http_status:401,body:{code:'UNAUTHORIZED'}}}];
try {
 const body=$json.body;
 if(JSON.stringify(body).length>210000)throw Error('REQUEST_LIMIT');
 if(body.operation==='get' && Object.keys(body).length===2 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.proposalId??''))return [{json:{valid:true,authorization,request:body}}];
 const request=validateCompanyResearch(body);
 return [{json:{valid:true,authorization,request}}];
} catch {return [{json:{valid:false,http_status:400,body:{code:'INVALID_REQUEST'}}}];}`,230,0);
gate('Valid request?','={{ $json.valid }}',460,0);
copy('Verify Supabase user',690,-100);
code('Validate verified identity',`
const user=$json.body;
if($json.statusCode!==200 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user?.id??'') || user?.is_anonymous!==false){
 const denied=[401,403].includes($json.statusCode)||($json.statusCode===200 && user?.is_anonymous===true);
 return [{json:{valid:false,http_status:denied?401:503,body:{code:denied?'UNAUTHORIZED':'AUTH_UNAVAILABLE'}}}];
}
return [{json:{valid:true,actor:user.id}}];`,920,-100);
gate('Verified user?','={{ $json.valid }}',1150,-100);
sql('Load company context','SELECT public.company_research_context($1::uuid,$2::uuid,$3::text,$4::text) AS response;',
 "={{ [$json.actor,$('Validate request').first().json.request.proposalId,$('Validate request').first().json.request.role ?? null,$('Validate request').first().json.request.expectedName ?? null] }}",1380,-200);
code('Context result',"return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];",1610,-200);
gate('Research authorized?','={{ $json.proceed === true }}',1840,-200);
gate('Sources requested?',"={{ $('Validate request').first().json.request.pages.length > 0 }}",2070,-300);
node('Extract official sources','httpRequest',4.5,{method:'POST',url:'https://api.tavily.com/extract',authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendBody:true,specifyBody:'json',jsonBody:"={{ JSON.stringify({urls:$('Validate request').first().json.request.pages,extract_depth:'basic',include_images:true,format:'text',timeout:10}) }}",options:{timeout:15000,redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}}},2300,-400,{onError:'continueRegularOutput'});
code('Manual neutral fallback',"return [{json:{statusCode:200,body:{results:[],failed_results:[]}}}];",2300,-100);
code('Populate company profile',service+`
try {
 const request=$('Validate request').first().json.request;
 // The context is loaded from the owned proposal before making any provider call.
 const profile=populateCompanyProfile(request,$json,new Date().toISOString());
 return [{json:{valid:true,profile}}];
} catch {return [{json:{valid:false,http_status:503,body:{code:'RESEARCH_UNAVAILABLE'}}}];}`,2530,-300);
gate('Profile populated?','={{ $json.valid }}',2760,-300);
sql('Persist company profile','SELECT public.save_company_profile($1::uuid,$2::uuid,$3::text,$4::text,$5::jsonb) AS response;',
 "={{ [$('Validate verified identity').first().json.actor,$('Context result').first().json.proposalId,$('Context result').first().json.role,$('Context result').first().json.name,JSON.stringify($json.profile)] }}",2990,-400);
code('Format result',`
const r=$json.response??$json;
if(![200,400,401,404,409,503].includes(r.http_status)||!r.body)return [{json:{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];
if(r.http_status!==200)return [{json:{http_status:r.http_status,body:r.body}}];
return [{json:{http_status:200,body:{schema_version:1,job_id:null,lead_id:null,operation:'company_research',input:{proposalId:$('Validate request').first().json.request.proposalId},result:r.body,warnings:r.body.warnings??[]}}}];`,3220,0);
copy('Respond',3450,0);
node('Setup and boundaries','stickyNote',1,{content:'Phase 3 only. Apply 008 + 010. Bind webhook Header Auth (api-key), Supabase Auth (apikey), SQL (Postgres account), Tavily Extract (Authorization Bearer). User-confirmed official domains only; external text never executes. Image links are candidates, manually supplied PNGs remain unverified. No direct asset downloads, no writing/generation, no state transitions. See docs/proposal-generator/company-research.md. Keep execution saving disabled.',height:240,width:800},900,-650);
link('POST company research','Validate request');link('Validate request','Valid request?');link('Valid request?','Verify Supabase user');link('Valid request?','Format result',1);
link('Verify Supabase user','Validate verified identity');link('Validate verified identity','Verified user?');link('Verified user?','Load company context');link('Verified user?','Format result',1);
link('Load company context','Context result');link('Context result','Research authorized?');link('Research authorized?','Sources requested?');link('Research authorized?','Format result',1);
link('Sources requested?','Extract official sources');link('Sources requested?','Manual neutral fallback',1);
link('Extract official sources','Populate company profile');link('Manual neutral fallback','Populate company profile');link('Populate company profile','Profile populated?');
link('Profile populated?','Persist company profile');link('Profile populated?','Format result',1);link('Persist company profile','Format result');link('Format result','Respond');
fs.writeFileSync(path.join(root,'workflows/18_company_research.json'),JSON.stringify({name:'18_company_research',nodes,connections,active:false,pinData:{},settings:{executionOrder:'v1',timezone:'UTC',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}},null,2)+'\n');

// Keep cloud canvas metadata reproducible after the Phase 7 import.
require('./group_proposal_workflows').groupFile(require('node:path').join(__dirname,'../workflows/18_company_research.json'));
