// Development exporter: no imports execute in n8n Code nodes.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.join(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'contracts/rfp-analysis.js'), 'utf8');
const foundation = JSON.parse(fs.readFileSync(path.join(root, 'workflows/16_proposal_foundation.json')));
const nodes = [], connections = {};
function node(name,type,typeVersion,parameters,x,y,extra={}) {
 const id=createHash('sha256').update('rfp:'+name).digest('hex').slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
 nodes.push({id,name,type:'n8n-nodes-base.'+type,typeVersion,parameters,position:[x,y],...extra});
}
function copy(name,x,y) {
 const n=foundation.nodes.find(n=>n.name===name);
 node(name,n.type.split('.').at(-1),n.typeVersion,structuredClone(n.parameters),x,y,n.onError?{onError:n.onError}:{});
}
function link(a,b,index=0) {
 connections[a]??={main:[]};connections[a].main[index]??=[];
 connections[a].main[index].push({node:b,type:'main',index:0});
}
function code(name,jsCode,x,y) {node(name,'code',2,{mode:'runOnceForAllItems',jsCode},x,y);}
function gate(name,expression,x,y) {
 node(name,'if',2.3,{conditions:{options:{caseSensitive:true,typeValidation:'strict'},conditions:[{leftValue:expression,rightValue:true,operator:{type:'boolean',operation:'true'}}],combinator:'and'},options:{}},x,y);
}
function sql(name,query,queryReplacement,x,y) {
 node(name,'postgres',2.7,{operation:'executeQuery',query,options:{queryReplacement}},x,y,{onError:'continueRegularOutput'});
}
node('POST RFP','webhook',2.1,{httpMethod:'POST',path:'olivesoft/v1/proposals/rfp',authentication:'headerAuth',responseMode:'responseNode',options:{binaryData:true,binaryPropertyName:'data'}},0,0,{webhookId:'rfp-ingestion-v1'});
code('Validate upload',service+`
const item=$input.first(),headers=item.json.headers??{};
const authorization=String(headers.authorization??'');
if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))return [{json:{valid:false,http_status:401,body:{code:'UNAUTHORIZED'}}}];
try {
 // Webhook v2 may deliver text/plain as a string body instead of binary; accept both.
 const raw=item.binary?.data?await this.helpers.getBinaryDataBuffer(0,'data'):typeof item.json.body==='string'?Buffer.from(item.json.body,'utf8'):null;
 if(!raw)throw Error('NO_BODY');
 const upload=validateRfpUpload(headers,raw);
 const binary=item.binary?.data?item.binary:{data:await this.helpers.prepareBinaryData(raw,upload.filename,'text/plain')};
 return [{json:{valid:true,authorization,upload},binary}];
} catch(e) {
 const reason=['INVALID_IDENTITY','UNSUPPORTED_FILE','FILE_SIZE','INVALID_TEXT','EMPTY_TEXT','NO_BODY'].includes(e.message)?e.message:'BODY_UNREADABLE';
 const status=reason==='FILE_SIZE'?413:reason==='UNSUPPORTED_FILE'?415:400;
 return [{json:{valid:false,http_status:status,body:{code:'INVALID_UPLOAD',reason}}}];
}`,230,0);
gate('Valid upload?','={{ $json.valid }}',460,0);
copy('Workspace identity',690,-100);
nodes.at(-1).parameters.headerParameters.parameters[0].value="={{ $('Validate upload').first().json.authorization }}";
code('Validate verified identity',`
const response=$json,user=response.body;
if(response.statusCode!==200 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user?.id??'') || user?.is_anonymous!==false) {
 const denied=[401,403].includes(response.statusCode)||(response.statusCode===200&&user?.is_anonymous===true);
 return [{json:{valid:false,http_status:denied?401:503,body:{code:denied?'UNAUTHORIZED':'AUTH_UNAVAILABLE'}}}];
}
return [{json:{valid:true,actor:user.id}}];`,920,-100);
gate('Verified user?','={{ $json.valid }}',1150,-100);
sql('Reserve source','SELECT public.begin_rfp_ingestion($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS response;',
 "={{ [$json.actor, $('Validate upload').first().json.upload.proposalId, $('Validate upload').first().json.upload.key, $('Validate upload').first().json.upload.filename, $('Validate upload').first().json.upload.text] }}",1380,-200);
