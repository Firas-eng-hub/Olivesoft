// Actual exported 28_canva graph + disposable PostgreSQL. Canva REST and private Storage are
// in-memory boundary doubles; no OAuth, provider availability or visual fidelity is claimed.
// Docker runner: node n8n/tests/canva.integration.js olivesoft-canva-test-<pid>
// Local disposable cluster: OLIVESOFT_CANVA_PG_PORT=<port> [OLIVESOFT_CANVA_PSQL=<psql path>] node n8n/tests/canva.integration.js
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const container=process.argv[2],port=process.env.OLIVESOFT_CANVA_PG_PORT;
if(!port&&!/^olivesoft-canva-test-\d+$/.test(container??''))throw Error('Disposable Canva test container or local test port required');
const wf=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/28_canva.json'))),nodes=new Map(wf.nodes.map(n=>[n.name,n]));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const ws='00000000-0000-4000-8000-000000000001',STORAGE='https://okhntgauzbumgidpuyvx.supabase.co/storage/v1';
const literal=v=>v===null||v===undefined?'NULL':"'"+String(v).replaceAll("'","''")+"'";
const query=(q,params=[])=>q.replace(/\$(\d+)/g,(_,i)=>literal(params[Number(i)-1]));
function raw(q,params=[]){
 const args=['-qtA','-v','ON_ERROR_STOP=1','-c',query(q,params)];
 return port?spawnSync(process.env.OLIVESOFT_CANVA_PSQL??'psql',['-h','127.0.0.1','-p',port,'-U','postgres',...args],{encoding:'utf8'})
  :spawnSync('docker',['exec','-i',container,'psql','-U','postgres',...args],{encoding:'utf8'});
}
function sql(q,params=[]){const r=raw(q,params);if(r.status)throw Error(r.stderr);return r.stdout.trim()?JSON.parse(r.stdout.trim()):null;}
const sha=b=>createHash('sha256').update(b).digest('hex');
const storage=new Map(),calls=[];
let canva;
function resetCanva(o={}){canva={statusGone:o.statusGone??false,importStatus:o.importStatus??200,exportStatus:o.exportStatus??200,designs:o.designs??['DAF-design-1'],updatedAt:o.updatedAt??1000,statusPolls:0,exportPolls:{}};calls.length=0;}

function fixture(){
 const request={schemaVersion:1,title:'Bilingual service portal',clientName:'Synthetic Buyer',bidderName:'OliveSoft',language:'en',desiredSlideCount:10,templateVersion:'olivesoft-corporate@1.0.0',instructions:'',rfpArtifactId:null};
 const p=sql("SELECT public.proposal_foundation_api($1::uuid,'create',$2::jsonb)",[ws,JSON.stringify({idempotencyKey:'canva-it-'+Math.random().toString(36).slice(2,12),request})]).body.id;
 const bytes=Buffer.from('PK\x03\x04 generated deck '+p),pdf=Buffer.from('%PDF-1.7 generated '+p);
 const ids=sql('SELECT jsonb_build_object($1::text,gen_random_uuid(),$2::text,gen_random_uuid())',['pptx','pdf']);
 for(const [kind,b,mime] of [['pptx',bytes,'application/vnd.openxmlformats-officedocument.presentationml.presentation'],['pdf',pdf,'application/pdf']]){
  const objectPath=`${ws}/${p}/1/${ids[kind]}`;storage.set(objectPath,b);
  raw(`INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,kind,path,mime_type,size_bytes,sha256,verified_at,template_version) VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7::bigint,$8,now(),'olivesoft-corporate@1.0.0')`,[ids[kind],p,ws,kind,objectPath,mime,b.length,sha(b)]);
 }
 raw(`INSERT INTO proposal_private.delivery_runs(proposal_id,owner_id,key,state,stage,attempts,artifact_id,pdf_artifact_id) VALUES($1::uuid,$2::uuid,$3,'ready','ready',1,$4::uuid,$5::uuid)`,[p,ws,'delivery-'+p.slice(0,8),ids.pptx,ids.pdf]);
 return {id:p,bytes,pptxId:ids.pptx,pdfId:ids.pdf};
}

