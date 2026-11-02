const test=require('node:test'),assert=require('node:assert/strict');
const {load,n8nServer}=require('./dashboard_loader.cjs');
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const metadata={title:'Valid tender',organization:'Agency',summary:'',deadline:null};
const req=(body,key='upload-test-0001')=>new Request('https://dashboard.test/api/tenders/uploads',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key},body:JSON.stringify(body)});
const payload=size=>({filename:'tender.txt',mime:'text/plain',size,sha256:'a'.repeat(64),meta:metadata});
test('initiation transports metadata only at both sides of 4.5 MB and exactly 10 MiB',async()=>{
 for(const size of [100,5*1024*1024,10*1024*1024]){
  const {tenderUpload}=load('lib/tender-upload.ts',{'@/lib/n8n-server':n8nServer({request:async(origin,key,path,init)=>{
   assert.equal(path,'olivesoft/v1/tenders/uploads/initiate');assert.ok(init.body.length<1024);
   assert.equal(JSON.parse(init.body).request.size,size);
   return {uploadId:id,signedUrl:`https://project.supabase.co/storage/v1/object/upload/sign/bucket/intents/${id}/source?token=capability`,expiresAt:'2026-12-01'};
  }})});
  assert.equal((await tenderUpload(req(payload(size)),'initiate')).status,200);
 }
});
test('invalid sizes, arbitrary completion paths and unauthenticated initiation never call n8n',async()=>{
 const unexpected=async()=>{throw Error('must not fetch')};
 const route=load('lib/tender-upload.ts',{'@/lib/n8n-server':n8nServer({request:unexpected})}).tenderUpload;
 assert.equal((await route(req(payload(10485761)),'initiate')).status,413);
 assert.equal((await route(req(payload(0)),'initiate')).status,413);
 assert.equal((await route(req({uploadId:id,path:'another/source'}),'complete')).status,400);
 assert.equal((await route(req({uploadId:'../path'}),'complete')).status,400);
 const denied=load('lib/tender-upload.ts',{'@/lib/n8n-server':n8nServer({authorized:false,request:unexpected})}).tenderUpload;
 assert.equal((await denied(req(payload(100)),'initiate')).status,401);
});
test('browser uploads bytes only to capability URL and completes with the original upload ID',async()=>{
 const {uploadTender}=load('lib/tender-upload-client.ts');
 for(const size of [100,5*1024*1024,10485760]){
  let uploaded=false;const file=new File([Buffer.alloc(size,65)],'tender.txt',{type:'text/plain'});
  const result=await uploadTender(file,{...metadata,deadline:''},'stable-key',async(path,init)=>{
   const b=JSON.parse(init.body);assert.ok(init.body.length<1024);
   if(path.endsWith('/complete')){assert.ok(uploaded);assert.deepEqual(b,{uploadId:id});return {leadId:'original-lead',jobId:'original-job'};}
   assert.equal(b.size,size);assert.match(b.sha256,/^[a-f0-9]{64}$/);return {uploadId:id,signedUrl:'https://project.supabase.co/capability'};
  },async(url,init)=>{assert.equal(url,'https://project.supabase.co/capability');assert.equal(init.body,file);assert.equal(init.credentials,'omit');assert.equal(init.headers['x-upsert'],'false');assert.ok(!init.headers['x-olivesoft-upload-password']);uploaded=true;return new Response('',{status:200});});
  assert.equal(result.leadId,'original-lead');
 }
});
test('upload retry recovers an existing immutable object through completion verification',async()=>{
 const {uploadTender}=load('lib/tender-upload-client.ts');
 const r=await uploadTender(new File(['body'],'tender.txt',{type:'text/plain'}),{...metadata,deadline:''},'stable-key',async(path)=>path.endsWith('/complete')?{leadId:'same-lead',jobId:'same-job'}:{uploadId:id,signedUrl:'https://project.supabase.co/cap'},async()=>new Response('',{status:409}));
 assert.equal(r.jobId,'same-job');
});
