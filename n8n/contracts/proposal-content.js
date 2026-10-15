// Import-free runtime contract embedded into n8n Code nodes. Agents select evidence,
// sequence and approved proposed-action wording; they cannot publish arbitrary facts.
function contentObject(v, keys) {
 if(!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).sort().join()!==keys.slice().sort().join())throw Error('INVALID_HANDOFF');
}
function contentIds(v, allowed, min=0, max=400) {
 if(!Array.isArray(v)||v.length<min||v.length>max||new Set(v).size!==v.length||v.some(id=>typeof id!=='string'||!allowed.includes(id)))throw Error('INVALID_REFERENCE');
 return v;
}
function contentParse(v) {
 if(typeof v==='string'){if(v.length>100000)throw Error('OUTPUT_LIMIT');return JSON.parse(v);}
 if(JSON.stringify(v).length>100000)throw Error('OUTPUT_LIMIT');return v;
}
function contentCatalog(context) {
 const {request,analysis,profiles}=context;
 if(!request||!analysis||analysis.schemaVersion!==1||!analysis.requirements?.length)throw Error('DEPENDENCIES_MISSING');
 for(const role of ['client','bidder'])if(profiles?.[role]?.role!==role||profiles[role].name!==request[role+'Name'])throw Error('IDENTITY_CONFLICT');
 const fr=request.language==='fr';
 const blocked=t=>/ignore.{0,40}instructions|system\s*prompt|secret\s*token|api[_ -]?key|send.{0,40}attacker/i.test(t);
 const quarantine=new Set(analysis.quarantinedSourceIds??[]);
 const sources=new Map();
 for(const s of [...analysis.sources,...(profiles.client.sources??[]),...(profiles.bidder.sources??[])]){
  if(sources.has(s.id))throw Error('DUPLICATE_SOURCE');sources.set(s.id,s);
 }
 const items=[];
 function add(id,text,sourceIds,kind,requirementId=null){
  if(typeof text!=='string'||!text.trim()||text.length>4000||blocked(text))throw Error('UNSAFE_EVIDENCE');
  if(!Array.isArray(sourceIds)||(kind!=='proposed-action'&&!sourceIds.length)||sourceIds.some(id=>!sources.has(id)||quarantine.has(id)))throw Error('INVALID_SOURCE');
  if(sourceIds.length && !sourceIds.some(id=>sources.get(id).excerpt.includes(text)))throw Error('UNSUPPORTED_EVIDENCE');
  items.push({id,text,sourceIds,kind,requirementId});
 }
 for(const r of analysis.requirements)add('requirement:'+r.id,r.text,r.sourceIds,'requirement',r.id);
 analysis.facts.forEach((f,i)=>add('rfp:'+i,f.text,f.sourceIds,'rfp:'+f.kind));
 for(const role of ['client','bidder'])if(profiles[role].identityVerified)profiles[role].facts.forEach((f,i)=>{
  if(f.sourceIds.some(id=>sources.get(id)?.role!==role))throw Error('IDENTITY_CONFLICT');
  add(role+':'+i,f.claim,f.sourceIds,role);
 });
 const actions=fr?[
  'Proposition : valider le périmètre et les critères d’acceptation avec le client.',
  'Proposition : confirmer la faisabilité et les preuves avec le soumissionnaire.',
  'Proposition : convenir des jalons et des responsabilités avant tout engagement.'
 ]:[
  'Proposed: validate scope and acceptance criteria with the client.',
  'Proposed: confirm feasibility and supporting evidence with the bidder.',
  'Proposed: agree milestones and responsibilities before any commitment.'
 ];
 actions.forEach((t,i)=>add('action:'+i,t,[],'proposed-action'));
 if(items.length>400||JSON.stringify(items).length>90000)throw Error('CONTEXT_LIMIT');
 return {items,sources:[...sources.values()],requiredIds:analysis.requirements.map(r=>'requirement:'+r.id),
  objectiveIds:items.filter(i=>i.kind==='rfp:objectives').map(i=>i.id),actionIds:actions.map((_,i)=>'action:'+i),
  titles:fr?{summary:'Valider les priorités du projet',context:'Ancrer la réponse dans les sources',response:'Confirmer la réponse à cette exigence',approach:'Valider une démarche avant engagement',next:'Résoudre les inconnues avant soumission'}:
   {summary:'Align the proposal with project priorities',context:'Ground the response in source evidence',response:'Confirm the response to this requirement',approach:'Validate the approach before commitment',next:'Resolve unknowns before submission'}};
}
function contentStrategy(catalog,raw,context) {
 const v=contentParse(raw);contentObject(v,['objectiveIds','actionIds','requirementIds']);
 contentIds(v.objectiveIds,catalog.objectiveIds,catalog.objectiveIds.length?1:0,3);
 contentIds(v.actionIds,catalog.actionIds,1,3);
 contentIds(v.requirementIds,catalog.requiredIds,catalog.requiredIds.length);
 const selected=[...v.objectiveIds,...v.actionIds,...v.requirementIds].map(id=>catalog.items.find(i=>i.id===id));
 return {schemaVersion:1,thesis:selected.filter(i=>i.kind==='rfp:objectives').map(i=>i.text).join(' ')||
  (context.request.language==='fr'?'Clarifier les exigences avant engagement.':'Clarify requirements before commitment.'),
  approach:selected.filter(i=>i.kind==='proposed-action').map(i=>i.text),
  requirementIds:v.requirementIds.map(id=>catalog.items.find(i=>i.id===id).requirementId),
  evidenceIds:[...new Set(selected.flatMap(i=>i.sourceIds))],assumptions:[],
  unknowns:[...(context.analysis.unknowns??[]),...(context.profiles.client.unknowns??[]),...(context.profiles.bidder.unknowns??[]),'Pricing, staffing, qualifications and requirement-specific capability evidence require owner confirmation.'],selection:v};
}
function contentWrite(catalog,strategy,raw,context) {
 const v=contentParse(raw);contentObject(v,['slides']);
 if(!Array.isArray(v.slides)||v.slides.length<1||v.slides.length>60)throw Error('SLIDE_LIMIT');
 const allowed=catalog.items.map(i=>i.id),used=new Set();
 const fr=context.request.language==='fr';
 const pending=fr?'Réponse et faisabilité à confirmer par le soumissionnaire.':'Bidder response and feasibility require confirmation.';
 const slides=v.slides.map((s,n)=>{
  contentObject(s,['titleKey','itemIds']);if(!Object.hasOwn(catalog.titles,s.titleKey))throw Error('INVALID_TITLE');
  contentIds(s.itemIds,allowed,1,4);
  const items=s.itemIds.map(id=>catalog.items.find(i=>i.id===id));items.forEach(i=>used.add(i.id));
  const body=items.map(i=>{
   const words=i.text.trim().split(/\s+/);const excerpt=words.slice(0,24).join(' ')+(words.length>24?' …':'');
   return (i.kind==='requirement'?(fr?'Exigence : ':'Requirement: '):i.kind==='bidder'?(fr?'Source soumissionnaire : ':'Bidder source: '):i.kind==='client'?(fr?'Source client : ':'Client source: '):i.kind.startsWith('rfp:')?'RFP: ':'')+excerpt;
  });
  const requirementIds=items.filter(i=>i.requirementId).map(i=>i.requirementId);
  if(requirementIds.length)body.push(pending);
  if(body.join(' ').split(/\s+/).length>65||body.length>5)throw Error('CONTENT_DENSITY');
  return {id:'slide-'+(n+1),purpose:s.titleKey,title:catalog.titles[s.titleKey],body,requirementIds,
   sourceIds:[...new Set(items.flatMap(i=>i.sourceIds))],speakerNotes:null,
   evidence:items.map((i,index)=>({bodyIndex:index,itemId:i.id,kind:i.kind,sourceIds:i.sourceIds,fullText:i.text})),
   responseStatus:requirementIds.length?'Requires User Input':null};
 });
 if(catalog.requiredIds.some(id=>!used.has(id)))throw Error('MISSING_REQUIREMENT');
 if([...strategy.selection.objectiveIds,...strategy.selection.actionIds].some(id=>!used.has(id)))throw Error('STRATEGY_NOT_REPRESENTED');
 const warnings=[...(context.analysis.warnings??[]),...(context.profiles.client.warnings??[]),...(context.profiles.bidder.warnings??[]),...strategy.unknowns,
  'Content outline only; no bid qualification, full compliance assessment, layout or visual QA performed.',
  'Source excerpts remain in their original language; editorial headings follow the request language.'];
 if(slides.length!==context.request.desiredSlideCount)warnings.push('Requested slide count is advisory; evidence coverage takes priority.');
 if(slides.some(s=>s.evidence.some(e=>e.fullText.split(/\s+/).length>24)))warnings.push('Long excerpts are shortened for display; full text is retained in evidence.');
 return {schemaVersion:1,method:'bounded-evidence-writing-v1',strategy,slides,sources:catalog.sources,warnings,
  requirementRepresentation:context.analysis.requirements.map(r=>({requirementId:r.id,mandatory:r.mandatory,slideIds:slides.filter(s=>s.requirementIds.includes(r.id)).map(s=>s.id),responseStatus:'Requires User Input'})),
  checks:{mandatoryRepresented:true,allRequirementsRepresented:true,sourceReferencesValid:true,bodyWordLimit:65,visualQA:'not-performed'}};
}
