// DOCX uploads are inflated under a hard cap before they are forwarded to n8n (decompression-bomb guard).
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { load } = require('./dashboard_loader.cjs');
const zip = load('lib/zip-bounds.ts');
const files = load('lib/tender-file.ts');
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const { makeZip } = require('./zip_fixture.cjs');
const docx = (extra = []) => makeZip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: '<w:document>Exigences</w:document>' }, ...extra]);

test('a normal DOCX passes and is accepted by the tender file check', () => {
  assert.equal(zip.checkZipBounds(docx()).ok, true);
  assert.equal(files.checkTenderFile('rfp.docx', DOCX_MIME, docx()).ok, true);
});

test('a deflate bomb is rejected by measured size, even though it is tiny on the wire', () => {
  const bomb = makeZip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: Buffer.alloc(zip.ZIP_MAX_ENTRY_BYTES + 1024, 0x41) }]);
  assert.ok(bomb.length < 200 * 1024, 'the fixture must be small compressed');
  assert.deepEqual(zip.checkZipBounds(bomb), { ok: false, reason: 'entry is damaged or too large' });
  assert.equal(files.checkTenderFile('rfp.docx', DOCX_MIME, bomb).status, 400);
});

test('many entries, unsupported methods and a forged header are rejected', () => {
  const many = makeZip(Array.from({ length: zip.ZIP_MAX_ENTRIES + 1 }, (_, i) => ({ name: `f${i}.xml`, data: 'x', method: 0 })));
  assert.equal(zip.checkZipBounds(many).ok, false);
  const forged = docx(); forged.writeUInt32LE(0, forged.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
  assert.equal(zip.checkZipBounds(forged).ok, true, 'a forged declared size is ignored because the real size is measured');
  assert.equal(zip.checkZipBounds(Buffer.from('PK\x03\x04 not really a zip', 'latin1')).ok, false);
  const bz = docx(); bz.writeUInt16LE(12, bz.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10);
  assert.equal(zip.checkZipBounds(bz).ok, false);
});