// Boundary doubles keyed by node name, shaped like n8n HTTP Request full responses.
function http(name,n,item,expr){
 const url=expr(n.parameters.url);calls.push(name);
 const file=(b,status=200)=>({json:{statusCode:status},binary:{data:{data:b.toString('base64')}}});
 if(name==='Sign private PPTX'){const objectPath=url.split('/object/sign/olivesoft-proposal-private/')[1];assert.ok(storage.has(objectPath),'Only stored private files can be signed');return {json:{statusCode:200,body:{signedURL:'/object/sign/olivesoft-proposal-private/'+objectPath+'?token=synthetic'}}};}
 if(name==='Download private PPTX'){const objectPath=url.split('/object/sign/olivesoft-proposal-private/')[1].split('?')[0];return file(storage.get(objectPath));}
 if(name==='Canva import'){
  assert.equal(url,'https://api.canva.com/rest/v1/imports');
  const headers=Object.fromEntries(n.parameters.headerParameters.parameters.map(h=>[h.name,expr(h.value)]));
  assert.equal(headers['Content-Type'],'application/octet-stream');
  const meta=JSON.parse(headers['Import-Metadata']);assert.equal(Buffer.from(meta.title_base64,'base64').toString(),'Bilingual service portal');
  canva.imported=Buffer.from(item.binary.data.data,'base64');
  return canva.importStatus===200?{json:{statusCode:200,body:{job:{id:'imp-job-1',status:'in_progress'}}}}:{json:{statusCode:canva.importStatus,body:{code:'SECRET PROVIDER DETAIL'}}};
 }
 if(name==='Import status'){assert.ok(url.endsWith('/imports/imp-job-1'));
  if(canva.statusGone)return {json:{statusCode:404,body:{code:'not_found'}}};
  return ++canva.statusPolls<2?{json:{statusCode:200,body:{job:{id:'imp-job-1',status:'in_progress'}}}}
   :{json:{statusCode:200,body:{job:{id:'imp-job-1',status:'success',result:{designs:canva.designs.map(id=>({id}))}}}}};}
 if(['Get design','Read design before export','Read design for check'].includes(name)){const id=url.split('/designs/')[1];return {json:{statusCode:200,body:{design:{id,updated_at:canva.updatedAt,urls:{edit_url:`https://www.canva.com/design/${id}/edit`}}}}};}
 const exp=name.match(/^Export (PPTX|PDF)$/);
 if(exp){const body=JSON.parse(expr(n.parameters.jsonBody));assert.equal(body.format.type,exp[1].toLowerCase());assert.equal(body.design_id,canva.designs[0]);
  return canva.exportStatus===200?{json:{statusCode:200,body:{job:{id:'exp-'+exp[1].toLowerCase(),status:'in_progress'}}}}:{json:{statusCode:canva.exportStatus,body:{}}};}
 const st=name.match(/^(PPTX|PDF) export status$/);
 if(st){const k=st[1].toLowerCase();canva.exportPolls[k]=(canva.exportPolls[k]??0)+1;
  return canva.exportPolls[k]<2?{json:{statusCode:200,body:{job:{id:'exp-'+k,status:'in_progress'}}}}
   :{json:{statusCode:200,body:{job:{id:'exp-'+k,status:'success',urls:[`https://export-download.canva.com/synthetic/file.${k}?X-Amz-Signature=1`]}}}};}
 if(name==='Download Canva PPTX'){assert.ok(url.startsWith('https://export-download.canva.com/'));return file(Buffer.from('PK\x03\x04 edited in Canva'));}
 if(name==='Download Canva PDF'){assert.ok(url.startsWith('https://export-download.canva.com/'));return file(Buffer.from('%PDF-1.7 edited in Canva'));}
 if(['Store Canva PPTX','Store Canva PDF'].includes(name)){
  const objectPath=url.split('/object/olivesoft-proposal-private/')[1];assert.ok(!storage.has(objectPath),'New revision never overwrites a stored file');
  storage.set(objectPath,Buffer.from(item.binary[n.parameters.inputDataFieldName].data,'base64'));return {json:{statusCode:200,body:{Key:objectPath}}};}
 throw Error('Unhandled HTTP '+name);
}

