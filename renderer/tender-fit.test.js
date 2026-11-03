// The tender outline's limits (AGENT_TENDER) must fit template 2.1.0: fill every field to its limit with
// real French words, render both exports, and check that [fields] are highlighted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import JSZip from 'jszip';
import {renderDesign} from './design.js';
import {renderDesignPdf} from './design-pdf.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const agents=new Function(read('../n8n/contracts/proposal-agents.js')+'\nreturn {agentCatalog,agentStrategy,agentWrite,AGENT_TENDER,agentSolutionChars};')();
const T=agents.AGENT_TENDER;
// Short real words wrap worse than long ones; numbers come only from the cited project (30).
const words="Nous assurons la supervision de la plateforme et des flux de données avec des contrôles qualité automatisés et un suivi partagé chaque mois avec vos équipes métier pour garantir la continuité du service".split(' ');
const cut=(n,seed=0)=>{let s='';for(let i=0;;i++){const x=(s?s+' ':'')+words[(i+seed)%words.length];if(x.length>n)break;s=x;}return s[0].toUpperCase()+s.slice(1);};
const P13='kb:p13-etl-to-cloud-elt-migration-en-v1',STK='kb:stk-02-data-platform-and-cloud-en-v1',C08='kb:c08-ingenieur-senior-data-platform-snowflake-fr-v1';
function worstCase(){
 const c=JSON.parse(read('../n8n/tests/fixtures/agents/context.json'));c.request.templateVersion='olivesoft-corporate@2.1.0';
 c.analysis.requirements.push(...[5,6].map(n=>({id:'req-'+n,text:'- '+cut(T.responses.label,n),category:'technical',mandatory:true,sourceIds:['src-2']})));
 const reqs=c.analysis.requirements.map(r=>r.id);
 const d={positioning:{text:cut(T.why.thesis),sourceIds:[P13]},valuePoints:[0,1,2].map(i=>({text:cut(T.why.value,i),sourceIds:[P13]})),
  context:[{text:cut(T.context.chars[0]),sourceIds:['src-1']},{text:cut(T.context.chars[1],3),sourceIds:['src-1']}],
  pillars:[0,1,2,3].map(i=>({text:cut(agents.agentSolutionChars(4),i),sourceIds:[STK]})),alignment:{text:cut(T.solution.alignment,2),sourceIds:[STK]},
  candidate:[0,1].map(i=>({text:cut(T.candidate.chars,i),sourceIds:[STK]})),
  phases:[0,1,2,3].map(i=>({name:cut(T.approach.phase,i),duration:null,milestone:cut(T.approach.milestone,i+1),deliverables:cut(T.approach.deliverables,i+2),sourceIds:[]})),
  responses:reqs.map((id,i)=>({requirementId:id,text:cut(T.responses.response,i),proof:'Coûts −30 % (P13)',compliance:i%2?'partial':'full',sourceIds:[P13]})),
  team:[{role:cut(T.team.role),sourceId:C08,profile:cut(T.team.profile,1),experience:'10 ans'},...[1,2,3].map(i=>({role:cut(T.team.role,i),sourceId:null}))],
  references:[0,1,2].map(i=>({sourceId:P13,client:cut(T.references.client,i),context:cut(T.references.context,i+1),delivery:cut(T.references.delivery,i+2),result:'Coûts −30 %'})),
  risks:[0,1,2,3,4,5].map(i=>({risk:cut(T.risks.risk,i),likelihood:'medium',impact:'high',mitigation:cut(T.risks.mitigation,i+1),owner:'shared'})),openQuestions:[]};
 const e={coverTitle:cut(T.coverTitle),headerTitle:cut(T.header),slides:{
  candidate:{title:cut(T.title),items:d.candidate.map(x=>x.text)},context:{title:cut(T.title,1),items:d.context.map(x=>x.text)},
  solution:{title:cut(T.title,2),items:d.pillars.map(x=>x.text),alignment:d.alignment.text},
  approach:{title:cut(T.title,3),items:d.phases.map(p=>({phase:p.name,milestone:p.milestone,deliverables:p.deliverables}))},
  responses:{title:cut(T.title-6,4),items:d.responses.map((r,i)=>({label:cut(T.responses.label,i),response:r.text}))},
  service:{title:cut(T.title,5)},team:{title:cut(T.title,6),items:d.team.map(t=>({role:t.role,profile:t.profile??null}))},
  governance:{title:cut(T.title,7)},quality:{title:cut(T.title,8)},
  references:{title:cut(T.title,9),items:d.references.map(r=>({context:r.context,delivery:r.delivery}))},
  risks:{title:cut(T.title-6,10),items:d.risks.map(r=>({risk:r.risk,mitigation:r.mitigation}))},finance:{title:cut(T.title,11)},
  why:{title:cut(T.title,12),items:[d.positioning.text,...d.valuePoints.map(v=>v.text)]}},notes:{}};
 c.request.title='Tierce maintenance applicative de la plateforme de données';
 return {c,d,e};
}
test('every tender field at its limit renders without overflow, with highlighted fields in PPTX and PDF',async()=>{
 const {c,d,e}=worstCase(),catalog=agents.agentCatalog(c);
 assert.equal(catalog.service,true);
 const w=agents.agentWrite(catalog,agents.agentStrategy(catalog,JSON.stringify(d)),JSON.stringify(e),c);
 assert.equal(w.valid,true,JSON.stringify(w.feedback));
 const input={schemaVersion:1,template:{id:'olivesoft-corporate',version:'2.1.0'},
  proposal:{id:'tender-fit',title:c.request.title,headerTitle:w.result.headerTitle,clientName:c.request.clientName,bidderName:'OliveSoft',language:'fr'},
  profiles:c.profiles,slides:w.result.slides,sources:w.result.sources};
 const r=await renderDesign(input);
 assert.deepEqual(r.report.diagnostics.filter(x=>x.severity==='failure').map(f=>`${f.slideId}:${f.elementId}:${f.code}`),[]);
 const zip=await JSZip.loadAsync(r.bytes);
 const xml=(await Promise.all(Object.keys(zip.files).filter(n=>/ppt\/slides\/slide\d+\.xml$/.test(n)).map(n=>zip.file(n).async('string')))).join('');
 assert.match(xml,/<a:highlight><a:srgbClr val="FFFF00"\/><\/a:highlight>/);
 assert.match(xml,/\[EFFECTIF\]/);
 // French typography: a non-breaking space before the colon.
 assert.ok(xml.includes('Acheteur :'),'non-breaking space before ":"');
 const pdf=await renderDesignPdf(r.spec);
 assert.equal(pdf.pageCount,w.result.slides.length);
});
