// Detection and intake (H1, H2): re-embeds n8n/contracts/rfp-analysis.js into workflow 17, adds its
// PDF/DOCX/TXT tender intake (POST /webhook/olivesoft/v1/tenders/file) and generates the manual-only
// simulated feed 26 from fixtures/corpus/tenders (read-only inputs). Requires migration 027 for 26.
// Idempotent: run `node n8n/scripts/intake_workflows.js` after orchestration_workflows.js and commit the exports.
// Workflow 01 is not regenerated: its live graph (17 nodes) is newer than the export (12) and no approved
// live version is recorded, so the drift is reported to the owner instead (H4).
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const K = require('./claude_n8n_kit');
const { deepseek, EXTRACTION_PROMPT } = require('./part1_workflows');
const { find, upsert, connect, code, sql, gate } = K;
const CONTRACT = fs.readFileSync(path.join(K.ROOT, 'contracts', 'rfp-analysis.js'), 'utf8').replace(/\r\n/g, '\n');
const SENTINEL = '// end of rfp-analysis contract\n';
// Tail of analyzeRfp, the last function of the contract before the tender-file functions were added.
const LEGACY_END = "note: 'Response not assessed in Phase 2.' })) };\n}\n";

function embed(code) {
  if (!code.startsWith('// Import-free deterministic analysis service')) throw Error('code does not embed rfp-analysis.js');
  const at = code.indexOf(SENTINEL);
  if (at >= 0) return CONTRACT + code.slice(at + SENTINEL.length);
  const legacy = code.indexOf(LEGACY_END);
  if (legacy < 0) throw Error('embedded rfp-analysis.js end not found');
  return CONTRACT + code.slice(legacy + LEGACY_END.length);
}

const VALIDATE_FILE = CONTRACT + `
const item=$input.first(),headers=item.json.headers??{};
const fail=(http_status,code)=>[{json:{valid:false,http_status,body:{code}}}];
try {
 if(!item.binary?.data)throw Error('NO_BODY');
 const bytes=await this.helpers.getBinaryDataBuffer(0,'data');
 const file=validateTenderFile(headers,bytes);
 return [{json:{valid:true,file:{...file,bytes:bytes.length}},binary:item.binary}];
} catch(e) {
 const reason=['UNSUPPORTED_FILE','FILE_SIZE','INVALID_FILE','INVALID_METADATA','NO_BODY'].includes(e.message)?e.message:'INVALID_FILE';
 return fail(reason==='UNSUPPORTED_FILE'?415:reason==='FILE_SIZE'?413:400,reason);
}`;
const READ_DOCX = `// Word body text from word/document.xml (same reading as the knowledge ingestion of DOCX files).
const items=$input.all();let found;
for(let i=0;i<items.length&&!found;i++)for(const [key,value] of Object.entries(items[i].binary??{}))
 if(/(^|\\/)word\\/document\\.xml$/i.test(String(value.fileName??key))){found={i,key};break;}
if(!found)return [{json:{error:'DOCX_WITHOUT_BODY'}}];
const buf=await this.helpers.getBinaryDataBuffer(found.i,found.key);
if(buf.length>8000000)return [{json:{error:'DOCX_BODY_TOO_LARGE'}}];
const xml=buf.toString('utf8');
const text=xml.replace(/<w:tab\\b[^>]*\\/>/g,'\\t').replace(/<w:br\\b[^>]*\\/>/g,'\\n').replace(/<\\/w:p>/g,'\\n').replace(/<[^>]+>/g,'')
 .replace(/&#(\\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&').trim();
return [{json:{text,numpages:1}}];`;
const READ_TXT = "const b=await this.helpers.getBinaryDataBuffer(0,'data');return [{json:{text:b.toString('utf8'),numpages:1}}];";
const CHECK_TEXT = CONTRACT + `
const v=$('Validate tender file').first().json.file;
try {
 if($json.error||typeof $json.text!=='string')throw Error('INVALID_FILE');
 return [{json:{usable:true,text:assessTenderText(v.kind,$json.text,$json.numpages)}}];
} catch(e) {
 const code=['OCR_REQUIRED','EMPTY_TEXT'].includes(e.message)?e.message:'INVALID_FILE';
 return [{json:{usable:false,http_status:code==='INVALID_FILE'?400:422,body:{code}}}];
}`;
const VALIDATE_EXTRACTION = CONTRACT + `
const v=$('Validate tender file').first().json.file,text=$('Check tender text').first().json.text;
const content=$json.choices?.[0]?.message?.content;
if(typeof content!=='string')return [{json:{queue:false,http_status:502,body:{code:'EXTRACTION_UNAVAILABLE'}}}];
const r=validateTenderExtraction(text,v.meta,content,{filename:v.filename,kind:v.kind,bytes:v.bytes,sha256:null});
if(!r.ok)return [{json:{queue:false,http_status:422,body:{code:r.code,warnings:r.warnings}}}];
return [{json:{queue:true,key:v.key,input:r.input,warnings:r.warnings}}];`;
const INTAKE_RESULT = `const v=$('Validate tender extraction').first().json,r=$json;
if(r.error||!r.job_id)return [{json:{http_status:503,body:{code:'PERSISTENCE_UNAVAILABLE'}}}];
if(r.conflict)return [{json:{http_status:409,body:{code:'KEY_CONFLICT',message:'This request key was used for a different tender.'}}}];
return [{json:{http_status:202,body:{lead_id:r.lead_id,job_id:r.job_id,status:r.status,requirements:v.input.requirements.length,warnings:v.warnings}}}];`;

