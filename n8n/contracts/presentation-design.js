// Import-free, deterministic Phase 5 contract. Embedded unchanged into workflow 20.
// No networking, models, filesystem access, rendering or state transitions.
const DESIGN_FAMILIES = ['cover','executive','context','solution','architecture','methodology','timeline','deliverables','benefits','risk','governance','reference','divider','closing','appendix'];
function designAssert(ok, code) { if (!ok) throw Error(code); }
function designText(v, max=2000) { designAssert(typeof v==='string' && v.trim().length>0 && v.length<=max,'INVALID_DESIGN_TEXT'); return v; }
function designIds(v) { designAssert(Array.isArray(v) && v.length<=400 && new Set(v).size===v.length && v.every(x=>typeof x==='string' && x.length>0 && x.length<=160),'INVALID_DESIGN_IDS'); }
function designNumber(v, min, max) { designAssert(Number.isFinite(v) && v>=min && v<=max,'INVALID_DESIGN_NUMBER'); }
function designRect(r, width, height) {
 designAssert(r && ['x','y','w','h'].every(k=>Number.isFinite(r[k])) && r.x>=0 && r.y>=0 && r.w>0 && r.h>0 && r.x+r.w<=width+0.00001 && r.y+r.h<=height+0.00001,'DESIGN_BOUNDS');
}
function designOverlaps(a,b) {return Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.00001 && Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.00001;}
function designContrast(a,b) {
 const luminance=c=>{ const rgb=c.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4); return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722; };
 const x=luminance(a),y=luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
