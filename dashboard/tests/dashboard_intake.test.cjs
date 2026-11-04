const test = require('node:test');
const assert = require('node:assert/strict');
const { load, n8nServer } = require('./dashboard_loader.cjs');
const files = load('lib/tender-file.ts');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n', 'latin1');
const { makeZip } = require('./zip_fixture.cjs');
const DOCX = makeZip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: '<w:document>Exigences</w:document>' }]);
const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain' };

test('tender file checks: extension, MIME and signature must agree; 10 MB limit', () => {
  assert.deepEqual(files.checkTenderFile('Appel T-001.pdf', MIME.pdf, PDF), { ok: true, value: { kind: 'pdf', filename: 'Appel T-001.pdf' } });
  assert.equal(files.checkTenderFile('rfp.docx', MIME.docx, DOCX).ok, true);
  assert.equal(files.checkTenderFile('rfp.txt', 'text/plain; charset=utf-8', Buffer.from('Exigences : API REST')).ok, true);
  const cases = [
    ['rfp.exe', 'application/octet-stream', PDF, 415], ['rfp.pdf', 'text/plain', PDF, 415], ['rfp.txt', MIME.pdf, PDF, 415],
    ['rfp.pdf', MIME.pdf, Buffer.from('%PDF-1.4 truncated'), 400], ['rfp.pdf', MIME.pdf, Buffer.from('<html>%%EOF'), 400],
    ['rfp.docx', MIME.docx, Buffer.from('PK\x03\x04 nothing inside', 'latin1'), 400], ['rfp.txt', MIME.txt, Buffer.from([0xff, 0xfe, 0x00]), 400],
    ['rfp.txt', MIME.txt, Buffer.from('%PDF-1.4 disguised'), 400], ['rfp.pdf', MIME.pdf, Buffer.alloc(0), 413],
    ['rfp.txt', MIME.txt, Buffer.alloc(files.TENDER_FILE_MAX + 1, 0x41), 413],
  ];
  for (const [name, type, bytes, status] of cases) assert.equal(files.checkTenderFile(name, type, bytes).status, status, `${name} ${type}`);
  assert.equal(files.checkTenderFile('../../etc/passwd.pdf', MIME.pdf, PDF).value.filename, 'etc_passwd.pdf');
});

const route = (fetcher, request = async () => { throw Error('JSON intake must not be used'); }) => {
  globalThis.fetch = fetcher;
  return load('app/api/tenders/route.ts', { '@/lib/n8n-server': n8nServer({ request }) }).POST;
};
const upload = (bytes, name, type, fields = {}) => {
  const body = new FormData();
  body.set('file', new File([bytes], name, { type }));
  for (const [k, v] of Object.entries({ title: 'Refonte du SI', organization: 'Agence publique K', summary: '', deadline: '2026-11-15', ...fields })) body.set(k, v);
  return new Request('https://dashboard.example.test/api/tenders', { method: 'POST', headers: { 'idempotency-key': 'tender-upload-0001' }, body });
};

test('a valid PDF is forwarded once as raw bytes with header-safe metadata; 202 maps lead and job', async () => {
  const sent = [];
  const response = await route(async (url, init) => { sent.push({ url: String(url), init }); return Response.json({ lead_id: 'lead-1', job_id: 'job-1', requirements: 4, warnings: [] }, { status: 202 }); })(upload(PDF, 'appel.pdf', MIME.pdf, { title: 'Refonte du SI d’intégration' }));
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { leadId: 'lead-1', jobId: 'job-1', requirements: 4, warnings: [] });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://n8n.example.test/webhook/olivesoft/v1/tenders/file');
  const h = sent[0].init.headers;
  assert.equal(h['api-key'], 'server-only-key');
  assert.equal(h['content-type'], 'application/pdf');
  assert.equal(h['idempotency-key'], 'tender-upload-0001');
  assert.deepEqual(JSON.parse(Buffer.from(h['x-tender-meta'], 'base64url').toString('utf8')), { title: 'Refonte du SI d’intégration', organization: 'Agence publique K', summary: '', deadline: '2026-11-15' });
  assert.ok(/^[\x20-\x7e]+$/.test(h['x-tender-meta']), 'metadata header is ASCII');
  assert.deepEqual(Buffer.from(sent[0].init.body), PDF);
  assert.equal(sent[0].init.redirect, 'error');
});

