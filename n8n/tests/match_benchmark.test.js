const test=require('node:test'),assert=require('node:assert/strict');
const {matchMetrics}=require('../contracts/match-metrics');
const {loadFixtures,runMatching,localUrl,oneOffWorkflow,recommend}=require('../scripts/match_benchmark');
const tenders=loadFixtures();
test('source fixtures retain all 24 labels and mandatory false benchmark requirements',async()=>{
 assert.equal(tenders.length,3);assert.equal(tenders.reduce((n,t)=>n+t.requirements.length,0),24);
 const created=[],deleted=[];
 const adapter={disposable:true,createLead:async l=>created.push(l),match:async()=>{},readLead:async()=>({}),deleteLeads:async(ids,ns)=>deleted.push({ids,ns})};
 const r=await runMatching(adapter,tenders,{}, {strategy:'dense',top_k:5},'run-one');
 assert.equal(r.metrics.unknown_rate,1);assert.equal(created.length,3);
 assert.ok(created.every(l=>l.status==='researched'&&l.is_test&&l.extracted.requirements.every(r=>r.mandatory===false&&r.quote===r.label&&r.kind==='skill')));
 assert.deepEqual(deleted[0].ids,created.map(l=>l.id));assert.equal(deleted[0].ns,'codex-match:run-one');
});
test('finally cleans only this run on matching or ambiguous creation failures',async()=>{
 const deleted=[],created=[];
 const adapter={disposable:true,createLead:async l=>{created.push(l);throw Error('ambiguous transport failure');},deleteLeads:async(ids,ns)=>deleted.push({ids,ns})};
 await assert.rejects(runMatching(adapter,tenders,{}, {},'failure-run'),/transport/);
 assert.deepEqual(deleted,[{ids:[created[0].id],ns:'codex-match:failure-run'}]);
 await assert.rejects(runMatching({...adapter,disposable:false},tenders,{},{}),/disposable/);
});
test('confusion, macro-F1, unknowns and mapped evidence handle missing labels and duplicates',()=>{
 const small=[{tender_id:'T',expected_coverage_pct:50,requirements:[{id:'R1',expected_class:'supported',supporting_docs:['C01','C02']},{id:'R2',expected_class:'partial',supporting_docs:['P01']},{id:'R3',expected_class:'unsupported',supporting_docs:[]}]}];
 const p=[{tender_id:'T',coverage:40,requirement_judgments:[{requirement_id:'R-01',status:'supported',evidence_match_ids:['m1','m2','m3']},{requirement_id:'R-02',status:'partial',selected_document_ids:['p1']}],matches:[{id:'m1',document_id:'c1v2'},{id:'m2',document_id:'c1v2'},{id:'m3',document_id:'missing'}]}];
 const r=matchMetrics(small,p,{C01:['c1v2'],P01:['p1']});
 assert.equal(r.accuracy,2/3);assert.equal(r.macro_f1,2/3);assert.equal(r.unknown_rate,1/3);
 assert.equal(r.evidence_precision,2/3);assert.equal(r.evidence_recall,2/3);assert.deepEqual(r.unmapped_document_ids,['missing']);assert.equal(r.tenders[0].coverage_error_pct,-10);
 assert.equal(r.confusion.unsupported.unknown,1);
 assert.equal(matchMetrics([],[],{}).accuracy,0);assert.equal(matchMetrics(small,[],{}).evidence_precision,0);
 assert.throws(()=>matchMetrics(small,p,{C01:['same'],C02:['same']}),/Ambiguous/);
});
test('safe defaults and loopback-only bridge never target shared services',()=>{
 for(const u of ['https://example.com','http://127.0.0.1.evil.test','file:///tmp/x','http://user:pass@localhost'])assert.throws(()=>localUrl(u));
 assert.equal(localUrl('http://localhost:5678').hostname,'localhost');
 assert.throws(()=>oneOffWorkflow(undefined,'isolated-04'),/Invalid/);
 const w=oneOffWorkflow('isolated-05','isolated-04');assert.equal(w.active,false);assert.ok(w.nodes.every(n=>!n.credentials));
 assert.equal(recommend([]).strategy,'dense');assert.equal(recommend([]).top_k,5);assert.equal(recommend([]).score_threshold,null);
});
