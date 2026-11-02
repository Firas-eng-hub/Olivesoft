// Credential-free upload capability adapter; intake decisions remain in existing workflow 17.
const fs=require('node:fs'),K=require('./claude_n8n_kit');
const contract=fs.readFileSync(`${K.ROOT}/contracts/rfp-analysis.js`,'utf8');
const STORAGE='https://okhntgauzbumgidpuyvx.supabase.co';

const normalize="return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];";
function build(){
 const w={name:'27_tender_uploads',active:false,nodes:[],connections:{},settings:{executionOrder:'v1',saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false,saveExecutionProgress:false,executionTimeout:240,errorWorkflow:K.ERROR_WORKFLOW}};
 const add=n=>(w.nodes.push(n),n),c=(a,...b)=>K.connect(w,a,...b);
 const http=(name,p,pos)=>add({id:K.uuid(name),name,type:'n8n-nodes-base.httpRequest',typeVersion:4.2,position:pos,onError:'continueRegularOutput',parameters:{authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',...p,options:{timeout:30000,redirect:{redirect:{followRedirects:false}},...p.options}}});
 add(K.webhook('Initiate tender upload','olivesoft/v1/tenders/uploads/initiate',[0,0]));
 add(K.code('Validate upload metadata',`const b=$json.body,r=b?.request,m=r?.meta;
const fail=code=>[{json:{valid:false,http_status:400,body:{code}}}];
if(!b||Object.keys(b).sort().join()!=='key,request'||!/^[A-Za-z0-9_-]{8,200}$/.test(b.key??'')||!r||Object.keys(r).sort().join()!=='filename,meta,mime,sha256,size')return fail('INVALID_REQUEST');
if(!Number.isInteger(r.size)||r.size<1||r.size>10485760)return [{json:{valid:false,http_status:413,body:{code:'FILE_SIZE'}}}];
const types={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain'};
if(!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,115}\\.(pdf|docx|txt)$/i.test(r.filename??'')||types[r.filename.split('.').pop().toLowerCase()]!==r.mime||!/^[a-f0-9]{64}$/.test(r.sha256??''))return fail('INVALID_FILE');
if(!m||typeof m.title!=='string'||m.title.trim().length<4||m.title.length>100||typeof m.organization!=='string'||m.organization.trim().length<2||m.organization.length>80||typeof m.summary!=='string'||m.summary.length>700||!(m.deadline===null||typeof m.deadline==='string'&&/^\\d{4}-\\d{2}-\\d{2}$/.test(m.deadline)&&!Number.isNaN(Date.parse(m.deadline))&&new Date(m.deadline).toISOString().slice(0,10)===m.deadline))return fail('INVALID_METADATA');
return [{json:{valid:true,...b}}];`,[220,0]));
 add(K.gate('Metadata valid?','={{ $json.valid }}',[440,0]));
 add(K.sql('Persist upload intent','SELECT public.tender_upload_begin($1::text,$2::jsonb) AS response;','={{ [$json.key,JSON.stringify($json.request)] }}',[660,0]));
 add(K.code('Upload intent result',normalize,[880,0]));
 add(K.gate('Issue capability?','={{ !!$json.intent }}',[1100,0]));
 http('Sign upload capability',{method:'POST',url:`={{ '${STORAGE}/storage/v1/object/upload/sign/' + $json.intent.bucket + '/' + $json.intent.path }}`,sendBody:true,specifyBody:'json',jsonBody:'{}'},[1320,0]);
 add(K.code('Capability response',`const v=$('Upload intent result').first().json.intent;
const s=$json.url??$json.signedURL??$json.signedUrl;
if(typeof s!=='string')return [{json:{http_status:503,body:{code:'STORAGE_UNAVAILABLE'}}}];
const url=s.startsWith('/object/')?'${STORAGE}/storage/v1'+s:s.startsWith('/storage/')?'${STORAGE}'+s:s;
if(!url.startsWith('${STORAGE}/storage/v1/object/upload/sign/'+v.bucket+'/'+v.path+'?'))return [{json:{http_status:503,body:{code:'STORAGE_UNAVAILABLE'}}}];
return [{json:{http_status:200,body:{uploadId:v.id,signedUrl:url,expiresAt:v.expires_at}}}];`,[1540,0]));
 add(K.webhook('Complete tender upload','olivesoft/v1/tenders/uploads/complete',[0,400]));
 add(K.code('Validate upload ID',`const b=$json.body;
return [{json: b&&Object.keys(b).join()==='uploadId'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(b.uploadId??'')?{valid:true,id:b.uploadId}:{valid:false,http_status:400,body:{code:'INVALID_REQUEST'}}}];`,[220,400]));
 add(K.gate('Upload ID valid?','={{ $json.valid }}',[440,400]));
 add(K.sql('Claim upload completion','SELECT public.tender_upload_claim($1::uuid) AS response;','={{ [$json.id] }}',[660,400]));
 add(K.code('Completion claim',normalize,[880,400]));
 add(K.gate('Download permitted?','={{ !!$json.intent }}',[1100,400]));
 http('Download persisted object',{method:'GET',url:`={{ '${STORAGE}/storage/v1/object/authenticated/' + $json.intent.bucket + '/' + $json.intent.path }}`,options:{response:{response:{responseFormat:'file',outputPropertyName:'data'}}}},[1320,400]);
 add(K.code('Verify uploaded file',contract+`
const v=$('Completion claim').first().json.intent,r=v.request;
try {
const bytes=await this.helpers.getBinaryDataBuffer(0,'data');
if(bytes.length!==r.size||String($input.first().binary?.data?.mimeType??'').split(';')[0].trim().toLowerCase()!==r.mime)throw Error('INVALID_FILE');
const headers={'idempotency-key':'upload-'+v.id,'x-tender-filename':r.filename,'content-type':r.mime,'x-tender-meta':Buffer.from(JSON.stringify(r.meta)).toString('base64url')};
validateTenderFile(headers,bytes);
return [{json:{valid:true,base64:bytes.toString('base64'),headers},binary:$input.first().binary}];
}catch(e){return [{json:{valid:false,body:{code:['FILE_SIZE','UNSUPPORTED_FILE','INVALID_METADATA'].includes(e.message)?e.message:'INVALID_FILE'}}}];}`, [1540,400]));
 add(K.gate('File signature valid?','={{ $json.valid }}',[1760,400]));
 add(K.sql('Verify persisted checksum',"SELECT encode(extensions.digest(decode($1::text,'base64'),'sha256'),'hex')=$2::text AS valid;", "={{ [$json.base64,$('Completion claim').first().json.intent.request.sha256] }}",[1980,400]));
 add(K.gate('Checksum matches?','={{ $json.valid }}',[2200,400]));
 add(K.code('Restore verified bytes',"return [{json:{},binary:$('Verify uploaded file').first().binary}];",[2420,400]));
 http('Existing tender intake',{method:'POST',url:"={{ $execution.resumeUrl.split('/webhook-waiting/')[0] + '/webhook/olivesoft/v1/tenders/file' }}",sendBody:true,contentType:'binaryData',inputDataFieldName:'data',sendHeaders:true,specifyHeaders:'json',jsonHeaders:"={{ JSON.stringify($('Verify uploaded file').first().json.headers) }}",options:{timeout:120000,response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}}},[2640,400]);
 add(K.code('Intake outcome',"const b=$json.body;return [{json:{body:$json.statusCode===202&&b?.lead_id&&b?.job_id?b:{code:b?.code??'INTAKE_UNAVAILABLE'}}}];",[2860,400]));
 add(K.code('Invalid uploaded object',"return [{json:{body:{code:'INVALID_FILE'}}}];",[2420,640]));
 add(K.sql('Finish upload completion','SELECT public.tender_upload_finish($1::uuid,$2::uuid,$3::jsonb) AS response;',"={{ [$('Completion claim').first().json.intent.id,$('Completion claim').first().json.intent.lease_token,JSON.stringify($json.body)] }}",[3080,400]));
 add(K.code('Completion response',normalize,[3300,400]));
 add(K.code('Upload response envelope',"const v=$json;return [{json:{http_status:v.http_status??503,body:{...v.body,schema_version:1,job_id:v.body?.job_id??null,lead_id:v.body?.lead_id??null,operation:'tender_upload',input:{},result:v.body??{code:'UPLOAD_UNAVAILABLE'},warnings:v.body?.warnings??[]}}}];",[3520,200]));
 add(K.respond('Respond upload','={{ JSON.stringify($json.body) }}','={{ $json.http_status }}',[3740,200]));
 c('Initiate tender upload','Validate upload metadata');c('Validate upload metadata','Metadata valid?');c('Metadata valid?','Persist upload intent','Upload response envelope');c('Persist upload intent','Upload intent result');c('Upload intent result','Issue capability?');c('Issue capability?','Sign upload capability','Upload response envelope');c('Sign upload capability','Capability response');c('Capability response','Upload response envelope');
 c('Complete tender upload','Validate upload ID');c('Validate upload ID','Upload ID valid?');c('Upload ID valid?','Claim upload completion','Upload response envelope');c('Claim upload completion','Completion claim');c('Completion claim','Download permitted?');c('Download permitted?','Download persisted object','Upload response envelope');c('Download persisted object','Verify uploaded file');c('Verify uploaded file','File signature valid?');c('File signature valid?','Verify persisted checksum','Finish upload completion');c('Verify persisted checksum','Checksum matches?');c('Checksum matches?','Restore verified bytes','Invalid uploaded object');c('Invalid uploaded object','Finish upload completion');c('Restore verified bytes','Existing tender intake');c('Existing tender intake','Intake outcome');c('Intake outcome','Finish upload completion');c('Finish upload completion','Completion response');c('Completion response','Upload response envelope');c('Upload response envelope','Respond upload');
 // Capabilities remain valid for two hours. Cleanup waits three additional hours, covering a capability reissued near intent expiry.
 add({id:K.uuid('upload cleanup'),name:'Cleanup expired uploads',type:'n8n-nodes-base.scheduleTrigger',typeVersion:1.2,position:[0,900],parameters:{rule:{interval:[{field:'hours',hoursInterval:1}]}}});
 add(K.sql('Find expired objects',"SELECT id,bucket,path FROM public.tender_upload_intents WHERE expires_at<now()-interval '3 hours' AND cleaned_at IS NULL AND (lease_until IS NULL OR lease_until<now()) ORDER BY expires_at LIMIT 100;",null,[220,900]));
 http('Delete expired object',{method:'DELETE',url:`={{ '${STORAGE}/storage/v1/object/' + $json.bucket }}`,sendBody:true,specifyBody:'json',jsonBody:'={{ JSON.stringify({prefixes:[$json.path]}) }}',options:{response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}}},[440,900]);
 add(K.gate('Cleanup succeeded?','={{ $json.statusCode === 200 }}',[660,900]));
 add(K.sql('Record object cleanup',"UPDATE public.tender_upload_intents SET cleaned_at=now() WHERE id=$1::uuid;","={{ [$('Find expired objects').item.json.id] }}",[880,900]));
 c('Cleanup expired uploads','Find expired objects');c('Find expired objects','Delete expired object');c('Delete expired object','Cleanup succeeded?');c('Cleanup succeeded?','Record object cleanup');
 return w;
}
module.exports={build};if(require.main===module)K.save('27_tender_uploads.json',build());