function patch17(w) {
  for (const name of ['Validate upload', 'Analyze source']) { const n = find(w, name); n.parameters.jsCode = embed(n.parameters.jsCode); }
  const y = 760;
  upsert(w, { id: K.uuid('17:tender file'), name: 'POST tender file', type: 'n8n-nodes-base.webhook', typeVersion: 2.1, position: [0, y],
    parameters: { httpMethod: 'POST', path: 'olivesoft/v1/tenders/file', authentication: 'headerAuth', responseMode: 'responseNode', options: { binaryData: true, binaryPropertyName: 'data' } },
    webhookId: K.uuid('17:tender file:webhook') });
  upsert(w, { ...code('Validate tender file', VALIDATE_FILE, [230, y]), parameters: { mode: 'runOnceForAllItems', jsCode: VALIDATE_FILE } });
  upsert(w, { ...gate('Tender file valid?', '={{ $json.valid }}', [460, y]), typeVersion: 2.2 });
  upsert(w, { id: K.uuid('17:route tender file'), name: 'Route tender file', type: 'n8n-nodes-base.switch', typeVersion: 3.4, position: [690, y - 100],
    parameters: { mode: 'expression', numberOutputs: 3, output: "={{ ({ pdf: 0, docx: 1, txt: 2 })[$json.file.kind] }}" } });
  upsert(w, { id: K.uuid('17:extract pdf'), name: 'Extract tender PDF', type: 'n8n-nodes-base.extractFromFile', typeVersion: 1.1, position: [920, y - 260],
    parameters: { operation: 'pdf', binaryPropertyName: 'data', options: {} }, onError: 'continueRegularOutput' });
  upsert(w, { id: K.uuid('17:unzip docx'), name: 'Unzip tender DOCX', type: 'n8n-nodes-base.compression', typeVersion: 1.1, position: [920, y - 100],
    parameters: { operation: 'decompress', binaryPropertyName: 'data', outputPrefix: 'file_' }, onError: 'continueRegularOutput' });
  upsert(w, code('Read tender DOCX', READ_DOCX, [1150, y - 100], { onError: 'continueRegularOutput' }));
  upsert(w, code('Read tender TXT', READ_TXT, [920, y + 60], { onError: 'continueRegularOutput' }));
  upsert(w, code('Check tender text', CHECK_TEXT, [1380, y - 100]));
  upsert(w, gate('Tender text usable?', '={{ $json.usable }}', [1610, y - 100]));
  upsert(w, deepseek('DeepSeek tender extraction', EXTRACTION_PROMPT,
    "JSON.stringify({external_id:'upload',title:$('Validate tender file').first().json.file.meta.title,organization:$('Validate tender file').first().json.file.meta.organization,source_text:String($json.text??'').slice(0,20000)})",
    1840, y - 200, { maxTokens: 3000, batchSize: 1 }));
  upsert(w, code('Validate tender extraction', VALIDATE_EXTRACTION, [2070, y - 200]));
  upsert(w, gate('Requirements found?', '={{ $json.queue }}', [2300, y - 200]));
  upsert(w, sql('Queue tender intake', "SELECT job_id,lead_id,status,conflict FROM public.queue_tender_intake('team',$1::jsonb->>'key',$1::jsonb->'input');",
    '={{ JSON.stringify({key:$json.key,input:$json.input}) }}', [2530, y - 300], { onError: 'continueRegularOutput', alwaysOutputData: true }));
  upsert(w, code('Tender intake result', INTAKE_RESULT, [2760, y - 300]));
  upsert(w, { id: K.uuid('17:respond tender file'), name: 'Respond tender file', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.5, position: [2990, y],
    parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify($json.body) }}', options: { responseCode: '={{ $json.http_status }}',
      responseHeaders: { entries: [{ name: 'Cache-Control', value: 'private, no-store' }, { name: 'X-Content-Type-Options', value: 'nosniff' }] } } } });
  connect(w, 'POST tender file', 'Validate tender file');
  connect(w, 'Validate tender file', 'Tender file valid?');
  connect(w, 'Tender file valid?', 'Route tender file', 'Respond tender file');
  connect(w, 'Route tender file', 'Extract tender PDF', 'Unzip tender DOCX', 'Read tender TXT');
  connect(w, 'Extract tender PDF', 'Check tender text');
  connect(w, 'Unzip tender DOCX', 'Read tender DOCX');
  connect(w, 'Read tender DOCX', 'Check tender text');
  connect(w, 'Read tender TXT', 'Check tender text');
  connect(w, 'Check tender text', 'Tender text usable?');
  connect(w, 'Tender text usable?', 'DeepSeek tender extraction', 'Respond tender file');
  connect(w, 'DeepSeek tender extraction', 'Validate tender extraction');
  connect(w, 'Validate tender extraction', 'Requirements found?');
  connect(w, 'Requirements found?', 'Queue tender intake', 'Respond tender file');
  connect(w, 'Queue tender intake', 'Tender intake result');
  connect(w, 'Tender intake result', 'Respond tender file');
  find(w, 'Setup and boundaries').parameters.content = 'Phase 2 RFP text for proposals: POST proposals/rfp (TXT, 256 KiB) and the internal entry used by 24. '
    + 'Tender intake: POST tenders/file takes PDF, DOCX or TXT up to 10 MB (extension, MIME and signature checked), extracts text with Extract From File (PDF) '
    + 'or word/document.xml (DOCX), refuses image-only PDFs with OCR_REQUIRED, extracts requirements with the scan prompt and verbatim quotes (14), then queue_tender_intake. '
    + 'Bind POST RFP and POST tender file to api-key Header Auth, SQL nodes to Postgres, Store private source to Supabase Storage, DeepSeek tender extraction to the DeepSeek credential. '
    + 'Disable execution persistence. Generated by n8n/scripts/orchestration_workflows.js and intake_workflows.js.';
  return K.withErrorWorkflow(w);
}

