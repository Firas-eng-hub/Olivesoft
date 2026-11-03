const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),path=require('node:path'),ts=require('typescript');
const filename=path.resolve(__dirname,'../lib/proposal-session.ts'),compiled=new Module(filename,module);
compiled._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {proposalSessionEndpoint:session,withProposalSession:guard,sessionAuthorized}=compiled.exports;
const config={password:'synthetic-team-password',secure:true};
const origin='https://dashboard.example.test';
const req=(method='GET',body,extra={})=>new Request(origin+'/api/proposals/session',{method,headers:{...(method!=='GET'?{origin,'content-type':'application/json'}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});
async function signIn(){const r=await session(req('POST',{password:config.password}),config);return r.headers.get('set-cookie').split(';')[0];}
test('team password sign-in stores only a signed HttpOnly host-only secure cookie',async()=>{
 const r=await session(req('POST',{password:config.password}),config);
 assert.deepEqual(await r.json(),{authenticated:true});const c=r.headers.get('set-cookie');
 for(const flag of ['HttpOnly','SameSite=Strict','Secure','Path=/api','Max-Age=43200'])assert.ok(c.includes(flag));
 assert.doesNotMatch(c,new RegExp(config.password));assert.doesNotMatch(c,/Domain=/);assert.equal(r.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await (await session(req('GET',undefined,{cookie:c.split(';')[0]}),config)).json(),{authenticated:true});
});
test('wrong password, malformed bodies, cross-origin actions and missing config fail closed',async()=>{
 assert.equal((await session(req(),null)).status,503);
 assert.equal((await session(req('POST',{password:'wrong'}),config)).status,401);
 assert.equal((await session(req('POST',{password:config.password},{origin:'https://attacker.test'}),config)).status,403);
 for(const body of [{},{password:''},{password:config.password,ownerId:'forged'},{password:'x'.repeat(5000)},{email:'a@b.test',password:config.password}])assert.equal((await session(req('POST',body),config)).status,400);
});
test('forged, expired or foreign-key cookies are rejected and cleared',async()=>{
 const good=await signIn(),[,value]=good.split('='),[expires,mac]=value.split('.');
 for(const forged of [`olivesoft_proposal_session=${expires}.${'A'.repeat(43)}`,`olivesoft_proposal_session=1000000000.${mac}`,'olivesoft_proposal_session=garbage']){
  const r=await session(req('GET',undefined,{cookie:forged}),config);assert.deepEqual(await r.json(),{authenticated:false});assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
 }
 assert.deepEqual(await (await session(req('GET',undefined,{cookie:good}),{...config,password:'rotated-password'})).json(),{authenticated:false});
});
test('guard forwards a valid cookie as a server-only bearer and never trusts client bearer headers',async()=>{
 const cookie=await signIn(),body={operation:'create',input:{request:{title:'Example'}}};
 const r=await guard(req('POST',body,{cookie}),async authenticated=>{
  assert.match(authenticated.headers.get('authorization'),/^Bearer [0-9]{10}\.[A-Za-z0-9_-]{43}$/);assert.equal(authenticated.headers.get('cookie'),null);assert.deepEqual(await authenticated.json(),body);return Response.json({ok:true});
 },config);assert.equal(r.status,200);
 const no=()=>{throw Error('handler must not run');};
 assert.equal((await guard(req(),no,config)).status,401);
 assert.equal((await guard(req('GET',undefined,{authorization:'Bearer '+'a'.repeat(40)}),no,config)).status,401,'client bearer headers no longer bypass the team password');
 assert.equal((await guard(req('POST',body,{cookie,origin:'https://attacker.test'}),no,config)).status,403);
 assert.equal((await guard(req('GET',undefined,{cookie}),no,null)).status,503);
});
test('sign-out clears the cookie',async()=>{
 const r=await session(req('DELETE',undefined,{cookie:await signIn()}),config);
 assert.deepEqual(await r.json(),{authenticated:false});assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
});
test('proposal frontend asks only for the team password and holds no tokens',()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,'../components/ProposalWorkspace.tsx'),'utf8'),review=fs.readFileSync(path.resolve(__dirname,'../components/ProposalReviewPanel.tsx'),'utf8');
 assert.match(ui,/Team password/);assert.match(ui,/autoComplete="current-password"/);assert.doesNotMatch(ui,/type="email"/);
 for(const content of [ui,review])assert.doesNotMatch(content,/Supabase access token|Bearer |localStorage|sessionStorage/);
});
test('workspace routes accept the signed cookie only, with same-origin required for changes',async()=>{
 const cookie=await signIn();
 assert.equal(sessionAuthorized(req('GET',undefined,{cookie}),config.password),true);
 assert.equal(sessionAuthorized(req('POST',{},{cookie}),config.password),true);
 assert.equal(sessionAuthorized(req('POST',{},{cookie,origin:'https://attacker.test'}),config.password),false);
 assert.equal(sessionAuthorized(req('GET',undefined,{'x-olivesoft-upload-password':config.password}),config.password),false,'the raw password header no longer authorizes');
 assert.equal(sessionAuthorized(req('GET',undefined,{cookie}),'rotated-password'),false);
 assert.equal(sessionAuthorized(req(),config.password),false);
});
test('repeated wrong passwords from one client are throttled; other clients and a correct password are unaffected',async()=>{
 const from=ip=>({'x-forwarded-for':ip});
 for(let i=0;i<10;i++)assert.equal((await session(req('POST',{password:'wrong'},from('203.0.113.9')),config)).status,401);
 const blocked=await session(req('POST',{password:config.password},from('203.0.113.9')),config);
 assert.equal(blocked.status,429);assert.deepEqual(await blocked.json(),{code:'TOO_MANY_ATTEMPTS'});assert.ok(Number(blocked.headers.get('retry-after'))>0);
 assert.equal((await session(req('POST',{password:config.password},from('203.0.113.10')),config)).status,200);
 for(let i=0;i<3;i++)await session(req('POST',{password:'wrong'},from('203.0.113.11')),config);
 assert.equal((await session(req('POST',{password:config.password},from('203.0.113.11')),config)).status,200);
 for(let i=0;i<9;i++)await session(req('POST',{password:'wrong'},from('203.0.113.11')),config);
 assert.equal((await session(req('POST',{password:'wrong'},from('203.0.113.11')),config)).status,401,'a successful sign-in resets the counter for that client');
});
