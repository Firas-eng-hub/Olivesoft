// Workflows 05/07/02 (matching): mandatory flags, partial failures and quote checks of the Code nodes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../workflows', f), 'utf8'));
const w05 = load('05_requirement_matching.json'), w07 = load('07_job_runner.json'), w02 = load('02_prospect_research.json');
const node = (w, name) => w.nodes.find((n) => n.name === name);
const run = (name, env) => {
  const keys = Object.keys(env);
  return new Function(...keys, node(w05, name).parameters.jsCode)(...keys.map((k) => env[k]));
};
const nodes = (map) => (name) => ({ all: () => map[name], first: () => map[name][0] });
const excerpt = 'Senior engineer who built Spring Boot microservices and REST APIs for a public agency.';
const doc = { document_id: 'cv/7.txt', asset_type: 'cv', title: 'CV 7', source_bucket: 'olivesoft-knowledge', source_path: 'cv/7.txt', section: null, excerpt, score: 0.71 };
const answer = (content) => ({ json: { choices: [{ message: { content: JSON.stringify(content) } }] } });

function matrix(extracted, searches, answers) {
  const resolve = [{ json: { lead_id: 'lead-1', job_id: 'job-1' } }];
  const queries = run('Build Requirement Queries', { $json: { lead_id: 'lead-1', extracted }, $: nodes({ 'Resolve Lead Id': resolve }) });
  const contexts = run('Build assessment context', { $input: { all: () => searches(queries) }, $: nodes({ 'Build Requirement Queries': queries }) });
  const out = run('Validate and assemble matrix', { $input: { all: () => answers(contexts) },
    $: nodes({ 'Build Requirement Queries': queries, 'Build assessment context': contexts }) });
  return { queries, contexts, rows: JSON.parse(out[0].json.matrix_json).matrix };
}
const found = (queries) => queries.map((q, i) => ({ json: { ...q.json, result: { documents: [doc] } }, pairedItem: { item: i } }));

test('IT offer: stated obligations stay mandatory, plain strings do not, quotes match despite spacing and case', () => {
  const { queries, rows } = matrix({ requirements: [
    { label: 'Spring Boot microservices', quote: 'must build Spring Boot services', mandatory: true, kind: 'technology' },
    'Hankinta koskee osa-aluetta 12',
  ] }, found, (contexts) => [
    { ...answer({ status: 'Supported', selected_document_ids: ['cv/7.txt'], quote: 'built  spring boot microservices and REST APIs', note: 'CV shows it.' }), pairedItem: { item: 0 } },
    { ...answer({ status: 'unknown', selected_document_ids: [], quote: '' }), pairedItem: { item: 1 } },
  ]);
  assert.deepEqual(queries.map((q) => q.json.context.mandatory), [true, false]);
  assert.equal(rows[0].status, 'supported');
  assert.equal(rows[0].quote, 'built Spring Boot microservices and REST APIs');
  assert.ok(excerpt.includes(rows[0].quote));
  assert.deepEqual(rows[0].selected_document_ids, ['cv/7.txt']);
  assert.equal(rows[1].status, 'unknown');
  assert.equal(rows[1].mandatory, false);
});

test('a failed search or a missing answer makes that requirement unknown without dropping the job', () => {
  const { rows } = matrix({ requirements: [
    { label: 'Data platform support', quote: 'q', mandatory: false },
    { label: 'Cloud hosting on Azure', quote: 'q', mandatory: true },
    { label: 'ab', quote: 'q' },
  ] }, (queries) => [
    { json: { error: 'RAG search timed out' }, pairedItem: { item: 0 } },
    ...found(queries).slice(1),
  ], () => [
    { ...answer({ status: 'supported', selected_document_ids: ['cv/7.txt'], quote: 'invented quote that is nowhere in the excerpt' }), pairedItem: { item: 1 } },
    { json: { error: 'timeout' }, pairedItem: { item: 2 } },
  ]);
  assert.deepEqual(rows.map((r) => r.requirement_id), ['R-01', 'R-02', 'R-03']);
  assert.deepEqual(rows.map((r) => r.status), ['unknown', 'unknown', 'unknown']);
  assert.deepEqual(rows[0].documents, []);
  assert.equal(rows[2].label, 'ab');
  assert.deepEqual(rows.map((r) => r.note), ['Knowledge search returned no documents.',
    'The quote given by the judge was not found in the selected documents.', 'No valid judgment was returned.']);
});

