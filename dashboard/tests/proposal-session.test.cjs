const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),path=require('node:path'),ts=require('typescript');
const filename=path.resolve(__dirname,'../lib/proposal-session.ts'),compiled=new Module(filename,module);
compiled._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {proposalSessionEndpoint:session,withProposalSession:guard}=compiled.exports;
const config={url:'https://project.supabase.co',anonKey:'synthetic-project-key',secure:true},token='synthetic-user-session-00000000000000';
const origin='https://dashboard.example.test';
const req=(method='GET',body,extra={})=>new Request(origin+'/api/proposals/session',{method,headers:{...(method!=='GET'?{origin,'content-type':'application/json'}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});
const cookie={cookie:'olivesoft_proposal_session='+token};
test('normal sign-in keeps provider tokens out of JSON and stores only an HttpOnly host-only secure cookie',async()=>{
 const r=await session(req('POST',{email:'user@example.test',password:'synthetic-password'}),config,async(url,init)=>{
  assert.equal(url,config.url+'/auth/v1/token?grant_type=password');assert.equal(init.headers.apikey,config.anonKey);assert.equal(init.redirect,'error');
  assert.deepEqual(JSON.parse(init.body),{email:'user@example.test',password:'synthetic-password'});
  return Response.json({access_token:token,refresh_token:'refresh-secret',expires_in:3600,user:{id:'owner-id',is_anonymous:false}});
 });
 assert.deepEqual(await r.json(),{authenticated:true});const c=r.headers.get('set-cookie');
 for(const flag of ['HttpOnly','SameSite=Strict','Secure','Path=/api/proposals','Max-Age=3600'])assert.ok(c.includes(flag));
 assert.ok(c.includes(token));assert.doesNotMatch(c,/refresh-secret|Domain=/);assert.equal(r.headers.get('cache-control'),'private, no-store');
});
test('cookie session identity is verified with Auth rather than trusting client claims',async()=>{
 assert.deepEqual(await (await session(req(),config,()=>{throw Error('no network');})).json(),{authenticated:false});
 const valid=await session(req('GET',undefined,cookie),config,async(url,init)=>{assert.equal(url,config.url+'/auth/v1/user');assert.equal(init.headers.authorization,'Bearer '+token);return Response.json({id:'owner',is_anonymous:false});});
 assert.deepEqual(await valid.json(),{authenticated:true});
 for(const response of [Response.json({id:'owner',is_anonymous:true}),Response.json({code:'SECRET'},{status:401})]){
  const invalid=await session(req('GET',undefined,cookie),config,async()=>response);assert.deepEqual(await invalid.json(),{authenticated:false});assert.match(invalid.headers.get('set-cookie'),/Max-Age=0/);
 }
});
test('missing config, malformed/oversized sign-in and cross-origin actions fail closed before provider calls',async()=>{
 const no=()=>{throw Error('no network');};assert.equal((await session(req(),null,no)).status,503);
 assert.equal((await session(req('POST',{email:'e',password:'p'},{origin:'https://attacker.test'}),config,no)).status,403);
 for(const body of [{email:'bad',password:'p'},{email:'a@b.test',password:'p',ownerId:'forged'},{email:'a@b.test',password:'x'.repeat(5000)}])assert.equal((await session(req('POST',body),config,no)).status,400);
 assert.equal((await session(req('DELETE',undefined,{...cookie,origin:'https://attacker.test'}),config,no)).status,403);
});
test('provider denial and errors are sanitized; anonymous tokens never become browser sessions',async()=>{
 for(const [status,expected] of [[400,401],[401,401],[422,401],[429,429],[500,503]]){
  const r=await session(req('POST',{email:'a@b.test',password:'p'}),config,async()=>new Response('SECRET',{status}));assert.equal(r.status,expected);assert.doesNotMatch(await r.text(),/SECRET/);
 }
 const invalid=await session(req('POST',{email:'a@b.test',password:'p'}),config,async()=>Response.json({access_token:token,expires_in:3600,user:{id:'owner',is_anonymous:true}}));assert.equal(invalid.status,503);assert.equal(invalid.headers.get('set-cookie'),null);
});
test('browser cookie is forwarded as server-only bearer, preserving payload and leaving owner verification to n8n',async()=>{
 const body={operation:'create',input:{request:{title:'Example'}}};
 const r=await guard(req('POST',body,cookie),async authenticated=>{
  assert.equal(authenticated.headers.get('authorization'),'Bearer '+token);assert.equal(authenticated.headers.get('cookie'),null);assert.deepEqual(await authenticated.json(),body);return Response.json({code:'UNAUTHORIZED'},{status:401});
 });assert.equal(r.status,401,'Forged or revoked cookies do not bypass downstream Auth checks');
 const no=()=>{throw Error('handler must not run');};assert.equal((await guard(req(),no)).status,401);
 assert.equal((await guard(req('POST',body,{...cookie,origin:'https://attacker.test'}),no)).status,403);
 const bearer=req('GET',undefined,{authorization:'Bearer '+token});await guard(bearer,async forwarded=>{assert.equal(forwarded,bearer);return Response.json({ok:true});});
});
test('sign-out revokes the current provider session and clears the cookie even during provider outage',async()=>{
 const r=await session(req('DELETE',undefined,cookie),config,async(url,init)=>{assert.equal(url,config.url+'/auth/v1/logout?scope=local');assert.equal(init.method,'POST');throw Error('SECRET');});
 assert.deepEqual(await r.json(),{authenticated:false});assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
});
test('proposal frontend contains account sign-in and no access token input or bearer forwarding',()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,'../components/ProposalWorkspace.tsx'),'utf8'),review=fs.readFileSync(path.resolve(__dirname,'../components/ProposalReviewPanel.tsx'),'utf8');
 assert.match(ui,/autoComplete="username"/);assert.match(ui,/autoComplete="current-password"/);
 for(const content of [ui,review])assert.doesNotMatch(content,/Supabase access token|Bearer |localStorage|sessionStorage/);
});
