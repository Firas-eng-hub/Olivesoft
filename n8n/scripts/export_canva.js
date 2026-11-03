// Development exporter for 28_canva; production n8n nodes have no npm imports.
// Run `node n8n/scripts/export_canva.js` and commit the regenerated, credential-free export.
// Live bindings by node type: Canva HTTP nodes -> OAuth2 credential `canva`; Storage -> OliveSoft Supabase Storage; Postgres -> Postgres account.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),foundation=JSON.parse(fs.readFileSync(path.join(root,'workflows/16_proposal_foundation.json')));
// LF on every OS, so the export is identical from a CRLF Windows checkout.
const canva=fs.readFileSync(path.join(root,'contracts/canva.js'),'utf8').replace(/\r\n/g,'\n').replace(/\nif \(typeof module[^\n]*\n?$/,'\n');
const nodes=[],connections={};
function node(name,type,parameters,extra={}){const versions={code:2,if:2.3,postgres:2.7,httpRequest:4.5,webhook:2.1,wait:1.1};nodes.push({id:createHash('sha256').update('canva:'+name).digest('hex').slice(0,32),name,type:'n8n-nodes-base.'+type,typeVersion:versions[type],position:[nodes.length*220,0],parameters,...extra});}
function code(name,jsCode){node(name,'code',{mode:'runOnceForAllItems',jsCode});}
function sql(name,query,queryReplacement){node(name,'postgres',{operation:'executeQuery',query,options:{queryReplacement}},{onError:'continueRegularOutput'});}
function gate(name,expr){node(name,'if',{conditions:{options:{caseSensitive:true,typeValidation:'strict'},conditions:[{leftValue:expr,rightValue:true,operator:{type:'boolean',operation:'true'}}],combinator:'and'},options:{}});}
function link(a,b,index=0){connections[a]??={main:[]};connections[a].main[index]??=[];connections[a].main[index].push({node:b,type:'main',index:0});}
function chain(...names){for(let i=0;i<names.length-1;i++)link(names[i],names[i+1]);}
const response=(format='json')=>({response:{response:{fullResponse:true,neverError:true,responseFormat:format,...(format==='file'?{outputPropertyName:'data'}:{})}}});
const opts=(format,timeout=30000)=>({timeout,redirect:{redirect:{followRedirects:false}},...response(format)});
// Canva REST: the bound OAuth2 credential adds the bearer token and refreshes it.
function canvaHttp(name,method,url,extra={},format='json'){node(name,'httpRequest',{method,url,authentication:'genericCredentialType',genericAuthType:'oAuth2Api',...extra,options:opts(format)},{onError:'continueRegularOutput'});}
function storage(name,url,extra,format){node(name,'httpRequest',{method:'POST',url,authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',...extra,options:opts(format)},{onError:'continueRegularOutput'});}
const STORAGE='https://okhntgauzbumgidpuyvx.supabase.co/storage/v1';
const claim=field=>`$('Claim result').first().json.${field}`;
const lease=`leaseToken:${claim('lease_token')}`;
const api=(name,op,input)=>sql(name,`SELECT public.canva_api($1::uuid,$2::uuid,'${op}',$3::jsonb) AS response;`,`={{ [${claim('owner_id')},${claim('proposal_id')},JSON.stringify({${lease},${input}})] }}`);
const CONFIG="const config={enabled:true,authorized:true,scopes:['design:content:write','design:content:read','design:meta:read']};";
// Maps an HTTP outcome to a stable failure code. Provider text and tokens are never persisted.
const FAILURE=`
const failure=(operation,status,attempt=1)=>{const d=canvaRetryDecision({operation,status:Number.isInteger(status)?status:0,attempt});
 return d.state==='authorization_required'?'CANVA_AUTHORIZATION_REQUIRED':d.state==='outcome_unknown'?'CANVA_OUTCOME_UNKNOWN':d.state==='paused'?'CANVA_TIMEOUT':status===429?'CANVA_RATE_LIMITED':'CANVA_REQUEST_FAILED';};`;

node('POST proposal canva','webhook',{httpMethod:'POST',path:'olivesoft/v1/proposals/canva',authentication:'headerAuth',responseMode:'responseNode',options:{}},{webhookId:'proposal-canva-v1'});
code('Validate request',`
const authorization=String($json.headers?.authorization??''),b=$json.body,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(http_status,code)=>[{json:{valid:false,http_status,body:{code}}}];
if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))return fail(401,'UNAUTHORIZED');
if(!b||!['get','check','open','sync'].includes(b.operation)||!uuid.test(b.proposalId??''))return fail(400,'INVALID_REQUEST');
const read=['get','check'].includes(b?.operation),keys=read?['operation','proposalId']:['idempotencyKey','operation','proposalId'];
if(Object.keys(b).sort().join()!==keys.join()||(!read&&!/^[A-Za-z0-9_-]{8,120}$/.test(b.idempotencyKey??'')))return fail(400,'INVALID_REQUEST');
return [{json:{valid:true,authorization,request:b}}];`);
gate('Request valid?','={{ $json.valid }}');
for(const name of ['Workspace identity','Validate verified identity']){const n=structuredClone(foundation.nodes.find(n=>n.name===name));if(name==='Validate verified identity')n.parameters.jsCode=n.parameters.jsCode.replace("const command=$('Validate request').first().json.command;","const command={operation:'canva',input:{}};");n.id=createHash('sha256').update('canva:'+name).digest('hex').slice(0,32);nodes.push(n);}
gate('Identity verified?','={{ $json.valid }}');
sql('Claim canva','SELECT public.canva_api($1::uuid,$2::uuid,$3::text,$4::jsonb) AS response;',"={{ [$json.actor,$('Validate request').first().json.request.proposalId,$('Validate request').first().json.request.operation,JSON.stringify({idempotencyKey:$('Validate request').first().json.request.idempotencyKey??null})] }}");
code('Claim result',"return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];");
gate('Check requested?','={{ $json.check === true }}');
gate('Run claimed?','={{ $json.proceed === true }}');
code('Format result',`
const r=$json.response??$json;
if(![200,202,400,401,404,409,503].includes(r.http_status)||!r.body)return [{json:{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];
return [{json:{http_status:r.http_status,body:r.body}}];`);
const respond=structuredClone(foundation.nodes.find(n=>n.name==='Respond'));respond.id=createHash('sha256').update('canva:Respond').digest('hex').slice(0,32);nodes.push(respond);
const accepted=structuredClone(respond);accepted.name='Respond accepted';accepted.id=createHash('sha256').update('canva:Respond accepted').digest('hex').slice(0,32);nodes.push(accepted);
// The caller gets 202 at once; the rest of the run continues after the response and the dashboard polls get.
gate('Export mode?',"={{ $('Claim result').first().json.mode === 'export' }}");
gate('Refresh mode?',"={{ $('Claim result').first().json.mode === 'refresh' }}");
gate('Poll mode?',"={{ $('Claim result').first().json.mode === 'poll' }}");

// Check: read-only. Compare Canva's updated_at for the current design with the baseline recorded at the last import or sync.
canvaHttp('Read design for check','GET',"={{ 'https://api.canva.com/rest/v1/designs/' + $('Claim result').first().json.design_id }}");
code('Compare design',canva+`
const c=$('Claim result').first().json,body={...c.body};
try{if($json.statusCode===200){const r=canvaRemoteChange($json.body,c.design_id,Number.isSafeInteger(c.remote_updated_at)?c.remote_updated_at:null);return [{json:{http_status:200,body:{...body,remoteChanged:r.changed,remoteKnown:r.known}}}];}}catch{}
return [{json:{http_status:200,body:{...body,remoteChanged:false,remoteKnown:false,remoteCheck:'unavailable'}}}];`);

// Import: the current private PPTX, digest-checked, as raw bytes. Never a public or signed URL handed to Canva.
storage('Sign private PPTX',`={{ '${STORAGE}/object/sign/olivesoft-proposal-private/' + ${claim('artifact.path')} }}`,{sendBody:true,specifyBody:'json',jsonBody:'={{ JSON.stringify({expiresIn:60}) }}'},'json');
node('Download private PPTX','httpRequest',{method:'GET',url:`={{ typeof $json.body?.signedURL === 'string' && $json.body.signedURL.startsWith('/object/sign/') ? '${STORAGE}' + $json.body.signedURL : '${STORAGE}/object/sign/invalid' }}`,options:opts('file',60000)},{onError:'continueRegularOutput'});
code('Prepare import',canva+CONFIG+`
const a=${claim('artifact')};
try{
 if($json.statusCode!==200||!$input.first().binary?.data)throw Error('CANVA_SOURCE_UNAVAILABLE');
 const bytes=await this.helpers.getBinaryDataBuffer(0,'data'),file=canvaCheckedFile(bytes,'pptx');
 if(file.sha256!==a.sha256||file.sizeBytes!==Number(a.size_bytes))throw Error('CANVA_SOURCE_MISMATCH');
 const r=canvaRequest('import',{title:${claim('title')},trustedArtifact:{kind:'pptx',verified:true,mimeType:file.mimeType,sizeBytes:file.sizeBytes}},config);
 return [{json:{valid:true,importMetadata:r.headers['Import-Metadata']},binary:{data:await this.helpers.prepareBinaryData(bytes,'proposal.pptx',file.mimeType)}}];
}catch(e){return [{json:{valid:false,code:/^CANVA_[A-Z_]+$/.test(e.message)?e.message:'CANVA_SOURCE_UNAVAILABLE'}}];}`);
gate('Import prepared?','={{ $json.valid }}');
canvaHttp('Canva import','POST','https://api.canva.com/rest/v1/imports',{sendHeaders:true,headerParameters:{parameters:[{name:'Content-Type',value:'application/octet-stream'},{name:'Import-Metadata',value:'={{ $json.importMetadata }}'}]},sendBody:true,contentType:'binaryData',inputDataFieldName:'data'});
code('Import started',canva+FAILURE+`
try{if($json.statusCode===200){const r=canvaImportResult($json.body);return [{json:{ok:true,jobId:r.jobId}}];}}catch{}
return [{json:{ok:false,code:failure('import',$json.statusCode)}}];`);
gate('Import accepted?','={{ $json.ok }}');
sql('Record job',`SELECT public.canva_api($1::uuid,$2::uuid,'job',$3::jsonb) || jsonb_build_object('jobId',$4::text) AS response;`,`={{ [${claim('owner_id')},${claim('proposal_id')},JSON.stringify({${lease},jobId:$json.jobId}),$json.jobId] }}`);
code('Polling job',`
const id=$json.response?$json.response.jobId:$('Claim result').first().json.provider_job_id;
if(($json.response&&$json.response.proceed!==true)||!/^[A-Za-z0-9_-]{1,128}$/.test(id??''))return [{json:{ok:false,code:'CANVA_PERSISTENCE_FAILED'}}];
return [{json:{ok:true,jobId:id}}];`);
gate('Job recorded?','={{ $json.ok }}');
node('Import wait','wait',{resume:'timeInterval',amount:3,unit:'seconds'});
canvaHttp('Import status','GET',"={{ 'https://api.canva.com/rest/v1/imports/' + $('Polling job').first().json.jobId }}");
code('Import progress',canva+FAILURE+`
const attempt=$runIndex+1,jobId=$('Polling job').first().json.jobId;
if($json.statusCode===200){
 try{const r=canvaImportResult($json.body,jobId);
  if(r.state==='failed')return [{json:{next:'fail',code:'CANVA_IMPORT_FAILED'}}];
  // One design per proposal: a split import cannot be synced back as one PPTX.
  if(r.state==='verifying')return [{json:r.designIds.length===1?{next:'design',designId:r.designIds[0]}:{next:'fail',code:'CANVA_IMPORT_SPLIT'}}];
 }catch{return [{json:{next:'fail',code:'CANVA_REQUEST_FAILED'}}];}
}
// A job Canva no longer knows cannot be resumed: report an unconfirmed outcome so the next try imports again.
if($json.statusCode===404)return [{json:{next:'fail',code:'CANVA_OUTCOME_UNKNOWN'}}];
const d=canvaRetryDecision({operation:'status',status:Number.isInteger($json.statusCode)?$json.statusCode:0,attempt:Math.min(attempt,6)});
return [{json:d.retry&&attempt<20?{next:'poll'}:{next:'fail',code:failure('status',$json.statusCode,attempt>=6?6:attempt)}}];`);
gate('Import pending?',"={{ $json.next === 'poll' }}");
gate('Import done?',"={{ $json.next === 'design' }}");
code('Design target',`
const id=$json.designId??$('Claim result').first().json.design_id;
return [{json:/^[A-Za-z0-9_-]{1,128}$/.test(id??'')?{ok:true,designId:id}:{ok:false,code:'CANVA_DESIGN_MISSING'}}];`);
gate('Design known?','={{ $json.ok }}');
canvaHttp('Get design','GET',"={{ 'https://api.canva.com/rest/v1/designs/' + $('Design target').first().json.designId }}");
code('Verify design',canva+FAILURE+`
try{if($json.statusCode===200){const d=canvaVerifiedDesign($json.body,$('Design target').first().json.designId);return [{json:{ok:true,designId:d.designId,editUrl:d.editUrl,remoteUpdatedAt:$('Claim result').first().json.mode==='refresh'?undefined:(d.remoteUpdatedAt??undefined)}}];}}catch{}
return [{json:{ok:false,code:failure('design',$json.statusCode)}}];`);
gate('Design verified?','={{ $json.ok }}');
api('Record open','opened','designId:$json.designId,editUrl:$json.editUrl,remoteUpdatedAt:$json.remoteUpdatedAt');

// Sync: read the design's updated_at first (the new baseline), then export the whole design as PPTX then PDF,
// check each file, store it privately, then repoint.
canvaHttp('Read design before export','GET',"={{ 'https://api.canva.com/rest/v1/designs/' + $('Claim result').first().json.design_id }}");
code('Export baseline',canva+FAILURE+`
try{if($json.statusCode===200){const r=canvaRemoteChange($json.body,$('Claim result').first().json.design_id,null);return [{json:{ok:true,remoteUpdatedAt:r.remoteUpdatedAt}}];}}catch{}
return [{json:{ok:false,code:failure('design',$json.statusCode)}}];`);
gate('Baseline known?','={{ $json.ok }}');
for(const kind of ['pptx','pdf']){
 const K=kind.toUpperCase();
 canvaHttp(`Export ${K}`,'POST','https://api.canva.com/rest/v1/exports',{sendBody:true,specifyBody:'json',jsonBody:`={{ JSON.stringify({design_id:${claim('design_id')},format:{type:'${kind}'} }) }}`});
 code(`${K} export started`,canva+FAILURE+`
try{if($json.statusCode===200){const r=canvaExportResult($json.body);if(r.state!=='failed')return [{json:{ok:true,jobId:r.jobId}}];}}catch{}
return [{json:{ok:false,code:failure('export',$json.statusCode)}}];`);
 gate(`${K} export accepted?`,'={{ $json.ok }}');
 node(`${K} export wait`,'wait',{resume:'timeInterval',amount:3,unit:'seconds'});
 canvaHttp(`${K} export status`,'GET',`={{ 'https://api.canva.com/rest/v1/exports/' + $('${K} export started').first().json.jobId }}`);
 code(`${K} export progress`,canva+FAILURE+`
const attempt=$runIndex+1;
if($json.statusCode===200){
 try{const r=canvaExportResult($json.body,$('${K} export started').first().json.jobId);
  if(r.state==='downloadable')return [{json:{next:'download',downloadUrl:r.downloadUrl}}];
  if(r.state==='failed')return [{json:{next:'fail',code:r.code}}];
 }catch{return [{json:{next:'fail',code:'CANVA_REQUEST_FAILED'}}];}
}
const d=canvaRetryDecision({operation:'export_status',status:Number.isInteger($json.statusCode)?$json.statusCode:0,attempt:Math.min(attempt,6)});
return [{json:d.retry&&attempt<40?{next:'poll'}:{next:'fail',code:failure('export_status',$json.statusCode,attempt>=6?6:attempt)}}];`);
 gate(`${K} export pending?`,"={{ $json.next === 'poll' }}");
 gate(`${K} export ready?`,"={{ $json.next === 'download' }}");
 // Short-lived signed download URL from Canva's export host; fetched now, never stored.
 node(`Download Canva ${K}`,'httpRequest',{method:'GET',url:'={{ $json.downloadUrl }}',options:opts('file',120000)},{onError:'continueRegularOutput'});
 code(`Check Canva ${K}`,canva+`
try{
 if($json.statusCode!==200||!$input.first().binary?.data)throw Error('CANVA_DOWNLOAD_FAILED');
 const bytes=await this.helpers.getBinaryDataBuffer(0,'data'),file=canvaCheckedFile(bytes,'${kind}');
 return [{json:{ok:true,file},binary:{data:await this.helpers.prepareBinaryData(bytes,'proposal.${kind}',file.mimeType)}}];
}catch(e){return [{json:{ok:false,code:/^CANVA_[A-Z_]+$/.test(e.message)?e.message:'CANVA_DOWNLOAD_FAILED'}}];}`);
 gate(`Canva ${K} valid?`,'={{ $json.ok }}');
}
code('Prepare sync upload',`
const c=$('Claim result').first().json,base=c.owner_id+'/'+c.proposal_id+'/'+c.revision+'/';
const pptx=$('Check Canva PPTX').first(),pdf=$('Check Canva PDF').first();
return [{json:{pptxPath:base+c.pptx_id,pdfPath:base+c.pdf_id,metadata:{revision:c.revision,pptx:{id:c.pptx_id,sha256:pptx.json.file.sha256,sizeBytes:pptx.json.file.sizeBytes},pdf:{id:c.pdf_id,sha256:pdf.json.file.sha256,sizeBytes:pdf.json.file.sizeBytes}}},binary:{data:pptx.binary.data,pdf:pdf.binary.data}}];`);
storage('Store Canva PPTX',`={{ '${STORAGE}/object/olivesoft-proposal-private/' + $json.pptxPath }}`,{sendHeaders:true,headerParameters:{parameters:[{name:'Content-Type',value:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}]},sendBody:true,contentType:'binaryData',inputDataFieldName:'data'},'json');
gate('Canva PPTX stored?','={{ [200,201].includes($json.statusCode) }}');
code('Restore PDF bytes',"const a=$('Prepare sync upload').first();return [{json:a.json,binary:a.binary}];");
storage('Store Canva PDF',`={{ '${STORAGE}/object/olivesoft-proposal-private/' + $json.pdfPath }}`,{sendHeaders:true,headerParameters:{parameters:[{name:'Content-Type',value:'application/pdf'}]},sendBody:true,contentType:'binaryData',inputDataFieldName:'pdf'},'json');
gate('Canva PDF stored?','={{ [200,201].includes($json.statusCode) }}');
sql('Record sync',`SELECT public.canva_api($1::uuid,$2::uuid,'synced',$3::jsonb) AS response;`,`={{ [${claim('owner_id')},${claim('proposal_id')},JSON.stringify({${lease},remoteUpdatedAt:$('Export baseline').first().json.remoteUpdatedAt,...$('Prepare sync upload').first().json.metadata})] }}`);

// Every failure releases the lease with a sanitized code; the delivered PPTX/PDF are never touched.
api('Record failure','fail',"code:/^CANVA_[A-Z_]+$/.test($json.code??'')?$json.code:'CANVA_FAILED'");

chain('POST proposal canva','Validate request','Request valid?','Workspace identity','Validate verified identity','Identity verified?','Claim canva','Claim result','Check requested?');
link('Check requested?','Read design for check');link('Check requested?','Run claimed?',1);chain('Read design for check','Compare design','Format result');
link('Format result','Respond');
link('Request valid?','Format result',1);link('Identity verified?','Format result',1);link('Run claimed?','Format result',1);
// Respond passes its item through, so the 202 is always sent before any Canva call.
chain('Run claimed?','Respond accepted','Export mode?');
link('Export mode?','Read design before export');chain('Read design before export','Export baseline','Baseline known?','Export PPTX');link('Export mode?','Refresh mode?',1);
link('Refresh mode?','Design target');link('Refresh mode?','Poll mode?',1);
link('Poll mode?','Polling job');link('Poll mode?','Sign private PPTX',1);
chain('Sign private PPTX','Download private PPTX','Prepare import','Import prepared?','Canva import','Import started','Import accepted?','Record job','Polling job','Job recorded?','Import wait','Import status','Import progress','Import pending?','Import wait');
link('Import pending?','Import done?',1);link('Import done?','Design target');
chain('Design target','Design known?','Get design','Verify design','Design verified?','Record open');
for(const K of ['PPTX','PDF'])chain(`Export ${K}`,`${K} export started`,`${K} export accepted?`,`${K} export wait`,`${K} export status`,`${K} export progress`,`${K} export pending?`,`${K} export wait`);
for(const K of ['PPTX','PDF']){link(`${K} export pending?`,`${K} export ready?`,1);chain(`${K} export ready?`,`Download Canva ${K}`,`Check Canva ${K}`,`Canva ${K} valid?`);}
link('Canva PPTX valid?','Export PDF');link('Canva PDF valid?','Prepare sync upload');
chain('Prepare sync upload','Store Canva PPTX','Canva PPTX stored?','Restore PDF bytes','Store Canva PDF','Canva PDF stored?','Record sync');
for(const name of ['Import prepared?','Import accepted?','Job recorded?','Import done?','Design known?','Design verified?','Baseline known?','PPTX export accepted?','PDF export accepted?','PPTX export ready?','PDF export ready?','Canva PPTX valid?','Canva PDF valid?'])link(name,'Record failure',1);
for(const name of ['Canva PPTX stored?','Canva PDF stored?'])link(name,'Storage failure',1);
code('Storage failure',"return [{json:{code:'CANVA_STORAGE_FAILED'}}];");link('Storage failure','Record failure');

const file=path.join(root,'workflows/28_canva.json');
fs.writeFileSync(file,JSON.stringify({name:'28_canva',nodes,connections,active:false,pinData:{},settings:{executionOrder:'v1',executionTimeout:600,timezone:'UTC',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false,errorWorkflow:'3qyIiBfrSWIGE0PD'}},null,2)+'\n');
require('./group_proposal_workflows').groupFile(file);
