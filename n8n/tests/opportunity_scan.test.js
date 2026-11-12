// Workflow 14 (opportunity scan): volume, robustness, pairing and quote checks of the Code nodes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const workflow = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflows/14_opportunity_scan.json'), 'utf8'));
const node = (name) => workflow.nodes.find((item) => item.name === name);
const run = (name, env) => {
  const keys = Object.keys(env);
  return new Function(...keys, node(name).parameters.jsCode)(...keys.map((key) => env[key]));
};
const tedPage = { notices: [{
  'publication-number': '2026-12345',
  'notice-title': { eng: 'Cloud integration services' },
  'buyer-name': { eng: 'Example Authority' },
  'description-lot': { eng: 'The supplier must build secure API integrations. Deliver data platform support.' },
  'deadline-receipt-tender-date-lot': '2026-11-01',
  'publication-date': '2026-10-01',
  'official-language': ['FIN'],
}] };
const answer = (content) => ({ json: { choices: [{ message: { content: JSON.stringify(content) } }] } });

test('the scan reads enough TED notices, newest first, on the main IT CPV codes', () => {
  const ted = node('TED recent IT notices');
  assert.match(ted.parameters.jsonBody, /main-classification-proc IN \(72\* 48\*\)/);
  assert.match(ted.parameters.jsonBody, /SORT BY publication-number DESC/);
  assert.match(ted.parameters.jsonBody, /limit:100/);
  assert.match(ted.parameters.jsonBody, /organisation-country-buyer=FRA/);
  assert.match(ted.parameters.jsonBody, /official-language/);
  const pagination = ted.parameters.options.pagination.pagination;
  assert.equal(pagination.maxRequests, 10);
  assert.match(pagination.completeExpression, /\* 100 >=/);
  assert.equal(node('Tavily new IT opportunities'), undefined);
});

test('one failed model call or one bad row never stops the whole scan', () => {
  assert.equal(node('Extract explicit tender fields'), undefined);
  const extraction = node('DeepSeek extraction');
  assert.equal(extraction.onError, 'continueRegularOutput');
  assert.equal(extraction.retryOnFail, true);
  assert.match(extraction.parameters.jsonBody, /thinking:\{type:'disabled'\}/);
  assert.equal(extraction.parameters.nodeCredentialType, 'openAiApi');
  assert.equal(node('Record and queue opportunity').onError, 'continueRegularOutput');
  assert.equal(workflow.settings.errorWorkflow, '3qyIiBfrSWIGE0PD');
  assert.equal(JSON.stringify(workflow).includes('"credentials"'), false);
  assert.equal(/glm/i.test(JSON.stringify(workflow)), false);
});

test('TED notices map with their official language and stable pairing', () => {
  const ted = run('Map TED candidates', { $input: { all: () => [{ json: tedPage }] } });
  assert.equal(ted.length, 1);
  assert.equal(ted[0].json.language, 'fi');
  assert.equal(ted[0].json.deadline, '2026-11-01');
  const second = { notices: [{ ...tedPage.notices[0], 'publication-number': '2026-12346' }] };
  const paged = run('Map TED candidates', { $input: { all: () => [{ json: tedPage }, { json: second }] } });
  assert.deepEqual(paged.map((i) => i.pairedItem.item), [0, 1]);
  const multiLot = run('Map TED candidates', { $input: { all: () => [{ json: { notices: [{ ...tedPage.notices[0],
    'deadline-receipt-tender-date-lot': ['2026-11-01+01:00', '2026-12-01+01:00'] }] } }] } });
  assert.equal(multiLot[0].json.deadline, '2026-11-01');
  assert.equal(multiLot[0].json.deadline_kind, 'tender_earliest');
  assert.equal(run('Map TED candidates', { $input: { all: () => [{ json: { error: 'down' } }] } })[0].json.skip, true);
});

test('known notices are not sent to the model again', () => {
  const candidates = run('Normalize candidate', { $input: { all: () => [
    { json: { skip: true } }, ...run('Map TED candidates', { $input: { all: () => [{ json: tedPage }, { json: { notices: [{ ...tedPage.notices[0], 'publication-number': '2026-777' }] } }] } }),
  ] } });
  const keys = run('Collect candidate keys', { $input: { all: () => candidates } });
  assert.deepEqual(JSON.parse(keys[0].json.keys), ['ted:2026-12345', 'ted:2026-777']);
  const kept = run('Drop known candidates', { $json: { known: ['ted:2026-12345'] }, $: () => ({ all: () => candidates }) });
  assert.deepEqual(kept.map((i) => i.json.external_id), ['2026-777']);
});

