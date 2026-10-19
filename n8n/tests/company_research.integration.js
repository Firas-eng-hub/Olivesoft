// Real exported graph and PostgreSQL, fake Auth/Tavily. No production calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const container=process.argv[2];if(!/^olivesoft-phase3-test-\d+$/.test(container??''))throw Error('Disposable test container required');
const wf=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/18_company_research.json'))),nodes=new Map(wf.nodes.map(n=>[n.name,n]));
const provider=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/company/official.json')));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const literal=v=>v===null?'NULL':"'"+String(v).replaceAll("'","''")+"'";
function rawSql(query,params=[]){
 query=query.replace(/\$(\d+)/g,(_,i)=>literal(params[Number(i)-1]));
 return spawnSync('docker',['exec','-i',container,'psql','-U','postgres','-qtA','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8'});
}
function sql(query,params=[]){const r=rawSql(query,params);if(r.status!==0)throw Error(r.stderr);return r.stdout.trim()?JSON.parse(r.stdout.trim()):null;}
function create(clientName='Synthetic Buyer',bidderName='Synthetic Bidder',key='phase3-create-01'){
 return sql("SELECT public.proposal_foundation_api($1::uuid,'create',$2::jsonb)",[owner,JSON.stringify({idempotencyKey:key,request:{schemaVersion:1,title:'Phase 3 fixture',clientName,bidderName,language:'en',desiredSlideCount:10,templateVersion:'unapproved-v1',instructions:'',rfpArtifactId:null}})]).body.id;
}
const pid=create();let providerCalls=0;
function request(role='client') {const domain=role==='client'?'buyer-fixture.org':'bidder-fixture.org';return {proposalId:pid,role,expectedName:role==='client'?'Synthetic Buyer':'Synthetic Bidder',officialUrl:'https://'+domain+'/',identityConfirmed:true,pages:['https://'+domain+'/about'],facts:[{url:'https://'+domain+'/about',quote:role==='client'?'Synthetic Buyer operates a public services portal.':'Synthetic Bidder provides software integration services.'}],brand:[],manualLogo:null};}
async function execute(body,opts={}) {
 let item={json:{body,headers:{authorization:opts.token??'Bearer '+'a'.repeat(40)}}},name='POST company research',steps=0;
 const outputs=new Map();
 while(name){
  if(++steps>35)throw Error('Graph loop');const n=nodes.get(name);let branch=0;
  const $=name=>({first:()=>outputs.get(name)});
  const expr=s=>new Function('$json','$',`return (${s.slice(3,-2).trim()})`)(item.json,$);
  if(n.type.endsWith('.code')&&n.name!=='Workspace identity')item=(await new AsyncFunction('$json','$input','$',n.parameters.jsCode)(item.json,{first:()=>item},$))[0];
  else if(n.type.endsWith('.if'))branch=expr(n.parameters.conditions.conditions[0].leftValue)?0:1;
  else if(n.type.endsWith('.postgres'))item={json:{response:sql(n.parameters.query.replace(/ AS response;$/,''),expr(n.parameters.options.queryReplacement))}};
  else if(n.name==='Workspace identity')item={json:opts.auth??{statusCode:200,body:{id:opts.actor??owner,is_anonymous:false}}};
  else if(n.name==='Extract official sources'){
   providerCalls++;assert.equal(n.parameters.url,'https://api.tavily.com/extract');
   const params=JSON.parse(expr(n.parameters.jsonBody));assert.deepEqual(params.urls,body.pages);assert.equal(params.include_images,true);
   item={json:opts.provider??provider};
  } else if(n.type.endsWith('.respondToWebhook'))return item.json;
  outputs.set(name,item);name=wf.connections[name]?.main?.[branch]?.[0]?.node;
 }
 throw Error('No graph response');
}
const save=(profile,actor=owner,proposal=pid)=>sql('SELECT public.save_company_profile($1::uuid,$2::uuid,$3::text,$4::text,$5::jsonb)',[actor,proposal,profile.role,profile.name,JSON.stringify(profile)]);
(async()=>{
 const branded=request();
 branded.brand=[{url:branded.pages[0],quote:'Our official brand color is #123456 and our official font is Fixture Sans.',kind:'color',value:'#123456'},
  {url:branded.pages[0],quote:'Our official brand color is #123456 and our official font is Fixture Sans.',kind:'font',value:'Fixture Sans'}];
 const a=await execute(branded),b=await execute(request('bidder'));
 assert.equal(a.http_status,200);assert.equal(b.http_status,200);
 assert.deepEqual(Object.keys(a.body).sort(),['schema_version','job_id','lead_id','operation','input','result','warnings'].sort());
 const profiles=(await execute({operation:'get',proposalId:pid})).body.result.profiles;
 assert.equal(profiles.client.brand.length,2);assert.equal(profiles.bidder.brand.length,0);
 assert.equal(profiles.client.name,'Synthetic Buyer');assert.equal(profiles.bidder.name,'Synthetic Bidder');
 assert.ok(profiles.client.facts[0].claim.includes('Buyer'));assert.ok(profiles.bidder.facts[0].claim.includes('Bidder'));
 const before=providerCalls;
 assert.equal((await execute(request(),{actor:other})).http_status,404);
 assert.equal((await execute({operation:'get',proposalId:pid},{actor:other})).http_status,404);
 assert.equal((await execute({...request(),expectedName:'Synthetic Bidder'})).http_status,409);
 assert.equal((await execute(request(),{token:'bad'})).http_status,401);
 assert.equal((await execute(request(),{auth:{statusCode:401}})).http_status,401);
 assert.equal((await execute(request(),{auth:{statusCode:200,body:{id:owner,is_anonymous:true}}})).http_status,401);
 assert.equal((await execute(request(),{auth:{statusCode:503}})).http_status,503);
 assert.equal(providerCalls,before,'No provider calls before ownership, role and identity checks');
 const same=create('Same Company','Same Company','phase3-same-name');
 assert.equal((await execute({...request(),proposalId:same,expectedName:'Same Company'})).http_status,409);
 const conflicted={...request('bidder'),officialUrl:'https://buyer-fixture.org/',pages:['https://buyer-fixture.org/about'],facts:[]};
 assert.equal((await execute(conflicted)).body.code,'COMPANY_DOMAIN_CONFLICT');
 assert.equal(save({...profiles.client,role:'bidder'}).http_status,409);
 const forged=structuredClone(profiles.client);forged.facts[0].claim='An unsupported qualification never stated by this source.';
 assert.equal(save(forged).body.code,'INVALID_PROFILE');
 const asset=structuredClone(profiles.client);asset.assets[0].verified=true;
 assert.equal(save(asset).body.code,'INVALID_PROFILE');
 const cross=structuredClone(profiles.client);cross.sources[0].role='bidder';assert.equal(save(cross).body.code,'INVALID_PROFILE');
 assert.equal(save(profiles.client,other).http_status,404);
 const fallback=await execute({...request(),officialUrl:null,identityConfirmed:false,pages:[],facts:[]});
 assert.equal(fallback.http_status,200);assert.equal(fallback.body.result.identityVerified,false);assert.equal(fallback.body.result.fallback.logo,null);
 const failed=await execute(request(),{provider:{statusCode:429,body:{error:'SECRET'}}});
 assert.equal(failed.http_status,200);assert.equal(failed.body.result.sources.length,0);assert.ok(failed.body.result.warnings.some(w=>w.includes('unavailable')));assert.doesNotMatch(JSON.stringify(failed),/SECRET/);
 const manual=request();manual.manualLogo={url:'https://buyer-fixture.org/logo.png',pageUrl:manual.pages[0],rights:'Fixture only; no real brand reuse permission.',bytesBase64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lY4AAAAASUVORK5CYII='};
 const uploaded=await execute(manual);assert.equal(uploaded.http_status,200);
 const logo=uploaded.body.result.assets.at(-1);assert.equal(logo.verified,false);assert.equal(logo.contentSha256,require('node:crypto').createHash('sha256').update(Buffer.from(manual.manualLogo.bytesBase64,'base64')).digest('hex'));
 const snapshot=sql("SELECT public.proposal_foundation_api($1::uuid,'get',$2::jsonb)",[owner,JSON.stringify({proposalId:pid})]);
 assert.equal(snapshot.body.status,'draft');assert.deepEqual(snapshot.body.jobs,[]);assert.deepEqual(snapshot.body.artifacts,[]);
 assert.equal(rawSql("SET ROLE authenticated; SELECT public.company_research_context($1::uuid,$2::uuid,NULL,NULL)",[owner,pid]).status,1);
 assert.equal(rawSql("SET ROLE authenticated; SELECT public.save_company_profile($1::uuid,$2::uuid,'client','Synthetic Buyer','{}')",[owner,pid]).status,1);
 const read=rawSql("SET ROLE authenticated; SET request.jwt.claim.sub='22222222-2222-4222-8222-222222222222'; SELECT count(*) FROM proposal_private.company_profiles;");assert.equal(read.status,0);assert.equal(read.stdout.trim(),'0');
 assert.equal(rawSql("SET ROLE anon; SELECT * FROM proposal_private.company_profiles;").status,1);
 assert.equal(rawSql("SET ROLE authenticated; INSERT INTO proposal_private.company_profiles(proposal_id,owner_id,role,profile) VALUES($1::uuid,$2::uuid,'client','{}');",[pid,owner]).status,1);
 console.log('Phase 3 graph/SQL: separate profiles, ownership/RLS, role/domain conflicts, source/asset rejection, neutral/provider-failure fallback, PNG digest, and unchanged proposal jobs passed. Auth/Tavily are mocked.');
})().catch(e=>{console.error(e);process.exitCode=1;});
