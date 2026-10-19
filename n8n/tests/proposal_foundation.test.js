const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const workflow = JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/16_proposal_foundation.json')));
const run = (name, env) => new Function(...Object.keys(env), workflow.nodes.find(n=>n.name===name).parameters.jsCode)(...Object.values(env))[0].json;
const token = 'Bearer '+ 'a'.repeat(40);
const command = () => ({operation:'create',input:{idempotencyKey:'test-key-01',request:{schemaVersion:1,title:'Synthetic',clientName:'Buyer',bidderName:'Bidder',language:'en',desiredSlideCount:10,templateVersion:'unapproved-v1',instructions:'',rfpArtifactId:null}}});
const request = c => run('Validate request',{$json:{headers:{authorization:token},body:c}});
test('validates phase 1 request and rejects owner/state injection and unsupported ingestion',()=>{
 assert.equal(request(command()).valid,true);
 for (const mutate of [c=>c.ownerId='forged',c=>c.input.ownerId='forged',c=>c.input.request.status='completed',c=>c.input.request.desiredSlideCount=0,c=>c.input.request.rfpArtifactId='11111111-1111-4111-8111-111111111111',c=>delete c.input.request.title]) {
  const c=command();mutate(c);assert.equal(request(c).http_status,400);
 }
 assert.equal(request({operation:'finish',input:{}}).http_status,400);
 assert.equal(request({operation:'list',input:{limit:101,offset:0}}).http_status,400);
 assert.equal(request({operation:'get',input:{proposalId:'bad'}}).http_status,400);
 assert.equal(request({...command(),input:{...command().input,request:{...command().input.request,instructions:'a'.repeat(17000)}}}).http_status,413);
});
test('missing bearer fails and identity comes only from successful Auth response',()=>{
 assert.equal(run('Validate request',{$json:{body:command()}}).http_status,401);
 const verified = $json => run('Validate verified identity',{$json,$:()=>({first:()=>({json:{command:command()}})})});
 const id='11111111-1111-4111-8111-111111111111';
 assert.equal(verified({statusCode:200,body:{id,is_anonymous:false}}).actor,id);
 assert.equal(verified({statusCode:401,body:{id,is_anonymous:false}}).http_status,401);
 assert.equal(verified({statusCode:200,body:{id,is_anonymous:true}}).http_status,401);
 assert.equal(verified({statusCode:200,body:{id}}).valid,false);
 assert.equal(verified({error:{message:'upstream secret'}}).http_status,503);
});
test('export is credential-free, inactive, import-free, fail closed and response paths connected',()=>{
 assert.equal(workflow.active,false);assert.deepEqual(workflow.pinData,{});
 for (const n of workflow.nodes) {
  assert.equal(n.credentials,undefined);
  if(n.type.endsWith('.code'))assert.doesNotMatch(n.parameters.jsCode,/require\(|\bimport\s/);
 }
 for(const name of ['Valid request?','Verified user?'])assert.equal(workflow.connections[name].main[1][0].node,'Respond');
 assert.equal(workflow.settings.saveDataErrorExecution,'none');
 assert.equal(workflow.settings.saveDataSuccessExecution,'none');
 const identity=workflow.nodes.find(n=>n.name==='Workspace identity');
 assert.ok(identity.type.endsWith('.code'));
 assert.deepEqual(new Function(identity.parameters.jsCode)()[0].json,{statusCode:200,body:{id:'00000000-0000-4000-8000-000000000001',is_anonymous:false}});
 assert.equal(run('Format service response',{$json:{error:{message:'SQL secret'}}}).body.code,'PERSISTENCE_UNAVAILABLE');
 const source=fs.readFileSync(path.join(__dirname,'../contracts/proposal-validation.js'),'utf8');
 assert.ok(workflow.nodes.find(n=>n.name==='Validate request').parameters.jsCode.startsWith(source));
});
