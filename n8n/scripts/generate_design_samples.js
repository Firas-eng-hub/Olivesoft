// Reproducible structured specifications only. No renderer, binary artifacts or providers.
const fs=require('node:fs'),path=require('node:path');
const {loadPresentationTemplate}=require('./presentation-template-registry');
const service=fs.readFileSync(path.join(__dirname,'../contracts/presentation-design.js'),'utf8');
const {resolvePresentationDesign}=new Function(service+'\nreturn {resolvePresentationDesign};')();
const root=path.join(__dirname,'../tests/fixtures/design');
const profile=(role,id,name)=>({id,role,name,domain:null,identityVerified:role==='bidder',facts:[],assets:[],sources:[],unknowns:['No approved logo supplied.']});
const definitions=[
 ['cover','A measured path to a shared data foundation',['Design demonstration — synthetic tender','Prepared for Synthetic Buyer A','Discussion draft; scope and commitments require approval']],
 ['executive','Align the response around three proposed outcomes',['Proposed: validate the priorities before commitment.','Clarify the agreed scope.','Establish traceable acceptance criteria.','Identify evidence gaps before submission.']],
 ['context','Fragmented requests need a shared review process',['Illustrative before-state: requests arrive through separate channels.','Proposed business impact: make ownership and review steps explicit.']],
 ['solution','Organize the proposed response into three pillars',['Proposed discovery and scope validation','Proposed integration boundaries','Proposed acceptance and handover']],
 ['architecture','Validate integration boundaries before implementation',['Source systems — illustrative','Ingestion boundary — illustrative','Shared data layer — illustrative','Access boundary — illustrative','Reporting interface — illustrative','Operations interface — illustrative'],{type:'diagram',conceptual:true,edges:[{from:0,to:2},{from:1,to:3},{from:2,to:4},{from:3,to:5}]}],
 ['methodology','Agree each stage before proceeding',['Discover requirements','Review feasibility','Agree acceptance criteria'],{type:'diagram',conceptual:true,edges:[{from:0,to:1},{from:1,to:2}]}],
 ['timeline','Confirm dates after scope validation',['Discovery — dates to agree','Design review — estimated sequence','Acceptance — dates to agree'],{type:'timeline',statuses:['undated','estimated','undated']}],
 ['deliverables','Define acceptance alongside each proposed deliverable',['Scope baseline','Owner to confirm','Discovery','Client review required','Boundary diagram','Owner to confirm','Design','Joint review required'],{type:'table'}],
 ['benefits','Agree KPI definitions before setting targets',['Proposed: measure review completion.','Proposed: track unresolved requirements.','Targets and baselines require user input.']],
 ['risk','Assign owners to unresolved delivery risks',['Illustrative scope ambiguity','Assessment pending','Proposed scope review','Owner to confirm','Illustrative access dependency','Assessment pending','Proposed access review','Owner to confirm'],{type:'table'}],
 ['governance','Clarify responsibilities before naming a team',['Proposed client decision owner — person to confirm','Proposed bidder delivery owner — person to confirm','Proposed joint review forum — membership to agree']],
 ['reference','A reference needs evidence and reuse permission',['Synthetic reference for layout testing only.','This is not an OliveSoft client or case study.','Fixture reuse permission applies only to this synthetic text.'],{type:'reference',permissionConfirmed:true}],
 ['divider','Validate the delivery approach',['Proposed design direction — approval pending']],
 ['closing','Resolve evidence gaps before the next approval',['Review the proposed scope and responsibilities.','Confirm brand tokens and permitted assets.','Approve the next phase explicitly; no contact details supplied.']],
 ['appendix','Keep each requirement linked to its pending response',['Fixture requirement A','Response requires user input','Pending review','Fixture requirement B','Response requires user input','Pending review'],{type:'table'}]
];
const sources=[{id:'fixture-design-source',url:null,documentId:'synthetic-phase5-design-fixture',page:1,section:'Synthetic specification demonstration',excerpt:definitions.flatMap(x=>x[2]).join('\n'),retrievedAt:'2026-10-15T00:00:00Z'}];
const input={schemaVersion:1,template:{id:'olivesoft-corporate',version:'1.0.0'},proposal:{id:'synthetic-proposal-a',title:'Corporate design specification demonstration',clientName:'Synthetic Buyer A',bidderName:'OliveSoft',language:'en'},profiles:{bidder:profile('bidder','olivesoft-bidder','OliveSoft'),client:profile('client','buyer-a','Synthetic Buyer A')},sources,
 slides:definitions.map(([purpose,title,body,structure],i)=>({id:'design-'+(i+1),purpose,title,body,sourceIds:['fixture-design-source'],requirementIds:purpose==='appendix'?['fixture-req-a','fixture-req-b']:[],speakerNotes:'Synthetic design example; not verified bid content.',...(structure?{structure}:{})}))};
const second=JSON.parse(JSON.stringify(input));
second.proposal={id:'synthetic-proposal-b',title:'Separate brand and content demonstration',clientName:'Synthetic Buyer B',bidderName:'Synthetic Bidder B',language:'fr'};
second.profiles={bidder:profile('bidder','bidder-b','Synthetic Bidder B'),client:profile('client','buyer-b','Synthetic Buyer B')};
second.bidderBrand={role:'bidder',profileId:'bidder-b',status:'provisional',colors:{'navy.deep':'#102640',ink:'#162B45'},fonts:{heading:'Aptos'}};
second.slides=second.slides.filter(s=>['cover','deliverables','closing'].includes(s.purpose));
second.slides[0].title='Valider le périmètre avant engagement';second.slides[0].body=['Démonstration synthétique pour le client B.','Direction graphique provisoire à confirmer.'];
for(const [name,value] of [['all-families.input',input],['all-families.spec',resolvePresentationDesign(loadPresentationTemplate(input.template.id,input.template.version),input)],['separate-brand.input',second],['separate-brand.spec',resolvePresentationDesign(loadPresentationTemplate(input.template.id,input.template.version),second)]])fs.writeFileSync(path.join(root,name+'.json'),JSON.stringify(value,null,2)+'\n');
