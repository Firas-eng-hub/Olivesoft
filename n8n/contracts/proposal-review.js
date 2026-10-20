// Import-free Phase 9 runtime. External text is data; no provider or send calls.
function reviewAssert(ok, code) { if (!ok) throw Error(code); }
function validateReviewCommand(b) {
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 reviewAssert(b && ['get','revise'].includes(b.operation) && uuid.test(b.proposalId??''),'INVALID_REQUEST');
 const keys=b.operation==='get'?['operation','proposalId']:['operation','proposalId','expectedVersion','idempotencyKey','slideId','title','body'];
 reviewAssert(Object.keys(b).sort().join()===keys.sort().join(),'INVALID_REQUEST');
 if(b.operation==='revise') {
  reviewAssert(/^[a-f0-9]{32}$/.test(b.expectedVersion??'') && /^[A-Za-z0-9_-]{8,120}$/.test(b.idempotencyKey??'') && typeof b.slideId==='string' && b.slideId.length<=120,'INVALID_REQUEST');
  const text=(s,max)=>typeof s==='string' && s.trim().length>0 && s.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
  reviewAssert(text(b.title,120) && Array.isArray(b.body) && b.body.length>=1 && b.body.length<=5 && b.body.every(x=>text(x,500)) && b.body.join(' ').trim().split(/\s+/).length<=65,'REVISION_DENSITY_LIMIT');
 }
 return b;
}
// Item counts each layout family draws (bodyRange in n8n/templates/olivesoft/*.json; a test keeps this table in sync and checks it
// against the real design resolver). An edit outside the range would be saved but could never be regenerated.
const REVIEW_LAYOUT_RANGE={cover:[1,3],executive:[4,4],context:[1,2],solution:[2,4],architecture:[2,6],methodology:[3,6],timeline:[2,5],deliverables:[4,20],benefits:[1,4],risk:[4,16],governance:[2,4],reference:[1,3],divider:[0,1],closing:[1,3],appendix:[1,18]};
// Same rule as the design resolver: an explicit family wins; generic purposes are placed by their item count.
function reviewFamily(purpose,count,structure) {
 if(Object.hasOwn(REVIEW_LAYOUT_RANGE,purpose))return purpose;
 return ({summary:count===4?'executive':count<=2?'context':'appendix',response:'appendix',approach:structure?.type==='diagram'?'methodology':count<=2?'context':'appendix',next:'closing'})[purpose];
}
function reviseProposalContent(content, command) {
 const b=validateReviewCommand(command),next=JSON.parse(JSON.stringify(content));
 reviewAssert(b.operation==='revise','INVALID_REQUEST');
 const s=next.slides.find(s=>s.id===b.slideId); reviewAssert(s && !s.structure,'SLIDE_NOT_EDITABLE');
 const family=reviewFamily(s.purpose,b.body.length,s.structure),range=REVIEW_LAYOUT_RANGE[family];
 reviewAssert(range,'SLIDE_NOT_EDITABLE');
 reviewAssert(b.body.length>=range[0] && b.body.length<=range[1],'REVISION_LAYOUT_CAPACITY:'+family+':'+range[0]+':'+range[1]);
 s.title=b.title.trim();s.body=b.body.map(x=>x.trim());
 // Preserve requirement links, but never attribute manual prose to original source excerpts.
 s.sourceIds=[];s.evidence=[];s.responseStatus='Requires User Input';
 s.speakerNotes='User-authored revision. Claims require verification; original RFP citations are in the compliance report.';
 s.userEdited=true;
 next.checks={...next.checks,userReviewRequired:true};
 next.warnings=[...new Set([...(next.warnings??[]),'USER_REVISION_REQUIRES_VERIFICATION'])];
 return next;
}
function buildProposalReview(snapshot) {
 const {context,content,version,artifactId}=snapshot,analysis=context.analysis,request=context.request;
 reviewAssert(Array.isArray(analysis?.requirements) && Array.isArray(content?.slides),'CONTENT_NOT_READY');
 const slides=content.slides,sources=new Map((content.sources??[]).map(s=>[s.id,s])),issues=[];
 const add=(code,slideIds=[],note=code)=>issues.push({code,slideIds,note});
 if(new Set(slides.map(s=>s.id)).size!==slides.length)add('DUPLICATE_SLIDE_ID');
 const reqIds=new Set(analysis.requirements.map(r=>r.id));
 for(const s of slides){
  if(!s.title?.trim() || !s.body?.length || s.body.some(x=>!x.trim()))add('EMPTY_CONTENT',[s.id]);
  if(s.body.join(' ').trim().split(/\s+/).length>65)add('BODY_DENSITY',[s.id]);
  if(s.userEdited)add('UNVERIFIED_USER_REVISION',[s.id]);
  if((s.sourceIds??[]).some(id=>!sources.has(id)))add('BROKEN_SOURCE_REFERENCE',[s.id]);
  if((s.requirementIds??[]).some(id=>!reqIds.has(id)))add('UNKNOWN_REQUIREMENT_REFERENCE',[s.id]);
  for(const e of s.evidence??[])if(!s.body[e.bodyIndex] || !(e.sourceIds??[]).every(id=>sources.has(id) && s.sourceIds.includes(id)) || (e.kind==='requirement' && !analysis.requirements.some(r=>r.text===e.fullText)))add('EVIDENCE_MISMATCH',[s.id]);
 }
 const matrix=analysis.requirements.map(r=>{
  const linked=slides.filter(s=>(s.requirementIds??[]).includes(r.id));
  const pending=linked.some(s=>s.responseStatus==='Requires User Input'||s.userEdited);
  const evidence=linked.some(s=>(s.evidence??[]).some(e=>e.kind==='bidder' && e.sourceIds?.length && e.sourceIds.every(id=>sources.has(id))));
  // A quoted RFP or general bidder fact alone never establishes full satisfaction.
  const status=!linked.length?'Missing':pending?'Requires User Input':evidence?'Partially Covered':'Requires User Input';
  return {requirementId:r.id,text:r.text,mandatory:r.mandatory,sourceIds:r.sourceIds,slideIds:linked.map(s=>s.id),status,note:status==='Missing'?'No linked response slide.':status==='Partially Covered'?'Supporting bidder evidence exists; requirement-specific fulfillment needs review.':'Representation is not proof of fulfillment. Confirm feasibility, qualifications and response evidence.'};
 });
 for(const row of matrix)if(row.status!=='Covered')add('REQUIREMENT_GAP',row.slideIds,`${row.requirementId}: ${row.status}`);
 for(const note of [...(analysis.unknowns??[]),...(analysis.warnings??[]),...(content.warnings??[])])add('SOURCE_OR_CONTENT_WARNING',[],note);
 if(!artifactId)add('PPTX_REGENERATION_REQUIRED');
 const fr=request.language==='fr';
 const subject=(fr?'Projet de soumission':'Submission draft')+' — '+request.title.replace(/[\r\n]+/g,' ');
 const text=fr?`Madame, Monsieur,\n\nVeuillez trouver notre proposition « ${request.title} » pour ${request.clientName}, préparée par ${request.bidderName}.\n\nNous restons à votre disposition pour toute clarification.\n\nCordialement,\n${request.bidderName}\n[Nom et coordonnées du signataire à compléter]`:`Dear ${request.clientName} team,\n\nPlease find our proposal “${request.title}”, prepared by ${request.bidderName}, for your review.\n\nWe welcome the opportunity to clarify the proposed approach and discuss next steps.\n\nKind regards,\n${request.bidderName}\n[Complete sender name and contact details]`;
 return {schemaVersion:1,version,artifactId:artifactId??null,matrix,issues,slides:slides.map(s=>({id:s.id,title:s.title,body:s.body,editable:!s.structure})),sources:analysis.sources,
  email:{subject,text,contentVersion:version,artifactId:artifactId??null,draftOnly:true,recipient:null,attachments:[],warnings:['Review unresolved requirements and sender/recipient details before use.','Attach the current PPTX manually; no file is attached or sent.']},
  checks:{mandatoryAccountedFor:analysis.requirements.filter(r=>r.mandatory===true).every(r=>matrix.some(m=>m.requirementId===r.id)),assessment:'conservative-evidence-review',semanticFulfillment:'requires-human-review'}};
}
