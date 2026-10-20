// Workflow 11: the labelled retrieval benchmark targets live slug IDs and scores hit@1, hit@5 and MRR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const w = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflows/11_rag_evaluation.json'), 'utf8'));
const node = name => w.nodes.find(n => n.name === name);
const run = (name, env) => { const keys = Object.keys(env); return new Function(...keys, node(name).parameters.jsCode)(...keys.map(k => env[k])); };
const queries = () => run('Build labelled FR EN queries', {}).map(i => i.json);

test('benchmark queries use current knowledge-base IDs, both languages and negative cases', () => {
  const q = queries();
  const pos = q.filter(x => x.context.expected_document_id), neg = q.filter(x => !x.context.expected_document_id);
  assert.equal(pos.length, 29);
  assert.equal(neg.length, 4);
  assert.equal(new Set(q.map(x => x.context.query_id)).size, q.length);
  assert.ok(pos.every(x => /^(p\d{2}|stk-\d{2}|c\d{2})-[a-z0-9-]+-v1$/.test(x.context.expected_document_id)), 'slug IDs only');
  assert.ok(!JSON.stringify(w).includes('corpus/'), 'no IDs from the retired corpus');
  assert.ok(pos.filter(x => x.context.language === 'fr').length >= 12);
  assert.ok(q.every(x => x.input.top_k === 5 && x.input.asset_type === null && x.input.query.length >= 4));
  assert.equal(node('Search each query').parameters.workflowId.value, 'xQWRueCw6zpLkfCT');
  assert.equal(w.connections['Search each query'].main[0][0].node, 'Score retrieval');
});

test('scoring reports hit@1, hit@5, MRR, misses and the negative score gap', () => {
  const q = queries();
  const rows = q.map((x, i) => {
    const expected = x.context.expected_document_id;
    // First labelled query ranks 2nd, second misses entirely, the rest rank 1st; negatives get weak scores.
    const ids = !expected ? ['p01-x-v1', 'p02-x-v1'] : i === 0 ? ['other-v1', expected] : i === 1 ? ['other-v1'] : [expected, 'other-v1'];
    return { json: { ...x, result: { documents: ids.map((id, k) => ({ document_id: id, score: expected ? 0.7 - k / 100 : 0.55 })) } } };
  });
  const out = run('Score retrieval', { $input: { all: () => rows }, $execution: { id: 'e1' } })[0].json;
  assert.equal(out.result.labelled_queries, 29);
  assert.equal(out.result.hits, 28);
  assert.equal(out.result.hit_at_1, Math.round(27 / 29 * 1000) / 1000);
  assert.equal(out.result.mrr, Math.round((27 + 0.5) / 29 * 1000) / 1000);
  assert.deepEqual(out.result.misses, [q[1].context.query_id]);
  assert.equal(out.result.max_top_score_negative, 0.55);
  assert.equal(out.result.median_top_score_labelled, 0.7);
  assert.equal(out.result.gate_passed, true);
  assert.throws(() => run('Score retrieval', { $input: { all: () => rows.slice(1) }, $execution: { id: 'e1' } }), /Incomplete/);
});
