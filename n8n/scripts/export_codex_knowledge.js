// Idempotent offline generator. Owns only 03/04/05/12; never publishes or binds credentials.
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '../workflows');
const node = (w, name) => {const n=w.nodes.find(n=>n.name===name);if(!n)throw Error('Missing '+name);return n;};
const connect = (w,a,b) => w.connections[a] = {main: [[{node:b,type:'main',index:0}]]};
const codeNode = (name, code) => ({id:'codex-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),name,type:'n8n-nodes-base.code',typeVersion:2,position:[2500,368],parameters:{jsCode:code}});
function generate() {
 for (const prefix of ['03','04','05','12']) {
  const f=fs.readdirSync(root).find(f=>f.startsWith(prefix+'_')),w=JSON.parse(fs.readFileSync(path.join(root,f)));
  w.settings={...w.settings,errorWorkflow:'3qyIiBfrSWIGE0PD'}; // existing deployed workflow 10 ID
  if(prefix==='03') {
   const legacy=new Set(['Config2','Documents de test','Chunks + IDs1','Gemini embeddings1','Construire les points1','Qdrant : upsert1','Un item par document1','Qdrant : supprimer anciennes versions1']);
   w.nodes=w.nodes.filter(n=>!legacy.has(n.name));
   for(const name of Object.keys(w.connections))if(legacy.has(name))delete w.connections[name];
   connect(w,'When clicking ‘Execute workflow’','Config');
   node(w,'Qdrant : index version').parameters.jsonBody=JSON.stringify({field_name:'version',field_schema:'integer'});
   const validate=node(w,'Validate Supabase object');
   validate.parameters.jsCode=String.raw`const input = $('From Supabase upload').first().json;
const bucket = String(input.bucket ?? ''), storagePath = String(input.storage_path ?? '');
if (bucket !== 'olivesoft-knowledge') throw Error('Unexpected storage bucket');
if (!/^(cv|expertise|stack|project|client|tool)\/[0-9]+\/[a-zA-Z0-9._ -]+\.(pdf|docx|txt|md)$/i.test(storagePath)) throw Error('Invalid storage path');
const parts = storagePath.split('/'), fileName = parts.at(-1), docId = String(input.doc_id ?? '');
if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(docId)) throw Error('Invalid document ID');
const version = Number(input.version);
if (!Number.isSafeInteger(version) || version < 1) throw Error('Invalid document revision');
return [{json:{bucket,storage_path:storagePath,doc_id:docId,version,kind:parts[0].toLowerCase(),file_name:fileName,extension:fileName.split('.').at(-1).toLowerCase()}}];`;
   let chunks=node(w,'Chunks + IDs').parameters.jsCode.replace(/if \(!Number\.isInteger\(SIZE\)[^\n]+\n/g,'');
   chunks=chunks.replace(/const TYPE = .*?;/,"const TYPE = {cv:'cv',project:'project',expertise:'stack',stack:'stack',client:'client',tool:'tool'};")
    .replace(/const LABEL = .*?;/,"const LABEL = {cv:'CV',project:'Projet',stack:'Stack',client:'Synthetic portfolio',tool:'Accelerator'};")
    .replace(/const document_id = .*?;/,'const document_id = file.doc_id;')
    .replace(/const version = .*?;[^\n]*/,'const version = file.version;')
    .replace("embedding_model: cfg.embedding_model, synthetic: false, text: c.text,","embedding_model: cfg.embedding_model, synthetic: /synthetic|fictional/i.test(text), text: c.text,")
    .replace("const MIN_SECTION = 400;","if (!Number.isInteger(SIZE) || SIZE < 100 || OVERLAP < 0 || OVERLAP >= SIZE) throw Error('Invalid chunk configuration');\nconst MIN_SECTION = 400;");
   // A registered revision is immutable: include its storage identity to avoid collision on invalid replays.
   chunks=chunks.replace('`${document_id}|${version}|${idx}`','`${document_id}|${version}|${file.storage_path}|${idx}`');
   node(w,'Chunks + IDs').parameters.jsCode=chunks;
   // Match plain extracted PDF headings as well as Markdown; populate the keyword index from both.
   chunks=node(w,'Chunks + IDs').parameters.jsCode;
   chunks=chunks.replace('for (const l of lines) {\n    const m = l.match',"for (let i=0;i<lines.length;i++) {\n    const l=lines[i];\n    if (/^(technologies|skills|competences|stack)$/i.test(norm(l))) kw.push(...String(lines[i+1]??'').split(','));\n    const plain=l.match(/^(?:stack|technologies)\\s*:\\s*(.*)/i);if(plain)kw.push(...plain[1].split(','));\n    const m = l.match");
   node(w,'Chunks + IDs').parameters.jsCode=chunks;
   const pg=(name,query,replacement)=>({id:'codex-'+name.replaceAll(' ','-'),name,type:'n8n-nodes-base.postgres',typeVersion:2.6,position:[2500,500],parameters:{operation:'executeQuery',query,options:{queryReplacement:replacement}}});
   const put=n=>{w.nodes=w.nodes.filter(x=>x.name!==n.name);w.nodes.push(n);};
   // Validate the immutable revision before vector writes, and never mark a stale revision indexed.
   put(pg('Verify registered revision',`SELECT doc_id,version,metadata FROM public.knowledge_documents WHERE doc_id=$1 AND version=$2::int AND metadata->>'storage_path'=$3 AND state IN ('indexing','indexed');`,"={{ $('Validate Supabase object').first().json.doc_id }},={{ $('Validate Supabase object').first().json.version }},={{ $('Validate Supabase object').first().json.storage_path }}"));
   put(codeNode('Require registered revision',"if(!$input.first()?.json?.doc_id)throw Error('Unknown or conflicting document revision');return $('Validate Supabase object').all();"));
   connect(w,'Validate Supabase object','Verify registered revision');
   connect(w,'Verify registered revision','Require registered revision');
   node(w,'Verify registered revision').alwaysOutputData=true;
   connect(w,'Require registered revision','Download Supabase object');
   put(pg('Resolve latest revision',`SELECT doc_id AS document_id,max(version) AS version,jsonb_agg('olivesoft-knowledge/'||(metadata->>'storage_path')) AS legacy_ids FROM public.knowledge_documents WHERE doc_id=$1 GROUP BY doc_id;`,"={{ $json.document_id }}"));
   connect(w,'Un item par document','Resolve latest revision');
   connect(w,'Resolve latest revision','Qdrant : supprimer anciennes versions');
   // Delete both older numeric revisions and pre-fix path-based vectors for this logical document.
   node(w,'Qdrant : supprimer anciennes versions').parameters.jsonBody="={{ JSON.stringify({filter:{should:[{must:[{key:'document_id',match:{value:$('Resolve latest revision').item.json.document_id} },{key:'version',range:{lt:Number($('Resolve latest revision').item.json.version)} }]},{key:'document_id',match:{any:$('Resolve latest revision').item.json.legacy_ids} }]} }) }}";
   put(pg('Mark document indexed',`UPDATE public.knowledge_documents SET state='indexed' WHERE doc_id=$1 AND version=$2::int AND version=(SELECT max(version) FROM public.knowledge_documents WHERE doc_id=$1) RETURNING doc_id,version,state;`,"={{ $('Validate Supabase object').first().json.doc_id }},={{ $('Validate Supabase object').first().json.version }}"));
   connect(w,'Qdrant : supprimer anciennes versions','Mark document indexed');
  }
  if(prefix==='12') {
   const v=node(w,'Validate upload');
   v.parameters.jsCode=v.parameters.jsCode.replace("['cv', 'expertise', 'project']","['cv', 'expertise', 'stack', 'project', 'client', 'tool']")
     .replace(/(?:asset_type: kind === 'expertise' \? 'stack' : kind, )+/g,'')
     .replace("kind, doc_id: docId", "kind, asset_type: kind === 'expertise' ? 'stack' : kind, doc_id: docId");
   v.parameters.jsCode=v.parameters.jsCode.replace("slug(baseName) || 'doc';","slug(baseName) || ('doc-' + hash53(originalName || fileName));");
   const nv=node(w,'Next version');nv.parameters.query="SELECT CASE WHEN COALESCE(bool_or(asset_type <> $2), false) THEN NULL ELSE COALESCE(MAX(version), 0) + 1 END AS next_version FROM public.knowledge_documents WHERE doc_id = $1";nv.parameters.options.queryReplacement='={{ $json.doc_id }},={{ $json.asset_type }}';
   node(w,'Register document').parameters.options.queryReplacement=node(w,'Register document').parameters.options.queryReplacement.replace(".json.kind }}", ".json.asset_type }}");
  }
  if(prefix==='04') {
   const source=fs.readFileSync(path.join(__dirname,'rag_search.js'),'utf8').replace(/module.exports = [\s\S]*$/,'');
   node(w,'Validate search envelope').parameters.jsCode=source+'\nreturn {json:validateSearch($json)};';
   const build=codeNode('Build Qdrant request',source+"\nreturn {json:searchRequest($('Validate search envelope').item.json.input,$json.embedding?.values)};");
   build.parameters.mode='runOnceForEachItem';w.nodes=w.nodes.filter(n=>n.name!==build.name);w.nodes.push(build);
   connect(w,'Embed query','Build Qdrant request');connect(w,build.name,'Query Qdrant');
   const q=node(w,'Query Qdrant');
   const base=q.parameters.url.replace(/^=\{\{[\s\S]*$/,'https://a31223fd-3f11-4075-b365-3deec0138f42.europe-west3-0.gcp.cloud.qdrant.io:6333/collections/olivesoft_knowledge/points/query');
   q.parameters.url="={{ '"+base+"' + $json.suffix }}";
   q.parameters.jsonBody='={{ JSON.stringify($json.body) }}';
   node(w,'Return document results').parameters.jsCode=source+"\nreturn {json:searchResults($('Validate search envelope').item.json,$json)};";
  }
  if(prefix==='05') {
   // Optional benchmark inputs propagate through the existing matcher without changing its normal output.
   const resolve=node(w,'Resolve Lead Id');
   resolve.parameters.jsCode="const j=$json;const id=j.lead_id??j.id??j.body?.lead_id??j.body?.id??'';const retrieval=j.input?.retrieval??{};if(retrieval.strategy!==undefined&&!['dense','balanced','hybrid'].includes(retrieval.strategy)||retrieval.top_k!==undefined&&![5,10].includes(retrieval.top_k))throw Error('Invalid matching retrieval configuration');return [{json:{lead_id:String(id),job_id:j.job_id??(j.lead_id?j.id:null)??null,retrieval}}];";
   const b=node(w,'Build Requirement Queries');
   b.parameters.jsCode=b.parameters.jsCode.replace('input:{query,top_k:5,asset_type:null}',"input:{query,top_k:$('Resolve Lead Id').first().json.retrieval?.top_k??5,asset_type:null,...($('Resolve Lead Id').first().json.retrieval?.strategy?{strategy:$('Resolve Lead Id').first().json.retrieval.strategy}:{})}");
   const context=node(w,'Build assessment context');
   context.parameters.jsCode=context.parameters.jsCode.replace('e.result.documents.slice(0,5)',"e.result.documents.slice(0,src.input.top_k)");
   if(!context.parameters.jsCode.includes('MATCH_ASSET_TYPES_DEFERRED')) {
    context.parameters.jsCode=context.parameters.jsCode.replace('const documents=same', 'const retrieved=same');
    context.parameters.jsCode=context.parameters.jsCode.replace(' return {json:', " const documents=retrieved.filter(d=>['cv','project','stack'].includes(d.asset_type));\n const deferred=documents.length<retrieved.length?['MATCH_ASSET_TYPES_DEFERRED']:[];\n return {json:");
    context.parameters.jsCode=context.parameters.jsCode.replace("warnings:same?(e.warnings??[]):['RAG_SEARCH_FAILED']", "warnings:same?[...(e.warnings??[]),...deferred]:['RAG_SEARCH_FAILED']");
   }
   const matrix=node(w,'Validate and assemble matrix');
   matrix.parameters.jsCode=matrix.parameters.jsCode.replace('const chosen=docs.filter(d=>selected.includes(String(d.document_id)));', "let chosen=docs.filter(d=>selected.includes(String(d.document_id)));if(chosen.length>5)chosen=chosen.sort((a,b)=>Number(!!locate(b.excerpt,out.quote))-Number(!!locate(a.excerpt,out.quote))).slice(0,5);");
   matrix.parameters.jsCode=matrix.parameters.jsCode.replace('documents:docs.map(d=>', 'documents:(docs.length<=5?docs:[...chosen,...docs.filter(d=>!chosen.includes(d))].slice(0,5)).map(d=>');
  }
  if(w.nodes.some(n=>n.credentials))throw Error('Export contains credentials');
  fs.writeFileSync(path.join(root,f),JSON.stringify(w,null,2)+'\n');
 }
}
if(require.main===module)generate();
module.exports={generate};