async function execute(body,opts={}){
 const outputs=new Map(),runs=new Map();let response,steps=0;
 let item={json:{body,headers:{authorization:opts.token??'Bearer '+'a'.repeat(40)}}},name='POST proposal canva';
 while(name){
  assert.ok(++steps<200,`Graph loop at ${name}`);const n=nodes.get(name);let branch=0;
  const runIndex=runs.get(name)??0;runs.set(name,runIndex+1);
  const $=ref=>({first:()=>{assert.ok(outputs.has(ref),`${name} reads unexecuted ${ref}`);return outputs.get(ref);}});
  const expr=s=>typeof s==='string'&&s.startsWith('={{')?new Function('$json','$',`return (${s.slice(3,-2).trim()})`)(item.json,$):s;
  const input=item;
  if(n.type.endsWith('.code')){
   const helpers={prepareBinaryData:async(bytes,fileName,mimeType)=>({data:Buffer.from(bytes).toString('base64'),fileName,mimeType}),
    getBinaryDataBuffer:async(i,key)=>Buffer.from(input.binary[key].data,'base64')};
   // n8n Code nodes have no URL/URLSearchParams (probed live): shadow them so a Node-only global cannot hide a failure.
   item=(await new AsyncFunction('$json','$input','$','$runIndex','URL','URLSearchParams',n.parameters.jsCode).call({helpers},input.json,{first:()=>input,all:()=>[input]},$,runIndex,undefined,undefined))[0];
  }else if(n.type.endsWith('.if'))branch=expr(n.parameters.conditions.conditions[0].leftValue)?0:1;
  else if(n.type.endsWith('.postgres')){const r=raw(n.parameters.query,expr(n.parameters.options.queryReplacement));if(r.status)throw Error(`${name}: ${r.stderr}`);item={json:{response:JSON.parse(r.stdout.trim())}};}
  else if(n.type.endsWith('.httpRequest'))item=http(name,n,input,expr);
  else if(n.type.endsWith('.respondToWebhook')){assert.equal(response,undefined,'Responds once');response={status:Number(expr(n.parameters.options.responseCode)),body:JSON.parse(expr(n.parameters.responseBody))};}
  else if(!n.type.endsWith('.webhook')&&!n.type.endsWith('.wait'))throw Error('Unhandled '+name);
  if(process.env.CANVA_TRACE)console.log(name,branch,JSON.stringify(item.json).slice(0,300));
  outputs.set(name,item);name=wf.connections[name]?.main?.[branch]?.[0]?.node;
 }
 assert.ok(response,'Webhook answered');
 return response;
}
const state=id=>sql("SELECT public.canva_api($1::uuid,$2::uuid,'get')->'body'",[ws,id]);
const delivery=id=>sql("SELECT to_jsonb(d) FROM proposal_private.delivery_runs d WHERE proposal_id=$1::uuid",[id]);

