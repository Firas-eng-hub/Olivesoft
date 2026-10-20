const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {ASSET_TYPES,validateSearch,searchRequest,searchResults,keywordsFor}=require('../scripts/rag_search');
const vector=Array(768).fill(.01),env=input=>validateSearch({input:{query:'Find Power BI dashboards',...input}});
const point=(id,type,score)=>({id,score,payload:{document_id:id,asset_type:type,title:id,source:'supabase_storage',source_bucket:'olivesoft-knowledge',source_path:type+'/1/x.pdf',text:'Synthetic evidence'}});
test('default dense input and result envelope preserve existing field shape',()=>{
 const e=env({});assert.deepEqual(e.input,{query:'Find Power BI dashboards',top_k:5,asset_type:null});
 const r=searchRequest(e.input,vector);assert.equal(r.suffix,'');assert.deepEqual(r.body,{query:vector,filter:{must:[{key:'source',match:{value:'supabase_storage'}}]},limit:15,with_payload:true});
 const result=searchResults(e,{result:{points:[point('x','cv',.8),point('x','cv',.7)]}});
 assert.deepEqual(Object.keys(result),Object.keys(e));assert.equal(result.result.documents.length,1);
 assert.deepEqual(Object.keys(result.result.documents[0]),['document_id','asset_type','title','source_bucket','source_path','section','excerpt','score']);
});
test('client/tool filters, k10 and invalid input fail explicitly',()=>{
 for(const asset_type of ASSET_TYPES)assert.deepEqual(searchRequest(env({asset_type,top_k:10}).input,vector).body.filter.must[1],{key:'asset_type',match:{value:asset_type}});
 for(const input of [{strategy:'invented'},{asset_type:'file'},{top_k:6},{query:'x'},{top_k:11}])assert.throws(()=>env(input),/Invalid/);
 assert.throws(()=>searchRequest(env({}).input,[0]),/embedding/);
 assert.throws(()=>searchRequest(env({}).input,Array(768).fill(NaN)),/embedding/);
});
test('balanced batch uses comparable cosine scores and quotas, backfills absent families',()=>{
 const e=env({strategy:'balanced'}),r=searchRequest(e.input,vector);
 assert.equal(r.suffix,'/batch');assert.equal(r.body.searches.length,5);
 const cv=Array.from({length:8},(_,i)=>point('cv'+i,'cv',.99-i*.01));
 const others=ASSET_TYPES.slice(1).map((type,i)=>point(type,type,.8-i*.1));
 const result=searchResults(e,{result:[{points:cv},...others.map(p=>({points:[p]}))]});
 assert.equal(result.result.documents.length,5);assert.deepEqual(new Set(result.result.documents.map(d=>d.asset_type)),new Set(ASSET_TYPES));
 const absent=searchResults(e,{result:[{points:cv},{points:[others[0]]},{points:[]},{points:[]},{points:[]}]});
 assert.equal(absent.result.documents.length,5);
});
test('hybrid RRF combines dense and keyword-filtered dense prefetch without requiring sparse vectors',()=>{
 const r=searchRequest(env({strategy:'hybrid'}).input,vector);
 assert.deepEqual(r.body.query,{fusion:'rrf'});assert.equal(r.body.prefetch.length,2);
 assert.equal(r.body.prefetch[0].limit,20);assert.equal(r.body.prefetch[1].limit,20);
 assert.ok(r.body.prefetch[1].filter.must.at(-1).match.any.includes('power bi'));
 assert.deepEqual(keywordsFor('avec pour dans'),[]);
 const e=env({query:'avec pour dans',strategy:'hybrid'}),fallback=searchRequest(e.input,vector);
 assert.deepEqual(fallback.body.query,vector);
 assert.ok(searchResults(e,{result:{points:[]}}).warnings.includes('HYBRID_EMPTY_KEYWORDS_DENSE_FALLBACK'));
});
test('generated workflow code builds the tested request and result for each strategy',()=>{
 const w=JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../workflows/04_rag_search.json')));
 const run=(name,args)=>new Function(...Object.keys(args),w.nodes.find(n=>n.name===name).parameters.jsCode)(...Object.values(args));
 for(const strategy of ['dense','balanced','hybrid']){
  const e=env({strategy}),lookup=()=>({item:{json:e}});
  assert.deepEqual(run('Build Qdrant request',{$:lookup,$json:{embedding:{values:vector}}}).json,searchRequest(e.input,vector));
  assert.deepEqual(run('Return document results',{$:lookup,$json:{result:{points:[point('x','tool',.9)]}}}).json,searchResults(e,{result:{points:[point('x','tool',.9)]}}));
 }
});