code('Reservation result',`const r=$json.response;
return [{json:r??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'},proceed:false}}];`,1610,-200);
gate('Source reserved?','={{ $json.proceed === true }}',1840,-200);
code('Analyze source',service+`
try {
 const r=$('Reservation result').first().json;
 const analysis=analyzeRfp($('Validate upload').first().json.upload.text,r.artifact_id,new Date().toISOString());
 if(Buffer.byteLength(JSON.stringify(analysis),'utf8')>1572864)throw Error('ANALYSIS_LIMIT');
 return [{json:{valid:true,analysis},binary:$('Validate upload').first().binary}];
} catch {return [{json:{valid:false,analysis:null}}];}`,2070,-300);
gate('Analyzed?','={{ $json.valid }}',2300,-300);
node('Store private source','httpRequest',4.5,{
 method:'POST',url:"={{ 'https://okhntgauzbumgidpuyvx.supabase.co/storage/v1/object/olivesoft-proposal-private/' + $('Reservation result').first().json.path }}",
 authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendHeaders:true,
 headerParameters:{parameters:[{name:'Content-Type',value:'text/plain'},{name:'x-upsert',value:'true'}]},
 sendBody:true,contentType:'binaryData',inputDataFieldName:'data',
 options:{timeout:30000,redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}},
},2530,-400,{onError:'continueRegularOutput'});
code('Confirm storage',`
const expected='olivesoft-proposal-private/'+$('Reservation result').first().json.path;
const ok=[200,201].includes($json.statusCode)&&$json.body?.Key===expected;
return [{json:{storage_ok:ok,analysis:ok?$('Analyze source').first().json.analysis:null}}];`,2760,-400);
code('Analysis failed',"return [{json:{storage_ok:false,analysis:null}}];",2530,-100);
sql('Finalize ingestion','SELECT public.finish_rfp_ingestion($1::uuid,$2::uuid,$3::jsonb,$4::boolean) AS response;',
 "={{ [$('Reservation result').first().json.artifact_id, $('Reservation result').first().json.lease_token, JSON.stringify($json.analysis), $json.storage_ok] }}",2990,-200);
code('Format result',`
const r=$json.response??$json;
if(![200,201,400,401,404,409,413,415,503].includes(r.http_status)||!r.body)return [{json:{http_status:503,body:{code:'INGESTION_UNAVAILABLE'}}}];
if([200,201].includes(r.http_status))return [{json:{http_status:r.http_status,body:{schema_version:1,job_id:null,lead_id:null,operation:'rfp_analysis',input:{proposalId:$('Validate upload').first().json.upload.proposalId},result:r.body,warnings:r.body.analysis?.warnings??[]}}}];
return [{json:{http_status:r.http_status,body:r.body}}];`,3220,0);
copy('Respond',3450,0);
node('Setup and boundaries','stickyNote',1,{content:'Phase 2 only. Bind POST RFP to api-key Header Auth; Workspace identity is a fixed actor (migration 016); SQL nodes to Postgres account; Store private source to OliveSoft Supabase Storage. Apply 008 + 009 and provision PRIVATE olivesoft-proposal-private bucket (text/plain). TXT endpoint limit: 256 KiB. No model/tools/generation. Disable execution persistence. See docs/proposal-generator/rfp-ingestion.md.',width:800,height:220},900,-600);
link('POST RFP','Validate upload');link('Validate upload','Valid upload?');
link('Valid upload?','Workspace identity');link('Valid upload?','Format result',1);
link('Workspace identity','Validate verified identity');link('Validate verified identity','Verified user?');
link('Verified user?','Reserve source');link('Verified user?','Format result',1);
link('Reserve source','Reservation result');link('Reservation result','Source reserved?');
link('Source reserved?','Analyze source');link('Source reserved?','Format result',1);
link('Analyze source','Analyzed?');link('Analyzed?','Store private source');link('Analyzed?','Analysis failed',1);
link('Store private source','Confirm storage');link('Confirm storage','Finalize ingestion');link('Analysis failed','Finalize ingestion');
link('Finalize ingestion','Format result');link('Format result','Respond');
const workflow={name:'17_rfp_ingestion',nodes,connections,active:false,pinData:{},settings:{executionOrder:'v1',timezone:'UTC',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}};
fs.writeFileSync(path.join(root,'workflows/17_rfp_ingestion.json'),JSON.stringify(workflow,null,2)+'\n');

// Keep cloud canvas metadata reproducible after the Phase 7 import.
require('./group_proposal_workflows').groupFile(require('node:path').join(__dirname,'../workflows/17_rfp_ingestion.json'));
