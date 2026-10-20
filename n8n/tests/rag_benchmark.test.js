const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {benchmarkQueries,documentMap,scoreRetrieval,thresholdCandidate}=require('../scripts/rag_benchmark');
const root=path.join(__dirname,'../../fixtures/corpus/labels');
const labels=JSON.parse(fs.readFileSync(path.join(root,'queries.json'))),manifest=JSON.parse(fs.readFileSync(path.join(root,'corpus_manifest.json'))),mapping=documentMap(manifest);
const w=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/11_rag_evaluation.json')));
const run=(name,env)=>new Function(...Object.keys(env),w.nodes.find(n=>n.name===name).parameters.jsCode)(...Object.values(env));
test('generated benchmark consumes labels, covers all CVs and new families, and keeps negatives',()=>{
 const q=run('Build labelled FR EN queries',{$input:{first:()=>({json:{}})}}).map(i=>i.json);
 assert.deepEqual(q,benchmarkQueries(labels,mapping));
 const primary=new Set(q.flatMap(x=>x.context.must_appear));
 for(const f of manifest.files.filter(f=>f.version==='v1'&&['cv','client','tool'].includes(f.asset_type)))assert.ok(primary.has(f.id),f.id);
 assert.equal(q.filter(x=>!x.context.relevant.length).length,labels.no_match.length);
 assert.equal(new Set(q.map(x=>x.context.query_id)).size,q.length);
 assert.ok(q.find(x=>x.context.query_id==='Q01').context.relevant.includes('C19'));
});
test('document ranking deduplicates chunks and measures secondary relevance, precision, recall, nDCG and MRR',()=>{
 const rows=[{context:{query_id:'positive',language:'en',must_appear:['a'],relevant:['a','b'],document_map:{a:['doc-a'],b:['doc-b']}},result:{documents:[{document_id:'doc-b',score:.8},{document_id:'doc-b',score:.8},{document_id:'noise',score:.7},{document_id:'doc-a',score:.6}]}},
 {context:{query_id:'negative',relevant:[],must_appear:[],document_map:{}},result:{documents:[{document_id:'x',score:.55}]}}];
 const r=scoreRetrieval(rows,2);
 assert.equal(r.hit_at_1,1);assert.equal(r.hit_at_5,1);assert.equal(r.mrr,1);assert.equal(r.precision_at_5,.4);assert.equal(r.recall_at_5,1);
 assert.equal(r.ndcg_at_5,Math.round((1+.5)/(1+1/Math.log2(3))*1e6)/1e6);
 assert.equal(r.max_top_score_negative,.55);assert.equal(r.queries[0].returned_document_ids.length,3);
 assert.throws(()=>scoreRetrieval(rows,3),/Incomplete/);
 assert.throws(()=>scoreRetrieval([rows[0],rows[0]],2),/Incomplete/);
});
test('empty predictions and negative-only sets have finite zero metrics',()=>{
 assert.equal(scoreRetrieval([],0).mrr,0);assert.equal(scoreRetrieval([],0).gate_passed,false);
 const rows=benchmarkQueries(labels,mapping).map(e=>({...e,result:{documents:[]}}));
 const generated=run('Score retrieval',{$input:{all:()=>rows.map(json=>({json}))},$execution:{id:'offline'}})[0].json;
 assert.equal(generated.result.mrr,0);assert.equal(generated.result.recall_at_5,0);assert.deepEqual(generated.warnings,['RAG_GATE_FAILED']);
});
test('threshold remains disabled on overlap, missing hits or insufficient data',()=>{
 const row=(id,relevant,score)=>({context:{relevant,document_map:{a:['a']}},result:{documents:[{document_id:id,score}]}});
 const p=row('a',['a'],.7),n=row('noise',[],.5);
 assert.equal(thresholdCandidate([p,n]).enabled,true);
 assert.equal(thresholdCandidate([p,row('noise',[],.8)]).enabled,false);
 assert.equal(thresholdCandidate([p]).enabled,false);
 assert.equal(thresholdCandidate([row('noise',['a'],.9),n]).enabled,false);
});
