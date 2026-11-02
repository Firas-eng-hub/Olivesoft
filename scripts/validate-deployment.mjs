// Public configuration only. Rendering produces inactive, credential-free review artifacts, never publication.
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
const file=process.argv[2]; assert.ok(file,'Usage: node scripts/validate-deployment.mjs CONFIG [OUTPUT_DIRECTORY]');
const config=JSON.parse(readFileSync(file,'utf8'));
for(const key of ['n8nOrigin','storageOrigin']){
 const u=new URL(config[key]);assert.equal(u.protocol,'https:');assert.equal(u.origin,config[key]);assert.ok(!u.username&&!u.password);assert.ok(!/example|invalid|localhost/.test(u.hostname));
}
const production=JSON.parse(readFileSync('n8n/deploy/production.json','utf8'));
for(const key of Object.keys(production.workflowIds))assert.match(config.workflowIds[key]??'',/^[A-Za-z0-9]{8,64}$/);
for(const [file,nodeName,target] of [
 ['07_job_runner.json','Run proposal generation','24_accept_and_generate'],
 ['24_accept_and_generate.json','Ingest offer text','17_rfp_ingestion'],
 ['24_accept_and_generate.json','Generate proposal','22_proposal_delivery'],
]){
 const w=JSON.parse(readFileSync('n8n/workflows/'+file,'utf8'));
 assert.equal(w.nodes.find(n=>n.name===nodeName)?.parameters.workflowId?.value,production.workflowIds[target],`Unexpected generation dispatch: ${file}/${nodeName}`);
}
const output=process.argv[3];if(output)mkdirSync(output,{recursive:true});
const map=Object.entries(production.workflowIds).map(([name,id])=>[id,config.workflowIds[name]]);
for(const file of readdirSync('n8n/workflows').filter(f=>f.endsWith('.json'))){
 const source=JSON.parse(readFileSync('n8n/workflows/'+file,'utf8'));
 function walk(v){
  if(typeof v==='string'){
   let result=v.replaceAll(production.n8nOrigin,config.n8nOrigin).replaceAll(production.storageOrigin,config.storageOrigin);
   for(const [from,to] of map)result=result.replaceAll(from,to);
   return result;
  }
  if(Array.isArray(v))return v.map(walk);
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)]));
  return v;
 }
 const w=walk(source);w.active=false;delete w.id;delete w.versionId;delete w.activeVersionId;
 for(const n of w.nodes){
  assert.ok(!n.credentials,`Credential binding leaked in ${file}: ${n.name}`);
  assert.ok(!JSON.stringify(n.parameters).includes('$env'),`Azure-incompatible environment expression in ${file}`);
  if(n.type==='n8n-nodes-base.executeWorkflow'){
   const id=n.parameters.workflowId?.value??n.parameters.workflowId;
   assert.ok(Object.values(config.workflowIds).includes(id),`Unmapped workflow dependency ${file}/${n.name}: ${id}`);
  }
 }
 if(output)writeFileSync(path.join(output,file),JSON.stringify(w,null,2)+'\n');
}
console.log(`Validated ${config.environment} configuration; publication verified: ${config.publicationVerified===true}.`);
