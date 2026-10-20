const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
class UpstreamError extends Error { constructor(status){super('internal detail');this.status=status;} }
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function route({configured=true,authorized=true,upstream=async()=>({pipeline_included:true})}={}) {
  const filename=path.resolve(__dirname,'../app/api/opportunities/pipeline/route.ts'),m=new Module(filename,module);
  m.require=(name)=>name==='@/lib/n8n-server'?{n8nConfig:()=>configured?{origin:'https://n8n.example',apiKey:'server-only',teamPassword:'synthetic'}:null,authorized:()=>authorized,n8nRequest:upstream,N8nRequestError:UpstreamError}:require(name);
  m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
  return m.exports.POST;
}
const request=body=>new Request('https://dashboard.example/api/opportunities/pipeline',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
test('pipeline proxy requires configuration/authentication and rejects forged policy inputs',async()=>{
  const unexpected=()=>{throw Error('must not call upstream');};
  assert.equal((await route({configured:false,upstream:unexpected})(request({candidateId:id}))).status,503);
  assert.equal((await route({authorized:false,upstream:unexpected})(request({candidateId:id}))).status,401);
  for(const body of [null,[],{candidateId:'invalid'},{candidateId:id,fitScore:100},{candidateId:id,accepted:true}])
    assert.equal((await route({upstream:unexpected})(request(body))).status,400);
});
test('pipeline action sends only candidate identity and returns persisted membership without acceptance',async()=>{
  let calls=0;
  const response=await route({upstream:async(origin,key,endpoint,init)=>{
    calls++;assert.equal(key,'server-only');assert.equal(endpoint,'olivesoft/v1/opportunities/pipeline');
    assert.deepEqual(JSON.parse(init.body),{candidate_id:id});
    return {lead_id:id,pipeline_included:true,already_added:false};
  }})(request({candidateId:id}));
  assert.equal(calls,1);assert.equal(response.status,200);assert.equal((await response.json()).pipeline_included,true);
  assert.equal(response.headers.get('cache-control'),'no-store');
});
test('upstream conflicts, missing notices and failures produce useful safe errors',async()=>{
  for(const [upstreamStatus,expected] of [[409,409],[404,404],[500,502]]){
    const response=await route({upstream:async()=>{throw new UpstreamError(upstreamStatus);}})(request({candidateId:id}));
    assert.equal(response.status,expected);assert.equal(JSON.stringify(await response.json()).includes('internal detail'),false);
  }
});
