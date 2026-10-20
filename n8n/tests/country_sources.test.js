const test=require('node:test'),assert=require('node:assert/strict');
const workflow=require('../workflows/14_opportunity_scan.json');
const run=(name,items,extra={})=>new Function('$input',...Object.keys(extra),workflow.nodes.find(n=>n.name===name).parameters.jsCode)({all:()=>items},...Object.values(extra));
const wrap=json=>({json});
const release=(overrides={})=>({id:'123456-2026',tag:['tender'],date:'2026-10-20T10:00:00Z',buyer:{id:'buyer',name:'Public Agency'},
  parties:[{id:'buyer',address:{region:'UKI'}}],language:'en',tender:{title:'Software development',description:'The supplier must develop secure APIs.',status:'active',classification:{scheme:'CPV',id:'72200000'},tenderPeriod:{endDate:'2026-11-20T12:00:00Z'},items:[{deliveryAddresses:[{region:'UKJ'}]}]},...overrides});

test('England includes English and national deliveries, excludes Scotland-only and awards',()=>{
  const base=release();
  const rows=run('Map England candidates',[wrap({releases:[base,
    release({id:'123457-2026',tender:{...base.tender,items:[{deliveryAddresses:[{region:'UKM'}]}]}}),
    release({id:'123458-2026',tag:['award']}),
    release({id:'123459-2026',tender:{...base.tender,items:[{deliveryAddresses:[{region:'UK'}]}]}}),
    release({id:'123460-2026',tender:{...base.tender,items:[{deliveryAddresses:[{region:'UKL'},{region:'UKI'}]}]}})
  ]})]);
  assert.deepEqual(rows.map(x=>x.json.external_id),['123456-2026','123459-2026','123460-2026']);
  assert.equal(rows[0].json.deadline,'2026-11-20');
  assert.equal(rows[0].json.country_code,'GB');
});
test('England uses buyer region only when delivery region is absent, never enquiry date',()=>{
  const b=release();
  const out=run('Map England candidates',[wrap({releases:[release({tender:{...b.tender,items:[],tenderPeriod:{},enquiryPeriod:{endDate:'2026-11-10'}}})]})]);
  assert.equal(out[0].json.deadline,null);
  const unknown=release({parties:[],tender:{...b.tender,items:[]}});
  assert.equal(run('Map England candidates',[wrap({releases:[unknown]})])[0].json.skip,true);
});
test('BOAMP keeps full description text, French language, and official deadline',()=>{
  const out=run('Map BOAMP candidates',[wrap({results:[{idweb:'26-12345',nature:'APPEL_OFFRE',objet:'Développement logiciel',nomacheteur:'Agence',dateparution:'2026-10-20',datelimitereponse:'2026-11-20T12:00:00Z',donnees:JSON.stringify({OBJET:{DESCRIPTION:'Le titulaire doit développer une API sécurisée.'}})}]})]);
  assert.match(out[0].json.source_text,/doit développer/);assert.equal(out[0].json.language,'fr');
  assert.equal(out[0].json.structured_deadline,'2026-11-20');assert.match(out[0].json.source_url,/idweb:26-12345$/);
});
test('HAICOP finds Arabic and French IT titles with stable source identities',()=>{
  const row=(id,title_fr)=>({id,title_fr,organization:{name_fr:'Agence'},publication_date:'2026-10-20',tenderPeriod_endDate:'2026-11-20 10:00:00'});
  const out=run('Map HAICOP candidates',[wrap({data:[row('Tender-1','Développement logiciel'),row('Tender-2','تطوير نظام السلامة المعلوماتية'),row('Tender-3','Construction de bâtiments')]})]);
  assert.equal(out.length,2);assert.deepEqual(out.map(x=>x.json.language),['fr','ar']);
  const enriched=run('Attach HAICOP detail',[{json:{source_text:'Le titulaire doit développer une API sécurisée.'},pairedItem:{item:1}}],{$:()=>({all:()=>out})});
  assert.equal(enriched[0].json.external_id,'Tender-2');assert.match(enriched[0].json.source_text,/API sécurisée/);
});
test('empty or failed feeds still allow the other merge inputs to complete',()=>{
  for(const name of ['Map BOAMP candidates','Map England candidates','Map HAICOP candidates']){
    assert.equal(run(name,[wrap({error:'Provider unavailable'})])[0].json.skip,true);
    assert.equal(run(name,[wrap({})])[0].json.skip,true);
  }
  const empty=run('Attach HAICOP detail',[wrap({error:'unavailable'})],{$:()=>({all:()=>[wrap({skip:true})]})});
  assert.equal(empty[0].json.skip,true);
});
test('structured deadlines survive extraction; model-invented dates do not',()=>{
  const sources=['boamp','find_tender','haicop'].map(source=>wrap({source,external_id:source,organization:'Agency',source_text:'The supplier must develop secure APIs.',deadline:'2026-11-20',structured_deadline:'2026-11-20',deadline_kind:'tender'}));
  const answers=sources.map((s,i)=>({json:{choices:[{message:{content:JSON.stringify({external_id:s.json.external_id,it_relevant:true,requirements:[]})}}]},pairedItem:{item:i}}));
  const out=run('Validate source quotes',answers,{$:()=>({all:()=>sources})});
  assert.deepEqual(out.map(x=>x.json.deadline),['2026-11-20','2026-11-20','2026-11-20']);
  sources[0].json.structured_deadline='2026-12-20';
  assert.equal(run('Validate source quotes',answers,{$:()=>({all:()=>sources})})[0].json.deadline,null);
});
test('export regeneration is stable and the graph uses only free official collection endpoints',()=>{
  const {configureSources}=require('../scripts/export_country_sources');
  assert.deepEqual(configureSources(structuredClone(workflow)),workflow);
  assert.equal(workflow.nodes.some(n=>/tavily/i.test(n.name)),false);
  assert.equal(workflow.nodes.find(n=>n.name==='Combine candidate feeds').parameters.numberInputs,4);
  assert.match(workflow.nodes.find(n=>n.name==='BOAMP France notices').parameters.queryParameters.parameters[0].value,/famille != 'JOUE'/);
  for(const n of workflow.nodes)if(n.type==='n8n-nodes-base.code')new Function(n.parameters.jsCode);
});
