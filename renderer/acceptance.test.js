import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import JSZip from 'jszip';
import {renderDesign,prepareDesign,brandAssets,templateFor} from './design.js';
import {renderDesignPdf} from './design-pdf.js';
import {renderBundle} from './service.js';
import {createHandler} from './api/render.js';
const fixture=()=>{const f=JSON.parse(readFileSync(new URL('../n8n/tests/fixtures/design/all-families.input.json',import.meta.url)));f.template.version='2.0.0';return f;};
test('template 2.0.0 keeps the logo omitted; a flag without traceable approval is insufficient',async()=>{
 const t=templateFor({id:'olivesoft-corporate',version:'2.0.0'});
 assert.equal(t.brand.logo.approvedForUse,false);
 assert.equal(t.tokens.colors['teal.primary'],'#12B5AB');assert.equal(t.tokens.fonts.body,'Raleway');
 assert.equal(brandAssets(t).logoApproved,false);
 const clone=structuredClone(t);clone.brand.logo.approvedForUse=true;
 assert.equal(brandAssets(clone).logoApproved,false,'a flag without traceable asset approval is insufficient');
 const r=await renderDesign(fixture()),z=await JSZip.loadAsync(r.bytes);
 for(let i=1;i<=r.spec.slides.length;i++)assert.doesNotMatch(await z.file(`ppt/slides/slide${i}.xml`).async('string'),/bidder-logo/);
 assert.equal(r.report.brand.logo,'omitted-pending-owner-authorization');
});
test('template 2.0.1 carries the owner-approved logo, larger on the cover and closing slides, in PPTX and PDF',async()=>{
 const registry=JSON.parse(readFileSync(new URL('../docs/proposal-generator/olivesoft-source-registry.json',import.meta.url)));
 const t=templateFor({id:'olivesoft-corporate',version:'2.0.1'}),asset=registry.assets[0];
 assert.equal(asset.approvedForUse,true);assert.equal(t.brand.logo.approvedForUse,true);
 assert.equal(t.brand.logo.approval.registryAssetId,asset.id);assert.equal(t.brand.logo.approval.evidence,asset.approval.evidence);
 assert.equal(brandAssets(t).logoApproved,true);
 const input=fixture();input.template.version='2.0.1';
 const r=await renderDesign(input),z=await JSZip.loadAsync(r.bytes);
 assert.equal(r.report.brand.logo,'olivesoft.fr (approved, checksum-pinned)');assert.ok(!r.report.warnings.includes('NO_APPROVED_LOGOS'));
 assert.ok(!r.report.warnings.some(w=>w.includes('LOGO_OMITTED:bidder')) && r.report.warnings.some(w=>w.includes('LOGO_OMITTED:client')));
 assert.equal(r.report.diagnostics.filter(d=>d.severity==='failure').length,0);
 const width=async i=>{const xml=await z.file(`ppt/slides/slide${i}.xml`).async('string');const m=xml.match(/name="bidder-logo"[\s\S]*?<a:ext cx="(\d+)"/);assert.ok(m,`slide ${i} has the logo`);return Number(m[1]);};
 const widths=[];for(let i=1;i<=r.spec.slides.length;i++)widths.push(await width(i));
 const small=widths[r.spec.slides.findIndex(s=>s.family==='executive')];
 for(const family of ['cover','closing'])assert.ok(widths[r.spec.slides.findIndex(s=>s.family===family)]>=2*small,family+' logo is at least twice the corner logo');
 const pdf=await renderDesignPdf(r.spec);assert.equal(pdf.pageCount,r.spec.slides.length);
});
test('prospect citations survive executive/context notes and QA, and cannot enter team or references',async()=>{
 const input=fixture();input.sources.push({id:'prospect:1',documentId:'synthetic-prospect-record',url:'https://example.test/buyer',section:'Synthetic buyer context'});
 input.slides=input.slides.filter(s=>['executive','context'].includes(s.purpose));
 for(const s of input.slides)s.sourceIds.push('prospect:1');
 const r=await renderDesign(input);assert.ok(r.bytes);
 assert.ok(r.report.citations.every(c=>c.sourceIds.includes('prospect:1')));
 const z=await JSZip.loadAsync(r.bytes);
 for(let i=1;i<=2;i++)assert.match(await z.file(`ppt/notesSlides/notesSlide${i}.xml`).async('string'),/prospect:1/);
 for(const purpose of ['reference','team']){
  const other=fixture();other.sources.push(input.sources.at(-1));
  other.slides=other.slides.filter(s=>s.purpose==='reference');other.slides[0].purpose=purpose==='team'?'appendix':purpose;
  if(purpose==='team')delete other.slides[0].structure;
  other.slides[0].sourceIds.push('prospect:1');
  assert.throws(()=>prepareDesign(other),/PROSPECT_SOURCE_SCOPE/);
 }
});
test('unknown claims and Requires User Input remain visible and QA failures preserve failedStage',async()=>{
 const input=fixture();input.slides=input.slides.filter(s=>s.purpose==='context');
 input.slides[0].body=['Requires User Input: confirm buyer constraints.','Unknown: no evidence of this capability.'];
 input.slides[0].sourceIds=[];input.slides[0].evidence=[];
 const r=await renderDesign(input),z=await JSZip.loadAsync(r.bytes),xml=await z.file('ppt/slides/slide1.xml').async('string');
 assert.match(xml,/Requires User Input/);assert.match(xml,/Unknown:/);assert.doesNotMatch(xml,/Covered/);
 input.slides[0].title='W'.repeat(150);
 const failed=await renderBundle({design_input:input});assert.equal(failed.failedStage,'render');assert.equal(failed.files.length,0);
});
test('renderer API returns load/render failure codes and stage without losing caller-readable details',async()=>{
 const token='synthetic-test-token-123456789';const previous=process.env.OLIVESOFT_RENDERER_TOKEN;process.env.OLIVESOFT_RENDERER_TOKEN=token;
 const invoke=async(handler,method,body)=>{
  let status,payload;const res={setHeader(){},status(s){status=s;return res;},json(p){payload=p;return res;}};
  await handler({method,body,headers:{authorization:'Bearer '+token}},res);return {status,payload};
 };
 try{
  const loadFailed=createHandler(async()=>({failure:'Synthetic missing renderer module'}));
  for(const method of ['GET','POST']){
   const r=await invoke(loadFailed,method,{});assert.equal(r.status,503);assert.equal(r.payload.code,'RENDERER_LOAD_FAILED');assert.equal(r.payload.failedStage,'render');
  }
  const renderFailed=createHandler(async()=>({renderBundle:async()=>{throw Error('Synthetic render failure');}}));
  const r=await invoke(renderFailed,'POST',{});assert.equal(r.status,422);assert.equal(r.payload.code,'RENDER_FAILED');assert.equal(r.payload.failedStage,'render');assert.equal(r.payload.message,'Synthetic render failure');
 }finally{if(previous===undefined)delete process.env.OLIVESOFT_RENDERER_TOKEN;else process.env.OLIVESOFT_RENDERER_TOKEN=previous;}
});
test('independent XML/font/editability validation and PDF rasterization pass for synthetic v2 slides',async(t)=>{
 for(const command of ['python3','pdftotext','pdftoppm'])if(spawnSync(command,['-v']).error)return t.skip('External verification tool unavailable: '+command);
 const r=await renderDesign(fixture()),pdf=await renderDesignPdf(r.spec),dir=mkdtempSync(join(tmpdir(),'codex-v2-'));
 try{
  const pptx=join(dir,'synthetic.pptx');writeFileSync(pptx,r.bytes);writeFileSync(join(dir,'synthetic.spec.json'),JSON.stringify(r.spec));
  const report=JSON.parse(execFileSync('python3',[new URL('./scripts/validate-pptx.py',import.meta.url).pathname,pptx],{encoding:'utf8'}));
  assert.equal(report.fonts,'consistent');assert.ok(report.native_objects>r.spec.slides.length);
  const pdfPath=join(dir,'synthetic.pdf');writeFileSync(pdfPath,pdf.bytes);
  const text=execFileSync('pdftotext',[pdfPath,'-'],{encoding:'utf8'}).replace(/\s+/g,' ');
  for(const slide of r.spec.slides)assert.ok(text.includes(slide.content.title.replace(/\s+/g,' ')),slide.id);
  for(let page=1;page<=pdf.pageCount;page++){
   const png=execFileSync('pdftoppm',['-f',String(page),'-singlefile','-scale-to','320','-png',pdfPath],{maxBuffer:4*1024*1024});
   assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.ok(png.length>1000,`nonempty raster page ${page}`);
  }
  // Make sure the independent validator also rejects inconsistent native fonts.
  const zip=await JSZip.loadAsync(r.bytes);zip.file('ppt/slides/slide1.xml',(await zip.file('ppt/slides/slide1.xml').async('string')).replace('typeface="Raleway"','typeface="Unexpected"'));
  writeFileSync(pptx,await zip.generateAsync({type:'nodebuffer'}));
  assert.throws(()=>execFileSync('python3',[new URL('./scripts/validate-pptx.py',import.meta.url).pathname,pptx],{stdio:'pipe'}));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
