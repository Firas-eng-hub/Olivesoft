const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const runtime=fs.readFileSync(__dirname+'/../contracts/proposal-review.js','utf8');
const {buildProposalReview:review,reviseProposalContent:revise,validateReviewCommand:validate}=new Function(runtime+';return {buildProposalReview,reviseProposalContent,validateReviewCommand}')();
const fixture=()=>({context:{request:{title:'Portal <RFP>',clientName:'Synthetic Buyer',bidderName:'Synthetic Bidder',language:'en'},analysis:JSON.parse(fs.readFileSync(__dirname+'/fixtures/rfp/representative.analysis.json'))},content:JSON.parse(fs.readFileSync(__dirname+'/fixtures/content/representative.proposal.json')),version:'a'.repeat(32),artifactId:null});
const command=s=>({operation:'revise',proposalId:'11111111-1111-4111-8111-111111111111',expectedVersion:s.version,idempotencyKey:'revision-test-01',slideId:s.content.slides[1].id,title:'Revised response',body:['Feasibility is awaiting confirmation.']});
test('every extracted mandatory requirement accounted for without treating quoted RFP as compliance; email refers to current identity',()=>{
 const s=fixture(),r=review(s);assert.equal(r.matrix.length,s.context.analysis.requirements.length);assert.equal(r.checks.mandatoryAccountedFor,true);
 assert.ok(r.matrix.every(m=>m.status==='Requires User Input'&&m.slideIds.length));
 assert.ok(r.email.subject.includes(s.context.request.title));assert.ok(r.email.text.includes(s.context.request.bidderName));assert.equal(r.email.draftOnly,true);assert.equal(r.email.recipient,null);assert.deepEqual(r.email.attachments,[]);assert.equal(r.email.contentVersion,s.version);
 assert.ok(r.issues.some(i=>i.code==='PPTX_REGENERATION_REQUIRED'));
});
test('missing, partial, unresolved and broken references are visible; no unsupported covered claim',()=>{
 const s=fixture();s.content.slides=s.content.slides.filter(x=>!x.requirementIds.includes('req-1'));let r=review(s);assert.equal(r.matrix.find(x=>x.requirementId==='req-1').status,'Missing');
 const linked=s.content.slides.find(x=>x.requirementIds.length);linked.responseStatus=null;linked.evidence.push({bodyIndex:0,kind:'bidder',sourceIds:[s.content.sources[0].id]});linked.sourceIds.push('fake');linked.requirementIds.push('fake');linked.evidence.push({bodyIndex:99,sourceIds:['fake']});
 r=review(s);assert.equal(r.matrix.find(x=>x.requirementId===linked.requirementIds[0]).status,'Partially Covered');
 for(const code of ['BROKEN_SOURCE_REFERENCE','UNKNOWN_REQUIREMENT_REFERENCE','EVIDENCE_MISMATCH'])assert.ok(r.issues.some(x=>x.code===code));
});
test('selective slide revision preserves all other slides/strategy/sources, marks manual prose unverified and removes false citations',()=>{
 const s=fixture(),before=structuredClone(s.content),c=command(s),next=revise(s.content,c);
 assert.deepEqual(s.content,before);assert.deepEqual(next.strategy,before.strategy);assert.deepEqual(next.sources,before.sources);
 for(const slide of before.slides.filter(x=>x.id!==c.slideId))assert.deepEqual(next.slides.find(x=>x.id===slide.id),slide);
 const changed=next.slides.find(x=>x.id===c.slideId);assert.deepEqual(changed.sourceIds,[]);assert.deepEqual(changed.evidence,[]);assert.equal(changed.userEdited,true);
 const r=review({...s,content:next,version:'b'.repeat(32)});assert.equal(r.email.contentVersion,'b'.repeat(32));assert.ok(r.issues.some(x=>x.code==='UNVERIFIED_USER_REVISION'));
});
test('revision schema, lengths, density, unknown slide and unsupported structured slide fail closed',()=>{
 const s=fixture(),c=command(s);
 for(const patch of [{operation:'send'},{ownerId:'forged'},{body:['x '.repeat(66)]},{body:[]},{title:'\u0000'}, {expectedVersion:'bad'}])assert.throws(()=>validate({...c,...patch}));
 assert.throws(()=>revise(s.content,{...c,slideId:'unknown'}));s.content.slides[1].structure={type:'table'};assert.throws(()=>revise(s.content,c));
});
test('French email, injected document text and refresh are deterministic inert draft data',()=>{
 const s=fixture();s.context.request.language='fr';s.context.request.title='RFP\r\nBcc: attacker';s.artifactId='artifact';const r=review(s);
 assert.doesNotMatch(r.email.subject,/[\r\n]/);assert.match(r.email.text,/Madame, Monsieur/);assert.equal(r.artifactId,'artifact');assert.deepEqual(review(s),r);assert.equal(r.email.draftOnly,true);
});
test('review export is inactive, credential-free and only verifies identity or persists data',()=>{
 const wf=JSON.parse(fs.readFileSync(__dirname+'/../workflows/23_proposal_review.json'));
 assert.equal(wf.active,false);assert.equal(wf.settings.saveDataSuccessExecution,'none');
 const names=new Set(wf.nodes.map(n=>n.name));
 for(const [name,types] of Object.entries(wf.connections)){assert.ok(names.has(name));for(const ports of Object.values(types))for(const edges of ports)for(const e of edges)assert.ok(names.has(e.node));}
 assert.ok(wf.nodes.every(n=>!n.credentials && !/email|gmail|smtp|sendMail/i.test(n.type)));
 for(const n of wf.nodes.filter(n=>n.type.endsWith('.code')))assert.doesNotMatch(n.parameters.jsCode,/require\(|\$env|process\.env|fetch\(/);
 assert.equal(wf.nodes.filter(n=>n.type.endsWith('.httpRequest')).length,0);assert.ok(wf.nodes.find(n=>n.name==='Workspace identity').type.endsWith('.code'));
});

// A revision that the review accepts must be regenerable: the layout of the slide decides how many items it can draw.
// Before this check a one-item edit of an executive slide (the layout draws exactly four) was saved, then every
// regeneration failed with LAYOUT_CAPACITY_SPLIT_REQUIRED.
const designRoot=__dirname+'/..',designSource=fs.readFileSync(designRoot+'/contracts/presentation-design.js','utf8');
const {resolvePresentationDesign:resolveDesign}=new Function(designSource+'\nreturn {resolvePresentationDesign};')();
const {loadPresentationTemplate:loadTemplate}=require('../scripts/presentation-template-registry');
const {REVIEW_LAYOUT_RANGE:capacity}=new Function(runtime+';return {REVIEW_LAYOUT_RANGE}')();
const designInput=()=>JSON.parse(fs.readFileSync(designRoot+'/tests/fixtures/design/all-families.input.json','utf8'));
const items=n=>Array.from({length:n},(_,i)=>'Delivery point '+(i+1)+' stays within the agreed scope.');
const reviseCommand=(slideId,n)=>({operation:'revise',proposalId:'11111111-1111-4111-8111-111111111111',expectedVersion:'a'.repeat(32),idempotencyKey:'capacity-test-01',slideId,title:'Revised slide',body:items(n)});
const accepts=(content,slideId,n)=>{try{revise(content,reviseCommand(slideId,n));return true;}catch(e){if(!/^REVISION_LAYOUT_CAPACITY:/.test(e.message))throw e;return false;}};
const renders=(input,slideId,n)=>{
 // The resolver is the judge: build the edited slide the way a revision does, without going through the review gate.
 const i=structuredClone(input),slide=i.slides.find(s=>s.id===slideId);
 i.slides=[{...slide,title:'Revised slide',body:items(n),sourceIds:[],evidence:[],responseStatus:'Requires User Input',speakerNotes:'User-authored revision.'}];
 try{resolveDesign(loadTemplate('olivesoft-corporate',i.template.version),i);return true;}catch(e){if(!/LAYOUT_CAPACITY_SPLIT_REQUIRED/.test(e.message))throw e;return false;}
};

test('the review capacity table is the template layout table, for both template versions',()=>{
 for(const v of ['1.0.0','2.0.0']){
  const layouts=loadTemplate('olivesoft-corporate',v).layouts;
  assert.deepEqual(Object.keys(capacity).sort(),layouts.map(l=>l.family).sort());
  for(const l of layouts)assert.deepEqual(capacity[l.family],l.bodyRange,`${v} ${l.family}`);
 }
});

test('an executive slide edit with one item is refused with a clear error, nothing is changed; four items are saved',()=>{
 const input=designInput(),exec=input.slides.find(s=>s.purpose==='executive'),content={slides:structuredClone(input.slides)},before=JSON.stringify(content);
 assert.throws(()=>revise(content,reviseCommand(exec.id,1)),/^Error: REVISION_LAYOUT_CAPACITY:executive:4:4$/);
 assert.equal(JSON.stringify(content),before);
 const saved=revise(content,reviseCommand(exec.id,4));
 assert.equal(saved.slides.find(s=>s.id===exec.id).body.length,4);
});

test('for every editable slide family and every legal item count, a revision is accepted exactly when the real design resolver can draw it',()=>{
 const input=designInput();let accepted=0,refused=0;
 for(const slide of input.slides.filter(s=>!s.structure)){
  for(let n=1;n<=5;n++){
   const ok=accepts({slides:structuredClone(input.slides)},slide.id,n);
   assert.equal(ok,renders(input,slide.id,n),`${slide.purpose} with ${n} item(s)`);
   ok?accepted++:refused++;
  }
 }
 assert.ok(accepted>10 && refused>10,'the property must exercise both outcomes');
});

test('generic purposes are placed by item count like the resolver does (summary: four is executive, up to two is context)',()=>{
 const input=designInput(),base=input.slides.find(s=>s.purpose==='context');
 for(const purpose of ['summary','response','approach','next']){
  const i=structuredClone(input);const slide=i.slides.find(s=>s.id===base.id);slide.purpose=purpose;
  for(let n=1;n<=5;n++)assert.equal(accepts({slides:structuredClone(i.slides)},slide.id,n),renders(i,slide.id,n),`${purpose} with ${n} item(s)`);
 }
});
