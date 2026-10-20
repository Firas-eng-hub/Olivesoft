// Request compatibility against a disposable Qdrant. Synthetic vectors are NOT retrieval-quality measurements.
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const {ASSET_TYPES,validateSearch,searchRequest,searchResults}=require('../scripts/rag_search');
const container='olivesoft-rag-test-'+process.pid;
const docker=(...args)=>execFileSync('docker',['--host=unix:///var/run/docker.sock',...args],{encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
async function main(){
 try{
  docker('run','--pull=never','--detach','--rm','--name',container,'--label','olivesoft.disposable=true','-p','127.0.0.1::6333','qdrant/qdrant:v1.17.0');
  const port=docker('port',container,'6333/tcp').split(':').at(-1),base='http://127.0.0.1:'+port;
  const call=async(method,route,body)=>{
   const response=await fetch(base+route,{method,headers:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});
   const value=await response.json();assert.ok(response.ok,JSON.stringify(value));return value;
  };
  for(let i=0;i<30;i++){try{await call('GET','/');break;}catch(e){if(i===29)throw e;await new Promise(resolve=>setTimeout(resolve,200));}}
  const vector=Array.from({length:768},(_,i)=>i===0?1:0);
  await call('PUT','/collections/olivesoft_knowledge',{vectors:{size:768,distance:'Cosine'}});
  for(const field_name of ['source','asset_type','keywords_norm','document_id'])await call('PUT','/collections/olivesoft_knowledge/index?wait=true',{field_name,field_schema:'keyword'});
  await call('PUT','/collections/olivesoft_knowledge/index?wait=true',{field_name:'version',field_schema:'integer'});
  const points=Array.from({length:25},(_,i)=>({id:i+1,vector,payload:{source:'supabase_storage',source_bucket:'olivesoft-knowledge',source_path:'cv/1/synthetic.pdf',
   document_id:'synthetic-'+i,version:1,asset_type:ASSET_TYPES[i%5],text:'Synthetic SQL evidence',keywords_norm:['sql','power bi']}}));
  await call('PUT','/collections/olivesoft_knowledge/points?wait=true',{points});
  const strategies=[];
  for(const [strategy,top_k] of [['dense',5],['dense',10],['balanced',5],['hybrid',5]]){
   const e=validateSearch({input:{query:'SQL and Power BI',strategy,top_k}}),request=searchRequest(e.input,vector);
   const response=await call('POST','/collections/olivesoft_knowledge/points/query'+request.suffix,request.body);
   const result=searchResults(e,response);assert.equal(result.result.documents.length,top_k);
   if(strategy==='balanced')assert.equal(new Set(result.result.documents.map(d=>d.asset_type)).size,5);
   strategies.push({strategy,top_k,request_accepted:true,document_count:result.result.documents.length});
  }
  // Execute the generated revision deletion body against the real Qdrant API.
  const fs=require('node:fs'),path=require('node:path');
  const wf=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/03_knowledge_ingestion.json')));
  const code=wf.nodes.find(n=>n.name==='Qdrant : supprimer anciennes versions').parameters.jsonBody;
  const revisionPoints=[{id:100,vector,payload:{document_id:'c02',version:1,text:'obsolete v1'}},
    {id:101,vector,payload:{document_id:'c02',version:2,text:'current v2'}},
    {id:102,vector,payload:{document_id:'olivesoft-knowledge/cv/100/old.pdf',version:'legacy-hash',text:'obsolete legacy'}}];
  await call('PUT','/collections/olivesoft_knowledge/points?wait=true',{points:revisionPoints});
  const deletion=version=>JSON.parse(new Function('$','return ('+code.slice(3,-3)+');')(()=>({item:{json:{document_id:'c02',version,legacy_ids:['olivesoft-knowledge/cv/100/old.pdf']}}})));
  await call('POST','/collections/olivesoft_knowledge/points/delete?wait=true',deletion(2));
  await call('POST','/collections/olivesoft_knowledge/points/delete?wait=true',deletion(1));
  const remaining=(await call('POST','/collections/olivesoft_knowledge/points',{ids:[100,101,102],with_payload:true})).result;
  assert.equal(remaining.length,1);assert.equal(remaining[0].payload.text,'current v2');
  await call('PUT','/collections/olivesoft_knowledge/points?wait=true',{points:[revisionPoints[1]]});
  assert.equal((await call('POST','/collections/olivesoft_knowledge/points/count',{exact:true})).result.count,26);
  console.log(JSON.stringify({version_replacement:{v1_removed:true,legacy_removed:true,v2_preserved:true,replay_stable:true},mode:'request-contract-only',qdrant_version:'1.17.0',quality_metrics:'unverified',models_used:false,strategies},null,2));
 }finally{try{docker('rm','-f',container);}catch{}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