test('an unknown judgment keeps the judge\'s own reason instead of a generic note', () => {
  const { rows } = matrix({ requirements: [{ label: 'Microsoft 365 tenant migration', quote: 'q', mandatory: false }] }, found, () => [
    { ...answer({ status: 'unknown', selected_document_ids: [], quote: '', note: 'No excerpt mentions Microsoft 365 tenant migration.' }), pairedItem: { item: 0 } },
  ]);
  assert.equal(rows[0].status, 'unknown');
  assert.equal(rows[0].note, 'No excerpt mentions Microsoft 365 tenant migration.');
  assert.deepEqual(rows[0].selected_document_ids, []);
  assert.equal(rows[0].documents.length, 1);
});

test('exhibition offer: an unsupported judgment needs a verbatim quote and keeps the documents', () => {
  const { rows } = matrix({ requirements: [{ label: 'Museum exhibition fit-out', quote: 'q', mandatory: true }] }, found, () => [
    { ...answer({ status: 'unsupported', selected_document_ids: ['cv/7.txt'], quote: 'Spring Boot microservices and REST APIs', note: 'Software, not exhibitions.' }), pairedItem: { item: 0 } },
  ]);
  assert.equal(rows[0].status, 'unsupported');
  assert.equal(rows[0].mandatory, true);
  assert.equal(rows[0].documents.length, 1);
});

test('the judge is a direct DeepSeek call that cannot stop the workflow, and no node can downgrade a matched lead', () => {
  const judge = node(w05, 'DeepSeek judgment');
  assert.equal(judge.onError, 'continueRegularOutput');
  assert.match(judge.parameters.jsonBody, /thinking:\{type:'disabled'\}/);
  assert.equal(node(w05, 'Evaluate requirement evidence'), undefined);
  assert.equal(node(w05, 'Search each requirement').onError, 'continueRegularOutput');
  assert.equal(w05.connections['Search each requirement'].main.length, 1);
  assert.match(node(w05, 'Mark Lead Failed').parameters.query, /AND status='researched'/);
  assert.match(node(w02, 'Mark Lead Failed').parameters.query, /status NOT IN \('matched','proposal_ready'\)/);
  assert.match(node(w02, 'Update Lead Status (researched)').parameters.query, /status IN \('detected','failed','researched'\)/);
  assert.equal(node(w07, 'Run matching').alwaysOutputData, true);
  assert.equal(node(w07, 'Run research').alwaysOutputData, true);
  for (const w of [w05, w07, w02]) {
    assert.equal(w.settings.errorWorkflow, '3qyIiBfrSWIGE0PD');
    assert.equal(/glm|z\.ai/i.test(JSON.stringify(w)), false, w.name);
    assert.equal(JSON.stringify(w).includes('"credentials"'), false, w.name);
  }
});

test('read APIs return judgments and real lead status, and hide test leads', () => {
  const list = node(load('08_read_api.json'), 'List Leads').parameters.query;
  assert.match(list, /AS judgments/);
  assert.match(list, /WHERE NOT l\.is_test/);
  const opportunities = node(load('15_opportunity_api.json'), 'List discovered opportunities').parameters.query;
  assert.match(opportunities, /l\.status AS lead_status,c\.review_reason,c\.language/);
  assert.match(opportunities, /NOT coalesce\(l\.is_test,false\)/);
});
