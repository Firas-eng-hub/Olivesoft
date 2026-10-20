// Executes exported Code nodes/graph against disposable PostgreSQL.
// Supabase Auth and Storage are explicit local fakes, not hosted verification.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync,spawn}=require('node:child_process');
const container=process.argv[2];
if(!/^olivesoft-phase2-test-\d+$/.test(container??''))throw Error('Disposable test container required');
const wf=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/17_rfp_ingestion.json')));
const nodes=new Map(wf.nodes.map(n=>[n.name,n]));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const service=fs.readFileSync(path.join(__dirname,'../contracts/rfp-analysis.js'),'utf8');
const {analyzeRfp}=new Function(service+'\nreturn {analyzeRfp};')();
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const token='Bearer '+'a'.repeat(40);
const literal=v=>v===null?'NULL':typeof v==='boolean'?String(v):"'"+String(v).replaceAll("'","''")+"'";
function sql(query,params=[]) {
 query=query.replace(/\$(\d+)/g,(_,i)=>literal(params[Number(i)-1]));
 const r=spawnSync('docker',['exec','-i',container,'psql','-U','postgres','-qtA','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8'});
 if(r.status!==0)throw Error(r.stderr);
 const output=r.stdout.trim();return output?JSON.parse(output):null;
}
function concurrentSql(query,params) {
 query=query.replace(/\$(\d+)/g,(_,i)=>literal(params[Number(i)-1]));
 return new Promise((resolve,reject)=>{
  const child=spawn('docker',['exec','-i',container,'psql','-U','postgres','-qtA','-v','ON_ERROR_STOP=1','-c',query]);
  let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);
  child.on('error',reject);child.on('close',code=>{
   if(code!==0)return reject(Error(err));
   try {resolve(JSON.parse(out.trim()));}catch(e){reject(e);}
  });
 });
}
const request={schemaVersion:1,title:'Synthetic RFP',clientName:'Buyer',bidderName:'Bidder',language:'en',desiredSlideCount:10,templateVersion:'unapproved-v1',instructions:'',rfpArtifactId:null};
function create(key) {return sql("SELECT public.proposal_foundation_api($1::uuid,'create',$2::jsonb)",[owner,JSON.stringify({idempotencyKey:key,request})]).body.id;}
function snapshot(id,actor=owner) {return sql("SELECT public.proposal_foundation_api($1::uuid,'get',$2::jsonb)",[actor,JSON.stringify({proposalId:id})]);}
const stored=new Map();let storageCalls=0,authCalls=0;
async function upload(proposalId,text,opts={}) {
 const headers={authorization:token,'content-type':'text/plain','x-proposal-id':proposalId,'x-rfp-filename':'tender.txt','idempotency-key':'rfp-key-01',...opts.headers};
 const bytes=Buffer.isBuffer(text)?text:Buffer.from(text);
 const outputs=new Map();
 let item={json:{headers},binary:{data:{data:bytes.toString('base64'),mimeType:'text/plain'}}};
 let name='POST RFP',steps=0;
 while(name) {
  if(++steps>40)throw Error('Graph loop');
  const n=nodes.get(name);let branch=0;
  const $=name=>({first:()=>outputs.get(name)});
  const expr=s=>new Function('$json','$',`return (${s.slice(3,-2).trim()})`)(item.json,$);
  if(n.type.endsWith('.code')&&n.name!=='Workspace identity') {
   item=(await new AsyncFunction('$json','$input','$',n.parameters.jsCode).call({helpers:{getBinaryDataBuffer:async()=>bytes}},item.json,{first:()=>item},$))[0];
  } else if(n.type.endsWith('.if')) branch=expr(n.parameters.conditions.conditions[0].leftValue)?0:1;
  else if(n.type.endsWith('.postgres')) {
   item={json:{response:sql(n.parameters.query.replace(/ AS response;$/,''),expr(n.parameters.options.queryReplacement))}};
  } else if(n.name==='Workspace identity') {
   authCalls++;item={json:opts.authResponse??{statusCode:200,body:{id:opts.actor??owner,is_anonymous:false}}};
  } else if(n.name==='Store private source') {
   storageCalls++;const url=expr(n.parameters.url);
   assert.ok(url.startsWith('https://okhntgauzbumgidpuyvx.supabase.co/storage/v1/object/olivesoft-proposal-private/'));
   assert.ok(item.binary?.data,'binary restored after Auth and SQL');
   const key=url.split('/storage/v1/object/')[1];
   if(!opts.storageFailure)stored.set(key,Buffer.from(item.binary.data.data,'base64'));
   item={json:opts.storageFailure?{statusCode:503,body:{message:'mock failure'}}:{statusCode:200,body:{Key:key}}};
  } else if(n.type.endsWith('.respondToWebhook')) return item.json;
  outputs.set(name,item);name=wf.connections[name]?.main?.[branch]?.[0]?.node;
 }
 throw Error('Graph did not respond');
}
async function main() {
 const text=fs.readFileSync(path.join(__dirname,'fixtures/rfp/representative.txt'),'utf8');
 const pid=create('integration-create-01');
 const result=await upload(pid,text);
 assert.equal(result.http_status,201);assert.equal(result.body.operation,'rfp_analysis');
 assert.equal(result.body.result.status,'analyzed');assert.equal(result.body.result.analysis.requirements.length,5);
 assert.deepEqual(Object.keys(result.body).sort(),['schema_version','job_id','lead_id','operation','input','result','warnings'].sort());
 assert.doesNotMatch(JSON.stringify(result.body),/lease_token|original_text|Bearer/);
 const saved=snapshot(pid).body;
 assert.equal(saved.status,'draft');assert.equal(saved.jobs.length,0);assert.equal(saved.request.rfpArtifactId,null);
 assert.equal(saved.rfpIngestion.artifactId,saved.artifacts[0].id);assert.equal(saved.artifacts[0].kind,'rfp');
 assert.equal(saved.artifacts[0].sizeBytes,Buffer.byteLength(text));
 assert.equal(saved.artifacts[0].sha256,require('node:crypto').createHash('sha256').update(text).digest('hex'));
 assert.deepEqual(stored.get('olivesoft-proposal-private/'+saved.artifacts[0].path),Buffer.from(text));
 const before=storageCalls;
 assert.equal((await upload(pid,text)).http_status,200);assert.equal(storageCalls,before);
 assert.equal((await upload(pid,text+' changed')).http_status,409);assert.equal(storageCalls,before);
 assert.equal((await upload(pid,text,{actor:other})).http_status,404);assert.equal(storageCalls,before);
 assert.equal(snapshot(pid,other).http_status,404);
 sql("UPDATE storage.buckets SET public=true WHERE id='olivesoft-proposal-private' RETURNING to_jsonb(id)");
 assert.equal((await upload(pid,text)).body.code,'STORAGE_NOT_PRIVATE');
 sql("UPDATE storage.buckets SET public=false WHERE id='olivesoft-proposal-private' RETURNING to_jsonb(id)");
 assert.equal((await upload(pid,text,{authResponse:{statusCode:401,body:{}}})).http_status,401);
 assert.equal((await upload(pid,text,{authResponse:{statusCode:200,body:{id:owner,is_anonymous:true}}})).http_status,401);
 assert.equal((await upload(pid,text,{authResponse:{statusCode:503}})).http_status,503);
 const authBefore=authCalls;
 assert.equal((await upload(pid,Buffer.from([0xff]))).http_status,400);
 assert.equal((await upload(pid,'PDF',{headers:{'content-type':'application/pdf','x-rfp-filename':'rfp.pdf'}})).http_status,415);
 assert.equal((await upload(pid,Buffer.alloc(262145))).http_status,413);assert.equal(authCalls,authBefore);
 const failed=create('integration-create-02');
 assert.equal((await upload(failed,text,{storageFailure:true})).http_status,503);
 assert.equal(snapshot(failed).body.rfpIngestion.status,'failed');assert.equal(snapshot(failed).body.artifacts.length,0);
 assert.equal((await upload(failed,text)).http_status,201);assert.equal(snapshot(failed).body.rfpIngestion.attempts,2);
 const malicious=create('integration-create-03');
 const injection=await upload(malicious,fs.readFileSync(path.join(__dirname,'fixtures/rfp/injection.txt')));
 assert.equal(injection.body.result.analysis.requirements.length,1);assert.equal(injection.body.result.analysis.quarantinedSourceIds.length,3);
 const indented=create('integration-indented-01');
 assert.equal((await upload(indented,"## Technical requirements\n\t The bidder's portal must work. ")).http_status,201);
 // Active-lease concurrency, expiry, stale fencing and bounded retries.
 const pending=create('integration-create-04');
 const begin=id=>sql('SELECT public.begin_rfp_ingestion($1::uuid,$2::uuid,$3,$4,$5)',[owner,id,'rfp-key-01','tender.txt',text]);
 const finish=(r,analysis,ok=true)=>sql('SELECT public.finish_rfp_ingestion($1::uuid,$2::uuid,$3::jsonb,$4::boolean)',[r.artifact_id,r.lease_token,analysis===null?null:JSON.stringify(analysis),ok]);
 const lease=begin(pending);assert.equal(begin(pending).body.code,'INGESTION_IN_PROGRESS');
 assert.equal(finish({...lease,lease_token:other},null,false).body.code,'STALE_INGESTION');
 sql("UPDATE proposal_private.rfp_ingestions SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1::uuid RETURNING to_jsonb(id)",[lease.artifact_id]);
 const fresh=begin(pending);assert.notEqual(fresh.lease_token,lease.lease_token);
 assert.equal(finish(lease,null,false).body.code,'STALE_INGESTION');
 assert.equal(finish(fresh,null,false).http_status,503);
 const third=begin(pending);assert.equal(finish(third,null,false).http_status,503);assert.equal(begin(pending).body.code,'RETRY_LIMIT');
 const forged=create('integration-create-05');const reservation=begin(forged);
 const invented=analyzeRfp(text,reservation.artifact_id,'2026-10-15T00:00:00.000Z');invented.sources[0].excerpt='Invented unquoted requirement';
 assert.equal(finish(reservation,invented).body.code,'INVALID_ANALYSIS');assert.equal(snapshot(forged).body.artifacts.length,0);
 const quoteForged=create('integration-create-06');const q=begin(quoteForged);
 const bad=analyzeRfp(text,q.artifact_id,'2026-10-15T00:00:00.000Z');bad.requirements[0].text='Invented requirement';
 assert.equal(finish(q,bad).body.code,'INVALID_ANALYSIS');
 const concurrent=create('integration-create-07');
 const claims=await Promise.all(Array.from({length:8},()=>concurrentSql('SELECT public.begin_rfp_ingestion($1::uuid,$2::uuid,$3,$4,$5)',[owner,concurrent,'rfp-key-01','tender.txt',text])));
 assert.equal(claims.filter(r=>r.proceed===true).length,1);
 assert.equal(claims.filter(r=>r.body?.code==='INGESTION_IN_PROGRESS').length,7);
 const active=claims.find(r=>r.proceed===true);
 const completion=analyzeRfp(text,active.artifact_id,'2026-10-15T00:00:00.000Z');
 const race=await Promise.all([
  concurrentSql('SELECT public.begin_rfp_ingestion($1::uuid,$2::uuid,$3,$4,$5)',[owner,concurrent,'rfp-key-01','tender.txt',text]),
  concurrentSql('SELECT public.finish_rfp_ingestion($1::uuid,$2::uuid,$3::jsonb,true)',[active.artifact_id,active.lease_token,JSON.stringify(completion)])
 ]);
 assert.ok([200,409].includes(race[0].http_status));assert.equal(race[1].http_status,201);
 console.log('PASS: exported workflow + disposable SQL; representative/injection upload, owner denial, replay, SHA-256, storage failure/retry, fencing, retry cap and invented-source rejection. Auth/Storage mocked.');
 const evidenceDir=path.resolve(process.env.OLIVESOFT_TEST_EVIDENCE_DIR || path.join(__dirname,'../../.test-evidence'));
 fs.mkdirSync(evidenceDir,{recursive:true});
 fs.writeFileSync(path.join(evidenceDir,'rfp-sample.json'),JSON.stringify(result.body,null,2)+'\n');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
