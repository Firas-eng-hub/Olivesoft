const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const uid=name=>createHash('sha256').update('opportunity-pipeline:'+name).digest('hex').slice(0,32);
const nodes=[],connections={};
function add(name,type,version,parameters,x,y){nodes.push({id:uid(name),name,type:'n8n-nodes-base.'+type,typeVersion:version,parameters,position:[x,y]});return name;}
function link(...names){for(let i=0;i<names.length-1;i++)connections[names[i]]={main:[[{node:names[i+1],type:'main',index:0}]]};}
const read=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/08_read_api.json'))).nodes.find(n=>n.name==='List Leads').parameters.query
  .replace('FROM public.leads l LEFT JOIN','FROM public.leads l JOIN public.opportunity_pipeline membership ON membership.lead_id=l.id LEFT JOIN')
  .replace('SELECT l.id,','SELECT true AS pipeline_included,l.id,').replace(/;\s*$/,'');
const query="SELECT jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb),'pipeline_lead_ids',(SELECT coalesce(jsonb_agg(lead_id),'[]'::jsonb) FROM public.opportunity_pipeline)) AS body FROM ("+read+") t;";
link(
  add('GET pipeline','webhook',2,{path:'olivesoft/v1/pipeline',authentication:'headerAuth',responseMode:'responseNode',options:{}},0,0),
  add('Read pipeline','postgres',2.6,{operation:'executeQuery',query,options:{}},240,0),
  add('Respond pipeline','respondToWebhook',1.4,{respondWith:'json',responseBody:'={{ JSON.stringify($json.body) }}',options:{}},480,0));
link(
  add('POST add to pipeline','webhook',2,{httpMethod:'POST',path:'olivesoft/v1/opportunities/pipeline',authentication:'headerAuth',responseMode:'responseNode',options:{}},0,260),
  add('Add manual pipeline membership','postgres',2.6,{operation:'executeQuery',query:"WITH request AS (SELECT substring($1::text FROM '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$')::uuid AS candidate_id) SELECT CASE WHEN candidate_id IS NULL THEN jsonb_build_object('code','INVALID_REQUEST','http_status',400) ELSE public.add_opportunity_to_pipeline(candidate_id) END AS body FROM request;",options:{queryReplacement:"={{ [String($json.body?.candidate_id ?? '')] }}"}},240,260),
  add('Respond pipeline addition','respondToWebhook',1.4,{respondWith:'json',responseBody:'={{ JSON.stringify($json.body) }}',options:{responseCode:'={{ Number($json.body.http_status) }}'}},480,260));
for(const n of nodes)if(n.type.endsWith('.webhook'))n.webhookId=uid(n.name+':webhook');
const w={name:'25_opportunity_pipeline',nodes,connections,settings:{executionOrder:'v1',availableInMCP:true,saveDataSuccessExecution:'none',saveDataErrorExecution:'none'},active:false,pinData:{},tags:[],nodeGroups:[{name:'Automatic pipeline',description:'Display completed matches above 70% and explicit manual additions.',nodeNames:['Read pipeline','Respond pipeline']},{name:'Manual additions',description:'Save an explicit teammate choice without accepting or generating a proposal.',nodeNames:['Add manual pipeline membership','Respond pipeline addition']}]};
fs.writeFileSync(path.join(__dirname,'../workflows/25_opportunity_pipeline.json'),JSON.stringify(w,null,2)+'\n');
