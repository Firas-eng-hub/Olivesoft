const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.join(__dirname,'../..'),corpus=path.join(root,'fixtures/corpus');
const load=p=>JSON.parse(fs.readFileSync(path.join(root,p))),w=load('n8n/workflows/03_knowledge_ingestion.json'),upload=load('n8n/workflows/12_knowledge_upload.json');
const node=(w,name)=>{const n=w.nodes.find(n=>n.name===name);assert.ok(n,name);return n;};
function run(w,name,env){return new Function(...Object.keys(env),node(w,name).parameters.jsCode)(...Object.values(env));}
function intake(kind,id,execution='100',filename=id+'.pdf') {
 const item={json:{headers:{'x-olivesoft-kind':kind,'x-olivesoft-doc-id':id,'x-olivesoft-filename':filename,'content-type':'application/pdf','content-length':'1024'}},binary:{data:{fileName:filename}}};
 return run(upload,'Validate upload',{$input:{first:()=>item},$execution:{id:execution}})[0].json;
}
const cfg=Object.fromEntries(node(w,'Config1').parameters.assignments.assignments.map(a=>[a.name,a.value]));
function chunksFor(file,text){
 const lookup=name=>({first:()=>({json:name==='Config1'?cfg:file})});
 return run(w,'Chunks + IDs',{$:lookup,$input:{all:()=>[{json:{text}}]}}).map(i=>i.json);
}
function expression(code,env){return JSON.parse(new Function(...Object.keys(env),'return ('+code.slice(3,-3)+');')(...Object.values(env)));}
function matches(point,filter){
 const condition=c=>c.must||c.must_not||c.should?matches(point,c):c.range?point.payload[c.key]<c.range.lt:c.match.any?c.match.any.includes(point.payload[c.key]):point.payload[c.key]===c.match.value;
 return (filter.must??[]).every(condition)&&!(filter.must_not??[]).some(condition)&&(!filter.should||filter.should.some(condition));
}
const manifest=load('fixtures/corpus/labels/corpus_manifest.json');
test('backend accepts five canonical types plus expertise alias, sanitizes upload filenames and rejects unsafe paths',()=>{
 for(const [kind,type] of Object.entries({cv:'cv',project:'project',expertise:'stack',stack:'stack',client:'client',tool:'tool'})){
  const row=intake(kind,'stable-id');assert.equal(row.status,'valid');assert.equal(row.asset_type,type);
  const file=run(w,'Validate Supabase object',{$:()=>({first:()=>({json:{bucket:'olivesoft-knowledge',storage_path:row.storage_path,doc_id:row.doc_id,version:1}})})})[0].json;
  assert.equal(chunksFor(file,'# Synthetic test\n## Technologies\nSQL, Power BI')[0].payload.asset_type,type);
 }
 assert.equal(intake('invalid','id').status,'invalid');
 assert.ok(!intake('cv','safe','100','../../escape.pdf').storage_path.includes('..'));
 for(const storage_path of ['cv/1/../../evil.pdf','client/abc/x.pdf','tool/1/x.exe','tool/1/%2e%2e/x.pdf'])assert.throws(()=>run(w,'Validate Supabase object',{$:()=>({first:()=>({json:{bucket:'olivesoft-knowledge',storage_path,doc_id:'x',version:1}})})}),/path/);
 for(const version of [0,-1,1.2,NaN])assert.throws(()=>run(w,'Validate Supabase object',{$:()=>({first:()=>({json:{bucket:'olivesoft-knowledge',storage_path:'cv/1/x.pdf',doc_id:'x',version}})})}),/revision/);
});
test('all 55 actual PDFs pass mocked 12 → 03 extraction/indexing contracts with document counts by family',()=>{
 const points=new Map(),registry=new Map(),counts={};
 for(const [i,f] of manifest.files.filter(f=>f.version==='v1').entries()){
  const source=intake(f.asset_type,f.id.toLowerCase(),String(i+1),path.basename(f.file));
  const registered={id:'row-'+i,version:1,state:'indexing'};registry.set(source.doc_id,registered);
  const lookup=name=>({first:()=>({json:name==='Upload to Supabase Storage'?{Key:source.storage_path}:name==='Register document'?registered:source})});
  const request=run(upload,'Build ingestion request',{$:lookup})[0].json;
  const file=run(w,'Validate Supabase object',{$:()=>({first:()=>({json:request})})})[0].json;
  const text=execFileSync('pdftotext',[path.join(corpus,f.file),'-'],{encoding:'utf8'});
  const chunks=chunksFor(file,text);assert.ok(chunks.length>0);
  const assembled=run(w,'Construire les points',{$:name=>name==='Config1'?{first:()=>({json:cfg})}:{itemMatching:i=>({json:chunks[i]})},$input:{all:()=>chunks.map(()=>({json:{embedding:{values:Array(768).fill(.01)}}}))}})[0].json;
  for(const p of assembled.points){assert.equal(p.payload.document_id,source.doc_id);assert.equal(p.payload.version,1);points.set(p.id,p);}
  // SQL contract is executed against disposable PostgreSQL separately; emulate the confirmed mutation here.
  assert.match(node(w,'Mark document indexed').parameters.query,/SET state='indexed'/);
  registry.get(source.doc_id).state='indexed';counts[f.asset_type]=(counts[f.asset_type]??0)+1;
 }
 assert.deepEqual(counts,{client:8,cv:20,project:15,stack:6,tool:6});assert.equal(registry.size,55);
 assert.ok([...registry.values()].every(r=>r.state==='indexed'));assert.ok(points.size>=55);
 assert.equal(new Set([...points.values()].map(p=>p.payload.document_id)).size,55);
});
test('C02/P04/STK-01 reindex replaces old chunks, removes legacy paths and returns v2 text; repeat is stable',()=>{
 for(const id of ['C02','P04','STK-01']){
  const f1=manifest.files.find(f=>f.id===id&&f.version==='v1'),f2=manifest.files.find(f=>f.id===id&&f.version==='v2');
  const text=f=>execFileSync('pdftotext',[path.join(corpus,f.file),'-'],{encoding:'utf8'});
  const file={bucket:'olivesoft-knowledge',doc_id:id.toLowerCase(),kind:f1.asset_type,file_name:'sample.pdf'};
  const v1=chunksFor({...file,version:1,storage_path:f1.asset_type+'/100/sample.pdf'},text(f1));
  const v2=chunksFor({...file,version:2,storage_path:f2.asset_type+'/200/sample.pdf'},text(f2));
  assert.notEqual(text(f1),text(f2));assert.equal(v1.length,v2.length,`${id}: equivalent fixtures retain chunk count`);
  const points=new Map([...v1,...v2].map(c=>[c.id,{id:c.id,payload:c.payload}]));
  points.set('legacy',{id:'legacy',payload:{document_id:'olivesoft-knowledge/'+f1.asset_type+'/100/sample.pdf',version:'old-hash'}});
  const latest={document_id:file.doc_id,version:2,legacy_ids:['olivesoft-knowledge/'+f1.asset_type+'/100/sample.pdf']};
  const body=expression(node(w,'Qdrant : supprimer anciennes versions').parameters.jsonBody,{$:()=>({item:{json:latest}})});
  const cleanup=()=>{for(const [id,p] of points)if(matches(p,body.filter))points.delete(id);};cleanup();
  assert.equal(points.size,v2.length);assert.ok([...points.values()].every(p=>p.payload.version===2));
  assert.ok(![...points.keys()].some(id=>v1.some(c=>c.id===id)));
  assert.deepEqual([...points.values()].map(p=>p.payload.text),v2.map(p=>p.payload.text));
  const count=points.size;for(const c of v2)points.set(c.id,{id:c.id,payload:c.payload});cleanup();assert.equal(points.size,count);
  // A delayed cleanup with revision 1 cannot delete revision 2 points.
  const old=expression(node(w,'Qdrant : supprimer anciennes versions').parameters.jsonBody,{$:()=>({item:{json:{...latest,version:1}}})});
  assert.ok([...points.values()].every(p=>!matches(p,old.filter)));
  assert.deepEqual(chunksFor({...file,version:2,storage_path:f2.asset_type+'/200/sample.pdf'},text(f2)),v2);
 }
});
test('revision guard rejects missing registration, workflow graph is credential-free and generators are idempotent',()=>{
 assert.throws(()=>run(w,'Require registered revision',{$input:{first:()=>({json:{}})}}),/conflicting/);
 assert.match(node(upload,'Register document').parameters.query,/ON CONFLICT \(doc_id, version\) DO NOTHING/);
 assert.match(node(w,'Verify registered revision').parameters.query,/metadata->>'storage_path'=\$3/);
 assert.equal(JSON.parse(node(w,'Qdrant : index version').parameters.jsonBody).field_schema,'integer');assert.equal(cfg.dimensions,768);assert.equal(cfg.embedding_model,'gemini-embedding-2');assert.equal(cfg.collection,'olivesoft_knowledge');
 const raw=JSON.stringify(w);assert.ok(!raw.includes('Config2'));assert.ok(!raw.includes('Documents de test'));assert.ok(!raw.includes('azurewebsites.net'));
 for(const prefix of ['03','04','05','11','12']){
  const f=fs.readdirSync(path.join(root,'n8n/workflows')).find(f=>f.startsWith(prefix+'_')),wf=load('n8n/workflows/'+f);
  assert.equal(wf.settings.errorWorkflow,'3qyIiBfrSWIGE0PD');assert.ok(wf.nodes.every(n=>!n.credentials));
  for(const [src,links] of Object.entries(wf.connections)){
   assert.ok(wf.nodes.some(n=>n.name===src),src);for(const list of links.main??[])for(const link of list??[])assert.ok(wf.nodes.some(n=>n.name===link.node),link.node);
  }
 }
 const files=fs.readdirSync(path.join(root,'n8n/workflows')).filter(f=>/^(03|04|05|11|12)_/.test(f));
 const before=files.map(f=>fs.readFileSync(path.join(root,'n8n/workflows',f),'utf8'));
 require('../scripts/export_codex_knowledge').generate();require('../scripts/rag_benchmark').generate();
 assert.deepEqual(files.map(f=>fs.readFileSync(path.join(root,'n8n/workflows',f),'utf8')),before);
});

test('a different document type or an empty slug can no longer silently supersede another document',()=>{
 const next=node(upload,'Next version');
 assert.match(next.parameters.query,/bool_or\(asset_type <> \$2\)/,'a doc_id already used by another asset type yields no version (the insert fails closed)');
 assert.equal(next.parameters.options.queryReplacement,'={{ $json.doc_id }},={{ $json.asset_type }}');
 const blank=intake('cv','','100','______.pdf');
 assert.match(blank.doc_id,/^doc-[0-9a-f]+$/,'a name that slugs to nothing no longer becomes the shared id "doc"');
 assert.notEqual(blank.doc_id,'doc');
});
