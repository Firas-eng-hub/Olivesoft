// Offline workflow-11 generator and pure document-level retrieval metrics.
const fs = require('node:fs'), path = require('node:path');
const CORPUS = path.join(__dirname, '../../fixtures/corpus');
function documentMap(manifest) {
  return Object.fromEntries(manifest.files.filter(f => f.version === 'v1').map(f => [f.id,
    [f.id, path.basename(f.file, '.pdf').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')]]));
}
function benchmarkQueries(labels, mapping, config = {}) {
  const {strategy = 'dense', top_k = 5} = config;
  if (!['dense','balanced','hybrid'].includes(strategy) || ![5,10].includes(top_k)) throw Error('Invalid ablation');
  return [...labels.queries, ...labels.no_match].map(q => ({schema_version: 1, job_id: null, lead_id: null,
    operation: 'rag_search', context: {query_id: q.id, language: q.language,
      expected_document_id: q.must_appear?.[0] ? (Array.isArray(mapping[q.must_appear[0]])?mapping[q.must_appear[0]][0]:mapping[q.must_appear[0]]) ?? null : null,
      must_appear: q.must_appear ?? [], relevant: [...new Set([...(q.must_appear ?? []), ...(q.also_relevant ?? [])])], document_map: mapping},
    input: {query: q.query, top_k, asset_type: null, strategy}, result: null, warnings: []}));
}
function scoreRetrieval(rows, expectedCount) {
  if (rows.length !== expectedCount || new Set(rows.map(r => r.context?.query_id)).size !== rows.length) throw Error('Incomplete labelled benchmark');
  const mean = a => a.length ? a.reduce((s,x) => s+x,0)/a.length : 0;
  const round = n => Math.round(n*1e6)/1e6;
  const results = rows.map(r => {
    const context=r.context ?? {}, relevant=new Set(context.relevant ?? []), must=new Set(context.must_appear ?? []);
    const aliases=new Map(Object.entries(context.document_map ?? {}).flatMap(([label,ids]) => (Array.isArray(ids)?ids:[ids]).map(id=>[String(id),label])));
    const docs=r.result?.documents ?? [], ids=[...new Set(docs.map(d => aliases.get(String(d.document_id)) ?? String(d.document_id)))];
    const top=ids.slice(0,5), rank=ids.findIndex(id=>relevant.has(id))+1, hits=top.filter(id=>relevant.has(id)).length;
    const dcg=top.reduce((s,id,i)=>s+(relevant.has(id)?1/Math.log2(i+2):0),0);
    const ideal=Array.from({length:Math.min(5,relevant.size)},(_,i)=>1/Math.log2(i+2)).reduce((s,n)=>s+n,0);
    return {query_id:context.query_id,language:context.language,negative:!relevant.size,relevant:[...relevant],
      returned_document_ids:ids,rank,hit_at_1:rank===1,hit_at_5:rank>0&&rank<=5,
      must_hit_at_5:top.some(id=>must.has(id)),precision_at_5:hits/5,recall_at_5:relevant.size?hits/relevant.size:0,
      ndcg_at_5:ideal?dcg/ideal:0,top_score:Number(docs[0]?.score??0)};
  });
  const pos=results.filter(r=>!r.negative),neg=results.filter(r=>r.negative);
  const metric=(key)=>round(mean(pos.map(r=>Number(r[key]))));
  const metrics={labelled_queries:pos.length,negative_queries:neg.length,hits:pos.filter(r=>r.hit_at_5).length,
    hit_at_1:metric('hit_at_1'),hit_at_5:metric('hit_at_5'),must_hit_at_5:metric('must_hit_at_5'),
    mrr:round(mean(pos.map(r=>r.rank?1/r.rank:0))),precision_at_5:metric('precision_at_5'),
    recall_at_5:metric('recall_at_5'),ndcg_at_5:metric('ndcg_at_5'),
    max_top_score_negative:Math.max(0,...neg.map(r=>r.top_score)),negative_top_scores:neg.map(r=>({query_id:r.query_id,score:r.top_score})),
    misses:pos.filter(r=>!r.must_hit_at_5).map(r=>r.query_id)};
  return {...metrics,gate_passed:!!pos.length&&metrics.must_hit_at_5>=0.8,queries:results};
}
function thresholdCandidate(rows) {
  // Only calibrate within one score space, from actual query responses.
  const positive=rows.filter(r=>r.context.relevant.length),negative=rows.filter(r=>!r.context.relevant.length);
  const scores=[];
  for(const row of positive) {
    const relevant=new Set(row.context.relevant.flatMap(label=>row.context.document_map[label]??[]));
    const found=(row.result?.documents??[]).filter(d=>relevant.has(d.document_id));
    if(!found.length)return {enabled:false,reason:'A positive query has no relevant returned hit'};
    scores.push(...found.map(d=>d.score));
  }
  const negativeScores=negative.flatMap(r=>(r.result?.documents??[]).map(d=>d.score));
  if(!scores.length||!negativeScores.length||!negative.length||[...scores,...negativeScores].some(x=>!Number.isFinite(x)))return {enabled:false,reason:'Insufficient calibration data'};
  const minRelevant=Math.min(...scores),maxNegative=Math.max(-Infinity,...negativeScores);
  return minRelevant>maxNegative ? {enabled:true,score_threshold:minRelevant,scope:'observed calibration set only'} : {enabled:false,reason:'Relevant and negative scores overlap'};
}
function generate() {
  const labels=JSON.parse(fs.readFileSync(path.join(CORPUS,'labels/queries.json'))),mapping=documentMap(JSON.parse(fs.readFileSync(path.join(CORPUS,'labels/corpus_manifest.json'))));
  const file=path.join(__dirname,'../workflows/11_rag_evaluation.json'),w=JSON.parse(fs.readFileSync(file));
  const node=name=>{const n=w.nodes.find(n=>n.name===name);if(!n)throw Error('Missing '+name);return n;};
  node('Build labelled FR EN queries').parameters.jsCode=benchmarkQueries.toString()+`\nconst config=$input.first()?.json?.input??{};const mapping={...${JSON.stringify(mapping)},...(config.document_map??{})};return benchmarkQueries(${JSON.stringify(labels)},mapping,config).map(json=>({json}));`;
  const score=w.nodes.find(n=>['Score hit at five','Score retrieval'].includes(n.name));
  score.name='Score retrieval';score.parameters.jsCode=scoreRetrieval.toString()+`\nconst rows=$input.all().map(i=>i.json),result=scoreRetrieval(rows,${labels.queries.length+labels.no_match.length});return [{json:{schema_version:1,job_id:null,lead_id:null,operation:'rag_evaluation',input:{labelled_queries:result.labelled_queries,execution_id:$execution.id},result,warnings:result.gate_passed?[]:['RAG_GATE_FAILED']}}];`;
  for(const links of Object.values(w.connections))for(const out of links.main??[])for(const link of out??[])if(link.node==='Score hit at five')link.node='Score retrieval';
  node('Return benchmark envelope').parameters.jsCode="const e=$('Score retrieval').first().json;return [{json:{...e,result:{...e.result,evaluation_run_id:$json.id}}}];";
  node('Evaluation contract').parameters.content='Generated labelled retrieval evaluation. Relevance = must_appear plus also_relevant; must-hit gate is separate. Includes all 20 CVs, clients, tools and negatives. Supply input.document_map for isolated indexed IDs. No similarity score endorses a capability.';
  w.settings={...w.settings,errorWorkflow:'3qyIiBfrSWIGE0PD'};
  fs.writeFileSync(file,JSON.stringify(w,null,2)+'\n');
}
if(require.main===module)generate();
module.exports={documentMap,benchmarkQueries,scoreRetrieval,thresholdCandidate,generate};