test('upload negatives never reach n8n', async () => {
  const never = async () => { throw Error('must not call n8n'); };
  const cases = [
    [upload(Buffer.from('MZ'), 'setup.exe', 'application/octet-stream'), 415],
    [upload(PDF, 'appel.pdf', 'text/plain'), 415],
    [upload(Buffer.from('%PDF-1.4 no end'), 'appel.pdf', MIME.pdf), 400],
    [upload(Buffer.from('PK\x03\x04 empty', 'latin1'), 'appel.docx', MIME.docx), 400],
    [upload(Buffer.alloc(files.TENDER_FILE_MAX + 1, 0x41), 'big.txt', MIME.txt), 413],
    [upload(PDF, 'appel.pdf', MIME.pdf, { title: 'abc' }), 400],
    [upload(PDF, 'appel.pdf', MIME.pdf, { deadline: '2026-02-30' }), 400],
  ];
  for (const [request, status] of cases) assert.equal((await route(never)(request)).status, status);
  const noFile = new FormData(); noFile.set('title', 'Refonte du SI');
  assert.equal((await route(never)(new Request('https://dashboard.example.test/api/tenders', { method: 'POST', body: noFile }))).status, 400);
  const tooLong = new Request('https://dashboard.example.test/api/tenders', { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=x', 'content-length': String(11 * 1024 * 1024) }, body: 'x' });
  assert.equal((await route(never)(tooLong)).status, 413);
});

test('n8n outcomes map to actionable messages; unknown or failed upstream is a sanitized 502', async () => {
  for (const [code, status, pattern] of [['OCR_REQUIRED', 422, /no text layer/], ['MISSING_REQUIREMENTS', 422, /quoted verbatim/], ['INVALID_FILE', 400, /damaged/], ['KEY_CONFLICT', 409, /different tender/]]) {
    const r = await route(async () => Response.json({ code }, { status }))(upload(PDF, 'appel.pdf', MIME.pdf));
    assert.equal(r.status, status);
    assert.match((await r.json()).error, pattern);
  }
  for (const fetcher of [async () => { throw Error('secret detail'); }, async () => new Response('<html>secret</html>', { status: 500 }), async () => Response.json({ code: 'OCR_REQUIRED' }, { status: 500 })]) {
    const r = await route(fetcher)(upload(PDF, 'appel.pdf', MIME.pdf));
    assert.equal(r.status, 502);
    assert.doesNotMatch(JSON.stringify(await r.json()), /secret/);
  }
});

test('the JSON intake path is unchanged', async () => {
  let called;
  const POST = route(async () => { throw Error('file path must not run'); }, async (o, k, endpoint, init) => { called = { endpoint, body: JSON.parse(init.body) }; return { lead_id: 'lead-9', job_id: 'job-9' }; });
  const r = await POST(new Request('https://dashboard.example.test/api/tenders', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'json-intake-0001' },
    body: JSON.stringify({ title: 'Refonte du SI', organization: 'Agence publique K', summary: 'Couche API managée et flux.', requirements: ['API management'], deadline: '' }) }));
  assert.equal(r.status, 202);
  assert.equal(called.endpoint, 'olivesoft/v1/intake');
  assert.deepEqual(called.body.requirements, ['API management']);
});

test('knowledge: five categories upload, legacy three still work, unknown types stay visible', async () => {
  globalThis.fetch = async (url, init) => Response.json({ storage_path: `${init.headers['x-olivesoft-kind']}/1/file.pdf`, bucket: 'olivesoft-knowledge', doc_id: 'd', version: 1 });
  process.env.OLIVESOFT_UPLOAD_TEAM_PASSWORD = 'synthetic';
  process.env.OLIVESOFT_N8N_UPLOAD_URL = 'https://n8n.example.test/webhook/olivesoft/v1/knowledge/upload';
  process.env.OLIVESOFT_N8N_UPLOAD_API_KEY = 'server-only-key';
  const { POST } = load('app/api/knowledge/upload/route.ts');
  const origin = 'https://dashboard.example.test';
  const { proposalSessionEndpoint } = load('lib/proposal-session.ts');
  const signIn = await proposalSessionEndpoint(new Request(origin + '/api/proposals/session', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ password: 'synthetic' }) }), { password: 'synthetic', secure: false });
  const cookie = signIn.headers.get('set-cookie').split(';')[0];
  const send = (kind, headers = { cookie, origin }) => { const body = new FormData(); body.set('file', new File([PDF], 'doc.pdf', { type: MIME.pdf })); body.set('kind', kind);
    return POST(new Request(origin + '/api/knowledge/upload', { method: 'POST', headers, body })); };
  assert.equal((await send('cv', { 'x-olivesoft-upload-password': 'synthetic', origin })).status, 401, 'the raw password header no longer authorizes');
  assert.equal((await send('cv', { cookie, origin: 'https://attacker.test' })).status, 401);
  for (const kind of ['cv', 'expertise', 'project', 'client', 'tool']) assert.equal((await send(kind)).status, 201, kind);
  assert.equal((await send('invoice')).status, 400);
  const { GET } = load('app/api/knowledge/documents/route.ts', { '@/lib/n8n-server': n8nServer({ request: async () => ({ items: [
    { id: '1', asset_type: 'cv', state: 'indexed' }, { id: '2', asset_type: 'stack', state: 'indexed' }, { id: '3', asset_type: 'project', state: 'indexing' },
    { id: '4', asset_type: 'client', state: 'indexing' }, { id: '5', asset_type: 'tool', state: 'failed' }, { id: '6', asset_type: 'invoice', state: null }] }) }) });
  const items = (await (await GET(new Request('https://dashboard.example.test/api/knowledge/documents'))).json()).items;
  assert.deepEqual(items.map((i) => i.kind), ['cv', 'expertise', 'project', 'client', 'tool', 'other']);
  assert.deepEqual(items.map((i) => i.state), ['indexed', 'indexed', 'indexing', 'indexing', 'failed', 'indexing']);
});

