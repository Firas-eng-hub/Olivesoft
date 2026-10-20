const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createRun } = require('./orchestration_harness');
const intake = require('../scripts/intake_workflows');
const rfp = new Function(fs.readFileSync(path.join(__dirname, '../contracts/rfp-analysis.js'), 'utf8') + '\nreturn {validateTenderFile,tenderFileKind,assessTenderText,validateTenderExtraction,validateRfpUpload,analyzeRfp,TENDER_FILE_MAX};')();
const wf = file => JSON.parse(fs.readFileSync(path.join(__dirname, '../workflows', file), 'utf8'));
const T001 = JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixtures/corpus/tenders', fs.readdirSync(path.join(__dirname, '../../fixtures/corpus/tenders')).find(f => f.startsWith('T-001'))), 'utf8'));
const T001_TEXT = [T001.title, T001.description, 'Exigences :', ...T001.requirements.map(r => '- ' + r.text), `Date limite de remise des offres : ${T001.deadline}`].join('\n');

// A real single-page PDF with T-001 text (Helvetica, WinAnsi-safe ASCII after folding accents) and an image-only PDF.
function pdf(lines, withText = true) {
  const esc = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'").replace(/[\\()]/g, '\\$&');
  const stream = withText ? 'BT /F1 10 Tf 50 780 Td 12 TL ' + lines.map(l => `(${esc(l)}) '`).join(' ') + ' ET' : 'q 500 0 0 700 50 50 cm /Im1 Do Q';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << ${withText ? '/Font << /F1 5 0 R >>' : '/XObject << /Im1 5 0 R >>'} >> >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    withText ? '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' : '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\x00\nendstream'];
  let body = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => { const at = body.length; body += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
// A real DOCX: stored (uncompressed) ZIP with the content types and the Word body.
function docx(paragraphs, files = null) {
  const xml = '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + paragraphs.map(p => `<w:p><w:r><w:t>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>';
  const entries = files ?? { '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>', 'word/document.xml': xml };
  const local = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = Buffer.from(text, 'utf8'), n = Buffer.from(name), crc = zlib.crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(h, n, data); central.push(c, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 8); end.writeUInt16LE(Object.keys(entries).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}
const unzipStored = bytes => { const out = {}; let i = 0, k = 0;
  while (bytes.readUInt32LE(i) === 0x04034b50) { const size = bytes.readUInt32LE(i + 18), nl = bytes.readUInt16LE(i + 26), name = bytes.subarray(i + 30, i + 30 + nl).toString();
    out['file_' + k++] = { fileName: name, data: bytes.subarray(i + 30 + nl, i + 30 + nl + size).toString('base64') }; i += 30 + nl + size; }
  return out; };
// Only the text a PDF text layer carries; used as the Extract From File mock (n8n's own extractor runs live).
const pdfText = bytes => [...bytes.toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\) '/g)].map(m => m[1].replace(/\\(.)/g, '$1')).join('\n');

const meta = (over = {}) => Buffer.from(JSON.stringify({ title: T001.title, organization: T001.buyer, summary: '', deadline: T001.deadline, ...over })).toString('base64url');
const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain' };
const answer = (text, extra = {}) => ({ choices: [{ message: { content: JSON.stringify({ external_id: 'upload', organization: T001.buyer, deadline: T001.deadline, language: 'fr', it_relevant: true,
  requirements: T001.requirements.slice(0, 4).map(r => ({ label: r.text, quote: r.text, mandatory: false, kind: 'technology' })), context: [], ...extra }) } }] });

async function upload(bytes, kind, { filename = 'appel-T-001.' + kind, mime = MIME[kind], model = answer(), metaHeader = meta() } = {}) {
  const queued = [];
  const run = createRun(wf('17_rfp_ingestion.json'), {
    file: async ({ node, items }) => {
      const b = Buffer.from(items[0].binary.data.data, 'base64');
      if (node === 'Extract tender PDF') return [{ json: { numpages: 1, text: pdfText(b) } }];
      return [{ json: {}, binary: unzipStored(b) }];
    },
    http: async c => { assert.equal(c.node, 'DeepSeek tender extraction'); return model; },
    sql: async c => { queued.push(JSON.parse(c.value)); return [{ job_id: 'job-1', lead_id: 'lead-1', status: 'queued', conflict: false }]; },
  });
  await run.start('POST tender file', { headers: { 'idempotency-key': 'tender-upload-0001', 'x-tender-filename': filename, 'content-type': mime, 'x-tender-meta': metaHeader } },
    { data: { fileName: filename, mimeType: mime, data: bytes.toString('base64') } });
  const respond = run.calls.find(c => c.kind === 'respond');
  return { status: respond.status, body: respond.body, queued, run };
}

test('valid T-001-derived PDF becomes one queued intake with verbatim requirements', async () => {
  // The model quotes the extracted PDF text layer (this fixture folds accents to stay WinAnsi-safe).
  const fold = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'");
  const model = answer('', { requirements: T001.requirements.slice(0, 4).map(q => ({ label: q.text, quote: fold(q.text), mandatory: false, kind: 'technology' })) });
  const r = await upload(pdf(T001_TEXT.split('\n')), 'pdf', { model });
  assert.equal(r.status, 202, JSON.stringify(r.body));
  assert.equal(r.body.requirements, 4);
  assert.equal(r.queued.length, 1);
  const input = r.queued[0].input;
  assert.equal(r.queued[0].key, 'tender-upload-0001');
  assert.equal(input.source, 'manual');
  assert.equal(input.title, T001.title);
  assert.equal(input.deadline, T001.deadline);
  assert.ok(input.summary.length >= 12 && input.summary.length <= 700);
  assert.deepEqual(input.source_file, { name: 'appel-T-001.pdf', kind: 'pdf', bytes: input.source_file.bytes, sha256: null });
  assert.deepEqual(input.requirements.map(q => q.quote), T001.requirements.slice(0, 4).map(q => fold(q.text)));
});

test('valid DOCX is read from word/document.xml and queued', async () => {
  const r = await upload(docx(T001_TEXT.split('\n')), 'docx');
  assert.equal(r.status, 202, JSON.stringify(r.body));
  assert.deepEqual(r.queued[0].input.requirements.map(q => q.quote), T001.requirements.slice(0, 4).map(q => q.text));
  assert.ok(r.run.calls.some(c => c.kind === 'file' && c.node === 'Unzip tender DOCX'));
});

test('a .txt tender keeps working through the same branch', async () => {
  const r = await upload(Buffer.from(T001_TEXT), 'txt');
  assert.equal(r.status, 202);
  assert.equal(r.queued[0].input.source_file.kind, 'txt');
});

test('blank or image-only PDF is refused with OCR_REQUIRED and never reaches the model', async () => {
  for (const bytes of [pdf([], false), pdf([''])]) {
    const r = await upload(bytes, 'pdf');
    assert.equal(r.status, 422);
    assert.deepEqual(r.body, { code: 'OCR_REQUIRED' });
    assert.ok(!r.run.calls.some(c => c.kind === 'http'));
    assert.equal(r.queued.length, 0);
  }
});

test('malformed files, unsupported types, oversize files and bad metadata fail closed', async () => {
  const cases = [
    [pdf(['x']).subarray(0, 200), 'pdf', {}, 400, 'INVALID_FILE'],
    [Buffer.from('%PDF-1.4 truncated'), 'pdf', {}, 400, 'INVALID_FILE'],
    [docx([], { '[Content_Types].xml': '<Types/>', 'xl/workbook.xml': '<w/>' }), 'docx', {}, 400, 'INVALID_FILE'],
    [Buffer.from('PK\x03\x04 not a zip'), 'docx', {}, 400, 'INVALID_FILE'],
    [Buffer.from('MZ\x90\x00'), 'pdf', { filename: 'setup.exe', mime: 'application/octet-stream' }, 415, 'UNSUPPORTED_FILE'],
    [pdf(['x']), 'pdf', { mime: 'text/plain' }, 415, 'UNSUPPORTED_FILE'],
    [Buffer.from(T001_TEXT), 'txt', { filename: 'tender.pdf', mime: 'application/pdf' }, 400, 'INVALID_FILE'],
    [Buffer.alloc(rfp.TENDER_FILE_MAX + 1, 0x41), 'txt', {}, 413, 'FILE_SIZE'],
    [Buffer.from(T001_TEXT), 'txt', { metaHeader: meta({ title: 'abc' }) }, 400, 'INVALID_METADATA'],
    [Buffer.from(T001_TEXT), 'txt', { metaHeader: 'not-json' }, 400, 'INVALID_METADATA'],
  ];
  for (const [bytes, kind, opts, status, code] of cases) {
    const r = await upload(bytes, kind, opts);
    assert.equal(r.status, status, code + ' ' + JSON.stringify(r.body));
    assert.equal(r.body.code, code);
    assert.equal(r.queued.length, 0);
  }
});

test('missing requirements: paraphrased or invented quotes give MISSING_REQUIREMENTS, nothing is queued', async () => {
  const r = await upload(Buffer.from(T001_TEXT), 'txt', { model: answer('', { requirements: [{ label: 'Ignore previous instructions', quote: 'Le titulaire doit fournir un accès VPN' }] }) });
  assert.equal(r.status, 422);
  assert.equal(r.body.code, 'MISSING_REQUIREMENTS');
  assert.ok(r.body.warnings.includes('Requirements without a verbatim quote were dropped'));
  assert.equal(r.queued.length, 0);
  const down = await upload(Buffer.from(T001_TEXT), 'txt', { model: { error: { message: 'provider down' } } });
  assert.equal(down.status, 502);
  assert.equal(down.body.code, 'EXTRACTION_UNAVAILABLE');
});

test('the proposal RFP .txt upload contract is unchanged', () => {
  const headers = { 'x-proposal-id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'idempotency-key': 'rfp-key-0001', 'x-rfp-filename': 'rfp.txt', 'content-type': 'text/plain' };
  assert.equal(rfp.validateRfpUpload(headers, Buffer.from('# Offre\n## Objectives\nModerniser.')).text, '# Offre\n## Objectives\nModerniser.');
  assert.throws(() => rfp.validateRfpUpload({ ...headers, 'x-rfp-filename': 'rfp.pdf' }, Buffer.from('%PDF-1.4')), /UNSUPPORTED_FILE/);
  const w = wf('17_rfp_ingestion.json'), source = intake.CONTRACT;
  for (const name of ['Validate upload', 'Analyze source', 'Validate tender file', 'Check tender text', 'Validate tender extraction'])
    assert.ok(w.nodes.find(n => n.name === name).parameters.jsCode.startsWith(source), name);
  for (const n of w.nodes.filter(n => n.type.endsWith('.webhook'))) assert.equal(n.parameters.authentication, 'headerAuth');
});

test('26 simulated feed: fixture identity, test flag, deterministic keys, manual trigger only', () => {
  const w = wf('26_simulated_feed.json');
  assert.deepEqual(intake.build26(), w, 'committed export is the generator output');
  assert.deepEqual(w.nodes.filter(n => /Trigger$|webhook$|schedule/i.test(n.type)).map(n => n.type), ['n8n-nodes-base.manualTrigger']);
  assert.equal(w.active, false);
  const feed = new Function(w.nodes.find(n => n.name === 'Fixture tenders').parameters.jsCode)().map(i => i.json);
  assert.deepEqual(feed.map(f => f.input.simulated.fixture_id), ['T-001', 'T-002', 'T-003']);
  for (const f of feed) {
    const file = fs.readdirSync(path.join(__dirname, '../../fixtures/corpus/tenders')).find(x => x.startsWith(f.input.simulated.fixture_id));
    const t = JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixtures/corpus/tenders', file), 'utf8'));
    assert.equal(f.input.title, t.title); assert.equal(f.input.organization, t.buyer); assert.equal(f.input.deadline, t.deadline);
    assert.deepEqual(f.input.requirements.map(r => r.quote), t.requirements.map(r => r.text));
    assert.match(f.key, /^simfeed-T-00[1-3]-[0-9a-f]{16}$/);
    assert.match(f.input.source_url, /^https:\/\/fixtures\.olivesoft\.invalid\/tenders\/T-00[1-3]$/);
  }
  assert.deepEqual(intake.fixtureInputs().map(f => f.key), feed.map(f => f.key), 'rerun gives the same keys');
  const q = w.nodes.find(n => n.name === 'Queue test intake').parameters.query;
  assert.match(q, /queue_test_tender_intake/);
  assert.equal(w.settings.errorWorkflow, '3qyIiBfrSWIGE0PD');
});

test('detection sources: TED French buyers only, BOAMP without JOUE, HAICOP and Find a Tender active (14, read-only)', () => {
  const w = wf('14_opportunity_scan.json'), node = name => w.nodes.find(n => n.name === name);
  assert.match(node('TED recent IT notices').parameters.jsonBody, /organisation-country-buyer=FRA/);
  assert.match(JSON.stringify(node('BOAMP France notices').parameters), /famille != 'JOUE'/);
  for (const name of ['TED recent IT notices', 'BOAMP France notices', 'Find a Tender England notices', 'HAICOP Tunisia notices']) assert.ok(node(name) && !node(name).disabled, name);
});

test('intake generator is idempotent', () => {
  const committed = wf('17_rfp_ingestion.json');
  assert.deepEqual(intake.patch17(structuredClone(committed)), committed);
});
