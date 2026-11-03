// Agent E's character limits must fit template 2.0.0: fill every item to its limit and render.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {renderDesign} from './design.js';
import {renderDesignPdf} from './design-pdf.js';
const require=createRequire(import.meta.url);
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const agents=new Function(read('../n8n/contracts/proposal-agents.js')+'\nreturn {agentCatalog,agentStrategy,agentWrite,AGENT_SECTIONS};')();
const outputs=require('../n8n/tests/fixtures/agents/outputs.js');
const words=['Interopérabilité','gouvernance','industrialisation','observabilité','traçabilité','orchestration','modernisation','documentation','accompagnement','sécurisation','qualification','exploitation','responsabilités','mutualisation'];
// Narrative sections get their own long words so the repetition check (agentQuality) sees distinct sections.
const vocab={executive:['Rentabilité','différenciation','compétitivité','transformation','pérennisation','rationalisation','consolidation','harmonisation'],
 solution:['Infrastructure','entreposage','synchronisation','paramétrage','interconnexion','virtualisation','conteneurisation','authentification'],
 methodology:['Cartographier','prototyper','recetter','instrumenter','configurer','industrialiser','expérimenter','échantillonner'],
 timeline:['Inauguration','approvisionnement','basculement','généralisation','stabilisation','décommissionnement','pérennité','clôture']};
function fill(max,seed=0,list=words){let t='',i=seed;while(true){const next=(t?t+' ':'')+list[i++%list.length].toLowerCase();if(next.length>max)break;t=next;}return t[0].toUpperCase()+t.slice(1);}
function worstCase(){
 const d=outputs.strategy(),e=outputs.writing(),S=agents.AGENT_SECTIONS;
 const claims=(n,ids=[])=>Array.from({length:n},(_,i)=>({text:fill(100,i),sourceIds:ids}));
 const kb='kb:p13-etl-to-cloud-elt-migration-en-v1';
 Object.assign(d,{valuePoints:claims(3,[kb]),context:claims(2,['src-1']),pillars:claims(4,[kb]),method:claims(6),phases:claims(5),nextSteps:claims(3),
  risks:Array.from({length:3},(_,i)=>({risk:fill(40,i),likelihood:'high',impact:'medium',mitigation:fill(40,i+3),owner:'shared'}))});
 d.responses.push({requirementId:'req-4',text:fill(55),sourceIds:[]});
 const items=(section,n)=>Array.from({length:n},(_,i)=>fill(Array.isArray(S[section].chars)?S[section].chars[i]:S[section].chars,i,vocab[section]));
 const title=i=>fill(80,i);
 e.coverTitle=fill(90);e.coverSubtitle=fill(80,2);
 e.slides={executive:{title:title(0),items:items('executive',4)},context:{title:title(1),items:items('context',2)},
  solution:{title:title(2),items:items('solution',4)},methodology:{title:title(3),items:items('methodology',6)},
  timeline:{title:title(4),items:items('timeline',5)},
  responses:{title:title(5),items:Array.from({length:4},(_,i)=>({label:fill(S.responses.label,i),response:fill(S.responses.chars,i+1)}))},
  team:{title:title(6),items:items('team',2)},references:{title:title(7),items:items('references',1)},
  risks:{title:title(8),items:Array.from({length:3},(_,i)=>({risk:fill(S.risks.risk,i),mitigation:fill(S.risks.mitigation,i+2)}))},
  closing:{title:title(9),items:items('closing',3)}};
 return {d,e};
}
test('worst-case agent text at every limit renders without overflow in PPTX and PDF',async()=>{
 const context=JSON.parse(read('../n8n/tests/fixtures/agents/context.json'));
 const catalog=agents.agentCatalog(context),{d,e}=worstCase();
 const strategy=agents.agentStrategy(catalog,JSON.stringify(d));
 const written=agents.agentWrite(catalog,strategy,JSON.stringify(e),context);
 assert.equal(written.valid,true,JSON.stringify(written.feedback));
 const input={schemaVersion:1,template:{id:'olivesoft-corporate',version:'2.0.0'},
  proposal:{id:'fit-test',title:context.request.title,clientName:context.request.clientName,bidderName:'OliveSoft',language:'fr'},
  profiles:context.profiles,slides:written.result.slides,sources:written.result.sources};
 const r=await renderDesign(input);
 const failures=r.report.diagnostics.filter(x=>x.severity==='failure');
 assert.deepEqual(failures.map(f=>`${f.slideId}:${f.elementId}:${f.code}`),[]);
 const pdf=await renderDesignPdf(r.spec);
 assert.equal(pdf.pageCount,written.result.slides.length);
});
