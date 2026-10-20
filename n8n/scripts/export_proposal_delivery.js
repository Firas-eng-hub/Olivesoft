// Development exporter; production n8n nodes have no npm imports.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),foundation=JSON.parse(fs.readFileSync(path.join(root,'workflows/16_proposal_foundation.json')));
const company=fs.readFileSync(path.join(root,'contracts/company-research.js'),'utf8');
const nodes=[],connections={};
function node(name,type,parameters,extra={}){const versions={code:2,if:2.3,postgres:2.7,httpRequest:4.5,webhook:2.1};nodes.push({id:createHash('sha256').update('delivery:'+name).digest('hex').slice(0,32),name,type:'n8n-nodes-base.'+type,typeVersion:versions[type],position:[nodes.length*220,0],parameters,...extra});}
function code(name,jsCode){node(name,'code',{mode:'runOnceForAllItems',jsCode});}
function sql(name,query,queryReplacement){node(name,'postgres',{operation:'executeQuery',query,options:{queryReplacement}},{onError:'continueRegularOutput'});}
function gate(name,expr){node(name,'if',{conditions:{options:{caseSensitive:true,typeValidation:'strict'},conditions:[{leftValue:expr,rightValue:true,operator:{type:'boolean',operation:'true'}}],combinator:'and'},options:{}});}
function link(a,b,index=0){connections[a]??={main:[]};connections[a].main[index]??=[];connections[a].main[index].push({node:b,type:'main',index:0});}
const opts={timeout:30000,redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}};
function http(name,url,body,headers=[],timeout=30000){node(name,'httpRequest',{method:'POST',url,authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',...(headers.length?{sendHeaders:true,headerParameters:{parameters:headers}}:{}),sendBody:true,specifyBody:'json',jsonBody:body,options:{...opts,timeout}},{onError:'continueRegularOutput'});}
node('POST proposal workflow','webhook',{httpMethod:'POST',path:'olivesoft/v1/proposals/workflow',authentication:'headerAuth',responseMode:'responseNode',options:{}},{webhookId:'proposal-delivery-v1'});
code('Validate request',`
const authorization=String($json.headers?.authorization??''),b=$json.body,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(http_status,code)=>[{json:{valid:false,http_status,body:{code}}}];
if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))return fail(401,'UNAUTHORIZED');
if(!b||!['get','generate','retry','download'].includes(b.operation)||!uuid.test(b.proposalId??''))return fail(400,'INVALID_REQUEST');
const keys=b.operation==='get'?['operation','proposalId']:b.operation==='download'?['operation','proposalId','artifactId']:['operation','proposalId','idempotencyKey'];
if(Object.keys(b).sort().join()!==keys.sort().join()||(b.operation==='download'&&!uuid.test(b.artifactId??''))||(['generate','retry'].includes(b.operation)&&!/^[A-Za-z0-9_-]{8,120}$/.test(b.idempotencyKey??'')))return fail(400,'INVALID_REQUEST');
return [{json:{valid:true,authorization,request:b}}];`);
gate('Request valid?','={{ $json.valid }}');
for(const name of ['Workspace identity','Validate verified identity']){const n=structuredClone(foundation.nodes.find(n=>n.name===name));if(name==='Validate verified identity')n.parameters.jsCode=n.parameters.jsCode.replace("const command=$('Validate request').first().json.command;","const command={operation:'get',input:{}};");nodes.push(n);}
gate('Identity verified?','={{ $json.valid }}');
sql('Claim delivery','SELECT public.proposal_delivery_begin($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid) AS response;',"={{ [$json.actor,$('Validate request').first().json.request.proposalId,$('Validate request').first().json.request.idempotencyKey??null,$('Validate request').first().json.request.operation,$('Validate request').first().json.request.artifactId??null] }}");
code('Claim result',"return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];");
gate('Download authorized?','={{ $json.download === true }}');
http('Sign private PPTX',"={{ 'https://okhntgauzbumgidpuyvx.supabase.co/storage/v1/object/sign/olivesoft-proposal-private/' + $('Claim result').first().json.artifact.path }}",'={{ JSON.stringify({expiresIn:60}) }}');
code('Download response',`
const a=$('Claim result').first().json.artifact;
if($json.statusCode!==200||typeof $json.body?.signedURL!=='string')return [{json:{http_status:503,body:{code:'STORAGE_UNAVAILABLE'}}}];
return [{json:{http_status:200,body:{id:a.id,proposalId:a.proposal_id,path:a.path,sha256:a.sha256,sizeBytes:Number(a.size_bytes),mimeType:a.mime_type,signedUrl:$json.body.signedURL}}}];`);
gate('Delivery claimed?','={{ $json.proceed === true }}');
code('Neutral profiles',company+`
const c=$('Claim result').first().json,p=c.proposal;
const profiles=['client','bidder'].map(role=>populateCompanyProfile({proposalId:p.id,role,expectedName:role==='client'?p.request.clientName:p.request.bidderName,officialUrl:null,identityConfirmed:false,pages:[],facts:[],brand:[],manualLogo:null},{statusCode:200,body:{results:[],failed_results:[]}},new Date().toISOString()));
return [{json:{profiles}}];`);
// Preserve any existing reviewed profiles. Fill absent roles with the existing honest neutral fallback.
sql('Save absent profiles',`WITH owned AS (SELECT d.* FROM proposal_private.delivery_runs d WHERE d.id=$1::uuid AND d.lease_token=$2::uuid AND d.state='running' AND d.lease_until>clock_timestamp()), ins AS (
INSERT INTO proposal_private.company_profiles(proposal_id,owner_id,role,profile)
SELECT o.proposal_id,o.owner_id,v->>'role',v FROM owned o CROSS JOIN jsonb_array_elements($3::jsonb) v ON CONFLICT(proposal_id,role) DO NOTHING RETURNING proposal_id)
SELECT public.proposal_delivery_advance($1::uuid,$2::uuid,'content') AS response;`,"={{ [$('Claim result').first().json.job_id,$('Claim result').first().json.lease_token,JSON.stringify($json.profiles)] }}");
gate('Profiles persisted?','={{ $json.response?.proceed === true }}');
sql('Content operation',`SELECT CASE WHEN state='failed' OR (state='running' AND lease_until<=clock_timestamp()) THEN 'retry' ELSE 'run' END AS operation,key FROM proposal_private.content_runs WHERE proposal_id=$1::uuid
UNION ALL SELECT 'run', $2::text WHERE NOT EXISTS(SELECT 1 FROM proposal_private.content_runs WHERE proposal_id=$1::uuid);`,"={{ [$('Claim result').first().json.proposal.id,'delivery-'+$('Claim result').first().json.job_id] }}");
http('Run existing content','https://dhiya-gvhtdshje3f0ehht.swedencentral-01.azurewebsites.net/webhook/olivesoft/v1/proposals/content',"={{ JSON.stringify({operation:$json.operation,proposalId:$('Claim result').first().json.proposal.id,idempotencyKey:$json.key}) }}",[{name:'Authorization',value:"={{ $('Validate request').first().json.authorization }}"}],400000);
gate('Content ready?',"={{ $json.statusCode === 200 && $json.body?.result?.state === 'content_ready' }}");
sql('Prepare render',`WITH advanced AS (SELECT public.proposal_delivery_advance($1::uuid,$2::uuid,'render') AS response)
SELECT a.response,c.context,c.result FROM advanced a LEFT JOIN proposal_private.content_runs c ON c.proposal_id=$3::uuid;`,"={{ [$('Claim result').first().json.job_id,$('Claim result').first().json.lease_token,$('Claim result').first().json.proposal.id] }}");
code('Design input',`
if(!$json.response?.proceed||!$json.result||!$json.context)return [{json:{valid:false}}];
const p=$('Claim result').first().json.proposal,c=$json.context;
return [{json:{valid:true,contentWarnings:$json.result.warnings,design_input:{schemaVersion:1,template:{id:'olivesoft-corporate',version:String(c.request.templateVersion??'olivesoft-corporate@1.0.0').split('@')[1]},proposal:{id:p.id,title:c.request.title,clientName:c.request.clientName,bidderName:c.request.bidderName,language:c.request.language},profiles:c.profiles,slides:$json.result.slides,sources:$json.result.sources}}}];`);
gate('Design ready?','={{ $json.valid }}');
http('Render editable PPTX','https://olivesoft-og6r.vercel.app/api/render',"={{ JSON.stringify({job_id:$('Claim result').first().json.job_id,lead_id:null,design_input:$json.design_input}) }}",[],65000);
code('Validate rendered artifact',`
const r=$json.body,f=r?.files?.find(f=>f.kind==='pptx'),pdf=r?.files?.find(f=>f.kind==='pdf');
if($json.statusCode!==200||r?.status!=='structural-only'||r.files?.length!==2||!r.qa_report){
 // Keep only the renderer's status, code and a short message so the next failure says what failed (never headers or tokens).
 const detail={status:Number.isInteger($json.statusCode)?$json.statusCode:null,code:String(r?.code??r?.error?.code??'NO_RESPONSE').slice(0,60),message:String(r?.message??$json.error?.message??'').slice(0,200)};
 return [{json:{valid:false,metadata:r?.qa_report?.status==='failed'?{qa:r.qa_report}:{qa:{renderer:detail}}}}];
}
try {
 const binary={};
 for(const [kind,file,mime] of [['pptx',f,'application/vnd.openxmlformats-officedocument.presentationml.presentation'],['pdf',pdf,'application/pdf']]){
  if(file?.mime_type!==mime||!Number.isSafeInteger(file.size_bytes)||file.size_bytes<1||file.size_bytes>2097152||!/^[a-f0-9]{64}$/.test(file.sha256??''))throw Error('INVALID_METADATA');
  const bytes=Buffer.from(file.base64,'base64');
  if(bytes.length!==file.size_bytes||bytes.toString('base64')!==file.base64||(kind==='pdf'?bytes.subarray(0,5).toString()!=='%PDF-':bytes[0]!==80||bytes[1]!==75))throw Error('INVALID_BYTES');
  binary[kind==='pptx'?'data':'pdf']=await this.helpers.prepareBinaryData(bytes,'proposal.'+kind,mime);
 }
 const c=$('Claim result').first().json,base=c.owner_id+'/'+c.proposal.id+'/1/';
 return [{json:{valid:true,path:base+c.artifact_id,pdfPath:base+c.pdf_artifact_id,metadata:{sha256:f.sha256,sizeBytes:f.size_bytes,pdf:{sha256:pdf.sha256,sizeBytes:pdf.size_bytes},qa:{...r.qa_report,contentWarnings:$('Design input').first().json.contentWarnings},designInput:$('Design input').first().json.design_input}},binary}];
}catch{return [{json:{valid:false}}];}`);
gate('Artifact valid?','={{ $json.valid }}');
sql('Mark upload',"SELECT public.proposal_delivery_advance($1::uuid,$2::uuid,'upload') AS response;","={{ [$('Claim result').first().json.job_id,$('Claim result').first().json.lease_token] }}");
gate('Upload permitted?','={{ $json.response?.proceed === true }}');
code('Restore artifact bytes',"const a=$('Validate rendered artifact').first();return [{json:a.json,binary:a.binary}];");
node('Store private PPTX','httpRequest',{method:'POST',url:"={{ 'https://okhntgauzbumgidpuyvx.supabase.co/storage/v1/object/olivesoft-proposal-private/'+$json.path }}",authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendHeaders:true,headerParameters:{parameters:[{name:'Content-Type',value:'application/vnd.openxmlformats-officedocument.presentationml.presentation'},{name:'x-upsert',value:'true'}]},sendBody:true,contentType:'binaryData',inputDataFieldName:'data',options:opts},{onError:'continueRegularOutput'});
gate('Storage confirmed?',"={{ [200,201].includes($json.statusCode) }}");
code('Restore PDF bytes',"const a=$('Validate rendered artifact').first();return [{json:a.json,binary:a.binary}];");
node('Store private PDF','httpRequest',{method:'POST',url:"={{ 'https://okhntgauzbumgidpuyvx.supabase.co/storage/v1/object/olivesoft-proposal-private/'+$json.pdfPath }}",authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendHeaders:true,headerParameters:{parameters:[{name:'Content-Type',value:'application/pdf'},{name:'x-upsert',value:'true'}]},sendBody:true,contentType:'binaryData',inputDataFieldName:'pdf',options:opts},{onError:'continueRegularOutput'});
gate('PDF storage confirmed?',"={{ [200,201].includes($json.statusCode) }}");
sql('Publish artifact',"SELECT public.proposal_delivery_advance($1::uuid,$2::uuid,'ready',$3::jsonb) AS response;","={{ [$('Claim result').first().json.job_id,$('Claim result').first().json.lease_token,JSON.stringify($('Validate rendered artifact').first().json.metadata)] }}");
sql('Record delivery failure',"SELECT public.proposal_delivery_advance($1::uuid,$2::uuid,'failed',$3::jsonb) AS response;","={{ [$('Claim result').first().json.job_id,$('Claim result').first().json.lease_token,JSON.stringify($json.metadata??{})] }}");
code('Format result',`
const r=$json.response??$json;
if(![200,202,400,401,404,409,503].includes(r.http_status)||!r.body)return [{json:{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];
return [{json:r}];`);
const respond=structuredClone(foundation.nodes.find(n=>n.name==='Respond'));nodes.push(respond);
link('POST proposal workflow','Validate request');link('Validate request','Request valid?');link('Request valid?','Workspace identity');link('Request valid?','Format result',1);
link('Workspace identity','Validate verified identity');link('Validate verified identity','Identity verified?');link('Identity verified?','Claim delivery');link('Identity verified?','Format result',1);
link('Claim delivery','Claim result');link('Claim result','Download authorized?');link('Download authorized?','Sign private PPTX');link('Download authorized?','Delivery claimed?',1);link('Sign private PPTX','Download response');link('Download response','Format result');link('Delivery claimed?','Neutral profiles');link('Delivery claimed?','Format result',1);
const chain=['Neutral profiles','Save absent profiles','Profiles persisted?','Content operation','Run existing content','Content ready?','Prepare render','Design input','Design ready?','Render editable PPTX','Validate rendered artifact','Artifact valid?','Mark upload','Upload permitted?','Restore artifact bytes','Store private PPTX','Storage confirmed?','Restore PDF bytes','Store private PDF','PDF storage confirmed?','Publish artifact','Format result','Respond'];
for(let i=0;i<chain.length-1;i++)link(chain[i],chain[i+1]);
for(const name of ['Profiles persisted?','Content ready?','Design ready?','Artifact valid?','Upload permitted?','Storage confirmed?','PDF storage confirmed?'])link(name,'Record delivery failure',1);
link('Record delivery failure','Format result');
fs.writeFileSync(path.join(root,'workflows/22_proposal_delivery.json'),JSON.stringify({name:'22_proposal_delivery',nodes,connections,active:false,pinData:{},settings:{executionOrder:'v1',executionTimeout:540,timezone:'UTC',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}},null,2)+'\n');

require('./group_proposal_workflows').groupFile(path.join(root,'workflows/22_proposal_delivery.json'));
