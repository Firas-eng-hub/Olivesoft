const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const service=fs.readFileSync(path.join(root,'contracts/presentation-design.js'),'utf8');
const {resolvePresentationDesign:resolve,validateDesignTemplate:validate,designFitLogo:fit,designContrast:contrast,DESIGN_FAMILIES:families}=new Function(service+'\nreturn {resolvePresentationDesign,validateDesignTemplate,designFitLogo,designContrast,DESIGN_FAMILIES};')();
const {loadPresentationTemplate:load}=require('../scripts/presentation-template-registry');
const template=()=>load('olivesoft-corporate','1.0.0'),input=()=>read('tests/fixtures/design/all-families.input.json');
function reject(mutate,pattern) {const i=input();mutate(i);assert.throws(()=>resolve(template(),i),pattern);}

test('versioned registry matches digest; unknown versions and traversal are rejected',()=>{
 const registry=read('templates/registry.json'),t=template();validate(t);
 assert.equal(t.provisionalBrand,true);assert.equal(t.approval.status,'provisional');
 for(const e of registry.templates)assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root,'templates',e.path))).digest('hex'),e.sha256);
 assert.throws(()=>load('olivesoft-corporate','latest'),/TEMPLATE_VERSION_NOT_FOUND/);
 assert.throws(()=>load('../olivesoft','1.0.0'),/TEMPLATE_VERSION_NOT_FOUND/);
 reject(i=>i.template.version='2.0.0',/TEMPLATE_VERSION_MISMATCH/);
});
test('all fifteen semantic families resolve to the committed deterministic specification',()=>{
 const i=input(),before=JSON.stringify(i),t=template(),tBefore=JSON.stringify(t),out=resolve(t,i);
 assert.deepEqual(out,read('tests/fixtures/design/all-families.spec.json'));
 assert.deepEqual(out.slides.map(s=>s.family),families);assert.equal(out.visualQA,'not-performed');
 assert.equal(JSON.stringify(i),before);assert.equal(JSON.stringify(t),tBefore);
 for(const [n,s] of out.slides.entries()) {
  assert.deepEqual(s.content,i.slides[n]);assert.deepEqual(s.bodyBindings,i.slides[n].body.map((_,k)=>k));
  assert.deepEqual(s.content.sourceIds,i.slides[n].sourceIds);assert.deepEqual(s.content.requirementIds,i.slides[n].requirementIds);
  assert.equal(s.checks.textOverflow,'not-rendered');assert.equal(s.checks.fontFallback,'not-rendered');
  assert.ok(s.elements.every(e=>e.editable===true));assert.ok(s.logos.length===0);
 }
 assert.ok(out.slides.find(s=>s.family==='architecture').elements.some(e=>e.id==='diagram-status' && /Conceptual/.test(e.text)));
 assert.ok(out.slides.find(s=>s.family==='methodology').elements.find(e=>e.kind==='connector').start.x < out.slides.find(s=>s.family==='methodology').elements.find(e=>e.kind==='connector').end.x);
});
test('two proposals reuse one base version with isolated content, profiles and brand override',()=>{
 const a=input(),b=read('tests/fixtures/design/separate-brand.input.json'),t=template(),outA=resolve(t,a),outB=resolve(t,b);
 assert.deepEqual(outB,read('tests/fixtures/design/separate-brand.spec.json'));assert.deepEqual(outA.template,outB.template);
 assert.notEqual(outA.tokens.colors['navy.deep'],outB.tokens.colors['navy.deep']);assert.notEqual(outA.bidderProfileId,outB.bidderProfileId);
 assert.ok(outB.slides.some(s=>s.elements.some(e=>e.kind==='table'&&e.columns.includes('Périmètre'))));
 assert.equal(t.tokens.colors['navy.deep'],'#06133A');assert.equal(outA.tokens.fonts.heading,'Arial');
 reject(i=>{i.bidderBrand={...b.bidderBrand,profileId:i.profiles.client.id};},/BRAND_IDENTITY_CONFLICT/);
 reject(i=>{i.profiles.bidder.role='client';},/BRAND_IDENTITY_CONFLICT/);
 reject(i=>{i.profiles.client.id=i.profiles.bidder.id;},/BRAND_IDENTITY_CONFLICT/);
 reject(i=>{i.bidderBrand={role:'client',profileId:i.profiles.bidder.id,status:'provisional',colors:{ink:'#FFFFFF'}};},/INVALID_BRAND_OVERRIDE/);
 reject(i=>{i.bidderBrand={role:'bidder',profileId:i.profiles.bidder.id,status:'provisional',colors:{unknown:'#FFFFFF'}};},/INVALID_BRAND_TOKEN/);
});
test('palette contrasts, font minima, margins and frame geometry fail closed',()=>{
 const t=template();assert.ok(contrast('#15213D','#F6F8FC')>=4.5);assert.ok(contrast('#64DDA3','#FFFFFF')<4.5);
 for(const mutate of [t=>t.tokens.colors.ink='#64DDA3',t=>t.tokens.type.body=15,t=>t.tokens.type.caption=11,t=>t.tokens.frames.content.x=-1,t=>t.tokens.frames.content.w=15,t=>t.tokens.motif.region.x=2,t=>t.tokens.logo.crop=true,t=>t.tokens.fonts.body='Bad;Font',t=>t.tokens.type.minimumBody=21,t=>t.tokens.frames.clientLogo.y=3,t=>t.layouts[1].slots[1]=t.layouts[1].slots[0]]) {
  const broken=structuredClone(t);mutate(broken);assert.throws(()=>validate(broken));
 }
 reject(i=>{i.bidderBrand={role:'bidder',profileId:i.profiles.bidder.id,status:'provisional',colors:{ink:'#FFFFFF'}};},/ESSENTIAL_CONTRAST/);
});
test('the larger cover and closing logo frames of 2.0.1 clear what those slides draw',()=>{
 const t=load('olivesoft-corporate','2.0.1');validate(t);
 assert.ok(t.tokens.frames.coverLogo.h>2*t.tokens.frames.bidderLogo.h && t.tokens.frames.closingLogo.h>2*t.tokens.frames.bidderLogo.h);
 for(const [mutate,code] of [[t=>t.tokens.frames.coverLogo.y=1.2,/LOGO_FRAME_COLLISION/],[t=>t.tokens.frames.coverLogo.x=7,/LOGO_FRAME_COLLISION/],
   [t=>t.tokens.frames.closingLogo.x=8,/LOGO_FRAME_COLLISION/],[t=>t.tokens.frames.closingLogo.y=1.5,/LOGO_FRAME_COLLISION/],[t=>t.tokens.frames.closingLogo.w=4,/DESIGN_MARGINS/]]) {
  const broken=structuredClone(t);mutate(broken);assert.throws(()=>validate(broken),code);
 }
});
test('approved synthetic logos select correct variants, preserve aspect ratio and clear space',()=>{
 const i=input(),t=template(),sha='a'.repeat(64),p=i.profiles.bidder;
 p.sources=[{id:'logo-src',role:'bidder'}];p.assets=[{id:'synthetic-logo',kind:'logo',sourceId:'logo-src',rights:'Synthetic test fixture only',verified:true,approvedForUse:true,approvedVariants:['on-light','on-dark'],width:400,height:100,contentSha256:sha}];
 const choice={role:'bidder',profileId:p.id,assetId:'synthetic-logo',approvedForUse:true,width:400,height:100,contentSha256:sha};
 i.logos={bidder:{'on-light':{...choice,variant:'on-light'},'on-dark':{...choice,variant:'on-dark'}}};
 const out=resolve(t,i);
 for(const s of out.slides){const logo=s.logos[0];assert.equal(logo.variant,s.surface==='dark'?'on-dark':'on-light');assert.ok(Math.abs(logo.frame.w/logo.frame.h-4)<1e-9);assert.ok(logo.frame.x>=t.tokens.frames.bidderLogo.x+t.tokens.logo.clearSpace);assert.equal(logo.crop,false);}
 for(const mutate of [i=>i.logos.bidder['on-dark'].profileId=i.profiles.client.id,i=>i.profiles.bidder.assets[0].approvedForUse=false,i=>i.profiles.bidder.assets[0].verified=false,i=>i.profiles.bidder.assets[0].rights=null,i=>i.profiles.bidder.assets[0].approvedVariants=['on-light'],i=>i.logos.bidder['on-dark'].width=500,i=>i.logos.bidder['on-dark'].contentSha256='b'.repeat(64),i=>i.profiles.bidder.sources[0].role='client']) {
  const broken=structuredClone(i);mutate(broken);assert.throws(()=>resolve(t,broken));
 }
 assert.throws(()=>fit({width:10,height:1000},t.tokens.frames.bidderLogo,t.tokens.logo),/LOGO_TOO_SMALL/);
 assert.throws(()=>fit({width:1000,height:10},t.tokens.frames.bidderLogo,t.tokens.logo),/LOGO_TOO_SMALL/);
});
test('no truncation, lost sources, malformed tables, unsupported structures or invented semantic layouts',()=>{
 reject(i=>i.slides[0].body=['word '.repeat(66)],/CONTENT_DENSITY_SPLIT_REQUIRED/);
 reject(i=>i.slides[0].body.push('Fourth cover item'),/LAYOUT_CAPACITY_SPLIT_REQUIRED/);
 reject(i=>i.slides[0].sourceIds=['invented-source'],/INVALID_DESIGN_SOURCE/);
 reject(i=>i.slides[7].body.pop(),/TABLE_REQUIRES_COMPLETE_ROWS/);
 reject(i=>i.slides[4].structure.edges=[{from:0,to:9}],/INVALID_DIAGRAM_EDGE/);
 reject(i=>delete i.slides[6].structure,/TIMELINE_STATUS_REQUIRED/);
 reject(i=>i.slides[6].structure.statuses[0]='guaranteed',/TIMELINE_STATUS_REQUIRED/);
 reject(i=>i.slides[11].structure.permissionConfirmed=false,/REFERENCE_PERMISSION_AND_SOURCE_REQUIRED/);
 reject(i=>i.slides[0].purpose='arbitrary',/UNSUPPORTED_SLIDE_PURPOSE/);
 reject(i=>i.slides[0].structure={type:'chart'},/UNSUPPORTED_SLIDE_STRUCTURE/);
 reject(i=>i.slides.push(i.slides[0]),/DESIGN_SLIDE_LIMIT/);
});
test('native chart contract binds only supplied, finite, source-referenced values',()=>{
 const i=input();i.slides=i.slides.filter(s=>s.purpose==='benefits');const s=i.slides[0];
 s.body=['Synthetic fixture baseline A','Synthetic fixture baseline B'];
 s.structure={type:'chart',chartType:'bar',unit:'Synthetic units; not bidder results',points:[{bodyIndex:0,value:3,sourceIds:s.sourceIds},{bodyIndex:1,value:5,sourceIds:s.sourceIds}]};
 const out=resolve(template(),i),chart=out.slides[0].elements.find(e=>e.kind==='chart');
 assert.equal(chart.zeroBaseline,true);assert.deepEqual(chart.points.map(p=>p.value),[3,5]);assert.deepEqual(chart.points.map(p=>p.label),s.body);
 for(const mutate of [i=>i.slides[0].structure.points[0].value=NaN,i=>i.slides[0].structure.points[0].sourceIds=[],i=>i.slides[0].structure.points[0].bodyIndex=1]){const bad=structuredClone(i);mutate(bad);assert.throws(()=>resolve(template(),bad),/CHART_REQUIRES_SOURCED_DATA/);}
});
test('Phase 4 sourced outline resolves unchanged without pretending prose is structured data',()=>{
 const content=read('tests/fixtures/content/representative.proposal.json'),i=input();
 i.profiles=read('tests/fixtures/company/separate-profiles.json').profiles;
 i.proposal.bidderName=i.profiles.bidder.name;i.proposal.clientName=i.profiles.client.name;i.slides=content.slides;i.sources=content.sources;
 const out=resolve(template(),i);assert.deepEqual(out.slides.map(s=>s.content),content.slides);
 assert.equal(out.slides.length,11);assert.ok(out.slides.filter(s=>s.content.purpose==='response').every(s=>s.family==='appendix'));
 for(const r of content.requirementRepresentation)assert.ok(out.slides.some(s=>s.content.requirementIds.includes(r.requirementId)));
 const grouped=structuredClone(i);grouped.slides=[{...content.slides[0],purpose:'approach',body:['Proposed action one.','Proposed action two.','Proposed action three.'],evidence:[]}];
 const generic=resolve(template(),grouped);assert.equal(generic.slides[0].family,'appendix');assert.ok(!generic.slides[0].elements.some(e=>e.kind==='connector'));
});
test('real exported Code node returns one shared envelope and no rendering/network dependencies',()=>{
 const workflow=read('workflows/20_presentation_design.json'),code=workflow.nodes.find(n=>n.type==='n8n-nodes-base.code').parameters.jsCode;
 assert.equal(workflow.active,false);assert.equal(workflow.settings.saveDataSuccessExecution,'none');
 assert.doesNotMatch(code,/require\(|import |fetch\(|\$env|pptxgen|renderPptx/);
 assert.equal(workflow.nodes.length,2);
 const envelope={schema_version:1,job_id:'job-5',lead_id:null,operation:'resolve_design',input:input(),result:null,warnings:['upstream-warning']};
 const run=(items)=>new Function('$input',code)({first:()=>items[0],all:()=>items});
 const output=run([{json:envelope}]);assert.equal(output.length,1);assert.equal(output[0].json.job_id,'job-5');assert.equal(output[0].json.lead_id,null);
 assert.deepEqual(output[0].json.result,read('tests/fixtures/design/all-families.spec.json'));assert.ok(output[0].json.warnings.includes('upstream-warning'));
 assert.throws(()=>run([{json:envelope},{json:envelope}]),/INVALID_DESIGN_ENVELOPE/);
 assert.throws(()=>run([{json:{...envelope,operation:'render'}}]),/INVALID_DESIGN_ENVELOPE/);
 const before=fs.readFileSync(path.join(root,'workflows/20_presentation_design.json'),'utf8');
 delete require.cache[require.resolve('../scripts/export_presentation_design')];require('../scripts/export_presentation_design');assert.equal(fs.readFileSync(path.join(root,'workflows/20_presentation_design.json'),'utf8'),before);
});
