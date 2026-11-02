const test=require('node:test'),assert=require('node:assert/strict');
const {load,n8nServer,UpstreamError}=require('./dashboard_loader.cjs');
test('acceptance keeps known conflict codes and never invents an assessment warning for other conflicts',async()=>{
 for(const code of ['NOT_ASSESSED','CANDIDATE_CONFLICT','KEY_CONFLICT','GENERATION_IN_PROGRESS','FUTURE_CONFLICT']){
  const route=load('app/api/opportunities/accept/route.ts',{'@/lib/n8n-server':n8nServer({request:async()=>{const e=new UpstreamError(409);e.code=code;throw e;}})}).POST;
  const r=await route(new Request('https://dashboard.test/api/opportunities/accept',{method:'POST',body:JSON.stringify({leadId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})}));
  assert.equal(r.status,409);const b=await r.json();assert.equal(b.code,code);
  if(code!=='NOT_ASSESSED')assert.doesNotMatch(b.error,/assessment/);
 }
});
