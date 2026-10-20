// Development exporter only; inline runtime has no npm imports.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),foundation=JSON.parse(fs.readFileSync(path.join(root,'workflows/16_proposal_foundation.json'))),runtime=fs.readFileSync(path.join(root,'contracts/proposal-review.js'),'utf8');
const nodes=[],connections={};
function node(name,type,parameters,extra={}){nodes.push({id:createHash('sha256').update('review:'+name).digest('hex').slice(0,32),name,type:'n8n-nodes-base.'+type,typeVersion:({code:2,if:2.3,postgres:2.7,webhook:2.1})[type],position:[nodes.length*220,0],parameters,...extra});}
const code=(name,jsCode)=>node(name,'code',{mode:'runOnceForAllItems',jsCode});
const gate=(name,leftValue)=>node(name,'if',{conditions:{options:{caseSensitive:true,typeValidation:'strict'},conditions:[{leftValue,rightValue:true,operator:{type:'boolean',operation:'true'}}],combinator:'and'},options:{}});
const sql=(name,query,queryReplacement)=>node(name,'postgres',{operation:'executeQuery',query,options:{queryReplacement}},{onError:'continueRegularOutput'});
function link(a,b,i=0){connections[a]??={main:[]};connections[a].main[i]??=[];connections[a].main[i].push({node:b,type:'main',index:0});}
node('POST proposal review','webhook',{httpMethod:'POST',path:'olivesoft/v1/proposals/review',authentication:'headerAuth',responseMode:'responseNode',options:{}},{webhookId:'proposal-review-v1'});
code('Validate request',runtime+`
const authorization=String($json.headers?.authorization??'');
if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))return [{json:{valid:false,http_status:401,body:{code:'UNAUTHORIZED'}}}];
try{return [{json:{valid:true,authorization,request:validateReviewCommand($json.body)}}];}catch{return [{json:{valid:false,http_status:400,body:{code:'INVALID_REQUEST'}}}];}`);
gate('Request valid?','={{ $json.valid }}');
for(const name of ['Workspace identity','Validate verified identity']){const n=structuredClone(foundation.nodes.find(n=>n.name===name));if(name==='Validate verified identity')n.parameters.jsCode=n.parameters.jsCode.replace("const command=$('Validate request').first().json.command;","const command={operation:'get',input:{}};");nodes.push(n);}
gate('Identity verified?','={{ $json.valid }}');
sql('Load current content','SELECT public.proposal_review_load($1::uuid,$2::uuid) AS response;',"={{ [$json.actor,$('Validate request').first().json.request.proposalId] }}");
code('Load result',"return [{json:$json.response??{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];");
gate('Content ready?','={{ $json.proceed === true }}');
code('Review or revise',runtime+`
try{
 const snapshot=$json,command=$('Validate request').first().json.request;
 return [{json:{valid:true,content:command.operation==='revise'?reviseProposalContent(snapshot.content,command):null,report:command.operation==='get'?buildProposalReview(snapshot):null}}];
}catch(e){const m=/^REVISION_LAYOUT_CAPACITY:([a-z]+):(\\d+):(\\d+)$/.exec(String(e?.message??''));return [{json:{valid:false,http_status:400,body:m?{code:'REVISION_LAYOUT_CAPACITY',family:m[1],min:Number(m[2]),max:Number(m[3])}:{code:'INVALID_REVISION_OR_CONTENT'}}}];}`);
gate('Result valid?','={{ $json.valid }}');
sql('Persist review or revision','SELECT public.proposal_review_save($1::uuid,$2::uuid,$3::jsonb,$4::jsonb,$5::jsonb) AS response;',"={{ [$('Validate verified identity').first().json.actor,$('Validate request').first().json.request.proposalId,JSON.stringify($('Validate request').first().json.request),JSON.stringify($json.content),JSON.stringify($json.report)] }}");
code('Format result',"const r=$json.response??$json; return [{json:[200,400,401,404,409,503].includes(r.http_status)&&r.body?r:{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];");
nodes.push(structuredClone(foundation.nodes.find(n=>n.name==='Respond')));
const chain=['POST proposal review','Validate request','Request valid?','Workspace identity','Validate verified identity','Identity verified?','Load current content','Load result','Content ready?','Review or revise','Result valid?','Persist review or revision','Format result','Respond'];
for(let i=0;i<chain.length-1;i++)link(chain[i],chain[i+1]);
for(const name of ['Request valid?','Identity verified?','Content ready?','Result valid?'])link(name,'Format result',1);
const file=path.join(root,'workflows/23_proposal_review.json');
fs.writeFileSync(file,JSON.stringify({name:'23_proposal_review',nodes,connections,active:false,pinData:{},settings:{executionOrder:'v1',executionTimeout:60,saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false}},null,2)+'\n');
require('./group_proposal_workflows').groupFile(file);
