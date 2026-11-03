const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const c = require('../contracts/canva');
const config = { enabled: true, authorized: true, scopes: ['design:content:write', 'design:content:read', 'design:meta:read'] };
const artifact = { kind: 'pptx', verified: true, sizeBytes: 100, mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const success = ids => ({ job: { id: 'job-1', status: 'success', result: { designs: ids.map(id => ({ id })) } } });

test('unconfigured and incomplete OAuth states fail closed, independent of development MCP', () => {
  assert.deepEqual(c.canvaAvailability(), { state: 'unconfigured', canImport: false });
  assert.equal(c.canvaAvailability({ enabled: true }).state, 'authorization_required');
  assert.equal(c.canvaAvailability({ enabled: true, authorized: true }).state, 'missing_scopes');
  assert.equal(c.canvaAvailability({ ...config, scopes: ['design:content:write', 'design:meta:read'] }).state, 'missing_scopes');
  assert.equal(c.canvaAvailability(config).state, 'available');
  assert.throws(() => c.canvaRequest('import', {}, {}), /NOT_AUTHORIZED/);
});
test('private binary request uses documented metadata, no public URL or secret', () => {
  const r = c.canvaRequest('import', { title: 'Équipe', trustedArtifact: artifact }, config);
  assert.equal(r.url, 'https://api.canva.com/rest/v1/imports');
  assert.equal(r.method, 'POST'); assert.equal(r.retryOnFail, false);
  assert.equal(Buffer.from(JSON.parse(r.headers['Import-Metadata']).title_base64, 'base64').toString(), 'Équipe');
  assert.equal(r.headers.Authorization, undefined);
  for (const a of [{ ...artifact, verified: false }, { ...artifact, kind: 'pdf' }, { ...artifact, sizeBytes: 0 }, { ...artifact, sizeBytes: 26214401 }]) {
    assert.throws(() => c.canvaRequest('import', { title: 'Test', trustedArtifact: a }, config), /INVALID_IMPORT/);
  }
  assert.throws(() => c.canvaRequest('status', { jobId: '../evil' }, config), /INVALID_REQUEST/);
  assert.throws(() => c.canvaRequest('import', { title: 'x'.repeat(51), trustedArtifact: artifact }, config), /INVALID_IMPORT/);
});
test('async import, provider failure, split outputs and mismatched job handling', () => {
  assert.equal(c.canvaImportResult({ job: { id: 'job-1', status: 'in_progress' } }, 'job-1').state, 'importing');
  assert.equal(c.canvaImportResult({ job: { id: 'job-1', status: 'failed', error: { message: 'sensitive provider detail' } } }).code, 'CANVA_IMPORT_FAILED');
  const result = c.canvaImportResult(success(['design-1', 'design-2']), 'job-1');
  assert.equal(result.state, 'verifying'); assert.deepEqual(result.designIds, ['design-1', 'design-2']);
  assert.equal(result.editUrl, undefined);
  assert.throws(() => c.canvaImportResult(success(['design-1']), 'other'), /INVALID_JOB/);
  for (const ids of [[], ['same', 'same'], ['../bad']]) assert.throws(() => c.canvaImportResult(success(ids)), /INVALID_RESULT/);
  assert.throws(() => c.canvaImportResult({ job: { id: 'job-1', status: 'unknown' } }), /INVALID_RESULT/);
});
test('editable URL requires matching authenticated design read, rejects unsafe URLs', () => {
  const read = url => ({ design: { id: 'design-1', urls: { edit_url: url } } });
  const url = 'https://www.canva.com/api/design/design-1/edit?return=test';
  const result = c.canvaVerifiedDesign(read(url), 'design-1', '2026-10-15T00:00:00Z');
  assert.equal(result.editUrl, url); assert.equal(result.warnings.length, 2);
  assert.throws(() => c.canvaVerifiedDesign(read(url), 'other'), /MISMATCH/);
  for (const bad of ['https://www.canva.com.evil.test/design/id/edit', 'javascript:alert(1)', 'http://www.canva.com/design/id/edit', 'https://user@www.canva.com/design/id/edit', 'https://www.canva.com/login', 'https://www.canva.com/design/id/edit#x']) {
    assert.throws(() => c.canvaVerifiedDesign(read(bad), 'design-1'), /INVALID_EDIT_URL/);
  }
});
test('bounded GET retries and uncertain POST never create duplicate imports', () => {
  for (const status of [0, 500, 503]) assert.deepEqual(c.canvaRetryDecision({ operation: 'import', status, attempt: 1 }), { state: 'outcome_unknown', retry: false });
  for (const status of [401, 403]) assert.equal(c.canvaRetryDecision({ operation: 'status', status, attempt: 1 }).state, 'authorization_required');
  assert.equal(c.canvaRetryDecision({ operation: 'status', status: 429, attempt: 1, retryAfterSeconds: 999 }).delaySeconds, 60);
  assert.equal(c.canvaRetryDecision({ operation: 'status', status: 200, attempt: 6 }).state, 'paused');
  assert.equal(c.canvaRetryDecision({ operation: 'design', status: 404, attempt: 1 }).retry, false);
});
test('export round-trip accepts one Canva-hosted file per format and never re-posts', () => {
  const r = c.canvaExportRequest('design-1', 'pptx', config);
  assert.equal(r.url, 'https://api.canva.com/rest/v1/exports'); assert.equal(r.retryOnFail, false);
  assert.deepEqual(r.body, { design_id: 'design-1', format: { type: 'pptx' } });
  assert.throws(() => c.canvaExportRequest('design-1', 'png', config), /INVALID_REQUEST/);
  assert.throws(() => c.canvaExportRequest('../x', 'pdf', config), /INVALID_REQUEST/);
  assert.throws(() => c.canvaExportRequest('design-1', 'pdf', {}), /NOT_AUTHORIZED/);
  const job = (status, urls) => ({ job: { id: 'exp-1', status, urls } });
  assert.equal(c.canvaExportResult(job('in_progress'), 'exp-1').state, 'exporting');
  assert.equal(c.canvaExportResult(job('failed')).code, 'CANVA_EXPORT_FAILED');
  const url = 'https://export-download.canva.com/abc/file.pptx?X-Amz-Signature=1';
  assert.deepEqual(c.canvaExportResult(job('success', [url]), 'exp-1'), { jobId: 'exp-1', state: 'downloadable', downloadUrl: url });
  assert.equal(c.canvaExportResult(job('success', [url, url])).code, 'CANVA_EXPORT_SPLIT');
  assert.throws(() => c.canvaExportResult(job('success', [url]), 'other'), /INVALID_JOB/);
  for (const bad of ['http://export-download.canva.com/a', 'https://canva.com.evil.test/a', 'https://evil.test/a.canva.com', 'not a url'])
    assert.throws(() => c.canvaExportResult(job('success', [bad])), /INVALID_DOWNLOAD_URL/);
  for (const status of [0, 502]) assert.equal(c.canvaRetryDecision({ operation: 'export', status, attempt: 1 }).state, 'outcome_unknown');
  assert.equal(c.canvaRetryDecision({ operation: 'export_status', status: 200, attempt: 2 }).retry, true);
});
test('import-free SHA-256 matches node:crypto and files need their signature', () => {
  const { createHash } = require('node:crypto');
  for (const size of [0, 1, 55, 56, 63, 64, 65, 1000, 70000]) {
    const bytes = Buffer.alloc(size, 0); for (let i = 0; i < size; i++) bytes[i] = (i * 31 + 7) & 255;
    assert.equal(c.canvaSha256(bytes), createHash('sha256').update(bytes).digest('hex'), `size ${size}`);
  }
  const pptx = Buffer.from('PK\x03\x04rest of zip'), pdf = Buffer.from('%PDF-1.7 body');
  assert.deepEqual(c.canvaCheckedFile(pdf, 'pdf'), { kind: 'pdf', sizeBytes: pdf.length, sha256: createHash('sha256').update(pdf).digest('hex'), mimeType: 'application/pdf' });
  assert.equal(c.canvaCheckedFile(pptx, 'pptx').sizeBytes, pptx.length);
  for (const [bytes, kind] of [[pdf, 'pptx'], [pptx, 'pdf'], [Buffer.from('<html>'), 'pdf'], [Buffer.alloc(0), 'pdf']])
    assert.throws(() => c.canvaCheckedFile(bytes, kind), /INVALID_FILE/);
});
test('adapter runs in n8n Code-node globals: Buffer and TextEncoder, but no URL or URLSearchParams', () => {
  const context = vm.createContext({ Buffer, TextEncoder });
  vm.runInContext(fs.readFileSync(require.resolve('../contracts/canva'), 'utf8'), context);
  assert.equal(vm.runInContext('typeof URL', context), 'undefined');
  assert.equal(vm.runInContext('canvaAvailability().state', context), 'unconfigured');
  // The live failure: Canva's real edit link, validated where URL does not exist.
  const edit = 'https://www.canva.com/api/design/eyJhbGciOiJkaXIifQ..odNT2Wc2Zv1fivab.abcDEF123_-xyz.XMM3pnd9kW_Qlyt7_zAcnw/edit';
  context.body = { design: { id: 'DAHZ3BfBA-k', urls: { edit_url: edit, view_url: edit } } };
  assert.equal(vm.runInContext("canvaVerifiedDesign(body, 'DAHZ3BfBA-k').editUrl", context), edit);
  context.exported = { job: { id: 'exp-1', status: 'success', urls: ['https://export-download.canva.com/x/file.pdf?X-Amz-Signature=1'] } };
  assert.equal(vm.runInContext('canvaExportResult(exported).state', context), 'downloadable');
});
test('a change in Canva is detected from the design updated_at against the recorded baseline', () => {
  const body = at => ({ design: { id: 'd1', updated_at: at, urls: { edit_url: 'https://www.canva.com/design/d1/edit' } } });
  assert.deepEqual(c.canvaRemoteChange(body(2000), 'd1', 1000), { remoteUpdatedAt: 2000, known: true, changed: true });
  assert.deepEqual(c.canvaRemoteChange(body(1000), 'd1', 1000), { remoteUpdatedAt: 1000, known: true, changed: false });
  assert.deepEqual(c.canvaRemoteChange(body(900), 'd1', 1000), { remoteUpdatedAt: 900, known: true, changed: false });
  assert.deepEqual(c.canvaRemoteChange(body(2000), 'd1', null), { remoteUpdatedAt: 2000, known: false, changed: false }, 'no baseline: unknown, never a claim');
  assert.equal(c.canvaRemoteChange(body(2000), 'd1', 'x').known, false);
  assert.throws(() => c.canvaRemoteChange(body(2000), 'other', 1000), /MISMATCH/);
  for (const bad of [undefined, null, '2000', -1, 1.5, 99999999999]) assert.throws(() => c.canvaRemoteChange(body(bad), 'd1', 1000), /INVALID_RESULT/, String(bad));
  assert.equal(c.canvaVerifiedDesign(body(1234), 'd1').remoteUpdatedAt, 1234);
  assert.equal(c.canvaVerifiedDesign(body('soon'), 'd1').remoteUpdatedAt, null);
});
test('link checks accept Canva links with dots and queries and reject ports, credentials, fragments and look-alikes', () => {
  const read = url => ({ design: { id: 'd1', urls: { edit_url: url } } });
  for (const ok of ['https://www.canva.com/api/design/a..b.c/edit', 'https://www.canva.com/design/d1/edit?x=1&y=2', 'https://WWW.CANVA.COM/design/d1/edit'])
    assert.equal(c.canvaVerifiedDesign(read(ok), 'd1').editUrl, ok);
  for (const bad of ['https://www.canva.com:444/design/d1', 'https://www.canva.com\\@evil.test/design/d1', 'https://www.canva.com/design/d1 /edit',
    'https://www.canva.com/design/d1\n', 'https://www.canva.com/design/d1#frag', 'https://www.canva.com', '//www.canva.com/design/d1', 'https://www.canva.com.evil.test/design/d1', 'ftp://www.canva.com/design/d1', 12, null])
    assert.throws(() => c.canvaVerifiedDesign(read(bad), 'd1'), /INVALID_EDIT_URL/, String(bad));
});
