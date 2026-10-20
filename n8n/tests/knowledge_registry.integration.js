// Emits an isolated schema fixture plus the actual generated 12/03 SQL. Pipe only into disposable PostgreSQL.
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../..'),load=p=>JSON.parse(fs.readFileSync(path.join(root,p)));
const ingest=load('n8n/workflows/03_knowledge_ingestion.json'),upload=load('n8n/workflows/12_knowledge_upload.json');
const node=(w,name)=>w.nodes.find(n=>n.name===name).parameters.query;
const literal=x=>"'"+String(x).replace(/'/g,"''")+"'";
const manifest=load('fixtures/corpus/labels/corpus_manifest.json');
const sql=[`BEGIN;
-- Registry model only: this fixture does not claim to validate an unversioned hosted schema.
CREATE TABLE public.knowledge_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),doc_id text NOT NULL,
 asset_type text NOT NULL CHECK(asset_type IN ('cv','project','stack','client','tool')),title text NOT NULL,
 content_hash text NOT NULL,version int NOT NULL,state text NOT NULL,metadata jsonb NOT NULL,UNIQUE(doc_id,version));`,
`PREPARE codex_register(text,text,text,text,int,jsonb) AS ${node(upload,'Register document')};`,
`PREPARE codex_verify(text,int,text) AS ${node(ingest,'Verify registered revision')};`,
`PREPARE codex_latest(text) AS ${node(ingest,'Resolve latest revision')};`,
`PREPARE codex_indexed(text,int) AS ${node(ingest,'Mark document indexed')};`];
for(const f of manifest.files){
 const version=Number(f.version.slice(1)),id=f.id.toLowerCase(),storage_path=f.asset_type+'/'+version+'/'+path.basename(f.file);
 sql.push(`EXECUTE codex_register(${literal(id)},${literal(f.asset_type)},${literal(f.id)},${literal('fixture-'+version)},${version},${literal(JSON.stringify({storage_path}))}::jsonb);`);
 sql.push(`EXECUTE codex_verify(${literal(id)},${version},${literal(storage_path)});`);
}
sql.push(`-- Duplicate revision cannot overwrite immutable registry metadata.
EXECUTE codex_register('c02','cv','conflict','conflict',2,'{"storage_path":"cv/99/conflict.pdf"}'::jsonb);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.knowledge_documents)<>58 THEN RAISE EXCEPTION 'Registry revision collision or missing fixtures'; END IF;
 IF (SELECT title FROM public.knowledge_documents WHERE doc_id='c02' AND version=2)='conflict' THEN RAISE EXCEPTION 'Conflicting revision replaced metadata'; END IF;
END $$;`);
for(const f of manifest.files.filter(f=>f.version==='v1'))sql.push(`EXECUTE codex_indexed(${literal(f.id.toLowerCase())},1);`);
for(const id of ['c02','p04','stk-01'])sql.push(`EXECUTE codex_latest(${literal(id)});EXECUTE codex_indexed(${literal(id)},2);`);
sql.push(`DO $$ BEGIN
 IF (SELECT count(*) FROM (SELECT DISTINCT ON(doc_id) * FROM public.knowledge_documents ORDER BY doc_id,version DESC) latest WHERE state='indexed')<>55 THEN RAISE EXCEPTION 'Latest document states not indexed'; END IF;
 IF EXISTS(SELECT 1 FROM public.knowledge_documents WHERE doc_id IN ('c02','p04','stk-01') AND version=1 AND state='indexed') THEN RAISE EXCEPTION 'Stale revision was marked indexed'; END IF;
 IF (SELECT jsonb_object_agg(asset_type,n) FROM (SELECT asset_type,count(*) n FROM (SELECT DISTINCT ON(doc_id) * FROM public.knowledge_documents ORDER BY doc_id,version DESC) latest GROUP BY asset_type) counts) <> '{"cv":20,"project":15,"stack":6,"client":8,"tool":6}'::jsonb THEN RAISE EXCEPTION 'Document family counts differ'; END IF;
 RAISE NOTICE 'Knowledge registry SQL contracts passed: 55 indexed documents, 58 immutable revisions';
END $$;
ROLLBACK;`);
process.stdout.write(sql.join('\n')+'\n');
