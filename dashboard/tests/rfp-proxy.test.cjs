const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const filename=require('node:path').resolve(__dirname,'../lib/rfp-proxy.ts');
const compiled=new Module(filename,module);
compiled._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {rfpProxy}=compiled.exports;
const authorization='Bearer '+'x'.repeat(40);
const connection={origin:'https://n8n.example.test',apiKey:'synthetic-api-key'};
const request=(body,auth=authorization)=>new Request('https://dashboard.example.test/api/proposals/rfp',{method:'POST',headers:{authorization:auth,'content-type':'text/plain','x-proposal-id':'fixture-id','x-rfp-filename':'rfp.txt','idempotency-key':'fixture-key-01','x-owner-id':'forged'},body});
test('disabled and missing individual auth fail before network; actual bytes cap chunked upload',async()=>{
 const never=()=>{throw Error('must not fetch');};
 assert.equal((await rfpProxy(request('RFP'),null,never)).status,503);
 assert.equal((await rfpProxy(request('RFP',''),connection,never)).status,401);
 const oversized=new Request('https://example.test',{method:'POST',headers:{authorization},duplex:'half',body:new ReadableStream({start(c){c.enqueue(new Uint8Array(262144));c.enqueue(new Uint8Array(1));c.close();}})});
 assert.equal((await rfpProxy(oversized,connection,never)).status,413);
});
test('binary transport preserves UTF-8 bytes and forwards only fixed authentication and metadata',async()=>{
 const bytes=Buffer.from('## Objectifs\nModerniser le suivi.\fDeuxième page.');
 const response=await rfpProxy(request(bytes),connection,async(url,init)=>{
  assert.equal(url.toString(),'https://n8n.example.test/webhook/olivesoft/v1/proposals/rfp');
  assert.deepEqual(Buffer.from(init.body),bytes);assert.equal(init.headers['api-key'],connection.apiKey);
  assert.equal(init.headers.authorization,authorization);assert.equal(init.headers['x-owner-id'],undefined);
  assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
  return Response.json({result:{status:'analyzed'}},{status:201});
 });
 assert.equal(response.status,201);assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('service denials preserved; raw errors, invalid JSON and oversized upstream payloads sanitized',async()=>{
 for(const status of [400,401,404,409,413,415,503]) assert.equal((await rfpProxy(request('RFP'),connection,async()=>Response.json({code:'DENIED'},{status}))).status,status);
 for(const fetcher of [async()=>{throw Error('secret');},async()=>new Response('secret',{status:500}),async()=>new Response('<html>secret</html>'),async()=>new Response('x'.repeat(2097153))]) {
  const r=await rfpProxy(request('RFP'),connection,fetcher);assert.equal(r.status,502);assert.deepEqual(await r.json(),{code:'RFP_SERVICE_UNAVAILABLE'});
 }
});
