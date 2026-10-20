import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import JSZip from 'jszip';
import {prepareDesign,renderDesign,validateDesignArchive} from './design.js';
import {renderBundle} from './service.js';
const fixture=()=>JSON.parse(readFileSync(new URL('../n8n/tests/fixtures/design/all-families.input.json',import.meta.url)));
test('all 15 families preserve native content, diagrams, source notes and bounded repairs',async()=>{
 const result=await renderDesign(fixture());
 assert.equal(result.report.status,'structural-only');assert.equal(result.report.artifact.slideCount,15);
 assert.equal(result.report.checks.rendering,'unavailable');assert.equal(result.report.rubric.scores,null);
 assert.ok(result.report.repairs.some(r=>r.attempt===2));assert.ok(result.report.repairs.every(r=>r.attempt<=2));
 const zip=await JSZip.loadAsync(result.bytes);
 assert.match(await zip.file('ppt/slides/slide5.xml').async('string'),/edge-0/);
 assert.match(await zip.file('ppt/slides/slide8.xml').async('string'),/<a:tbl>/);
 assert.match(await zip.file('ppt/notesSlides/notesSlide1.xml').async('string'),/fixture-design-source/);
 zip.file('ppt/slides/slide1.xml',(await zip.file('ppt/slides/slide1.xml').async('string')).replace('A measured path','Dropped content'));
 await assert.rejects(validateDesignArchive(await zip.generateAsync({type:'nodebuffer'}),result.spec),/CONTENT_LOSS/);
 await assert.rejects(validateDesignArchive(Buffer.from('invalid'),result.spec));
 const reordered=await JSZip.loadAsync(result.bytes);
 reordered.file('ppt/presentation.xml',(await reordered.file('ppt/presentation.xml').async('string')).replace('r:id="rId2"','r:id="rId3"'));
 await assert.rejects(validateDesignArchive(await reordered.generateAsync({type:'nodebuffer'}),result.spec),/SLIDE_ORDER/);
 const missing=await JSZip.loadAsync(result.bytes);missing.remove('ppt/slides/slide1.xml');
 await assert.rejects(validateDesignArchive(await missing.generateAsync({type:'nodebuffer'}),result.spec),/MISSING_ASSET|SLIDE_COUNT/);
});
test('unrepairable overflow and unavailable glyph fail with no downloadable file',async()=>{
 const input=fixture();input.slides[0].title='W'.repeat(150);
 const result=await renderBundle({design_input:input});assert.equal(result.status,'failed');assert.deepEqual(result.files,[]);
 assert.ok(result.qa_report.diagnostics.some(d=>d.code==='TEXT_OVERFLOW'));
 input.slides[0].title='Unsupported glyph \u{20000}';
 assert.ok(prepareDesign(input).report.diagnostics.some(d=>d.code==='MISSING_GLYPH'));
});
test('rejects low contrast, invalid template version and unsupported structure upstream',()=>{
 const input=fixture();input.bidderBrand={role:'bidder',profileId:input.profiles.bidder.id,status:'provisional',colors:{ink:'#FFFFFF'}};
 assert.throws(()=>prepareDesign(input),/CONTRAST/);
 delete input.bidderBrand;input.template.version='99.0.0';assert.throws(()=>prepareDesign(input),/TEMPLATE_VERSION/);
});
test('sourced numeric data becomes an editable native chart',async()=>{
 const input=fixture();input.slides=input.slides.filter(s=>s.purpose==='benefits');
 input.slides[0].body=['Synthetic sample A','Synthetic sample B'];
 input.slides[0].structure={type:'chart',chartType:'bar',unit:'Synthetic test units',points:[{bodyIndex:0,value:1,sourceIds:['fixture-design-source']},{bodyIndex:1,value:2,sourceIds:['fixture-design-source']}]};
 const result=await renderDesign(input);assert.ok(result.bytes);
 const zip=await JSZip.loadAsync(result.bytes);assert.ok(zip.file('ppt/charts/chart1.xml'));
});
test('approved logo selection fails explicitly when asset bytes are unavailable',async()=>{
 const input=fixture(),p=input.profiles.bidder,sha='a'.repeat(64);
 p.sources=[{id:'logo-src',role:'bidder'}];p.assets=[{id:'synthetic-logo',kind:'logo',sourceId:'logo-src',rights:'Synthetic fixture only',verified:true,approvedForUse:true,approvedVariants:['on-light','on-dark'],width:400,height:100,contentSha256:sha}];
 const choice={role:'bidder',profileId:p.id,assetId:'synthetic-logo',approvedForUse:true,width:400,height:100,contentSha256:sha};
 input.logos={bidder:{'on-light':{...choice,variant:'on-light'},'on-dark':{...choice,variant:'on-dark'}}};
 const result=await renderDesign(input);assert.equal(result.bytes,null);
 assert.ok(result.report.diagnostics.some(d=>d.code==='ASSET_BYTES_UNAVAILABLE'));
});
test('internal exported graph validates envelope and preserves explicit QA failure',()=>{
 const workflow=JSON.parse(readFileSync(new URL('../n8n/workflows/21_presentation_render.json',import.meta.url)));
 assert.equal(workflow.active,false);assert.equal(workflow.settings.saveDataSuccessExecution,'none');
 assert.ok(workflow.nodes.every(n=>!n.credentials));
 const envelope={schema_version:1,job_id:'job-6',lead_id:null,operation:'render_pptx',input:{design_input:fixture()},result:null,warnings:['upstream']};
 const code=workflow.nodes.find(n=>n.name==='Validate PPTX envelope').parameters.jsCode;
 const run=e=>new Function('$input',code)({first:()=>({json:e}),all:()=>[{json:e}]});
 assert.deepEqual(run(envelope)[0].json,envelope);
 assert.throws(()=>run({...envelope,operation:'unknown'}),/INVALID_RENDER_ENVELOPE/);
 const result={status:'failed',files:[],qa_report:{warnings:['RENDERED_VISUAL_QA_REQUIRED']}};
 const out=new Function('$input','$',workflow.nodes.find(n=>n.name==='Return explicit QA result').parameters.jsCode)({first:()=>({json:result})},()=>({first:()=>({json:envelope})}));
 assert.deepEqual(out[0].json.result,result);assert.equal(out[0].json.job_id,envelope.job_id);assert.equal(out[0].json.warnings.length,2);
});

