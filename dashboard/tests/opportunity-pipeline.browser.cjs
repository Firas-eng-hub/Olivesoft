// UI fixtures only. Real threshold/membership behavior is checked in db/tests/024_assertions.sql.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const evidenceDir=path.resolve(process.env.OLIVESOFT_TEST_EVIDENCE_DIR || '/tmp/olivesoft-pipeline-browser');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:1360,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const uuid=n=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
  const scores=[71,69,70,null,null,null];
  const names=['High fit services','Low fit services','Boundary services','Pending services','Incomplete services','Expired services'];
  const leads=names.map((title,i)=>({id:uuid(i+1),title,organization:'Public Agency',sector:'Software',location:'France',summary:'Software development and support services.',stage:i===3?'researched':'matched',score:scores[i],coverage:scores[i],deadline:'2027-11-20',detectedAt:'2026-10-20',tags:[],requirements:[],evidence:[],artifacts:[],priority:'Medium',source:'boamp',pipelineIncluded:i===0}));
  const opportunities=leads.map((l,i)=>({id:uuid(i+11),title:l.title,organization:l.organization,summary:l.summary,requirements:['Develop secure APIs'],url:'https://example.org/'+i,source:'boamp',publishedAt:'2026-10-20',deadline:l.deadline,status:i===5?'expired':i===4?'needs_review':'queued',leadId:i<4?l.id:null,fitScore:l.score,pipelineIncluded:i===0}));
  let additions=0,reviews=0,acceptances=0,detailReads=0,missingDetails=false,researchRefreshes=0;
  const acceptedIds=[];
  await page.route('**/api/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/knowledge/status')return route.fulfill({json:{configured:true}});
   if(url.pathname==='/api/overview'){
    if(url.searchParams.has('id')){detailReads++;return route.fulfill({json:{lead:missingDetails?null:leads.find(l=>l.id===url.searchParams.get('id'))}});}
    return route.fulfill({json:{leads:leads.filter(l=>l.pipelineIncluded).reverse(),jobs:[]}});
   }
   if(url.pathname.endsWith('/research')){
    researchRefreshes++;leads[2].prospect={organisation:'Public Agency',sector:'Refreshed buyer sector',revenue:null,projects:[],partners:[],needs:[],citations:[],warnings:[],partial:true,retrievedAt:'2026-11-02',toolCalls:1};
    return route.fulfill({json:{queued:true}});
   }
   if(url.pathname==='/api/opportunities')return route.fulfill({json:{items:opportunities}});
   if(url.pathname==='/api/opportunities/pipeline'){
    additions++;const body=route.request().postDataJSON();assert.deepEqual(Object.keys(body),['candidateId']);
    const index=opportunities.findIndex(x=>x.id===body.candidateId);opportunities[index].pipelineIncluded=true;leads[index].pipelineIncluded=true;
    return route.fulfill({json:{lead_id:leads[index].id,pipeline_included:true}});
   }
   if(url.pathname==='/api/opportunities/review'){
    reviews++;opportunities[4].leadId=leads[4].id;opportunities[4].status='queued';return route.fulfill({json:{leadId:leads[4].id,jobId:uuid(99)}});
   }
   if(url.pathname.includes('/accept')){
    acceptances++;const b=route.request().postDataJSON();acceptedIds.push(b.leadId);
    return route.fulfill({json:{lead_id:b.leadId,accepted_at:'2026-11-02T12:00:00Z'}});
   }
   return route.fulfill({json:{items:[]}});
  });
  await page.goto((process.env.BASE_URL||'http://127.0.0.1:3211')+'/workspace');
  await page.getByLabel('Team password').fill('synthetic-fixture-password');await page.getByRole('button',{name:'Open workspace'}).click();
  await page.locator('.main-nav').getByRole('button',{name:/Pipeline/}).click();
  assert.equal(await page.locator('.pipeline-list-panel').getByText('High fit services').count(),1);
  assert.equal(await page.locator('.pipeline-list-panel').getByText('Boundary services').count(),0);
  await page.locator('.main-nav').getByRole('button',{name:'Opportunities',exact:true}).click();
  await page.locator('.discovery-card').filter({hasText:'Low fit services'}).getByRole('button',{name:'Add to pipeline',exact:true}).click();
  await page.locator('.discovery-card').filter({hasText:'Low fit services'}).getByRole('button',{name:'In pipeline',exact:true}).waitFor();
  assert.equal(additions,1);assert.equal(acceptances,0);
  assert.equal(await page.locator('.discovery-card').filter({hasText:'Expired services'}).getByRole('button',{name:'Add to pipeline',exact:true}).isDisabled(),true);
  await page.locator('.main-nav').getByRole('button',{name:/Pipeline/}).click();
  assert.equal(await page.locator('.pipeline-list-panel').getByText('Low fit services').count(),1);
  assert.equal(await page.locator('.pipeline-list-panel').getByText('Boundary services').count(),0);
  await page.locator('.main-nav').getByRole('button',{name:'Opportunities',exact:true}).click();
  await page.locator('.discovery-card').filter({hasText:'Incomplete services'}).getByRole('button',{name:'Add to pipeline',exact:true}).click();
  await page.getByRole('dialog').waitFor();assert.equal(additions,1);
  await page.getByRole('button',{name:'Create opportunity',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal(reviews,1);assert.equal(additions,2);assert.equal(acceptances,0);
  // A matched lead outside the pipeline can still be opened from its card and accepted.
  await page.locator('.main-nav').getByRole('button',{name:'Opportunities',exact:true}).click();
  await page.locator('.discovery-card').filter({hasText:'Boundary services'}).getByRole('button',{name:/Review fit/}).click();
  await page.getByRole('heading',{name:/Boundary services/}).waitFor();
  await page.getByRole('tab',{name:/Research/}).click();
  await page.getByRole('button',{name:'Refresh research',exact:true}).click();
  await page.getByText('Refreshed buyer sector',{exact:true}).waitFor({timeout:12000});
  assert.equal(researchRefreshes,1);
  assert.equal(await page.getByRole('button',{name:'Refresh research',exact:true}).isEnabled(),true);
  const beforeHidden=detailReads;
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForTimeout(5500);
  assert.equal(detailReads,beforeHidden,'Hidden tabs pause detail polling');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
  const beforePoll=detailReads;
  await page.getByRole('button',{name:'Accept opportunity',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Comments for the proposal team').fill('Original boundary decision');
  missingDetails=true;
  await page.getByRole('dialog').getByText(/This opportunity is unavailable/).waitFor({timeout:12000});
  assert.equal(await page.getByRole('dialog').getByRole('button',{name:'Accept and generate'}).isDisabled(),true);
  await page.getByRole('heading',{name:'Opportunity unavailable',exact:true}).waitFor();
  assert.equal(acceptances,0);
  missingDetails=false;
  await page.getByRole('heading',{name:/Boundary services/}).waitFor({timeout:12000});
  assert.ok(detailReads>beforePoll);
  await page.getByRole('dialog').getByRole('button',{name:'Accept and generate'}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.deepEqual(acceptedIds,[leads[2].id]);
  // Reopening another decision uses that opportunity's guidance, never the prior dialog's edits.
  await page.locator('.main-nav').getByRole('button',{name:'Opportunities',exact:true}).click();
  await page.locator('.discovery-card').filter({hasText:'High fit services'}).getByRole('button',{name:/Review fit/}).click();
  await page.getByRole('heading',{name:/High fit services/}).waitFor();
  await page.getByRole('button',{name:'Accept opportunity',exact:true}).click();
  assert.equal(await page.getByRole('dialog').getByLabel('Comments for the proposal team').inputValue(),'');
  await page.getByRole('dialog').getByRole('button',{name:'Close'}).click();
  await page.locator('.main-nav').getByRole('button',{name:'Opportunities',exact:true}).click();
  await page.locator('.discovery-card').first().waitFor();
  fs.mkdirSync(evidenceDir,{recursive:true});
  await page.screenshot({path:path.join(evidenceDir,'pipeline-desktop.png'),fullPage:true});
  await page.setViewportSize({width:375,height:812});
  await page.waitForFunction(()=>document.querySelector('.sidebar').getBoundingClientRect().right<=1);
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=window.innerWidth,{},{timeout:5000}).catch(async error=>{
   await page.screenshot({path:path.join(evidenceDir,'pipeline-mobile-overflow.png'),fullPage:true});
   console.error(await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(e).position!=='fixed').map(e=>({tag:e.tagName,classes:e.className,right:e.getBoundingClientRect().right})).slice(0,15)));
   throw error;
  });
  await page.screenshot({path:path.join(evidenceDir,'pipeline-mobile.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,manualAdditions:additions,reviews,acceptances,viewports:[1360,375],screenshots:evidenceDir}));
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
