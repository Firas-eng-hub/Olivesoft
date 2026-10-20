// Metrics accept persisted judgments + matches, never infer capability from retrieval scores.
const CLASSES=['supported','partial','unsupported'],PREDICTED=[...CLASSES,'unknown'];
function matchMetrics(tenders,predictions,documentMap) {
  const aliases=new Map();
  for(const [label,ids] of Object.entries(documentMap??{}))for(const id of Array.isArray(ids)?ids:[ids]) {
    if(aliases.has(String(id))&&aliases.get(String(id))!==label)throw Error('Ambiguous document mapping');
    aliases.set(String(id),label);
  }
  const confusion=Object.fromEntries(CLASSES.map(c=>[c,Object.fromEntries(PREDICTED.map(p=>[p,0]))]));
  let correct=0,unknown=0,total=0,tpEvidence=0,expectedEvidence=0,predictedEvidence=0;
  const unmapped=new Set(),results=[];
  for(const tender of tenders) {
    const prediction=predictions.find(p=>p.tender_id===tender.tender_id)??{},judgments=prediction.requirement_judgments??[];

    const requirements=tender.requirements.map((r,i)=>{
      const id='R-'+String(i+1).padStart(2,'0');
      const matches=judgments.filter(j=>j.requirement_id===id||j.requirement_id===r.id);
      if(matches.length>1)throw Error('Duplicate requirement prediction');
      const j=matches[0]??{},status=PREDICTED.includes(j.status)?j.status:'unknown';
      confusion[r.expected_class][status]++;total++;correct+=status===r.expected_class;unknown+=status==='unknown';
      const evidenceIds=new Set(j.evidence_match_ids??[]);
      const evidenceDocs=Array.isArray(j.selected_document_ids)?j.selected_document_ids:
        (prediction.matches??[]).filter(m=>evidenceIds.has(m.id)).map(m=>m.document_id);
      const docs=new Set(evidenceDocs.map(doc=>{const label=aliases.get(String(doc));if(!label)unmapped.add(String(doc));return label??'unmapped:'+doc;}));
      const expected=new Set(r.supporting_docs??[]),tp=[...docs].filter(d=>expected.has(d)).length;
      tpEvidence+=tp;expectedEvidence+=expected.size;predictedEvidence+=docs.size;
      return {requirement_id:r.id,predicted:status,expected:r.expected_class,evidence:[...docs],true_positive_evidence:tp};
    });
    const coverage=Object.hasOwn(prediction,'coverage')?(prediction.coverage===null?null:Number(prediction.coverage)):
      requirements.some(r=>r.predicted!=='unknown')?requirements.reduce((n,r)=>n+({supported:1,partial:0.5}[r.predicted]??0),0)/Math.max(1,requirements.length)*100:null;
    results.push({tender_id:tender.tender_id,expected_coverage_pct:tender.expected_coverage_pct,predicted_coverage_pct:coverage,
      coverage_error_pct:coverage===null?null:coverage-tender.expected_coverage_pct,requirements});
  }
  const div=(n,d)=>d?n/d:0;
  const byClass=Object.fromEntries(CLASSES.map(c=>{
    const tp=confusion[c][c],fp=CLASSES.filter(x=>x!==c).reduce((n,x)=>n+confusion[x][c],0),fn=Object.values(confusion[c]).reduce((n,x)=>n+x,0)-tp;
    return [c,{precision:div(tp,tp+fp),recall:div(tp,tp+fn),f1:div(2*tp,2*tp+fp+fn)}];
  }));
  return {requirements:total,confusion,accuracy:div(correct,total),macro_f1:CLASSES.reduce((n,c)=>n+byClass[c].f1,0)/3,
    by_class:byClass,unknown_rate:div(unknown,total),evidence_precision:div(tpEvidence,predictedEvidence),
    evidence_recall:div(tpEvidence,expectedEvidence),unmapped_document_ids:[...unmapped].sort(),tenders:results};
}
module.exports={matchMetrics};
