// Development exporter only. No imports execute inside n8n Code nodes.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.join(__dirname, '..');
const validation = fs.readFileSync(path.join(root,'contracts/proposal-validation.js'),'utf8');
const nodes = [];
const connections = {};
function node(name,type,version,parameters,x,y,extra={}) {
  const id = createHash('sha256').update(name).digest('hex').slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
  nodes.push({id,name,type:'n8n-nodes-base.'+type,typeVersion:version,position:[x,y],parameters,...extra});
}
function link(from,to,index=0) {
  connections[from] ??= {main:[]}; connections[from].main[index] ??= [];
  connections[from].main[index].push({node:to,type:'main',index:0});
}
function gate(name,x,y) {
  node(name,'if',2.3,{conditions:{options:{caseSensitive:true,typeValidation:'strict'},conditions:[{leftValue:'={{ $json.valid }}',rightValue:true,operator:{type:'boolean',operation:'true'}}],combinator:'and'},options:{}},x,y);
}
node('POST proposals','webhook',2.1,{httpMethod:'POST',path:'olivesoft/v1/proposals',authentication:'headerAuth',responseMode:'responseNode',options:{}},0,0,{webhookId:'proposal-foundation-v1'});
node('Validate request','code',2,{mode:'runOnceForAllItems',jsCode:validation+`
const fail=(status,code)=>[{json:{valid:false,http_status:status,body:{code}}}];
const authorization=String($json.headers?.authorization??'');
if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))return fail(401,'UNAUTHORIZED');
try {
 if(JSON.stringify($json.body).length>16384)return fail(413,'REQUEST_TOO_LARGE');
 const command=validateProposalCommand($json.body);
 return [{json:{valid:true,authorization,command}}];
} catch { return fail(400,'INVALID_REQUEST'); }
`},230,0);
gate('Valid request?',460,0);
node('Verify Supabase user','httpRequest',4.5,{url:'https://okhntgauzbumgidpuyvx.supabase.co/auth/v1/user',authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendHeaders:true,headerParameters:{parameters:[{name:'Authorization',value:"={{ $('Validate request').first().json.authorization }}"}]},options:{timeout:10000,redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}}},690,-100,{onError:'continueRegularOutput'});
node('Validate verified identity','code',2,{mode:'runOnceForAllItems',jsCode:`
const response=$json;
const user=response.body;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const command=$('Validate request').first().json.command;
if(response.statusCode!==200 || !uuid.test(user?.id??'') || user?.is_anonymous!==false) {
 const denied=[401,403].includes(response.statusCode) || (response.statusCode===200 && user?.is_anonymous===true);
 return [{json:{valid:false,http_status:denied?401:503,body:{code:denied?'UNAUTHORIZED':'AUTH_UNAVAILABLE'}}}];
}
return [{json:{valid:true,actor:user.id,operation:command.operation,input_json:JSON.stringify(command.input)}}];
`},920,-100);
gate('Verified user?',1150,-100);
node('Proposal repository transaction','postgres',2.7,{operation:'executeQuery',query:'SELECT public.proposal_foundation_api($1::uuid,$2::text,$3::jsonb) AS response;',options:{queryReplacement:'={{ [$json.actor, $json.operation, $json.input_json] }}'}},1380,-200,{onError:'continueRegularOutput'});
node('Format service response','code',2,{mode:'runOnceForAllItems',jsCode:`
const r=$json.response;
if(!r || ![200,201,202,400,401,404,409].includes(r.http_status))return [{json:{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];
return [{json:r}];
`},1610,-200);
node('Respond','respondToWebhook',1.5,{respondWith:'json',responseBody:'={{ JSON.stringify($json.body) }}',options:{responseCode:'={{ $json.http_status }}',responseHeaders:{entries:[{name:'Cache-Control',value:'private, no-store'},{name:'X-Content-Type-Options',value:'nosniff'}]}}},1840,0);
node('Setup and boundaries','stickyNote',1,{content:'Phase 1 foundation only. Bind POST proposals to OLIVESOFT_N8N_UPLOAD_API_KEY; Verify Supabase user to OliveSoft Supabase Auth (Header Auth: apikey with publishable/anon key); repository to Postgres account. Migration 008 required. No scheduler/agents/rendering. User ID only from verified Auth response. Keep successful/failed execution data storage disabled: request includes bearer token. See docs/proposal-generator/foundation.md.',height:220,width:600},700,-500);
link('POST proposals','Validate request');link('Validate request','Valid request?');
link('Valid request?','Verify Supabase user',0);link('Valid request?','Respond',1);
link('Verify Supabase user','Validate verified identity');link('Validate verified identity','Verified user?');
link('Verified user?','Proposal repository transaction',0);link('Verified user?','Respond',1);
link('Proposal repository transaction','Format service response');link('Format service response','Respond');
const workflow={name:'16_proposal_foundation',nodes,connections,settings:{executionOrder:'v1',timezone:'UTC',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false},active:false,pinData:{}};
fs.writeFileSync(path.join(root,'workflows/16_proposal_foundation.json'),JSON.stringify(workflow,null,2)+'\n');

// Keep cloud canvas metadata reproducible after the Phase 7 import.
require('./group_proposal_workflows').groupFile(require('node:path').join(__dirname,'../workflows/16_proposal_foundation.json'));
