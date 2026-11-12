// Workflow 00 Validate intake: source_url and deadline checks must work in an n8n Code node, where URL is not defined.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const workflow = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflows/00_intake.json'), 'utf8'));
const code = workflow.nodes.find((node) => node.name === 'Validate intake').parameters.jsCode;
// URL and URLSearchParams are shadowed as undefined, as in the live runtime (probed on the Azure instance).
const validate = (body) => new Function('$json', 'URL', 'URLSearchParams', code)({ body }, undefined, undefined)[0].json;
const base = { idempotency_key: 'abcdefgh12', title: 'Cloud tender', organization: 'Example Authority', summary: 'A summary that is long enough.', requirements: ['Build the API'] };
const verdict = (extra) => validate({ ...base, ...extra });

test('a public https source_url is accepted without the URL global', () => {
  assert.equal(verdict({}).valid, true);
  assert.equal(verdict({ source_url: 'https://ted.europa.eu/en/notice/-/detail/12345-2026' }).valid, true);
  assert.equal(verdict({ source_url: 'https://www.find-tender.service.gov.uk/Notice/012345-2026?x=1#top' }).valid, true);
});

test('non-https, credentialed, ported, local or malformed source URLs are refused', () => {
  for (const url of ['http://example.com/x', 'https://user@example.com/x', 'https://example.com:8443/x', 'https://10.0.0.1/x', 'https://localhost/x',
    'https://db.internal/x', 'https://example.com/a b', 'https://example.com\\@evil.test/', 'javascript:alert(1)', 'https://' + 'a'.repeat(1001) + '.com'])
    assert.equal(verdict({ source_url: url }).code, 'INVALID_SOURCE_URL', url);
});

test('a deadline must be a real calendar date', () => {
  assert.equal(verdict({ deadline: '2026-12-01' }).valid, true);
  for (const deadline of ['2026-13-45', '2026-02-30', '2026-00-10', '12/01/2026']) assert.equal(verdict({ deadline }).code, 'INVALID_TENDER', deadline);
});
