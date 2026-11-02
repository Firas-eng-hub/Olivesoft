const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),path=require('node:path'),ts=require('typescript'),{createHash}=require('node:crypto');
const filename=path.resolve(__dirname,'../lib/proposal-workflow-proxy.ts'),compiled=new Module(filename,module);
compiled._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {proposalWorkflowProxy:proxy}=compiled.exports;
const c={origin:'https://n8n.example.test',apiKey:'synthetic-server-key'},authorization='Bearer '+'a'.repeat(40);
const pid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',aid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const req=(body,auth=authorization)=>new Request('https://dashboard.example.test/api/proposals/workflow',{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify(body)});
const read=(download=false,extra='')=>new Request(`https://dashboard.example.test/api/proposals/${download?'download':'workflow'}?proposalId=${pid}${download?'&artifactId='+aid:''}${extra}`,{headers:{authorization}});
const bytes=Buffer.from('PK\x03\x04synthetic-transport-fixture');
const artifact={id:aid,proposalId:pid,path:`11111111-1111-4111-8111-111111111111/${pid}/1/${aid}`,mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',sizeBytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
artifact.signedUrl=`/object/sign/olivesoft-proposal-private/${artifact.path}?token=synthetic`;
test('delivery transport fails closed for config, identity, malformed commands and team passwords',async()=>{
 const no=()=>{throw Error('no network expected');};
 assert.equal((await proxy(req({}),null,false,no)).status,503);
 assert.equal((await proxy(req({},''),c,false,no)).status,401);
 assert.equal((await proxy(req({operation:'queue',proposalId:pid}),c,false,no)).status,400);
 assert.equal((await proxy(req({operation:'generate',proposalId:'forged'}),c,false,no)).status,400);
 const team=new Request(read().url,{headers:{'x-olivesoft-upload-password':'team'}});
 assert.equal((await proxy(team,c,false,no)).status,401);
 assert.equal((await proxy(req({operation:'generate',proposalId:pid,padding:'x'.repeat(17000)}),c,false,no)).status,413);
});
test('generate/retry retain caller idempotency and genuine status; read drops actor injection',async()=>{
 for(const operation of ['generate','retry']){
 const command={operation,proposalId:pid,idempotencyKey:'delivery-key-01'};
 const response=await proxy(req(command),c,false,async(url,init)=>{
 assert.equal(String(url),'https://n8n.example.test/webhook/olivesoft/v1/proposals/workflow');
 assert.equal(init.headers['api-key'],c.apiKey);assert.equal(init.headers.authorization,authorization);
 assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.deepEqual(JSON.parse(init.body),command);
 return Response.json({state:'running',stage:'content'},{status:202});
 });assert.equal(response.status,202);assert.equal((await response.json()).stage,'content');
 }
 await proxy(read(false,'&ownerId=forged'),c,false,async(url,init)=>{assert.deepEqual(JSON.parse(init.body),{operation:'get',proposalId:pid});return Response.json({code:'NOT_FOUND'},{status:404});});
});
test('private downloads require owner-checked metadata then exact fixed Storage URL and matching digest',async()=>{
 let calls=0;
 const response=await proxy(read(true),c,true,async(url,init)=>{
 if(++calls===1){assert.deepEqual(JSON.parse(init.body),{operation:'download',proposalId:pid,artifactId:aid});return Response.json(artifact);}
 assert.equal(new URL(url).origin,'https://okhntgauzbumgidpuyvx.supabase.co');assert.equal(init.headers,undefined,'No bearer or service key forwarded to signed URL');assert.equal(init.redirect,'error');return new Response(bytes);
 });
 assert.equal(response.status,200);assert.equal(calls,2);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
 assert.equal(response.headers.get('cache-control'),'private, no-store');assert.match(response.headers.get('content-disposition'),/attachment/);
});
test('Canva revisions download from their own revision folder; malformed revisions never reach Storage',async()=>{
 const revised={...artifact,path:artifact.path.replace(`/1/`,'/2/')};revised.signedUrl=`/object/sign/olivesoft-proposal-private/${revised.path}?token=synthetic`;
 let calls=0;const ok=await proxy(read(true),c,true,async()=>++calls===1?Response.json(revised):new Response(bytes));
 assert.equal(ok.status,200);assert.equal(calls,2);
 for(const folder of ['0','01','x','1234567']){
  const bad={...artifact,path:artifact.path.replace('/1/',`/${folder}/`)};bad.signedUrl=`/object/sign/olivesoft-proposal-private/${bad.path}?token=synthetic`;
  let count=0;const response=await proxy(read(true),c,true,async()=>{count++;return Response.json(bad);});
  assert.equal(response.status,502);assert.equal(count,1);
 }
});
test('foreign/nonexistent files stop before Storage and unsafe signing responses never fetch arbitrary URLs',async()=>{
 let calls=0;
 const denied=await proxy(read(true),c,true,async()=>{calls++;return Response.json({code:'NOT_FOUND'},{status:404});});
 assert.equal(denied.status,404);assert.equal(calls,1);
 for(const changes of [{signedUrl:'https://attacker.example/secret'},{signedUrl:artifact.signedUrl.replace('olivesoft-proposal-private','olivesoft-proposals')},{signedUrl:artifact.signedUrl.replace(aid,pid)},{id:pid},{sizeBytes:26214401},{path:'../../secret'},{sha256:'bad'}]){
 let count=0;const response=await proxy(read(true),c,true,async()=>{count++;return Response.json({...artifact,...changes});});
 assert.equal(response.status,502);assert.equal(count,1);
 }
 for(const data of [Buffer.from('PKxxwrong'),Buffer.from('xx'+bytes.subarray(2).toString()),Buffer.concat([bytes,bytes])]){
 let count=0;const response=await proxy(read(true),c,true,async()=>++count===1?Response.json(artifact):new Response(data));assert.equal(response.status,502);
 }
});
test('upstream errors are sanitized; timeouts instruct status refresh without automatic retry',async()=>{
 for(const fetcher of [async()=>{throw Error('SECRET');},async()=>new Response('SECRET',{status:500}),async()=>new Response('<html>SECRET</html>')]){
 const response=await proxy(read(),c,false,fetcher);assert.equal(response.status,502);assert.deepEqual(await response.json(),{code:'WORKFLOW_UNAVAILABLE_REFRESH_STATUS'});
 }
});
test('review GET and selected slide revisions use the authenticated review endpoint only; sending is rejected',async()=>{
 const edit={operation:'revise',proposalId:pid,expectedVersion:'a'.repeat(32),idempotencyKey:'revision-key-01',slideId:'slide-2',title:'Response',body:['Confirm feasibility.']};
 const response=await proxy(req(edit),c,false,async(url,init)=>{
 assert.equal(String(url),'https://n8n.example.test/webhook/olivesoft/v1/proposals/review');assert.deepEqual(JSON.parse(init.body),edit);assert.equal(init.headers.authorization,authorization);return Response.json({saved:true});
 },true);assert.equal(response.status,200);
 await proxy(read(),c,false,async(url,init)=>{assert.equal(new URL(url).pathname,'/webhook/olivesoft/v1/proposals/review');assert.deepEqual(JSON.parse(init.body),{operation:'get',proposalId:pid});return Response.json({matrix:[]});},true);
 assert.equal((await proxy(req({...edit,operation:'send'}),c,false,()=>{throw Error('no network');},true)).status,400);
});

test('PDF downloads validate PDF signature, digest and attachment extension',async()=>{
 const pdf=Buffer.from('%PDF-1.7\nsynthetic transport bytes');
 const meta={...artifact,mimeType:'application/pdf',sizeBytes:pdf.length,sha256:createHash('sha256').update(pdf).digest('hex')};
 let calls=0;const response=await proxy(read(true),c,true,async()=>++calls===1?Response.json(meta):new Response(pdf));
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/pdf');assert.match(response.headers.get('content-disposition'),/\.pdf/);assert.deepEqual(Buffer.from(await response.arrayBuffer()),pdf);
 calls=0;const bad=await proxy(read(true),c,true,async()=>++calls===1?Response.json(meta):new Response(bytes));assert.equal(bad.status,502);
});