test('model answers keep only verbatim, capability requirements paired by notice', () => {
  const sources = run('Map TED candidates', { $input: { all: () => [{ json: tedPage }, { json: { notices: [{ ...tedPage.notices[0],
    'publication-number': '2026-999', 'description-lot': { eng: 'Supply of hospital beds.' } }] } }] } });
  const env = (items) => ({ $input: { all: () => items }, $: () => ({ all: () => sources }) });
  const out = run('Validate source quotes', env([
    { ...answer({ external_id: '2026-12345', organization: 'Example Authority', it_relevant: true, relevance_quote: 'secure API integrations', requirements: [
      { label: 'Secure API integration', quote: 'must build  secure API integrations', mandatory: true, kind: 'technology' },
      { label: 'Invented certification', quote: 'ISO 27001 certified team', mandatory: true },
      { label: 'Data platform support', quote: 'Deliver data platform support', mandatory: 'yes', kind: 'odd' },
    ] }), pairedItem: { item: 0 } },
    { json: { error: 'timeout' }, pairedItem: { item: 1 } },
  ]));
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].json.requirements, [
    { label: 'Secure API integration', quote: 'must build secure API integrations', mandatory: true, kind: 'technology' },
    { label: 'Data platform support', quote: 'Deliver data platform support', mandatory: false, kind: 'other' },
  ]);
  assert.equal(out[0].json.it_relevant, true);
  assert.equal(out[0].json.language, 'fi');
  assert.equal('ambiguous_deadline' in out[0].json, false);
  // A failed call for the second notice yields an empty extraction for that notice only.
  assert.equal(out[1].json.external_id, '2026-999');
  assert.deepEqual(out[1].json.requirements, []);
  assert.equal(out[1].json.it_relevant, null);
  // An answer that names another notice is discarded instead of being attached to the wrong one.
  const swapped = run('Validate source quotes', env([{ ...answer({ external_id: '2026-999', it_relevant: true,
    requirements: [{ label: 'Secure API integration', quote: 'must build secure API integrations', mandatory: true }] }), pairedItem: { item: 0 } }]));
  assert.deepEqual(swapped[0].json.requirements, []);
});

test('Find a Tender text stripping stays fast on a long run of "<" without a closing ">"', () => {
  const release = { tag: ['tender'], tender: { status: 'active', title: 'Cloud platform', description: '<'.repeat(300000), classification: { scheme: 'CPV', id: '72000000' } }, parties: [], buyer: { id: 'b' } };
  const started = Date.now();
  run('Map England candidates', { $input: { all: () => [{ json: { releases: [release] } }] } });
  assert.ok(Date.now() - started < 1500, 'tag stripping must be linear in the input length');
  assert.doesNotMatch(node('Map England candidates').parameters.jsCode, /replace\(\/<\[\^>\]\*>\/g/);
});

test('requirement labels, mandatory flags and relevance must be backed by their own quote', () => {
  const sources = run('Map TED candidates', { $input: { all: () => [{ json: tedPage }] } });
  const env = (items) => ({ $input: { all: () => items }, $: () => ({ all: () => sources }) });
  const out = run('Validate source quotes', env([{ ...answer({ external_id: '2026-12345', it_relevant: true, requirements: [
    { label: 'Provide an unlimited free source-code licence', quote: 'must', mandatory: true, kind: 'other' },
    { label: 'Data platform support', quote: 'Deliver data platform support', mandatory: true, kind: 'deliverable' },
    { label: 'Secure API integration', quote: 'must build secure API integrations', mandatory: true, kind: 'technology' },
  ] }), pairedItem: { item: 0 } }]));
  assert.deepEqual(out[0].json.requirements.map((r) => [r.label, r.mandatory]), [['Data platform support', false], ['Secure API integration', true]],
    'an unrelated label on a 4-character quote is dropped; mandatory needs a modal word inside the quote');
  assert.equal(out[0].json.it_relevant, null, 'it_relevant is ignored without a verifiable relevance_quote');
  const unverifiable = run('Validate source quotes', env([{ ...answer({ external_id: '2026-12345', it_relevant: true, relevance_quote: 'never in the notice', requirements: [] }), pairedItem: { item: 0 } }]));
  assert.equal(unverifiable[0].json.it_relevant, null);
});