test('design bundle contains an intact PDF for all fifteen slide families',async()=>{
 const {PDFDocument}=await import('pdf-lib');const {createHash}=await import('node:crypto');
 const input=fixture(),r=await renderBundle({design_input:input});assert.equal(r.files.length,2);
 const file=r.files.find(f=>f.kind==='pdf'),bytes=Buffer.from(file.base64,'base64');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);assert.equal(bytes.length,file.size_bytes);
 const pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),15);assert.equal(pdf.getTitle(),input.slides[0].title);assert.equal(r.qa_report.pdfExport.pageCount,15);
});
test('brand template 2.0.0 omits the unapproved logo and renders Raleway with no overflow, in PPTX and PDF',async()=>{
 const input=fixture();input.template.version='2.0.0';
 const result=await renderDesign(input);
 assert.equal(result.report.status,'structural-only');assert.equal(result.report.provisionalBrand,false);
 assert.equal(result.report.fonts.used,'Raleway');assert.ok(!result.report.warnings.includes('PROVISIONAL_BRAND'));
 assert.equal(result.report.diagnostics.filter(d=>d.severity==='failure').length,0);
 const zip=await JSZip.loadAsync(result.bytes);
 const media=Object.keys(zip.files).filter(n=>n.startsWith('ppt/media/'));assert.ok(media.length>=1,'gradient is embedded');assert.ok(result.report.warnings.includes('NO_APPROVED_LOGOS'));
 for(let i=1;i<=15;i++)assert.doesNotMatch(await zip.file(`ppt/slides/slide${i}.xml`).async('string'),/name="bidder-logo"/);
 assert.match(await zip.file('ppt/slides/slide2.xml').async('string'),/typeface="Raleway"/);
 const {renderDesignPdf}=await import('./design-pdf.js');
 const pdf=await renderDesignPdf(result.spec);assert.equal(pdf.pageCount,15);assert.equal(pdf.bytes.subarray(0,4).toString(),'%PDF');
});
test('a template asset whose bytes no longer match the pinned checksum is rejected',async()=>{
 const {brandAssets,templateFor}=await import('./design.js');
 const t=structuredClone(templateFor({id:'olivesoft-corporate',version:'2.0.0'}));t.brand.logo.approvedForUse=true;t.brand.logo.approval={status:'approved',approvedBy:'Synthetic test owner',evidence:'Synthetic fixture only'};t.brand.logo.onLight.sha256='0'.repeat(64);
 assert.throws(()=>brandAssets(t),/BRAND_ASSET_CHECKSUM/);
});
test('the Vercel function bundles every folder the renderer reads at runtime',()=>{
 // v2 reads assets/ only for brand templates; a missing folder fails live renders (Finland run, 2026-10-19).
 const pattern=JSON.parse(readFileSync(new URL('./vercel.json',import.meta.url),'utf8')).functions['api/render.js'].includeFiles;
 const bundled=new Set((pattern.match(/^\{(.+)\}\/\*\*$/)?.[1]??pattern.replace('/**','')).split(','));
 const read=['design.js','design-pdf.js','pdf.js'].flatMap(f=>[...readFileSync(new URL('./'+f,import.meta.url),'utf8').matchAll(/'\.\/(\w+)\//g)].map(m=>m[1]));
 assert.deepEqual([...new Set(read)].sort(),['assets','fonts']);
 for(const dir of read)assert.ok(bundled.has(dir),dir+' is not bundled');
});
test('a function holding only the files named by literal paths renders a v2 deck (Vercel packaging)',()=>{
 // Vercel ships what its tracer can see; fonts/assets named through a variable are not traced, so every file the
 // renderer reads must appear as a literal new URL('./…', import.meta.url). Copy only those and render from there.
 const sources=['design.js','design-pdf.js','pdf.js','render.js','service.js','design-runtime.cjs','api/render.js'];
 const literal=new Set(sources.flatMap(f=>[...readFileSync(new URL('./'+f,import.meta.url),'utf8').matchAll(/new URL\('(\.\/(?:fonts|assets)\/[^']+)'/g)].map(m=>m[1])));
 assert.ok(literal.has('./fonts/Raleway-400.ttf')&&literal.has('./assets/logo-on-light.png'),'brand files must be named literally');
 const dir=mkdtempSync(join(tmpdir(),'renderer-bundle-'));
 try {
  for(const f of sources){mkdirSync(dirname(join(dir,f)),{recursive:true});copyFileSync(new URL('./'+f,import.meta.url),join(dir,f));}
  copyFileSync(new URL('./package.json',import.meta.url),join(dir,'package.json'));
  for(const f of literal){mkdirSync(dirname(join(dir,f)),{recursive:true});copyFileSync(new URL(f,import.meta.url),join(dir,f));}
  symlinkSync(fileURLToPath(new URL('./node_modules',import.meta.url)),join(dir,'node_modules'),'junction');
  const input=fixture();input.template.version='2.0.0';
  writeFileSync(join(dir,'request.json'),JSON.stringify({job_id:'bundle-check',lead_id:null,design_input:input}));
  const script=`import {readFileSync} from 'node:fs';import handler from './api/render.js';
   const call=async(method,body,auth)=>{let code,out;const res={setHeader(){},status(c){code=c;return res;},json(b){out=b;return res;}};
    await handler({method,headers:auth?{authorization:'Bearer '+auth}:{},body},res);return {code,out};};
   const get=await call('GET');const token='t'.repeat(32);
   const post=await call('POST',readFileSync('request.json','utf8'),token);
   console.log(JSON.stringify({get:get.code,post:post.code,files:post.out?.files?.map(f=>f.kind),message:post.out?.message}));`;
  writeFileSync(join(dir,'check.mjs'),script);
  const out=execFileSync(process.execPath,['check.mjs'],{cwd:dir,env:{...process.env,OLIVESOFT_RENDERER_TOKEN:'t'.repeat(32)},encoding:'utf8',timeout:120000});
  assert.deepEqual(JSON.parse(out.trim().split('\n').pop()),{get:200,post:200,files:['pptx','pdf']});
 } finally { rmSync(dir,{recursive:true,force:true}); }
});
