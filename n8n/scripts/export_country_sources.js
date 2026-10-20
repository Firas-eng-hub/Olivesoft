const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const adapters=require('../contracts/opportunity-sources');

function configureSources(w) {
  const get=name=>w.nodes.find(n=>n.name===name);
  const upsert=n=>{const i=w.nodes.findIndex(x=>x.name===n.name);if(i<0)w.nodes.push(n);else w.nodes[i]=n;};
  const make=(name,type,parameters,position)=>({id:createHash('sha256').update('country-discovery:'+name).digest('hex').slice(0,32),name,type:'n8n-nodes-base.'+type,typeVersion:type==='httpRequest'?4.2:type==='html'?1.2:2,position,parameters});
  const code=(name,fn,position)=>make(name,'code',{jsCode:'return ('+fn.toString()+')();'},position);
  const pagination=(parameters,complete,maxRequests)=>({pagination:{paginationMode:'updateAParameterInEachRequest',parameters:{parameters},paginationCompleteWhen:'other',completeExpression:complete,limitPagesFetched:true,maxRequests,requestInterval:500}});
  const response={response:{responseFormat:'json'}};
  const http=(name,url,query,options,position,headers=[])=>{
    const n=make(name,'httpRequest',{method:'GET',url,authentication:'none',sendQuery:true,queryParameters:{parameters:query.map(([name,value])=>({name,value}))},options:{timeout:30000,response,...options},...(headers.length?{sendHeaders:true,headerParameters:{parameters:headers}}:{})},position);
    n.onError='continueRegularOutput';return n;
  };
  const ted=get('TED recent IT notices');
  ted.parameters.jsonBody=ted.parameters.jsonBody.replace(/AND notice-type=/,'AND organisation-country-buyer=FRA AND notice-type=').replace(/days:2/,'days:3').replace(/limit:25/,'limit:100').replace('IN (72000000 48000000)','IN (72* 48*)');
  // Idempotent when this script is rerun.
  ted.parameters.jsonBody=ted.parameters.jsonBody.replace(/(?:AND organisation-country-buyer=FRA ){2,}/,'AND organisation-country-buyer=FRA ');
  ted.parameters.options.pagination=pagination([{type:'body',name:'page',value:'={{ $pageCount + 1 }}'}],"={{ ($response.body.notices ?? []).length === 0 || ($response.body.totalNoticeCount != null && ($pageCount + 1) * 100 >= Number($response.body.totalNoticeCount)) }}",10);
  const boampWhere="={{ \"dateparution >= '\"+$now.minus({days:3}).toISODate()+\"' AND nature = 'APPEL_OFFRE' AND famille != 'JOUE' AND (search(objet, 'informatique') OR search(objet, 'logiciel') OR search(objet, 'numérique') OR search(objet, 'cloud') OR search(objet, 'cybersécurité') OR search(objet, 'application') OR search(objet, 'web') OR search(objet, 'données') OR search(objet, 'intelligence artificielle'))\" }}";
  upsert(http('BOAMP France notices','https://www.boamp.fr/api/explore/v2.1/catalog/datasets/boamp/records',[
    ['where',boampWhere],['order_by','dateparution desc'],['limit','100'],['offset','0']],
    {pagination:pagination([{type:'qs',name:'offset',value:'={{ $pageCount * 100 }}'}],"={{ ($response.body.results ?? []).length === 0 || ($pageCount + 1) * 100 >= Number($response.body.total_count) }}",10)},[240,-500]));
  upsert(code('Map BOAMP candidates',adapters.mapBoamp,[480,-500]));
  upsert(http('Find a Tender England notices','https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages',[
    ['limit','100'],['updatedFrom',"={{ $now.minus({days:3}).toFormat(\"yyyy-MM-dd'T'HH:mm:ss\") }}"]],
    {pagination:{pagination:{paginationMode:'responseContainsNextURL',nextURL:'={{ /^https:\\/\\/www\\.find-tender\\.service\\.gov\\.uk\\/api\\/1\\.0\\/ocdsReleasePackages\\?/.test($response.body.links?.next ?? "") ? $response.body.links.next : "" }}',paginationCompleteWhen:'other',completeExpression:'={{ !$response.body.links?.next || ($response.body.releases ?? []).length === 0 }}',limitPagesFetched:true,maxRequests:50,requestInterval:500}}},[240,-10]));
  upsert(code('Map England candidates',adapters.mapFindTender,[480,-10]));
  upsert(http('HAICOP Tunisia notices','https://www.marchespublics.gov.tn/fr/appels-doffres',[
    ['draw','1'],['start','0'],['length','100'],['publication_date_from','={{ $now.minus({days:14}).toISODate() }}'],['publication_date_to','={{ $now.toISODate() }}']],
    {pagination:pagination([{type:'qs',name:'start',value:'={{ $pageCount * 100 }}'}],"={{ ($response.body.data ?? []).length === 0 || ($pageCount + 1) * 100 >= Number($response.body.recordsFiltered) }}",20)},[240,320],
    [{name:'X-Requested-With',value:'XMLHttpRequest'},{name:'Accept',value:'application/json'}]));
  upsert(code('Map HAICOP candidates',adapters.mapHaicop,[480,320]));
  const detail=make('Fetch HAICOP detail','httpRequest',{method:'GET',authentication:'none',url:'={{ $json.skip ? "https://www.marchespublics.gov.tn/fr/appels-doffres" : $json.source_url }}',options:{timeout:30000,response:{response:{responseFormat:'text',outputPropertyName:'html'}},batching:{batch:{batchSize:1,batchInterval:500}}}},[680,320]);
  detail.onError='continueRegularOutput';upsert(detail);
  const html=make('Extract HAICOP text','html',{operation:'extractHtmlContent',sourceData:'json',dataPropertyName:'html',extractionValues:{values:[{key:'source_text',cssSelector:'.liste_appel_offre',returnValue:'text',skipSelectors:'script,style',returnArray:false}]},options:{cleanUpText:true}},[880,320]);
  html.onError='continueRegularOutput';upsert(html);
  upsert(code('Attach HAICOP detail',adapters.attachHaicopDetail,[1080,320]));
  for(const name of ['Tavily new IT opportunities','Map Tavily candidates']) {
    w.nodes=w.nodes.filter(n=>n.name!==name);delete w.connections[name];
  }
  get('Combine candidate feeds').parameters={mode:'append',numberInputs:4};
  get('Combine candidate feeds').position=[1300,-200];
  const connect=(src,target,index=0)=>{w.connections[src]={main:[[{node:target,type:'main',index}]]};};
  w.connections['Daily opportunity scan'].main[0]=['TED recent IT notices','BOAMP France notices','Find a Tender England notices','HAICOP Tunisia notices','Expire review candidates'].map(node=>({node,type:'main',index:0}));
  connect('Map TED candidates','Combine candidate feeds',0);
  connect('BOAMP France notices','Map BOAMP candidates');connect('Map BOAMP candidates','Combine candidate feeds',1);
  connect('Find a Tender England notices','Map England candidates');connect('Map England candidates','Combine candidate feeds',2);
  connect('HAICOP Tunisia notices','Map HAICOP candidates');connect('Map HAICOP candidates','Fetch HAICOP detail');
  connect('Fetch HAICOP detail','Extract HAICOP text');connect('Extract HAICOP text','Attach HAICOP detail');connect('Attach HAICOP detail','Combine candidate feeds',3);
  const validator=get('Validate source quotes');
  validator.parameters.jsCode=validator.parameters.jsCode.replace("src.source==='ted'&&src.deadline===date","(src.source==='ted'||['boamp','find_tender','haicop'].includes(src.source)&&src.structured_deadline===date)&&src.deadline===date");
  // Keep source mapping language/deadline improvements from the inspected live graph.
  for(const [i,name] of ['Normalize candidate','Collect candidate keys','Known candidates','Drop known candidates','DeepSeek extraction','Validate source quotes','Record and queue opportunity'].entries())get(name).position=[1500+i*220,-200];
  w.nodeGroups=[
    {name:'France TED',description:'Recent French software and IT competition notices.',nodeNames:['TED recent IT notices','Map TED candidates']},
    {name:'France BOAMP',description:'French national notices, excluding JOUE notices already covered by TED.',nodeNames:['BOAMP France notices','Map BOAMP candidates']},
    {name:'England',description:'Open IT notices with English or UK-wide delivery.',nodeNames:['Find a Tender England notices','Map England candidates']},
    {name:'Tunisia',description:'HAICOP listings and public detail text in French or Arabic.',nodeNames:['HAICOP Tunisia notices','Map HAICOP candidates','Fetch HAICOP detail','Extract HAICOP text','Attach HAICOP detail']},
    {name:'Review and intake',description:'Deduplicate, extract quoted requirements and save eligible candidates for matching.',nodeNames:['Combine candidate feeds','Normalize candidate','Collect candidate keys','Known candidates','Drop known candidates','DeepSeek extraction','Validate source quotes','Record and queue opportunity']}
  ];
  w.active=false;
  return w;
}
function exportSources() {
  const file=path.join(__dirname,'../workflows/14_opportunity_scan.json');
  const w=configureSources(JSON.parse(fs.readFileSync(file,'utf8')));
  fs.writeFileSync(file,JSON.stringify(w,null,2)+'\n');
}
module.exports={configureSources,exportSources};
if(require.main===module)exportSources();