// ---------- 26 simulated feed: manual trigger only, fixtures T-001..T-003 as is_test leads ----------
const FIXTURES = path.join(K.ROOT, '..', 'fixtures', 'corpus', 'tenders');
function fixtureInputs() {
  return fs.readdirSync(FIXTURES).filter(f => /^T-00[1-3]_.*\.json$/.test(f)).sort().map(f => {
    const raw = fs.readFileSync(path.join(FIXTURES, f), 'utf8').replace(/\r\n/g, '\n'), t = JSON.parse(raw);
    const digest = createHash('sha256').update(raw).digest('hex').slice(0, 16);
    return { fixture: f, key: `simfeed-${t.id}-${digest}`, input: {
      title: t.title.slice(0, 100), organization: t.buyer.slice(0, 80), summary: t.description.slice(0, 700), deadline: t.deadline,
      requirements: t.requirements.map(r => ({ label: r.text, quote: r.text, mandatory: false, kind: 'other' })),
      source: 'manual', source_url: `https://fixtures.olivesoft.invalid/tenders/${t.id}`, language: t.language,
      simulated: { fixture_id: t.id, sector: t.sector, country: t.country } } };
  });
}
function build26() {
  const feed = fixtureInputs();
  const w = { name: '26_simulated_feed', nodes: [], connections: {}, active: false, pinData: {},
    settings: { executionOrder: 'v1', timezone: 'Africa/Tunis', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all', errorWorkflow: K.ERROR_WORKFLOW } };
  w.nodes.push({ id: K.uuid('26:note'), name: 'Simulated feed contract', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [-40, -260],
    parameters: { width: 620, height: 200, content: '## 26 simulated feed (test only)\nManual trigger only: no schedule, no webhook. Replays fixtures/corpus/tenders T-001..T-003 '
      + 'through the normal intake (queue_tender_intake, scope simulated) as is_test leads, hidden from the dashboard and never auto-drafted. '
      + 'Keys are derived from each fixture file, so a rerun returns the same jobs. Requires migration 027. Generated by n8n/scripts/intake_workflows.js.' } });
  w.nodes.push({ id: K.uuid('26:trigger'), name: 'Run simulated feed', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} });
  w.nodes.push(code('Fixture tenders', `// Generated from fixtures/corpus/tenders; do not edit here.\nreturn ${JSON.stringify(feed.map(({ key, input }) => ({ key, input })))}.map(json=>({json}));`, [220, 0]));
  w.nodes.push(sql('Queue test intake', "SELECT job_id,lead_id,status,conflict,is_test FROM public.queue_test_tender_intake($1::jsonb->>'key',$1::jsonb->'input');",
    '={{ JSON.stringify({key:$json.key,input:$json.input}) }}', [440, 0]));
  w.nodes.push(code('Feed summary', "const rows=$input.all().map(i=>i.json);\nif(rows.some(r=>r.conflict||r.is_test!==true))throw Error('Simulated intake refused a fixture');\nreturn [{json:{queued:rows.length,leads:rows.map(r=>r.lead_id),jobs:rows.map(r=>r.job_id)}}];", [660, 0]));
  connect(w, 'Run simulated feed', 'Fixture tenders');
  connect(w, 'Fixture tenders', 'Queue test intake');
  connect(w, 'Queue test intake', 'Feed summary');
  return w;
}

module.exports = { patch17, build26, fixtureInputs, embed, CONTRACT };
if (require.main === module) {
  K.save('17_rfp_ingestion.json', patch17(K.load('17_rfp_ingestion.json')));
  K.save('26_simulated_feed.json', build26());
  console.log('patched 17, generated 26');
}
