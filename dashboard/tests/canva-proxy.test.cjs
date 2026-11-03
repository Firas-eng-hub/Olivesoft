const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),path=require('node:path'),ts=require('typescript');
// Use the existing compiler; no test framework or production dependency added.
const filename=path.resolve(__dirname,'../lib/canva-proxy.ts'),compiled=new Module(filename,module);
compiled._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {canvaProxy,canvaStatus}=compiled.exports;
const c={origin:'https://n8n.example.test',apiKey:'synthetic-server-key'},pid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ready={state:'ready',remoteChanged:false,remoteKnown:true,designCurrent:true,editUrl:'https://www.canva.com/design/DAF1/edit',editUrlVerifiedAt:'2026-11-02T10:00:00Z',lastSyncedAt:null,errorCode:null,current:{revision:1,source:'generated'}};
const unexpected=()=>{throw Error('must not fetch');};

test('fails closed before any upstream call when unconfigured or malformed',async()=>{
 assert.equal((await canvaProxy({operation:'get',proposalId:pid},null,unexpected)).status,503);
 for(const command of [{operation:'delete',proposalId:pid},{operation:'get',proposalId:'../x'},{operation:'open',proposalId:pid},{operation:'sync',proposalId:pid,idempotencyKey:'short'},{operation:'get',proposalId:pid,idempotencyKey:'not-for-get-1'},{operation:'check',proposalId:pid,idempotencyKey:'not-for-check-1'}])
  assert.equal((await canvaProxy(command,c,unexpected)).status,400);
});
test('posts to the production canva webhook with the server key and workspace bearer only',async()=>{
 const command={operation:'open',proposalId:pid,idempotencyKey:'open-key-0001'};
 const response=await canvaProxy(command,c,async(url,init)=>{
  assert.equal(url.toString(),'https://n8n.example.test/webhook/olivesoft/v1/proposals/canva');
  assert.equal(init.headers['api-key'],c.apiKey);assert.match(init.headers.authorization,/^Bearer workspace-/);
  assert.equal(init.redirect,'error');assert.deepEqual(JSON.parse(init.body),command);
  return Response.json({...ready,state:'importing',editUrl:null},{status:202});
 });
 assert.equal(response.status,202);assert.equal((await response.json()).state,'importing');
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('only verified https Canva design links and known fields reach the browser',async()=>{
 assert.equal(canvaStatus(ready).editUrl,ready.editUrl);
 for(const editUrl of ['http://www.canva.com/design/DAF1/edit','https://www.canva.com.evil.test/design/x','https://evil.test/design/x','javascript:alert(1)','https://www.canva.com/login'])
  assert.equal(canvaStatus({...ready,editUrl}).editUrl,null);
 assert.equal(canvaStatus({...ready,state:'hacked'}),null);
 const filtered=canvaStatus({...ready,secret:'x',errorCode:'provider said <b>'});
 assert.equal(filtered.secret,undefined);assert.equal(filtered.errorCode,null);
 assert.deepEqual(canvaStatus({...ready,current:{revision:2,source:'canva'}}).current,{revision:2,source:'canva'});
});
test('n8n codes pass through sanitized; unexpected upstream answers become one generic error',async()=>{
 const busy=await canvaProxy({operation:'sync',proposalId:pid,idempotencyKey:'sync-key-0001'},c,async()=>Response.json({code:'CANVA_BUSY'},{status:409}));
 assert.equal(busy.status,409);assert.deepEqual(await busy.json(),{code:'CANVA_BUSY'});
 for(const fetcher of [async()=>{throw Error('SECRET');},async()=>new Response('SECRET',{status:500}),async()=>new Response('<html>SECRET</html>'),async()=>Response.json({state:'weird'})]){
  const response=await canvaProxy({operation:'get',proposalId:pid},c,fetcher);
  assert.equal(response.status,502);assert.deepEqual(await response.json(),{code:'CANVA_UNAVAILABLE'});
 }
});
test('check passes the remote-change flag through and needs no idempotency key', async () => {
 const seen=[];
 const run=body=>canvaProxy({operation:'check',proposalId:pid},c,async(url,init)=>{seen.push(JSON.parse(init.body));return Response.json({...ready,...body});});
 assert.equal((await (await run({remoteChanged:true})).json()).remoteChanged,true);
 assert.equal((await (await run({remoteChanged:'yes'})).json()).remoteChanged,false,'only a real boolean counts');
 assert.equal((await (await run({})).json()).remoteChanged,false);
 assert.equal((await (await run({remoteKnown:'yes'})).json()).remoteKnown,false,'only a real boolean counts');
 assert.deepEqual(seen[0],{operation:'check',proposalId:pid});
});
