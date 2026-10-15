const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
// Use the existing compiler; no test framework or production dependency added.
const filename = require('node:path').resolve(__dirname,'../lib/proposal-proxy.ts');
const compiled = new Module(filename,module);
compiled._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const { proposalProxy } = compiled.exports;
const connection={origin:'https://n8n.example.test',apiKey:'synthetic-server-key'};
const authorization='Bearer '+ 'x'.repeat(40);
const req=(body,auth=authorization)=>new Request('https://dashboard.example.test/api/proposals',{method:'POST',headers:{'content-type':'application/json',authorization:auth},body:JSON.stringify(body)});
test('disabled/missing auth fail closed before any upstream call',async()=>{
 const unexpected=()=>{throw Error('must not fetch');};
 assert.equal((await proposalProxy(req({}),null,unexpected)).status,503);
 assert.equal((await proposalProxy(req({},''),connection,unexpected)).status,401);
});
test('transports to production webhook with server key and user token, preserving persisted response',async()=>{
 const command={operation:'create',input:{idempotencyKey:'test-key-01',request:{title:'Synthetic'}}};
 const response=await proposalProxy(req(command),connection,async(url,init)=>{
  assert.equal(url.toString(),'https://n8n.example.test/webhook/olivesoft/v1/proposals');
  assert.equal(init.headers['api-key'],connection.apiKey);assert.equal(init.headers.authorization,authorization);
  assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.deepEqual(JSON.parse(init.body),command);
  return Response.json({id:'persisted-id',status:'draft',jobs:[],artifacts:[]},{status:201});
 });
 assert.equal(response.status,201);assert.equal((await response.json()).status,'draft');
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('list and read proxy only explicit request parameters; team password cannot replace bearer',async()=>{
 const r=new Request('https://dashboard.example.test/api/proposals?id=some-id&ownerId=forged',{headers:{authorization}});
 const result=await proposalProxy(r,connection,async(url,init)=>{
  assert.deepEqual(JSON.parse(init.body),{operation:'get',input:{proposalId:'some-id'}});
  return Response.json({code:'NOT_FOUND'},{status:404});
 });
 assert.equal(result.status,404);
 const list=new Request('https://dashboard.example.test/api/proposals?limit=10&offset=20',{headers:{authorization}});
 await proposalProxy(list,connection,async(url,init)=>{
  assert.deepEqual(JSON.parse(init.body),{operation:'list',input:{limit:10,offset:20}});
  return Response.json({items:[]});
 });
 const team=new Request('https://dashboard.example.test/api/proposals',{headers:{'x-olivesoft-upload-password':'team'}});
 assert.equal((await proposalProxy(team,connection)).status,401);
});
test('rejects oversized body, sanitizes network/upstream failures and preserves auth denial',async()=>{
 assert.equal((await proposalProxy(req({instructions:'x'.repeat(17000)}),connection)).status,413);
 const denied=await proposalProxy(req({}),connection,async()=>Response.json({code:'UNAUTHORIZED'},{status:401}));
 assert.equal(denied.status,401);
 for(const fetcher of [async()=>{throw Error('secret provider details');},async()=>new Response('secret SQL error',{status:500}),async()=>new Response('<html>secret</html>',{status:200}),async()=>new Response('x'.repeat(2*1024*1024+1))]) {
  const response=await proposalProxy(req({}),connection,fetcher);
  assert.equal(response.status,502);assert.deepEqual(await response.json(),{code:'PROPOSAL_SERVICE_UNAVAILABLE'});
 }
});