(async()=>{
 const p=fixture();resetCanva();
 assert.equal((await execute({operation:'get',proposalId:p.id,extra:1})).status,400);
 assert.equal((await execute({operation:'get',proposalId:p.id},{token:'Bearer short'})).status,401);
 let r=await execute({operation:'get',proposalId:p.id});
 assert.equal(r.status,200);assert.equal(r.body.state,'none');

 // Open: 202 first, then import the exact private bytes, poll, verify the design and store its link.
 r=await execute({operation:'open',proposalId:p.id,idempotencyKey:'open-key-0001'});
 assert.equal(r.status,202);assert.equal(r.body.state,'importing');
 assert.ok(canva.imported.equals(p.bytes),'Canva received the digest-checked private PPTX');
 assert.ok(!calls.some(c=>c.startsWith('Export')),'Open never exports');
 let s=state(p.id);
 assert.equal(s.state,'ready');assert.equal(s.editUrl,'https://www.canva.com/design/DAF-design-1/edit');assert.equal(s.designCurrent,true);
 resetCanva();r=await execute({operation:'open',proposalId:p.id,idempotencyKey:'open-key-0002'});
 assert.equal(r.status,200);assert.deepEqual(calls,[],'A fresh current design needs no Canva call');

 // Change detection: the import recorded Canva's own updated_at; only a later value counts as a change.
 const baseline=id=>sql("SELECT to_jsonb(remote_updated_at) FROM proposal_private.canva_designs WHERE proposal_id=$1::uuid",[id]);
 assert.equal(baseline(p.id),1000,'Import recorded the baseline');
 resetCanva({updatedAt:1000});r=await execute({operation:'check',proposalId:p.id});
 assert.equal(r.status,200);assert.equal(r.body.remoteChanged,false);assert.deepEqual(calls,['Read design for check'],'A check is one read of the design');
 resetCanva({updatedAt:1500});r=await execute({operation:'check',proposalId:p.id});
 assert.equal(r.body.remoteChanged,true,'An edit in Canva is detected');assert.equal(r.body.designCurrent,true);
 assert.equal(baseline(p.id),1000,'A check never moves the baseline');
 resetCanva({updatedAt:900});r=await execute({operation:'check',proposalId:p.id});
 assert.equal(r.body.remoteChanged,false,'An older value is not a change');
 assert.equal((await execute({operation:'check',proposalId:p.id,idempotencyKey:'not-allowed-1'})).status,400);
 assert.equal(r.body.remoteKnown,true,'A recorded baseline makes the answer meaningful');
 raw("UPDATE proposal_private.canva_designs SET remote_updated_at=NULL WHERE proposal_id=$1::uuid",[p.id]);
 resetCanva({updatedAt:5000});r=await execute({operation:'check',proposalId:p.id});
 assert.equal(r.body.remoteChanged,false);assert.equal(r.body.remoteKnown,false,'A design opened before change tracking is unknown, not up to date');
 raw("UPDATE proposal_private.canva_designs SET remote_updated_at=1000 WHERE proposal_id=$1::uuid",[p.id]);

 // Sync: both exports become revision 2 and the delivery serves them; the generated files stay as history.
 resetCanva({updatedAt:1500});r=await execute({operation:'sync',proposalId:p.id,idempotencyKey:'sync-key-0001'});
 assert.equal(r.status,202);
 assert.equal(baseline(p.id),1500,'Sync recorded the design time read before the export');
 resetCanva({updatedAt:1500});r=await execute({operation:'check',proposalId:p.id});
 assert.equal(r.body.remoteChanged,false,'After the sync the preview is up to date');
 resetCanva({updatedAt:1500});
 s=state(p.id);assert.equal(s.state,'ready');assert.deepEqual(s.current,{revision:2,source:'canva'});assert.ok(s.lastSyncedAt);
 const d=delivery(p.id);assert.equal(d.state,'ready');assert.notEqual(d.artifact_id,p.pptxId);assert.notEqual(d.pdf_artifact_id,p.pdfId);
 const pdfPath=`${ws}/${p.id}/2/${d.pdf_artifact_id}`;assert.equal(storage.get(pdfPath).toString(),'%PDF-1.7 edited in Canva');
 assert.equal(sql("SELECT to_jsonb(sha256) FROM proposal_private.artifacts WHERE id=$1::uuid",[d.pdf_artifact_id]),sha(Buffer.from('%PDF-1.7 edited in Canva')));
 assert.equal(sql("SELECT count(*) FROM proposal_private.artifacts WHERE proposal_id=$1::uuid",[p.id]),4,'Generated files kept as history');
 assert.equal(sql("SELECT public.proposal_delivery_begin($1::uuid,$2::uuid,NULL,'download',$3::uuid)->>'download'",[ws,p.id,d.pdf_artifact_id]),true);
 resetCanva();r=await execute({operation:'sync',proposalId:p.id,idempotencyKey:'sync-key-0001'});
 assert.equal(r.status,200);assert.equal(r.body.replayed,true);assert.deepEqual(calls,[],'Replay exports nothing');

 // Revoked authorization: the error is recorded, the design stays usable and the files are untouched.
 resetCanva({exportStatus:401});r=await execute({operation:'sync',proposalId:p.id,idempotencyKey:'sync-key-0002'});
 assert.equal(r.status,202);s=state(p.id);
 assert.equal(s.errorCode,'CANVA_AUTHORIZATION_REQUIRED');assert.equal(s.state,'ready');assert.deepEqual(s.current,{revision:2,source:'canva'});
 assert.equal(JSON.stringify(s).includes('SECRET'),false);

 // A split import cannot round-trip; an unknown POST outcome is never resumed as a poll.
 const q=fixture();resetCanva({designs:['DAF-a','DAF-b']});
 await execute({operation:'open',proposalId:q.id,idempotencyKey:'open-key-0003'});
 s=state(q.id);assert.equal(s.state,'failed');assert.equal(s.errorCode,'CANVA_IMPORT_SPLIT');assert.equal(s.editUrl,null);
 resetCanva();r=await execute({operation:'check',proposalId:q.id});
 assert.equal(r.status,200);assert.equal(r.body.remoteChanged,undefined,'A failed import has nothing to compare');assert.deepEqual(calls,[],'No Canva call without a current design');
 const g=fixture();resetCanva({statusGone:true});
 await execute({operation:'open',proposalId:g.id,idempotencyKey:'open-key-0010'});
 s=state(g.id);assert.equal(s.state,'failed');assert.equal(s.errorCode,'CANVA_OUTCOME_UNKNOWN','A job Canva no longer knows is an unconfirmed outcome');
 resetCanva();await execute({operation:'open',proposalId:g.id,idempotencyKey:'open-key-0011'});
 assert.ok(calls.includes('Canva import'),'The next try imports again instead of resuming a lost job');
 assert.equal(state(g.id).state,'ready');
 const u=fixture();resetCanva({importStatus:0});
 await execute({operation:'open',proposalId:u.id,idempotencyKey:'open-key-0004'});
 assert.equal(state(u.id).errorCode,'CANVA_OUTCOME_UNKNOWN');
 resetCanva();await execute({operation:'open',proposalId:u.id,idempotencyKey:'open-key-0005'});
 assert.ok(calls.includes('Canva import'),'Explicit retry imports again instead of polling an unknown job');
 assert.equal(state(u.id).state,'ready');
 for(const id of [p.id,q.id,u.id])assert.equal(delivery(id).state,'ready','Canva never changes delivery readiness');
 console.log('28_canva integration passed: open, refresh skip, change check, sync to revision 2, replay, revoked token, split import, unknown POST');
})().catch(e=>{console.error(e);process.exit(1);});
