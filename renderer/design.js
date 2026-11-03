// Deterministic formatting boundary: all content and design decisions arrive from n8n.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {posix} from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import JSZip from 'jszip';
const require=createRequire(import.meta.url);
const PptxGenJS=require('pptxgenjs');
const {resolvePresentationDesign,designContrast,template:pinnedTemplate,templates}=require('./design-runtime.cjs');
// Every bundled file is named by a literal URL so Vercel traces it into the function; a missing one fails with a clear code.
const BUNDLED={
 './fonts/DejaVuSans.ttf':new URL('./fonts/DejaVuSans.ttf',import.meta.url),
 './fonts/DejaVuSans-Bold.ttf':new URL('./fonts/DejaVuSans-Bold.ttf',import.meta.url),
 './fonts/Raleway-400.ttf':new URL('./fonts/Raleway-400.ttf',import.meta.url),
 './fonts/Raleway-800.ttf':new URL('./fonts/Raleway-800.ttf',import.meta.url),
 './assets/logo-on-light.png':new URL('./assets/logo-on-light.png',import.meta.url),
 './assets/logo-on-dark.png':new URL('./assets/logo-on-dark.png',import.meta.url),
 './assets/accent-gradient.png':new URL('./assets/accent-gradient.png',import.meta.url),
};
const file=name=>{const url=BUNDLED[name];if(!url)throw Error('ASSET_UNKNOWN:'+name);try{return readFileSync(url);}catch{throw Error('ASSET_MISSING:'+name);}};
// v1 measures with DejaVu; brand templates (v2+) measure and draw with Raleway (OFL, bundled). Loaded on first use.
const fontSets={};
const fontSet=(key,face,regular,bold)=>fontSets[key]??=({face,regular:fontkit.create(file(regular)),bold:fontkit.create(file(bold))});
const hash=b=>createHash('sha256').update(b).digest('hex');
const hex=c=>c.replace('#','');
export function templateFor(ref) {
 const t=templates?.[ref?.version]??(ref?.version===pinnedTemplate.version?pinnedTemplate:null);
 if(!t || ref?.id!==t.id)throw Error('TEMPLATE_VERSION_NOT_FOUND');
 return t;
}
export const fontSetFor=t=>t.tokens.fonts.body==='Raleway'?fontSet('raleway','Raleway','./fonts/Raleway-400.ttf','./fonts/Raleway-800.ttf'):fontSet('dejavu','DejaVu Sans','./fonts/DejaVuSans.ttf','./fonts/DejaVuSans-Bold.ttf');
/** Brand decoration stays independent from explicit authorization of each logo asset. */
export function brandAssets(t) {
 if(!t.brand)return null;
 const load=(spec,name)=>{const bytes=file('./assets/'+name);if(hash(bytes)!==spec.sha256)throw Error('BRAND_ASSET_CHECKSUM');return {bytes,aspect:spec.aspect};};
 const logoApproved=t.brand.logo.approvedForUse===true && t.brand.logo.approval?.status==='approved'
   && typeof t.brand.logo.approval?.approvedBy==='string' && !!t.brand.logo.approval.approvedBy.trim()
   && typeof t.brand.logo.approval?.evidence==='string' && !!t.brand.logo.approval.evidence.trim();
 return {logoApproved,onLight:logoApproved?load(t.brand.logo.onLight,'logo-on-light.png'):null,
   onDark:logoApproved?load(t.brand.logo.onDark,'logo-on-dark.png'):null,gradient:file('./assets/accent-gradient.png')};
}
/** Cover and closing slides carry a larger logo when the template defines a frame for it (2.0.1+). */
export const brandLogoFrame=(frames,family)=>(family==='cover'&&frames.coverLogo)||(family==='closing'&&frames.closingLogo)||frames.bidderLogo;
export function fitLogo(frame,aspect,align='right') {
 let w=frame.w,h=w/aspect;
 if(h>frame.h){h=frame.h;w=h*aspect;}
 return {x:align==='right'?frame.x+frame.w-w:frame.x,y:frame.y+(frame.h-h)/2,w,h};
}
// French punctuation keeps a non-breaking space before : ; ? ! » and after «.
// Only punctuation followed by a space or the end counts, so "10:30" and "https://" stay as they are.
export const frenchTypography=t=>t.replace(/([^\s:;?!])[ \u00A0]?([:;?!»])(?=\s|$)/g,'$1\u00A0$2').replace(/«[ \u00A0]?/g,'«\u00A0');
// Fields the team must fill in ("[DURÉE]") are highlighted in yellow in both exports.
// Measured line breaks may fall inside a field, so a field keeps its highlight across lines.
export const FIELD=/(\[[^\[\]]{2,80}\])/;
export function textRuns(text,options={}) {
 if(!FIELD.test(text))return text;
 const runs=[];
 for(const part of text.split(FIELD).filter(p=>p!=='')){
  const mark=FIELD.test(part)?{highlight:'FFFF00',color:'1F2A3C'}:{},lines=part.split('\n');
  lines.forEach((line,i)=>{if(i>0&&runs.length)runs[runs.length-1].options.breakLine=true;if(line)runs.push({text:line,options:{...options,...mark}});});
 }
 return runs;
}
function wrap(text,font,size,width) {
 const measure=s=>font.layout(s).glyphs.reduce((n,g)=>n+g.advanceWidth,0)/font.unitsPerEm*size/72;
 const lines=[];
 for(const paragraph of text.split('\n')) {
  let line='';
  // Break on ordinary spaces only: a non-breaking space joins its two sides.
  for(const word of paragraph.split(/[ \t\r]+/)) {
   if(measure(word)>width)throw Error('UNBREAKABLE_TEXT_OVERFLOW');
   if(line && measure(line+' '+word)>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;
  }
  lines.push(line);
 }
 return lines;
}
export function prepareDesign(input) {
 const template=templateFor(input?.template);
 const fonts=fontSetFor(template),brand=brandAssets(template);
 const regular=fonts.regular,bold=fonts.bold;
 const spec=resolvePresentationDesign(template,input);
 // Prospect research may explain the buyer context, never bidder credentials or past references.
 for(const slide of spec.slides) {
  const ids=slide.content.sourceIds;
  if(ids.some(id=>/^prospect:\d+$/.test(id)) && !['executive','context'].includes(slide.family))throw Error('PROSPECT_SOURCE_SCOPE');
 }
 const diagnostics=[],repairs=[],typo=input.proposal?.language==='fr'?frenchTypography:t=>t;
 const add=(s,e,severity,code,fix)=>diagnostics.push({slideId:s.id,elementId:e?.id??null,severity,code,recommendedFix:fix});
 const fit=(s,e,text,frame,size,padding=0)=>{
  const font=e.weight===700?bold:regular;
  for(const character of text)if(!font.hasGlyphForCodePoint(character.codePointAt(0)))add(s,e,'failure','MISSING_GLYPH','Use a supported font; do not drop text.');
  let lines;
  try {lines=wrap(text,font,size,frame.w-2*padding);}catch {add(s,e,'failure','TEXT_OVERFLOW','Split or simplify content upstream.');return text;}
  const required=lines.length*size/72*spec.tokens.type.lineHeight;
  if(e.kind==='text' && required>frame.h+.001) {
   let top=spec.tokens.spacing.margin,bottom=spec.format.height-spec.tokens.spacing.margin;
   for(const other of [...s.elements.filter(x=>x.kind==='text' && x!==e),...s.logos]) {
    const r=other.frame;
    if(r && r.x<frame.x+frame.w && r.x+r.w>frame.x) {
     if(r.y+r.h<=frame.y+.001)top=Math.max(top,r.y+r.h+.015);
     else if(r.y>=frame.y+frame.h-.001)bottom=Math.min(bottom,r.y-.015);
    }
   }
   const parent=s.elements.find(c=>c.kind==='shape' && c.frame.x<=frame.x && c.frame.y<=frame.y && c.frame.x+c.frame.w>=frame.x+frame.w-.001 && c.frame.y+c.frame.h>=frame.y+frame.h-.001);
   if(parent){top=Math.max(top,parent.frame.y+spec.tokens.spacing.padding);bottom=Math.min(bottom,parent.frame.y+parent.frame.h-spec.tokens.spacing.padding);}
   if(bottom-top>=required+.01) {
    frame.y=Math.max(top,Math.min(frame.y,bottom-required-.01));frame.h=required+.01;
    repairs.push({slideId:s.id,elementId:e.id,attempt:2,action:'Expand vertically into free space; preserve text, font size and slide bounds.'});
   }
  }
  if(required>frame.h-2*padding+.001) add(s,e,'failure','TEXT_OVERFLOW','Split the slide or enlarge its approved layout frame.');
  if(lines.length>1 && !text.includes('\n'))repairs.push({slideId:s.id,elementId:e.id,attempt:1,action:'Insert measured line breaks; preserve words, size and frame.'});
  return lines.join('\n');
 };
 for(const s of spec.slides) {
  for(const warning of s.warnings)add(s,null,'warning',warning,'Review before external use.');
  for(const e of s.elements) {
   if(e.fontFace) {
    if(e.fontFace!==fonts.face)repairs.push({slideId:s.id,elementId:e.id,attempt:1,action:`Use measured font ${fonts.face} instead of ${e.fontFace}.`});
    e.fontFace=fonts.face;
   }
   if(e.kind==='text') {
    const card=s.elements.find(c=>c.kind==='shape' && c.frame.x<=e.frame.x && c.frame.y<=e.frame.y && c.frame.x+c.frame.w>=e.frame.x+e.frame.w-.001 && c.frame.y+c.frame.h>=e.frame.y+e.frame.h-.001);
    if(designContrast(e.color,card?.fill??s.background)<spec.tokens.contrast.normal)add(s,e,'failure','ESSENTIAL_CONTRAST','Select an accessible foreground/background pair.');
    e.renderText=fit(s,e,typo(e.text),e.frame,e.fontSize);
   } else if(e.kind==='table') {
    const widths=e.widths??e.columns.map(()=>1/e.columns.length);
    e.renderRows=[e.columns,...e.rows].map(row=>row.map((value,c)=>fit(s,e,typo(value),{w:e.frame.w*widths[c],h:e.frame.h/(e.rows.length+1)},e.fontSize,e.padding)));
   } else if(e.kind==='chart') {
    add(s,e,'warning','CHART_LABEL_RENDER_REVIEW','Review labels and numeric scales in PowerPoint.');
   }
  }
  if(s.logos.length)add(s,null,'failure','ASSET_BYTES_UNAVAILABLE','Supply approved checksum-verified asset bytes through an authorized asset adapter.');
 }
 const report={schemaVersion:1,proposalId:spec.proposalId,template:spec.template,provisionalBrand:template.provisionalBrand,
  checks:{fontMetrics:`${fonts.face} regular/bold`,overflow:'measured-preflight-only',contrast:'essential-text-pairs',rendering:'unavailable',visualInspection:'not-performed',secondaryRenderer:'unavailable',archive:'pending'},
  fonts:{requested:spec.tokens.fonts,used:fonts.face,embedded:false,warning:brand?'PPTX names Raleway with Arial fallback; install Raleway (OFL) for exact layout. The PDF embeds it.':'Recipient font substitution remains unverified.'},
  brand:brand?{logo:brand.logoApproved?'olivesoft.fr (approved, checksum-pinned)':'omitted-pending-owner-authorization',source:template.brand.source}:null,
  citations:spec.slides.map(s=>({slideId:s.id,family:s.family,sourceIds:[...s.content.sourceIds]})),
  repairPolicy:{maximumAttemptsPerElement:2,appliedAttempts:repairs.some(r=>r.attempt===2)?2:1,contentEdits:false},repairs,diagnostics,
  rubric:{target:4,scale:[0,5],scores:null,reason:'No rendered-slide inspection.'},
  // The template's approved brand logo is the bidder logo, so the per-proposal bidder omission no longer applies.
  warnings:[...spec.warnings.filter(w=>!(brand?.logoApproved && /:LOGO_OMITTED:bidder:/.test(w))),...(brand?brand.logoApproved?[]:['NO_APPROVED_LOGOS']:['PROVISIONAL_BRAND','NO_APPROVED_LOGOS']),'RENDERED_VISUAL_QA_REQUIRED','RECIPIENT_FONT_SUBSTITUTION_UNVERIFIED']};
 report.status=diagnostics.some(d=>d.severity==='failure')?'failed':'structural-only';
 return {spec,report};
}
export async function validateDesignArchive(bytes,spec) {
 const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
 for(const name of Object.keys(zip.files).filter(n=>n.endsWith('.rels'))) {
  const rels=await zip.file(name).async('string');
  for(const rel of rels.matchAll(/<Relationship\s[^>]*\/>/g)) {
   if(/TargetMode="External"/.test(rel[0]))continue;
   const target=/Target="([^"]+)"/.exec(rel[0])?.[1];
   if(!target)throw Error('ARCHIVE_RELATIONSHIP');
   const resolved=target.startsWith('/')?target.slice(1):posix.normalize(posix.join(posix.dirname(posix.dirname(name)),target));
   if(!zip.file(resolved))throw Error('ARCHIVE_MISSING_ASSET:'+resolved);
  }
 }
 const presentation=await zip.file('ppt/presentation.xml')?.async('string');
 const relationships=await zip.file('ppt/_rels/presentation.xml.rels')?.async('string');
 if(!presentation || !relationships)throw Error('ARCHIVE_PRESENTATION_MISSING');
 const order=[...presentation.matchAll(/<p:sldId\s[^>]*r:id="([^"]+)"/g)].map(m=>m[1]);
 for(const [i,id] of order.entries()) {
  const rel=[...relationships.matchAll(/<Relationship\s[^>]*\/>/g)].find(m=>m[0].includes(`Id="${id}"`));
  if(!rel || !rel[0].includes(`Target="slides/slide${i+1}.xml"`))throw Error('ARCHIVE_SLIDE_ORDER');
 }
 if(order.length!==spec.slides.length)throw Error('ARCHIVE_SLIDE_COUNT');
 const slideNames=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n));
 if(slideNames.length!==spec.slides.length)throw Error('ARCHIVE_SLIDE_COUNT');
 const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
 for(const s of spec.slides) {
  const xml=await zip.file(`ppt/slides/slide${s.index}.xml`).async('string');
  let textXml=xml;
  const rels=zip.file(`ppt/slides/_rels/slide${s.index}.xml.rels`);
  if(rels)for(const m of (await rels.async('string')).matchAll(/Target="(?:\.\.\/charts\/|\/ppt\/charts\/)(chart\d+\.xml)"/g)) {
   const chart=zip.file('ppt/charts/'+m[1]);if(!chart)throw Error('ARCHIVE_MISSING_CHART');textXml+=' '+await chart.async('string');
  }
  const texts=[...textXml.matchAll(/<(?:a:t|c:v)>([\s\S]*?)<\/(?:a:t|c:v)>/g)].map(m=>m[1]).join(' ').replace(/\s+/g,' ');
  if(!texts)throw Error('ARCHIVE_EMPTY_SLIDE');
  for(const expected of [s.content.title,...s.content.body])if(!texts.includes(escape(expected).replace(/\s+/g,' ')))throw Error('ARCHIVE_CONTENT_LOSS:'+s.id);
  for(const m of xml.matchAll(/<a:xfrm[^>]*>\s*<a:off x="(\d+)" y="(\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"/g)) {
   const [x,y,w,h]=m.slice(1).map(Number);
   if(x+w>spec.format.width*914400+10 || y+h>spec.format.height*914400+10)throw Error('ARCHIVE_BOUNDS');
  }
 }
 if(!zip.file('ppt/presentation.xml'))throw Error('ARCHIVE_PRESENTATION_MISSING');
 return {slideCount:slideNames.length,crc:true,requiredText:true,bounds:'native-shape-transforms',editability:'native-text-shapes-tables-charts'};
}
export async function renderDesign(input) {
 const {spec,report}=prepareDesign(input);
 if(report.status==='failed')return {bytes:null,spec,report};
 const template=templateFor(input.template),brand=brandAssets(template),v=spec.tokens,accent=v.chrome.accent??{};
 const png=bytes=>'image/png;base64,'+bytes.toString('base64');
 const pptx=new PptxGenJS();
 pptx.defineLayout({name:'CORPORATE',width:spec.format.width,height:spec.format.height});pptx.layout='CORPORATE';
 pptx.title=input.proposal.title;pptx.author=input.proposal.bidderName;pptx.company=input.proposal.bidderName;pptx.lang=input.proposal.language==='fr'?'fr-FR':'en-US';
 for(const s of spec.slides) {
  const slide=pptx.addSlide();slide.background={color:hex(s.background)};
  const dark=s.surface==='dark';
  if(brand && dark)slide.addImage({data:png(brand.gradient),x:0,y:0,w:.14,h:spec.format.height,objectName:'brand-band'});
  if(brand && !dark) {
   const title=s.elements.find(e=>e.id==='title');
   if(title)slide.addShape(pptx.ShapeType.rect,{x:title.frame.x-.2,y:title.frame.y+.08,w:.07,h:.42,line:{color:hex(v.colors[accent.titleBar]),transparency:100},fill:{color:hex(v.colors[accent.titleBar])},objectName:'title-accent'});
   const footer=s.elements.find(e=>e.id==='footer');
   if(footer)slide.addShape(pptx.ShapeType.line,{x:footer.frame.x,y:footer.frame.y-.1,w:footer.frame.w,h:0,line:{color:hex(accent.footerRule),width:.75},objectName:'footer-rule'});
  }
  for(const e of s.elements) {
   const f=e.frame;
   if(e.kind==='text') {
    const heading=brand && e.id==='title';
    slide.addText(textRuns(e.renderText),{...f,fontFace:e.fontFace,fontSize:e.fontSize,bold:e.weight===700,color:hex(heading && !dark?v.colors['navy.royal']:e.color),margin:0,align:'left',valign:'top',breakLine:false,lineSpacingMultiple:v.type.lineHeight,objectName:e.id});
   }
   else if(e.kind==='shape') {
    slide.addShape(pptx.ShapeType.rect,{...f,line:brand?{color:hex(accent.cardBorder),width:.75}:{color:hex(e.fill),transparency:100},fill:{color:hex(e.fill)},objectName:e.id});
    if(brand)slide.addShape(pptx.ShapeType.rect,{x:f.x,y:f.y,w:f.w,h:.05,line:{color:hex(v.colors[accent.cardStripe]),transparency:100},fill:{color:hex(v.colors[accent.cardStripe])},objectName:e.id+'-stripe'});
   }
   else if(e.kind==='connector')slide.addShape(pptx.ShapeType.line,{x:Math.min(e.start.x,e.end.x),y:Math.min(e.start.y,e.end.y),w:Math.abs(e.end.x-e.start.x),h:Math.abs(e.end.y-e.start.y),flipH:e.end.x<e.start.x,flipV:e.end.y<e.start.y,line:{color:hex(e.color),width:1.5,beginArrowType:'none',endArrowType:'triangle'},objectName:e.id});
   else if(e.kind==='table')slide.addTable(e.renderRows.map((r,i)=>r.map(text=>({text:textRuns(text),options:{fill:hex(i===0?e.headerFill:brand && i%2===0?accent.tableStripe:v.colors.white),color:hex(i===0?e.headerColor:e.color),bold:i===0}}))),{...f,colW:(e.widths??e.columns.map(()=>1/e.columns.length)).map(w=>f.w*w),rowH:f.h/e.renderRows.length,fontFace:e.fontFace,fontSize:e.fontSize,margin:e.padding*72,border:{type:'solid',pt:.5,color:hex(brand?accent.cardBorder:v.colors.paper)},autoPage:false,verbose:false});
   else if(e.kind==='chart')slide.addChart(pptx.ChartType.bar,[{name:e.unit,labels:e.points.map(p=>p.label),values:e.points.map(p=>p.value)}],{...f,fontFace:e.fontFace,fontSize:14,dataLabelFontFace:e.fontFace,dataLabelFontSize:14,dataLabelColor:hex(e.labelColor),catAxisLabelColor:hex(e.labelColor),valAxisLabelColor:hex(e.labelColor),catAxisLabelFontFace:e.fontFace,catAxisLabelFontSize:e.fontSize,valAxisLabelFontFace:e.fontFace,valAxisLabelFontSize:14,valAxisMinVal:0,showLegend:false,showValue:true,chartColors:e.seriesColors.map(hex),showTitle:false});
   else if(e.kind==='decoration') {
    // v2 replaces the dot motif with the logo's gradient as a slim vertical accent.
    if(brand)slide.addImage({data:png(brand.gradient),x:f.x+f.w-.08,y:f.y,w:.08,h:f.h,objectName:e.id});
    else for(let i=0;i<7;i++)slide.addShape(pptx.ShapeType.ellipse,{x:f.x+(i%2)*.25,y:f.y+i*.45,w:.09,h:.09,line:{transparency:100},fill:{color:hex(e.gradient[i%2])}});
   }
   else throw Error('UNSUPPORTED_RENDER_ELEMENT');
  }
  if(brand) {
   const logo=dark?brand.onDark:brand.onLight;
   if(brand.logoApproved)slide.addImage({data:png(logo.bytes),...fitLogo(brandLogoFrame(v.frames,s.family),logo.aspect),objectName:'bidder-logo',altText:`${input.proposal.bidderName} logo`});
   const notes=[s.content.speakerNotes,
    ...spec.sources.filter(ref=>s.content.sourceIds.includes(ref.id)).map(ref=>`Source ${ref.id}: ${ref.section??''} ${ref.url??ref.documentId??''}`.trim()),
    s.content.requirementIds.length?`Requirements: ${s.content.requirementIds.join(', ')}`:null].filter(Boolean);
   slide.addNotes(notes.join('\n')||' ');
  }
  else slide.addNotes(JSON.stringify({speakerNotes:s.content.speakerNotes,sources:spec.sources.filter(ref=>s.content.sourceIds.includes(ref.id)),requirementIds:s.content.requirementIds,template:spec.template,provisionalBrand:true}));
 }
 const bytes=Buffer.from(await pptx.write({outputType:'nodebuffer'}));
 report.checks.archive=await validateDesignArchive(bytes,spec);
 report.artifact={sha256:hash(bytes),sizeBytes:bytes.length,slideCount:spec.slides.length};
 return {bytes,spec,report};
}