test('knowledge: names without ASCII letters get distinct stable document ids, ASCII names are left to n8n', async () => {
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push(init.headers); return Response.json({ storage_path: 'cv/1/file.pdf', bucket: 'olivesoft-knowledge', doc_id: 'd', version: 1 }); };
  process.env.OLIVESOFT_UPLOAD_TEAM_PASSWORD = 'synthetic';
  process.env.OLIVESOFT_N8N_UPLOAD_URL = 'https://n8n.example.test/webhook/olivesoft/v1/knowledge/upload';
  process.env.OLIVESOFT_N8N_UPLOAD_API_KEY = 'server-only-key';
  const { POST } = load('app/api/knowledge/upload/route.ts');
  const origin = 'https://dashboard.example.test';
  const { proposalSessionEndpoint } = load('lib/proposal-session.ts');
  const signIn = await proposalSessionEndpoint(new Request(origin + '/api/proposals/session', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ password: 'synthetic' }) }), { password: 'synthetic', secure: false });
  const cookie = signIn.headers.get('set-cookie').split(';')[0];
  const send = (name) => { const body = new FormData(); body.set('file', new File([PDF], name, { type: MIME.pdf })); body.set('kind', 'cv');
    return POST(new Request(origin + '/api/knowledge/upload', { method: 'POST', headers: { cookie, origin }, body })); };
  for (const name of ['أحمد.pdf', 'محمد.pdf', 'Éloïse Martin.pdf', 'أحمد.pdf']) assert.equal((await send(name)).status, 201, name);
  assert.match(sent[0]['x-olivesoft-doc-id'], /^doc-[0-9a-f]{12}$/);
  assert.notEqual(sent[0]['x-olivesoft-doc-id'], sent[1]['x-olivesoft-doc-id'], 'two different non-ASCII names must not share one id');
  assert.equal(sent[0]['x-olivesoft-doc-id'], sent[3]['x-olivesoft-doc-id'], 'the same name keeps the same id so a re-upload is a revision');
  assert.equal(sent[2]['x-olivesoft-doc-id'], undefined, 'accents fold to ASCII, so n8n derives the id from the readable name');
  assert.equal(sent[2]['x-olivesoft-filename'], 'Eloise Martin.pdf');
});

test('paid-call routes answer 429 once a client has used its budget, and each client has its own budget', () => {
  const { overBudget } = load('lib/request-limit.ts');
  const from = (ip) => new Request('https://dashboard.example.test/api/x', { headers: { 'x-forwarded-for': ip } });
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal(overBudget(from('1.1.1.1'), 'b', 3, 60_000, t0 + i), null);
  const blocked = overBudget(from('1.1.1.1'), 'b', 3, 60_000, t0 + 10);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  assert.equal(overBudget(from('2.2.2.2'), 'b', 3, 60_000, t0 + 10), null, 'another client is unaffected');
  assert.equal(overBudget(from('1.1.1.1'), 'other', 3, 60_000, t0 + 10), null, 'another bucket is unaffected');
  assert.equal(overBudget(from('1.1.1.1'), 'b', 3, 60_000, t0 + 70_000), null, 'the window slides');
});
