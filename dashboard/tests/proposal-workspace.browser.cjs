// Optional browser tooling, not a dashboard dependency. Start two production servers
// (configured with synthetic values on 3107, delivery disabled on 3108).
// API responses below are explicit UI fixtures; no live backend claim.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const evidenceDir=path.resolve(process.env.OLIVESOFT_TEST_EVIDENCE_DIR || '/tmp/olivesoft-browser');fs.mkdirSync(evidenceDir,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try {
 const page=await browser.newPage({viewport:{width:1360,height:1000}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://localhost:3108/proposals');
 await page.getByRole('heading',{name:'Generation is not configured'}).waitFor();assert.equal(await page.getByRole('button',{name:'Accept opportunity and generate'}).isDisabled(),true);
 const unauth=await page.request.get('http://localhost:3107/api/proposals/workflow?proposalId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');assert.equal(unauth.status(),401);
 const pid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',aid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',now=new Date().toISOString();
 let proposals=[],proposal=null,generation=null,generates=0,retries=0,uploads=0,creates=0,signedIn=false,edits=0;
 const pdfId='cccccccc-cccc-4ccc-8ccc-cccccccccccc',pdf=fs.readFileSync(path.join(__dirname,'../../docs/proposal-generator/phase9/delivered.pdf'));
 const review=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/proposal-generator/phase9/review.sample.json')));
 const pptx=fs.readFileSync(path.join(__dirname,'../../docs/proposal-generator/phase7/delivered.pptx'));
 await page.route('**/api/proposals**',async route=>{
  const request=route.request(),url=new URL(request.url());
  assert.equal(request.headers().authorization,undefined,'Browser never forwards a raw token');assert.equal(request.headers()['api-key'],undefined);
  const respond=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  if(url.pathname==='/api/proposals/session'){
   if(request.method()==='POST'){assert.deepEqual(request.postDataJSON(),{password:'synthetic-password'});signedIn=true;}
   if(request.method()==='DELETE')signedIn=false;
   return respond({authenticated:signedIn});
  }
  if(url.pathname==='/api/proposals/review'){if(request.method()==='POST'){edits++;assert.equal(request.postDataJSON().operation,'revise');generation=null;return respond({saved:true,regenerationRequired:true});}return respond(review);}
  if(url.pathname==='/api/proposals'&&request.method()==='GET')return respond({items:proposals});
  if(url.pathname==='/api/proposals'&&request.method()==='POST'){
   creates++;const body=request.postDataJSON();assert.equal(body.operation,'create');assert.equal(body.input.request.title,'Browser fixture proposal');
   proposal={id:pid,request:body.input.request,ownerId:'11111111-1111-4111-8111-111111111111',revision:1,status:'draft',createdAt:now,updatedAt:now,jobs:[],artifacts:[]};proposals=[proposal];return respond(proposal);
  }
  if(url.pathname==='/api/proposals/rfp'){
   uploads++;assert.equal(request.headers()['x-proposal-id'],pid);assert.equal(request.headers()['x-rfp-filename'],'representative.txt');
   proposal.rfpIngestion={status:'analyzed',analysis:{warnings:['Synthetic browser extraction warning'],unknowns:['Budget requires user input.']}};return respond({status:'analyzed'});
  }
  if(url.pathname==='/api/proposals/workflow'){
   if(request.method()==='POST'){
    const body=request.postDataJSON();assert.equal(body.proposalId,pid);
    if(body.operation==='generate')generates++;else {assert.equal(body.operation,'retry');retries++;assert.equal(body.idempotencyKey,'delivery-'+pid);}
    generation={jobId:pid,idempotencyKey:'delivery-'+pid,state:'running',stage:'content',attempts:retries+1,retryAllowed:false,error:null,updatedAt:now,qa:null,trace:[{stage:'profiles',at:now},{stage:'content',at:now}]};
    return route.fulfill({status:202,contentType:'application/json',body:JSON.stringify(generation)});
   }
   return respond({proposal,generation});
  }
  if(url.pathname==='/api/proposals/download'){
   if(url.searchParams.get('artifactId')===pdfId)return route.fulfill({status:200,contentType:'application/pdf',body:pdf});
   assert.equal(url.searchParams.get('artifactId'),aid);return route.fulfill({status:200,contentType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',body:pptx,headers:{'content-disposition':'attachment; filename="proposal.pptx"'}});
  }
  throw Error('Unexpected browser request '+request.url());
 });
 await page.goto('http://localhost:3107/proposals');
 await page.getByLabel('Team password',{exact:true}).fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByLabel('Proposal title',{exact:true}).fill('Browser fixture proposal');await page.getByLabel('Target client',{exact:true}).fill('Synthetic Buyer');
 await page.getByLabel('RFP document (.txt, UTF-8, max 256 KiB)').setInputFiles(path.join(__dirname,'../../n8n/tests/fixtures/rfp/representative.txt'));
 await page.getByRole('button',{name:'Save and analyze RFP',exact:true}).click();
 await page.getByRole('button',{name:'Accept opportunity and generate',exact:true}).waitFor();assert.equal(generates,0,'Saving/analyzing never generates');
 await page.getByRole('button',{name:'Accept opportunity and generate',exact:true}).click();
 await page.getByText('running / content',{exact:true}).waitFor();assert.equal(creates,1);assert.equal(uploads,1);assert.equal(generates,1);
 await page.getByText('Budget requires user input.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Canva — not configured'}).isDisabled(),true);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0,'No token or private proposal in browser storage');
 generation={...generation,state:'failed',stage:'failed',retryAllowed:true,error:'DELIVERY_STEP_FAILED'};
 await page.getByRole('button',{name:'Refresh status'}).click();await page.getByRole('button',{name:'Retry failed or expired generation'}).click();await page.getByText('running / content',{exact:true}).waitFor();assert.equal(retries,1);
 await page.waitForTimeout(5500);assert.equal(retries,1,'Polling never retries automatically');assert.equal(generates,1);
 generation={...generation,artifactId:aid,pdfArtifactId:pdfId,state:'ready',stage:'ready',retryAllowed:false,qa:{status:'structural-only',warnings:['RENDERED_VISUAL_QA_REQUIRED']}};
 proposal.artifacts=[{id:aid,kind:'pptx',sizeBytes:pptx.length},{id:pdfId,kind:'pdf',sizeBytes:pdf.length}];
 await page.getByRole('button',{name:'Refresh status'}).click();await page.getByText('ready / ready',{exact:true}).waitFor();
 const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:/Download PPTX/}).click();const download=await downloaded;
 await download.saveAs(path.join(evidenceDir,'olivesoft-phase7-browser.pptx'));assert.deepEqual(fs.readFileSync(path.join(evidenceDir,'olivesoft-phase7-browser.pptx')),pptx);
 const downloadedPdf=page.waitForEvent('download');await page.getByRole('button',{name:/Download PDF/}).click();await (await downloadedPdf).saveAs(path.join(evidenceDir,'olivesoft-followup-browser.pdf'));assert.deepEqual(fs.readFileSync(path.join(evidenceDir,'olivesoft-followup-browser.pdf')),pdf);
 await page.getByRole('button',{name:/Edit slide-/}).first().click();await page.getByLabel('Slide title',{exact:true}).fill('Browser edited slide');await page.getByRole('button',{name:'Save selected slide revision'}).click();await page.getByRole('button',{name:'Accept opportunity and generate',exact:true}).waitFor();assert.equal(edits,1);assert.equal(generates,1,'Saving edits does not generate automatically');
 await page.getByRole('button',{name:'Prepare a new version'}).click();assert.match(await page.getByLabel('Proposal title',{exact:true}).inputValue(),/revision/);assert.equal(creates,1,'Preparing new version does not send a request');
 await page.screenshot({path:path.join(evidenceDir,'olivesoft-phase7-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Mobile page has no horizontal overflow');
 await page.screenshot({path:path.join(evidenceDir,'olivesoft-phase7-mobile.png'),fullPage:true});
 await page.getByRole('button',{name:'Sign out'}).click();await page.getByRole('heading',{name:'Team access'}).waitFor();assert.equal(await page.getByRole('heading',{name:'Browser fixture proposal'}).count(),0,'Disconnect clears private UI');
 assert.deepEqual(errors,[]);
 console.log('Browser passed: unconfigured state, unauthenticated route, save/analyze without generation, explicit acceptance, fixture states, warnings, explicit retry, PPTX/PDF downloads, selected slide editing, new-version safety, cookie sign-in/sign-out and mobile layout. UI APIs mocked.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