function validateDesignTemplate(t) {
 designAssert(t?.schemaVersion===1 && /^[a-z][a-z0-9-]{1,79}$/.test(t.id) && /^\d+\.\d+\.\d+$/.test(t.version),'INVALID_TEMPLATE_ID');
 designAssert((t.provisionalBrand===true && t.approval?.status==='provisional') || (t.provisionalBrand===false && t.approval?.status==='approved'),'INVALID_BRAND_STATUS');
 designAssert(t.format?.id==='16:9' && t.format.unit==='inch' && Math.abs(t.format.width/t.format.height-16/9)<.001,'UNSUPPORTED_DESIGN_FORMAT');
 designNumber(t.format.width,10,20); designNumber(t.format.height,5,12);
 const v=t.tokens;
 designAssert(v && Object.keys(v.colors).sort().join()===['navy.deep','navy.royal','teal.primary','mint.secondary','paper','white','ink','gray.muted'].sort().join() && Object.values(v.colors).every(c=>/^#[0-9A-Fa-f]{6}$/.test(c)),'INVALID_PALETTE');
 for(const f of [v.fonts.heading,v.fonts.body,...v.fonts.fallbacks])designAssert(/^[A-Za-z][A-Za-z0-9 -]{0,59}$/.test(f),'INVALID_FONT');
 designAssert(new Set([v.fonts.heading,v.fonts.body]).size<=2 && v.fonts.fallbacks.length>=1 && v.fonts.fallbacks.length<=4,'FONT_FAMILIES');
 for(const [key,min,max] of [['title',30,38],['cover',42,56],['section',38,48],['body',16,24],['table',16,24],['caption',12,16],['minimumBody',16,24],['minimumCaption',12,16],['lineHeight',1,1.5]])designNumber(v.type[key],min,max);
 designAssert(v.type.body>=v.type.minimumBody && v.type.table>=v.type.minimumBody && v.type.caption>=v.type.minimumCaption,'FONT_BELOW_CONFIGURED_MINIMUM');
 designNumber(v.spacing.margin,.55,.75); designNumber(v.spacing.gutter,.15,.50); designNumber(v.spacing.padding,.10,.25); designNumber(v.spacing.baseline,.05,.20);
 designNumber(v.density.standardWords,45,65); designNumber(v.density.standardItems,4,5); designNumber(v.density.denseWords,65,180); designNumber(v.density.maxTitleWords,10,20);
 designAssert(v.contrast.normal>=4.5 && v.contrast.large>=3,'CONTRAST_TARGET');
 for(const key of ['header','title','content','annotation','heroTitle','heroContent','footer','bidderLogo','clientLogo']) {
  const r=v.frames[key];designRect(r,t.format.width,t.format.height);
  designAssert(r.x>=v.spacing.margin && r.x+r.w<=t.format.width-v.spacing.margin+.00001 && r.y>=v.spacing.margin && r.y+r.h<=t.format.height-v.spacing.margin+.00001,'DESIGN_MARGINS');
 }
 for(const logo of ['bidderLogo','clientLogo'])for(const region of ['header','title','content','annotation','heroTitle','heroContent','footer'])designAssert(!designOverlaps(v.frames[logo],v.frames[region]),'LOGO_FRAME_COLLISION');
 designAssert(!designOverlaps(v.frames.bidderLogo,v.frames.clientLogo),'LOGO_FRAME_COLLISION');
 // Optional larger brand-logo frames (2.0.1+) only need to clear what the cover and closing slides actually draw.
 const closing=t.layouts?.find(l=>l.id==='closing-v1');
 const used={coverLogo:['header','heroTitle','heroContent','footer'].map(k=>v.frames[k]).concat([v.motif?.region]),
   closingLogo:['header','title','footer'].map(k=>v.frames[k]).concat((closing?.slots??[]).map(r=>({x:v.frames.content.x+r.x*v.frames.content.w,y:v.frames.content.y+r.y*v.frames.content.h,w:r.w*v.frames.content.w,h:r.h*v.frames.content.h})))};
 for(const key of ['coverLogo','closingLogo'])if(v.frames[key]) {
  const r=v.frames[key];designRect(r,t.format.width,t.format.height);
  designAssert(r.x>=v.spacing.margin && r.x+r.w<=t.format.width-v.spacing.margin+.00001 && r.y>=v.spacing.margin && r.y+r.h<=t.format.height-v.spacing.margin+.00001,'DESIGN_MARGINS');
  for(const region of used[key])designAssert(region && !designOverlaps(r,region),'LOGO_FRAME_COLLISION');
 }
 for(const name of ['light','dark']) {
  const s=v.surfaces[name];designAssert(s && ['background','foreground','secondary','card'].every(k=>Object.hasOwn(v.colors,s[k])),'INVALID_SURFACE');
  for(const bg of [s.background,s.card])for(const fg of [s.foreground,s.secondary])designAssert(designContrast(v.colors[fg],v.colors[bg])>=v.contrast.normal,'ESSENTIAL_CONTRAST');
 }
 designAssert(v.logo.fit==='contain' && v.logo.preserveAspectRatio===true && v.logo.recolor===false && v.logo.crop===false && v.logo.stretch===false && v.logo.variants.light==='on-light' && v.logo.variants.dark==='on-dark','INVALID_LOGO_RULES');
 designNumber(v.logo.clearSpace,.05,.20);designNumber(v.logo.minimumWidth,.5,1);designNumber(v.logo.minimumHeight,.15,.30);
 designAssert(v.chrome.textFit==='reject-overflow' && v.chrome.editable===true && v.motif.behindText===false && v.motif.maxAnchors===1 && v.motif.shadow==='none' && v.diagrams.editable===true && v.charts.editable===true && v.charts.inventMissingData===false,'INVALID_EDITABILITY_POLICY');
 designRect(v.motif.region,t.format.width,t.format.height);
 designAssert(v.motif.region.x>=v.frames.heroTitle.x+v.frames.heroTitle.w && v.motif.region.x>=v.frames.heroContent.x+v.frames.heroContent.w,'MOTIF_BEHIND_TEXT');
 // One base layout per family ("<family>-v1"); 2.1.0+ may add named variants ("appendix-team") that a slide selects.
 designAssert(Array.isArray(t.layouts) && DESIGN_FAMILIES.every(f=>t.layouts.filter(l=>l.id===f+'-v1').length===1) && new Set(t.layouts.map(l=>l.id)).size===t.layouts.length,'INVALID_LAYOUT_REGISTRY');
 for(const l of t.layouts) {
  designAssert(DESIGN_FAMILIES.includes(l.family) && (l.id===l.family+'-v1' || new RegExp('^'+l.family+'-[a-z][a-z0-9]{1,23}$').test(l.id)) && ['light','dark'].includes(l.surface),'INVALID_LAYOUT');
  designAssert(Array.isArray(l.bodyRange) && l.bodyRange.length===2 && l.bodyRange.every(Number.isInteger) && l.bodyRange[0]>=0 && l.bodyRange[0]<=l.bodyRange[1] && l.bodyRange[1]<=24,'INVALID_LAYOUT_CAPACITY');
  designAssert(Array.isArray(l.slots) && (l.columns || l.slots.length>=l.bodyRange[1]),'INVALID_LAYOUT_SLOTS');
  for(const r of l.slots)designRect(r,1,1);
  for(let i=0;i<l.slots.length;i++)for(let j=i+1;j<l.slots.length;j++)designAssert(!designOverlaps(l.slots[i],l.slots[j]),'LAYOUT_SLOT_COLLISION');
  if(l.columns)designAssert(l.columns.length>=3 && l.columns.length<=5 && l.columns.every(c=>typeof c==='string') && l.columnsFr.length===l.columns.length,'INVALID_TABLE_COLUMNS');
  if(l.widths)designAssert(Array.isArray(l.widths) && l.widths.length===l.columns?.length && l.widths.every(w=>Number.isFinite(w) && w>=.1) && Math.abs(l.widths.reduce((a,b)=>a+b,0)-1)<.001,'INVALID_TABLE_WIDTHS');
 }
 return t;
}
function designMerge(t, brand) {
 const out=JSON.parse(JSON.stringify(t));
 if(brand) {
  designAssert(brand.role==='bidder' && typeof brand.profileId==='string' && brand.status==='provisional' && Object.keys(brand).every(k=>['role','profileId','status','colors','fonts'].includes(k)),'INVALID_BRAND_OVERRIDE');
  for(const section of ['colors','fonts'])if(brand[section]) {
   designAssert(Object.keys(brand[section]).every(k=>Object.hasOwn(out.tokens[section],k) && (section!=='fonts' || ['heading','body'].includes(k))),'INVALID_BRAND_TOKEN');
   Object.assign(out.tokens[section],brand[section]);
  }
 }
 validateDesignTemplate(out);return out;
}
function designFitLogo(asset, frame, rules) {
 designNumber(asset.width,1,10000);designNumber(asset.height,1,10000);
 const available={w:frame.w-2*rules.clearSpace,h:frame.h-2*rules.clearSpace};
 const scale=Math.min(available.w/asset.width,available.h/asset.height),w=asset.width*scale,h=asset.height*scale;
 designAssert(w>=rules.minimumWidth && h>=rules.minimumHeight,'LOGO_TOO_SMALL');
 return {x:frame.x+(frame.w-w)/2,y:frame.y+(frame.h-h)/2,w,h};
}
function designLogo(profile, surface, frame, rules, choices, warnings) {
 const choice=choices?.[profile.role]?.[rules.variants[surface]];
 if(!choice) { warnings.push('LOGO_OMITTED:'+profile.role+':'+surface+':approval-required');return null; }
 const a=profile.assets?.find(x=>x.id===choice.assetId);
 designAssert(profile.identityVerified===true && choice.profileId===profile.id && choice.role===profile.role && choice.variant===rules.variants[surface] && choice.approvedForUse===true && a?.kind==='logo' && a.verified===true && a.approvedForUse===true && a.approvedVariants?.includes(choice.variant) && a.width===choice.width && a.height===choice.height && typeof a.rights==='string' && a.rights.trim() && profile.sources?.some(s=>s.id===a.sourceId && s.role===profile.role),'UNAPPROVED_OR_MIXED_LOGO');
 designAssert(/^[a-f0-9]{64}$/.test(a.contentSha256??'') && choice.contentSha256===a.contentSha256,'LOGO_CHECKSUM');
 return {role:profile.role,profileId:profile.id,assetId:a.id,sourceId:a.sourceId,variant:choice.variant,rights:a.rights,contentSha256:a.contentSha256,frame:designFitLogo(choice,frame,rules),fit:'contain',recolor:false,crop:false};
}
function resolvePresentationDesign(template, input) {
 designAssert(input && JSON.stringify(input).length<=500000,'DESIGN_INPUT_LIMIT');
 designAssert(input.schemaVersion===1 && input.template?.id===template.id && input.template.version===template.version,'TEMPLATE_VERSION_MISMATCH');
 const {profiles,proposal}=input;
 designAssert(proposal && typeof proposal.id==='string' && proposal.id.length<=160 && ['en','fr'].includes(proposal.language),'INVALID_PROPOSAL_DESIGN');
 designText(proposal.title,160);
 if(proposal.headerTitle!==undefined)designText(proposal.headerTitle,90);
 for(const role of ['bidder','client']) {
  const p=profiles?.[role];designAssert(p?.role===role && typeof p.id==='string' && p.id.length>0 && p.name===proposal[role+'Name'],'BRAND_IDENTITY_CONFLICT');
  designText(p.name,100);
 }
 designAssert(profiles.bidder.id!==profiles.client.id,'BRAND_IDENTITY_CONFLICT');
 if(input.bidderBrand)designAssert(input.bidderBrand.profileId===profiles.bidder.id,'BRAND_IDENTITY_CONFLICT');
 const t=designMerge(template,input.bidderBrand),v=t.tokens;
 designAssert(Array.isArray(input.slides) && input.slides.length>0 && input.slides.length<=100 && new Set(input.slides.map(s=>s.id)).size===input.slides.length,'DESIGN_SLIDE_LIMIT');
 const sources=input.sources??[];designAssert(Array.isArray(sources) && new Set(sources.map(s=>s.id)).size===sources.length,'DUPLICATE_DESIGN_SOURCE');
 const sourceSet=new Set(sources.map(s=>s.id));
 const warnings=t.provisionalBrand?['PROVISIONAL_BRAND:palette-fonts-logo-rules-await-approval','FONT_FALLBACK_UNTESTED:rendering-deferred-to-phase6']:[];
 const specs=input.slides.map((s,index)=>{
  designText(s.id,160);designText(s.title,180);designText(s.purpose,80);
  designAssert(Array.isArray(s.body) && s.body.length<=24,'CONTENT_DENSITY_SPLIT_REQUIRED');s.body.forEach(x=>designText(x));
  designIds(s.sourceIds);designIds(s.requirementIds);designAssert(s.sourceIds.every(id=>sourceSet.has(id)),'INVALID_DESIGN_SOURCE');
  designAssert(s.speakerNotes===null || typeof s.speakerNotes==='string','INVALID_NOTES');
  for(const e of s.evidence??[])designAssert(Number.isInteger(e.bodyIndex) && e.bodyIndex>=0 && e.bodyIndex<s.body.length && e.sourceIds.every(id=>s.sourceIds.includes(id)),'INVALID_DESIGN_EVIDENCE');
  // Semantic purpose first; generic Phase 4 prose remains generic, never reinterpreted as a chart/table.
  let family=DESIGN_FAMILIES.includes(s.purpose)?s.purpose:({summary:s.body.length===4?'executive':s.body.length<=2?'context':'appendix',response:'appendix',approach:s.structure?.type==='diagram'?'methodology':s.body.length<=2?'context':'appendix',next:'closing'})[s.purpose];
  designAssert(family,'UNSUPPORTED_SLIDE_PURPOSE');
  designAssert(s.layout===undefined || (typeof s.layout==='string' && t.layouts.some(x=>x.id===s.layout && x.family===family)),'UNKNOWN_LAYOUT');
  designAssert(s.annotation===undefined || (typeof s.annotation==='string' && s.annotation.trim() && s.annotation.length<=160),'INVALID_ANNOTATION');
  const l=t.layouts.find(x=>x.id===(s.layout??family+'-v1')),local=[];
  designAssert(s.body.length>=l.bodyRange[0] && s.body.length<=l.bodyRange[1],'LAYOUT_CAPACITY_SPLIT_REQUIRED');
  const dense=['appendix','deliverables','risk'].includes(family);
  const words=s.body.join(' ').trim().split(/\s+/).filter(Boolean).length;
  designAssert(words<=(dense?v.density.denseWords:v.density.standardWords),'CONTENT_DENSITY_SPLIT_REQUIRED');
  if(dense || s.body.length>v.density.standardItems)local.push('DENSITY_REVIEW:structured-or-dense-layout');
  if(s.title.split(/\s+/).length>v.density.maxTitleWords || s.title===s.title.toUpperCase())local.push('TITLE_REVIEW:sentence-case-takeaway-required');
  const hero=['cover','divider'].includes(family),surface=v.surfaces[l.surface],note=!!s.annotation && !hero;
  // An annotation line sits at the top of the content area, so a two-line title never runs into it.
  const frame=hero?v.frames.heroContent:note?{...v.frames.content,y:v.frames.content.y+.32,h:v.frames.content.h-.32}:v.frames.content;
  const absolute=r=>({x:frame.x+r.x*frame.w,y:frame.y+r.y*frame.h,w:r.w*frame.w,h:r.h*frame.h});
  const elements=[];
  const text=(id,text,rect,size,color,extra={})=>elements.push({id,kind:'text',text,frame:rect,fontFace:v.fonts.body,fontSize:size,color,editable:true,align:'left',lineHeight:v.type.lineHeight,fit:'reject-overflow',...extra});
  text('header',proposal.headerTitle??proposal.title,v.frames.header,v.type.caption,v.colors[surface.secondary]);
  if(note)text('annotation',s.annotation,{...v.frames.content,h:.25},v.type.caption,v.colors[surface.secondary]);
  text('title',s.title,hero?v.frames.heroTitle:v.frames.title,family==='cover'?v.type.cover:family==='divider'?v.type.section:v.type.title,v.colors[surface.foreground],{fontFace:v.fonts.heading,weight:700});
  text('footer',`${profiles.bidder.name} / ${profiles.client.name} / ${index+1}`,v.frames.footer,v.type.caption,v.colors[surface.secondary]);
  let bindings=[];
  if(l.columns && (family!=='appendix' || s.structure?.type==='table')) {
   designAssert(s.structure?.type==='table' && s.body.length%l.columns.length===0,'TABLE_REQUIRES_COMPLETE_ROWS');
   const columns=proposal.language==='fr'?l.columnsFr:l.columns;
   designAssert(frame.h/(s.body.length/columns.length+1)-2*v.spacing.padding>=v.type.table/72*v.type.lineHeight,'TABLE_ROW_HEIGHT_SPLIT_REQUIRED');
   elements.push({id:'table',kind:'table',frame,columns,...(l.widths?{widths:l.widths}:{}),rows:Array.from({length:s.body.length/columns.length},(_,row)=>s.body.slice(row*columns.length,(row+1)*columns.length)),bodyIndices:s.body.map((_,i)=>i),fontFace:v.fonts.body,fontSize:v.type.table,headerFill:v.colors['navy.royal'],headerColor:v.colors.white,color:v.colors[surface.foreground],editable:true,padding:v.spacing.padding});
   bindings=s.body.map((_,i)=>i);
  } else {
   if(family==='appendix') {
    designAssert(s.body.length<=5,'APPENDIX_PROSE_SPLIT_REQUIRED');
   }
   for(let i=0;i<s.body.length;i++) {
    const r=family==='appendix'?{x:0,y:i/s.body.length,w:1,h:1/s.body.length-.035}:l.slots[i];
    const slot=absolute(r);bindings.push(i);
    if(['solution','executive','architecture','methodology','benefits','governance'].includes(family))elements.push({id:'card-'+i,kind:'shape',shape:'rectangle',frame:slot,fill:v.colors[surface.card],editable:true});
    const inner={x:slot.x+v.spacing.padding,y:slot.y+v.spacing.padding,w:slot.w-2*v.spacing.padding,h:slot.h-2*v.spacing.padding};
    designAssert(inner.h>=v.type.body/72*v.type.lineHeight,'TEXT_FRAME_TOO_SHORT');
    text('body-'+i,s.body[i],inner,v.type.body,v.colors[surface.foreground],{bodyIndex:i});
   }
  }
  const bodyElement=i=>elements.find(e=>e.id==='card-'+i)??elements.find(e=>e.bodyIndex===i);
  if(family==='architecture' || family==='methodology') {
   designAssert(s.structure?.type==='diagram' && typeof s.structure.conceptual==='boolean' && Array.isArray(s.structure.edges) && s.structure.edges.length<=l.diagram.maxEdges,'DIAGRAM_STRUCTURE_REQUIRED');
   if(s.structure.conceptual) {local.push(l.diagram.conceptualLabel);text('diagram-status',proposal.language==='fr'?'Démarche proposée, à valider ensemble':l.diagram.conceptualLabel,v.frames.annotation,v.type.caption,v.colors[surface.secondary]);}
   else designAssert(s.sourceIds.length>0,'LITERAL_DIAGRAM_REQUIRES_SOURCE');
   for(const [i,e] of s.structure.edges.entries()) {
    designAssert(Number.isInteger(e.from) && Number.isInteger(e.to) && e.from!==e.to && bodyElement(e.from) && bodyElement(e.to),'INVALID_DIAGRAM_EDGE');
    const a=bodyElement(e.from).frame,b=bodyElement(e.to).frame;
    const sameRow=Math.abs(a.y-b.y)<.01,forward=sameRow?a.x<b.x:a.y<b.y;
    const start=sameRow?{x:forward?a.x+a.w:a.x,y:a.y+a.h/2}:{x:a.x+a.w/2,y:forward?a.y+a.h:a.y};
    const end=sameRow?{x:forward?b.x:b.x+b.w,y:b.y+b.h/2}:{x:b.x+b.w/2,y:forward?b.y:b.y+b.h};
    elements.push({id:'edge-'+i,kind:'connector',from:'card-'+e.from,to:'card-'+e.to,path:'orthogonal',start,end,color:v.colors[v.diagrams.lineColor],editable:true});
   }
  }
  if(family==='timeline') {
   designAssert(s.structure?.type==='timeline' && s.structure.statuses?.length===s.body.length && s.structure.statuses.every(x=>l.timeline.statuses.includes(x)),'TIMELINE_STATUS_REQUIRED');
   s.structure.statuses.forEach((status,i)=>{if(status==='committed')designAssert(s.sourceIds.length>0,'COMMITTED_TIMELINE_REQUIRES_SOURCE');text('status-'+i,proposal.language==='fr'?{estimated:'estimé',committed:'engagé',undated:'non daté'}[status]:status,absolute({x:0,y:i*.205,w:.11,h:.16}),v.type.caption,v.colors[surface.secondary]);});
  }
  if(family==='benefits' && s.structure?.type==='chart') {
   const d=s.structure;
   designAssert(d.chartType==='bar' && Array.isArray(d.points) && d.points.length>0 && d.points.length<=l.chart.maxPoints && d.points.length===s.body.length,'INVALID_CHART');
   designText(d.unit,40);
   d.points.forEach((p,i)=>{designAssert(p.bodyIndex===i && Number.isFinite(p.value) && p.value>=0 && Array.isArray(p.sourceIds) && p.sourceIds.length>0 && p.sourceIds.every(id=>s.sourceIds.includes(id)),'CHART_REQUIRES_SOURCED_DATA');});
   // A chart replaces the KPI cards without dropping their labels.
   elements.splice(3);elements.push({id:'chart',kind:'chart',chartType:'bar',frame,unit:d.unit,points:d.points.map(p=>({...p,label:s.body[p.bodyIndex]})),bodyIndices:bindings,zeroBaseline:true,labelColor:v.colors[v.charts.labelColor],seriesColors:v.charts.seriesColors.map(k=>v.colors[k]),fontFace:v.fonts.body,fontSize:v.type.body,editable:true});
  }
  if(family==='reference')designAssert(s.structure?.type==='reference' && s.structure.permissionConfirmed===true && s.sourceIds.length>0,'REFERENCE_PERMISSION_AND_SOURCE_REQUIRED');
  // Reject unsupported structures rather than silently discarding supplied diagrams/data.
  if(s.structure)designAssert((['architecture','methodology'].includes(family)&&s.structure.type==='diagram') || (family==='timeline'&&s.structure.type==='timeline') || (['deliverables','risk','appendix'].includes(family)&&s.structure.type==='table') || (family==='benefits'&&s.structure.type==='chart') || (family==='reference'&&s.structure.type==='reference'),'UNSUPPORTED_SLIDE_STRUCTURE');
  designAssert(bindings.length===s.body.length && new Set(bindings).size===s.body.length,'CONTENT_BINDING_LOSS');
  for(const e of elements)if(e.frame)designRect(e.frame,t.format.width,t.format.height);
  const logos=['bidder','client'].map(role=>designLogo(profiles[role],l.surface,v.frames[role+'Logo'],v.logo,input.logos,local)).filter(Boolean);
  if(v.motif.layouts.includes(family))elements.push({id:'motif',kind:'decoration',frame:v.motif.region,style:v.motif.kind,gradient:v.motif.gradient.map(k=>v.colors[k]),behindText:false,editable:true});
  warnings.push(...local.map(w=>s.id+':'+w));
  return {schemaVersion:1,id:s.id,index:index+1,layoutId:l.id,family,surface:l.surface,background:v.colors[surface.background],content:JSON.parse(JSON.stringify(s)),elements,logos,bodyBindings:bindings,warnings:local,checks:{contentPreserved:true,sourceReferencesPreserved:true,bounds:'specification-only',contrast:'token-pairs-passed',textOverflow:'not-rendered',fontFallback:'not-rendered',visualQA:'not-performed'}};
 });
 if(specs.filter(s=>s.surface==='dark').length>Math.ceil(specs.length*.4))warnings.push('DARK_SLIDE_BALANCE_REVIEW');
 for(let i=2;i<specs.length;i++)if(specs[i].layoutId===specs[i-1].layoutId && specs[i].layoutId===specs[i-2].layoutId)warnings.push(specs[i].id+':REPEATED_LAYOUT_REVIEW');
 return {schemaVersion:1,proposalId:proposal.id,template:{id:t.id,version:t.version},format:t.format,provisionalBrand:t.provisionalBrand,bidderProfileId:profiles.bidder.id,clientProfileId:profiles.client.id,brandOverride:input.bidderBrand??null,tokens:v,sources:JSON.parse(JSON.stringify(sources)),slides:specs,warnings:[...new Set(warnings)],status:'design_spec_ready',visualQA:'not-performed'};
}
