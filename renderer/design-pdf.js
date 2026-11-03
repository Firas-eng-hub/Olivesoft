// Deterministic PDF export of the same prepared slide specification used by PPTX.
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'node:fs/promises';
import { templateFor, brandAssets, fitLogo, brandLogoFrame } from './design.js';
const color=hex=>{const v=hex.replace('#','');return rgb(...[0,2,4].map(i=>parseInt(v.slice(i,i+2),16)/255));};
export async function renderDesignPdf(spec) {
 const template=templateFor(spec.template),brand=brandAssets(template),v=spec.tokens,accent=v.chrome.accent??{};
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
 // Brand templates embed Raleway (OFL); provisional templates keep DejaVu.
 const [regularUrl,boldUrl]=brand?[new URL('./fonts/Raleway-400.ttf',import.meta.url),new URL('./fonts/Raleway-800.ttf',import.meta.url)]:[new URL('./fonts/DejaVuSans.ttf',import.meta.url),new URL('./fonts/DejaVuSans-Bold.ttf',import.meta.url)];
 const font=async url=>{try{return await readFile(url);}catch{throw Error('FONT_MISSING:'+url.pathname.split('/').pop());}};
 const regular=await pdf.embedFont(await font(regularUrl),{subset:true});
 const bold=await pdf.embedFont(await font(boldUrl),{subset:true});
 const images=brand?{onLight:brand.logoApproved?await pdf.embedPng(brand.onLight.bytes):null,onDark:brand.logoApproved?await pdf.embedPng(brand.onDark.bytes):null,gradient:await pdf.embedPng(brand.gradient)}:null;
 const width=spec.format.width*72,height=spec.format.height*72;
 pdf.setTitle(spec.slides[0]?.content.title??'Proposal');pdf.setAuthor('OliveSoft');pdf.setCreator('OliveSoft proposal renderer');pdf.setProducer('OliveSoft');
 function lines(text,font,size,maxWidth){
  const result=[];
  for(const paragraph of text.split('\n')){let line='';for(const word of paragraph.split(/[ \t\r]+/).filter(Boolean)){const next=line?line+' '+word:word;if(line&&font.widthOfTextAtSize(next,size)>maxWidth){result.push(line);line=word;}else line=next;}result.push(line);}
  return result;
 }
 for(const slide of spec.slides){
  const page=pdf.addPage([width,height]);page.drawRectangle({x:0,y:0,width,height,color:color(slide.background)});
  const dark=slide.surface==='dark';
  const box=(f,fill,border)=>page.drawRectangle({x:f.x*72,y:height-(f.y+f.h)*72,width:f.w*72,height:f.h*72,color:color(fill),...(border?{borderColor:color(border),borderWidth:.75}:{})});
  const text=(value,frame,size,fill,weight=false,padding=0)=>{
   const font=weight?bold:regular,wrapped=lines(value,font,size,frame.w*72-2*padding),lineHeight=size*v.type.lineHeight;
   if(wrapped.length*lineHeight>frame.h*72-2*padding+1)throw Error('PDF_TEXT_OVERFLOW');
   // A field broken over two lines stays marked: track whether each character sits inside [ ].
   let open=false;
   wrapped.forEach((line,i)=>{let x=frame.x*72+padding;const y=height-frame.y*72-padding-size-i*lineHeight;
    const parts=[];let cur='',inside=open;
    for(const ch of line){if(ch==='['&&!inside){if(cur)parts.push([cur,false]);cur='[';inside=true;}
     else if(ch===']'&&inside){parts.push([cur+']',true]);cur='';inside=false;}else cur+=ch;}
    if(cur)parts.push([cur,inside]);open=inside;
    for(const [part,mark] of parts){const w=font.widthOfTextAtSize(part,size);
     if(mark)page.drawRectangle({x,y:y-size*.22,width:w,height:size*1.12,color:rgb(1,1,0)});
     page.drawText(part,{x,y,size,font,color:color(mark?'#1F2A3C':fill)});x+=w;}});
  };
  if(brand && dark)page.drawImage(images.gradient,{x:0,y:0,width:.14*72,height});
  if(brand && !dark){
   const title=slide.elements.find(e=>e.id==='title'),footer=slide.elements.find(e=>e.id==='footer');
   if(title)box({x:title.frame.x-.2,y:title.frame.y+.08,w:.07,h:.42},v.colors[accent.titleBar]);
   if(footer)page.drawLine({start:{x:footer.frame.x*72,y:height-(footer.frame.y-.1)*72},end:{x:(footer.frame.x+footer.frame.w)*72,y:height-(footer.frame.y-.1)*72},thickness:.75,color:color(accent.footerRule)});
  }
  for(const e of slide.elements){const f=e.frame;
   if(e.kind==='shape'){box(f,e.fill,brand?accent.cardBorder:null);if(brand)box({x:f.x,y:f.y,w:f.w,h:.05},v.colors[accent.cardStripe]);}
   else if(e.kind==='text')text(e.renderText??e.text,f,e.fontSize,brand && e.id==='title' && !dark?v.colors['navy.royal']:e.color,e.weight===700);
   else if(e.kind==='connector')page.drawLine({start:{x:e.start.x*72,y:height-e.start.y*72},end:{x:e.end.x*72,y:height-e.end.y*72},thickness:1.5,color:color(e.color)});
   else if(e.kind==='table'){
    const rows=e.renderRows??[e.columns,...e.rows],widths=e.widths??rows[0].map(()=>1/rows[0].length),h=f.h/rows.length;
    rows.forEach((row,r)=>row.forEach((value,c)=>{
     const cell={x:f.x+f.w*widths.slice(0,c).reduce((a,b)=>a+b,0),y:f.y+r*h,w:f.w*widths[c],h};
     box(cell,r===0?e.headerFill:brand && r%2===0?accent.tableStripe:v.colors.white,brand?accent.cardBorder:v.colors.paper);
     text(value,cell,e.fontSize,r===0?e.headerColor:e.color,r===0 && !!brand,e.padding*72);
    }));
   }else if(e.kind==='chart'){
    const rowHeight=f.h/e.points.length,max=Math.max(...e.points.map(p=>p.value),1);
    e.points.forEach((point,i)=>{
     text(point.label,{x:f.x,y:f.y+i*rowHeight,w:f.w*.45,h:rowHeight-.04},14,e.labelColor);
     const x=f.x+f.w*.49,y=f.y+i*rowHeight+.08,w=f.w*.36*point.value/max;
     if(w>0)page.drawRectangle({x:x*72,y:height-(y+.12)*72,width:w*72,height:.12*72,color:color(e.seriesColors[0])});
     text(String(point.value),{x:f.x+f.w*.87,y:f.y+i*rowHeight,w:f.w*.13,h:rowHeight},12,e.labelColor);
    });
   }else if(e.kind==='decoration'){
    if(brand)page.drawImage(images.gradient,{x:(f.x+f.w-.08)*72,y:height-(f.y+f.h)*72,width:.08*72,height:f.h*72});
    else for(let i=0;i<7;i++)page.drawEllipse({x:(f.x+(i%2)*.25+.045)*72,y:height-(f.y+i*.45+.045)*72,xScale:.045*72,yScale:.045*72,color:color(e.gradient[i%2])});
   }
   else throw Error('UNSUPPORTED_PDF_ELEMENT');
  }
  if(brand?.logoApproved){
   const logo=dark?brand.onDark:brand.onLight,r=fitLogo(brandLogoFrame(v.frames,slide.family),logo.aspect);
   page.drawImage(dark?images.onDark:images.onLight,{x:r.x*72,y:height-(r.y+r.h)*72,width:r.w*72,height:r.h*72});
  }
 }
 const bytes=Buffer.from(await pdf.save());
 if(bytes.subarray(0,4).toString()!=='%PDF')throw Error('INVALID_DESIGN_PDF');
 return {bytes,pageCount:pdf.getPageCount(),note:'PDF and PPTX share content/specification; independently drawn vector exports, not a rendered PowerPoint preview.'};
}
