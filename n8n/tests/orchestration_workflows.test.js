const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRun } = require('./orchestration_harness');
const K = require('../scripts/claude_n8n_kit');
const orchestration = require('../scripts/orchestration_workflows');
const wf = file => JSON.parse(fs.readFileSync(path.join(__dirname, '../workflows', file), 'utf8'));
const LEAD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', PROPOSAL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', JOB = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

// SQL mock routed by node name; unexpected nodes fail the test.
const sqlMock = (routes) => async (call) => {
  const route = routes[call.node];
  if (!route) throw Error('unexpected SQL node ' + call.node);
  return typeof route === 'function' ? route(call) : route;
};
const parse = v => typeof v === 'string' ? JSON.parse(v) : v;

// ---------- 24 accept and generate ----------
function run24({ claim = { proceed: true, state: 'running' }, rfp = { statusCode: 201, body: { result: { status: 'analyzed' } } },
  generation = { statusCode: 200, body: { state: 'ready' } }, seed = { ok: true, proposal_id: PROPOSAL, rfp_text: '# Offre\n## Objectives\nModerniser.', rfp_status: null, delivery_state: null }, mode } = {}) {
  const marks = [];
  const run = createRun(wf('24_accept_and_generate.json'), {
    sql: sqlMock({
      'Claim generation': c => [{ claim: { ...claim, kind: parse(c.value).mode, lead_id: LEAD, proposal_id: claim.proceed ? null : PROPOSAL } }],
      'Seed proposal': c => { assert.equal(parse(c.value).mode, mode ?? 'accepted'); return [{ seed }]; },
      'Mark rfp': c => { marks.push(['rfp', parse(c.value)]); return [{ mark: {} }]; },
      'Mark generating': c => { marks.push(['generating', parse(c.value)]); return [{ mark: {} }]; },
      'Mark result': c => { const v = parse(c.value); marks.push(['result', v]); return [{ mark: { lead_id: LEAD, proposal_id: PROPOSAL, state: v.state, stage: v.stage, kind: v.mode } }]; },
      'Mark failed': c => { const v = parse(c.value); marks.push(['failed', v]); return [{ mark: { lead_id: LEAD, proposal_id: PROPOSAL, state: 'failed', stage: 'failed', error: v.code } }]; },
    }),
    workflow: async c => {
      if (c.workflowId === K.IDS.rfp) { if (rfp instanceof Error) throw rfp; return rfp; }
      if (c.workflowId === K.IDS.delivery) { if (generation instanceof Error) throw generation; return generation; }
      throw Error('unexpected sub-workflow ' + c.workflowId);
    },
  });
  return { run, marks, start: input => run.start('Start (accepted lead)', input) };
}

test('24 accepted: claim, seed, 17 and 22 through Execute Workflow, one envelope', async () => {
  const { run, marks, start } = run24();
  await start({ lead_id: LEAD.toUpperCase(), accepted_at: '2026-10-20' });
  const subs = run.calls.filter(c => c.kind === 'workflow');
  assert.deepEqual(subs.map(c => c.workflowId), [K.IDS.rfp, K.IDS.delivery]);
  assert.deepEqual(subs[0].items, [{ authorization: K.WORKSPACE_BEARER, proposalId: PROPOSAL, idempotencyKey: 'lead-rfp-' + LEAD, filename: `offer-${LEAD}.txt`, text: '# Offre\n## Objectives\nModerniser.' }]);
  assert.deepEqual(subs[1].items, [{ authorization: K.WORKSPACE_BEARER, operation: 'generate', proposalId: PROPOSAL, idempotencyKey: 'lead-gen-' + LEAD }]);
  assert.deepEqual(marks.map(m => [m[0], m[1].mode]), [['rfp', 'accepted'], ['generating', 'accepted'], ['result', 'accepted']]);
  assert.ok(!run.calls.some(c => c.kind === 'http'), 'no HTTP call to the n8n host');
  const [env] = run.output('Return generation envelope');
  assert.deepEqual(Object.keys(env), ['schema_version', 'job_id', 'lead_id', 'operation', 'input', 'result', 'warnings']);
  assert.deepEqual(env.result, { state: 'ready', stage: 'ready', proposal_id: PROPOSAL, code: null, existing: false });
});

test('24 draft mode uses draft keys and default guidance seed', async () => {
  const { run, marks, start } = run24({ mode: 'draft', generation: { statusCode: 202, body: { state: 'running' } } });
  await start({ schema_version: 1, job_id: JOB, lead_id: LEAD, operation: 'proposal_generation', mode: 'draft', input: { mode: 'draft' } });
  const subs = run.calls.filter(c => c.kind === 'workflow');
  assert.equal(subs[0].items[0].idempotencyKey, 'draft-rfp-' + LEAD);
  assert.equal(subs[0].items[0].filename, `draft-offer-${LEAD}.txt`);
  assert.equal(subs[1].items[0].idempotencyKey, 'draft-gen-' + LEAD);
  assert.ok(marks.every(m => m[1].mode === 'draft'));
  const [env] = run.output('Return generation envelope');
  assert.equal(env.job_id, JOB);
  assert.deepEqual(env.input, { mode: 'draft' });
  assert.equal(env.result.state, 'running');
});

test('24 second Accept while running or ready returns the existing proposal and starts nothing (D3)', async () => {
  for (const state of ['running', 'ready']) {
    const { run, start } = run24({ claim: { proceed: false, state, stage: state === 'ready' ? 'ready' : 'generating' } });
    await start({ lead_id: LEAD });
    assert.ok(!run.ran('Seed proposal'));
    assert.equal(run.calls.filter(c => c.kind === 'workflow').length, 0);
    const [env] = run.output('Return generation envelope');
    assert.equal(env.result.existing, true);
    assert.equal(env.result.state, state);
    assert.equal(env.result.proposal_id, PROPOSAL);
    assert.deepEqual(env.warnings, ['GENERATION_ALREADY_' + state.toUpperCase()]);
  }
});

test('24 propagates sub-workflow failures as readable codes', async () => {
  let r = run24({ rfp: { statusCode: 415, body: { code: 'INVALID_UPLOAD', reason: 'UNSUPPORTED_FILE' } } });
  await r.start({ lead_id: LEAD });
  assert.equal(r.marks.at(-1)[1].code, 'RFP_INVALID_UPLOAD_UNSUPPORTED_FILE');
  assert.equal(r.run.output('Return generation envelope')[0].result.state, 'failed');
  assert.ok(!r.run.calls.some(c => c.workflowId === K.IDS.delivery), 'no generation after a failed offer');
  r = run24({ generation: new Error('Sub-workflow timed out') });
  await r.start({ lead_id: LEAD });
  assert.match(r.marks.at(-1)[1].code, /^GENERATION_/);
  assert.equal(r.run.output('Return generation envelope')[0].result.code, r.marks.at(-1)[1].code);
  r = run24({ seed: { ok: false, code: 'NOT_DRAFT_ELIGIBLE' }, mode: 'draft' });
  await r.start({ lead_id: LEAD, mode: 'draft' });
  assert.equal(r.run.output('Return generation envelope')[0].result.code, 'NOT_DRAFT_ELIGIBLE');
  await assert.rejects(run24().start({ lead_id: LEAD, mode: 'final' }), /INVALID_MODE/);
});

test('17 and 22 internal entries feed their webhook validators (contract round-trip)', async () => {
  const bodies = {};
  const r24 = run24();
  await r24.start({ lead_id: LEAD });
  for (const c of r24.run.calls.filter(c => c.kind === 'workflow')) bodies[c.workflowId] = c.items[0];
  for (const [file, validate, id] of [['17_rfp_ingestion.json', 'Validate upload', K.IDS.rfp], ['22_proposal_delivery.json', 'Validate request', K.IDS.delivery]]) {
    const w = wf(file);
    // Stop right after validation: the rest needs the database.
    w.connections[validate] = { main: [] };
    const run = await createRun(w, {}).start('Called by workflow', bodies[id]);
    const [out] = run.output(validate);
    assert.equal(out.valid, true, file + ' ' + JSON.stringify(out));
    if (id === K.IDS.rfp) assert.equal(out.upload.text, '# Offre\n## Objectives\nModerniser.');
    else assert.deepEqual(out.request, { operation: 'generate', proposalId: PROPOSAL, idempotencyKey: 'lead-gen-' + LEAD });
  }
  // A forged extra field is still rejected by the unchanged validator.
  const w = wf('22_proposal_delivery.json');
  w.connections['Validate request'] = { main: [] };
  const run = await createRun(w, {}).start('Called by workflow', { ...bodies[K.IDS.delivery], authorization: '' });
  assert.equal(run.output('Validate request')[0].http_status, 401);
});

test('17 and 22 return {statusCode, body} to an internal caller and keep Respond to Webhook for HTTP', () => {
  for (const file of ['17_rfp_ingestion.json', '22_proposal_delivery.json']) {
    const w = wf(file);
    assert.deepEqual(w.connections['Format result'].main.map(o => o.map(c => c.node)), [['Internal call?']]);
    assert.deepEqual(w.connections['Internal call?'].main.map(o => o.map(c => c.node)), [['Internal response'], ['Respond']]);
    const respond = new Function('$json', w.nodes.find(n => n.name === 'Internal response').parameters.jsCode);
    assert.deepEqual(respond({ http_status: 201, body: { ok: 1 } }), [{ json: { statusCode: 201, body: { ok: 1 } } }]);
    assert.ok(w.nodes.some(n => n.type.endsWith('.webhook')), 'webhook kept');
  }
  const run = wf('22_proposal_delivery.json').nodes.find(n => n.name === 'Run existing content');
  assert.equal(run.parameters.url, "={{ $execution.resumeUrl.split('/webhook-waiting/')[0] + '/webhook/olivesoft/v1/proposals/content' }}");
  assert.doesNotMatch(JSON.stringify(wf('19_proposal_content.json')), /executeWorkflow/, '19 stays webhook-only');
});

// ---------- 07 job runner ----------
function run07(job, routes = {}, workflows = {}) {
  const run = createRun(wf('07_job_runner.json'), {
    executionId: '18620',
    sql: sqlMock({ 'Claim job': [job], ...routes }),
    workflow: async c => { const h = workflows[c.workflowId]; if (!h) throw Error('unexpected sub-workflow ' + c.workflowId); return h(c); },
  });
  return run.start('Poll jobs every minute', {});
}
const claimed = (operation, extra = {}) => ({ id: JOB, lead_id: LEAD, operation, lease_token: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', updated_at: '2026-10-20T09:59:00Z', ...extra });

test('07 draft job: no click, one 24 run in draft mode, checkpoint with execution id; never 06 (D1, D2, D6)', async () => {
  let checkpoint;
  const generation = [];
  const run = await run07(claimed('draft'), {
    'Checkpoint generation': c => { checkpoint = parse(c.value); return [{ committed: true }]; },
  }, { [K.IDS.accept]: c => { generation.push(c.items[0]); return [{ schema_version: 1, lead_id: LEAD, operation: 'proposal_generation', result: { state: 'running', stage: 'generating', proposal_id: PROPOSAL } }]; } });
  assert.equal(generation.length, 1);
  assert.equal(generation[0].mode, 'draft');
  assert.equal(generation[0].job_id, JOB);
  assert.equal(checkpoint.job, JOB);
  assert.equal(checkpoint.result.execution_id, '18620');
  assert.equal(checkpoint.result.state, 'running');
  assert.ok(checkpoint.result.at);
  assert.ok(!run.calls.some(c => c.workflowId === K.IDS.legacyProposal));
});

test('07 proposal job routes to 24 accepted; a failed generation is recorded for retry', async () => {
  let failure;
  await run07(claimed('proposal'), { 'Record job failure': c => { failure = parse(c.value); return [{ id: JOB, state: 'queued' }]; } },
    { [K.IDS.accept]: c => { assert.equal(c.items[0].mode, 'accepted'); return [{ result: { state: 'failed', code: 'RFP_INVALID_UPLOAD' } }]; } });
  assert.equal(failure.message, 'Generation failed: RFP_INVALID_UPLOAD');
  assert.equal(failure.execution_id, '18620');
});

test('07 matching success queues the automatic draft; the threshold itself is the database rule', async () => {
  const drafts = [];
  const run = await run07(claimed('intake'), {
    'Inspect lead before resume': [{ id: LEAD, status: 'matched' }],
    'Checkpoint matched': [{ committed: true }],
    'Queue automatic draft': c => { drafts.push(c.value); return [{ job_id: JOB, state: 'queued', queued: true, reason: null }]; },
  });
  assert.deepEqual(drafts, [LEAD]);
  assert.ok(!run.calls.some(c => c.kind === 'workflow'), 'no generation inside the intake job');
  const query = wf('07_job_runner.json').nodes.find(n => n.name === 'Queue automatic draft').parameters.query;
  assert.match(query, /queue_auto_draft/);
});

test('07 research job: Refresh research runs 02 once and needs a new prospect row (A7)', async () => {
  for (const refreshed of [true, false]) {
    let research = 0, checkpoint = null, failure = null;
    await run07(claimed('research'), {
      'Check refreshed prospect': c => { assert.deepEqual(parse(c.value), { lead_id: LEAD, since: '2026-10-20T09:59:00Z' }); return [{ refreshed, lead_id: LEAD }]; },
      'Checkpoint refresh': c => { checkpoint = parse(c.value); return [{ committed: true }]; },
      'Record job failure': c => { failure = parse(c.value); return [{}]; },
    }, { [K.IDS.research]: c => { research++; assert.deepEqual(c.items[0].input, { refresh: true }); return [{ result: { stage: 'unchanged' } }]; } });
    assert.equal(research, 1);
    if (refreshed) { assert.equal(checkpoint.result.refreshed, true); assert.equal(failure, null); }
    else { assert.equal(checkpoint, null); assert.equal(failure.message, 'Research refresh wrote no new prospect'); }
  }
});

test('07 exports: no node calls legacy 06 and every IF has both branches wired', () => {
  const w = wf('07_job_runner.json');
  const calls = w.nodes.filter(n => n.type.endsWith('.executeWorkflow')).map(n => n.parameters.workflowId.value);
  assert.ok(!calls.includes(K.IDS.legacyProposal));
  assert.deepEqual([...new Set(calls)].sort(), [K.IDS.research, K.IDS.matching, K.IDS.accept].sort());
  for (const n of w.nodes.filter(n => n.type.endsWith('.if'))) assert.equal(w.connections[n.name]?.main?.length, 2, n.name);
});

// ---------- 09 actions and 15 accept ----------
async function action(path, body, row) {
  const queued = [];
  const run = await createRun(wf('09_actions.json'), { sql: async c => { queued.push(parse(c.value)); return row ? [row] : []; } }).start(path, { body });
  return { queued, response: run.calls.find(c => c.kind === 'respond') };
}
test('09 Refresh research: one queue call, 202 when queued, actionable 409 and 400', async () => {
  let r = await action('POST /actions/research', { lead_id: LEAD, idempotency_key: 'refresh-key-0001' }, { job_id: JOB, state: 'queued', conflict: false, existing: false });
  assert.equal(r.queued.length, 1);
  assert.deepEqual(r.queued[0], { valid: true, lead_id: LEAD, idempotency_key: 'refresh-key-0001' });
  assert.equal(r.response.status, 202);
  assert.deepEqual(r.response.body, { job_id: JOB, status: 'queued', existing: false });
  r = await action('POST /actions/research', { lead_id: LEAD, idempotency_key: 'refresh-key-0002' }, { job_id: JOB, state: 'running', conflict: false, existing: true });
  assert.deepEqual(r.response.body, { job_id: JOB, status: 'running', existing: true });
  r = await action('POST /actions/research', { lead_id: LEAD, idempotency_key: 'refresh-key-0003' }, { job_id: null, state: null, conflict: true, existing: false });
  assert.equal(r.response.status, 409);
  assert.equal(r.response.body.code, 'RESEARCH_CONFLICT');
  r = await action('POST /actions/research', { lead_id: 'nope', idempotency_key: 'x' });
  assert.equal(r.response.status, 400);
  assert.equal(r.queued.length, 0);
});
test('09 draft retry: 202 when the failed draft is requeued, 409 with the reason otherwise', async () => {
  let r = await action('POST /actions/draft/retry', { lead_id: LEAD, idempotency_key: 'draft-retry-0001' }, { job_id: JOB, state: 'queued', requeued: true, reason: null });
  assert.equal(r.response.status, 202);
  r = await action('POST /actions/draft/retry', { lead_id: LEAD, idempotency_key: 'draft-retry-0002' }, { job_id: JOB, state: 'running', requeued: false, reason: 'NOT_FAILED' });
  assert.equal(r.response.status, 409);
  assert.equal(r.response.body.reason, 'NOT_FAILED');
});
test('15 accept answers with the existing proposal status', async () => {
  const w = wf('15_opportunity_api.json');
  w.connections['Respond accepted'] = { main: [] };
  const proposal = { proposal_id: PROPOSAL, state: 'running', stage: 'generating' };
  const run = await createRun(w, { sql: async () => [{ lead_id: LEAD, accepted_at: '2026-10-20T10:00:00Z', conflict: false, proposal }] })
    .start('POST /olivesoft/v1/opportunities/accept', { body: { lead_id: LEAD } });
  assert.deepEqual(run.calls.find(c => c.kind === 'respond').body, { lead_id: LEAD, accepted_at: '2026-10-20T10:00:00Z', proposal });
});

// ---------- export hygiene ----------
const CODEX = /^(03|04|05|11|12)_/;
const exportFiles = () => fs.readdirSync(path.join(__dirname, '../workflows')).filter(f => /^\d\d_.*\.json$/.test(f));
test('no hardcoded n8n host in Claude-owned workflows, generators or the dashboard', () => {
  const files = [...exportFiles().filter(f => !CODEX.test(f)).map(f => path.join(__dirname, '../workflows', f)),
    ...fs.readdirSync(path.join(__dirname, '../scripts')).filter(f => !/^(rag_benchmark|match_benchmark|rag_search)\.js$/.test(f)).map(f => path.join(__dirname, '../scripts', f))];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.name === 'node_modules' || e.name === '.next' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  files.push(...walk(path.join(__dirname, '../../dashboard')).filter(f => /\.(ts|tsx|js|cjs|json)$/.test(f)));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /dhiya-gvhtdshje3f0ehht|azurewebsites\.net\/webhook/, f);
});
// 10 is the handler; 06 is the untouched legacy export; 01 waits for the live drift review; 20 and 21 are
// sub-workflows of 22, whose handler receives their failures (and 20 is rewritten by its own exporter).
test('every Claude-owned export that runs on its own has the error workflow; 06 stays the untouched legacy export', () => {
  for (const f of exportFiles().filter(f => !CODEX.test(f) && !/^(01|06|10|20|21)_/.test(f))) assert.equal(wf(f).settings?.errorWorkflow, K.ERROR_WORKFLOW, f);
  assert.equal(wf('06_proposal_generation.json').settings?.errorWorkflow, undefined);
});
test('sanitized exports: no credentials, keys or tokens', () => {
  const secret = /sb_secret_|sbp_[a-z0-9]{20}|tvly-[A-Za-z0-9]{10}|sk-[A-Za-z0-9]{20}|AIza[0-9A-Za-z_-]{30}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|-----BEGIN/;
  for (const f of exportFiles()) {
    const text = fs.readFileSync(path.join(__dirname, '../workflows', f), 'utf8'), w = JSON.parse(text);
    assert.doesNotMatch(text, secret, f);
    for (const n of w.nodes) assert.equal(n.credentials, undefined, `${f}/${n.name}`);
    for (const m of text.match(/Bearer [A-Za-z0-9._~-]{16,}/g) ?? []) assert.equal(m, K.WORKSPACE_BEARER, `${f}: ${m.slice(0, 12)}...`);
  }
});
test('n8n expressions in Claude-owned exports never contain a nested }} (n8n ends an expression there)', () => {
  const bad = [];
  const walk = (v, where) => {
    if (typeof v === 'string' && v.startsWith('=') && v.includes('{{')) {
      for (let i = v.indexOf('{{'); i >= 0; i = v.indexOf('{{', i + 2)) {
        const body = v.slice(i + 2, v.indexOf('}}', i));
        if ([...body].reduce((d, c) => d + (c === '{') - (c === '}'), 0) !== 0) bad.push(where);
      }
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, where + '.' + k);
  };
  for (const f of exportFiles().filter(f => !CODEX.test(f))) for (const n of wf(f).nodes) walk(n.parameters, f + '/' + n.name);
  assert.deepEqual(bad, []);
});
test('orchestration generator is idempotent and the committed exports are its output', () => {
  for (const [file, patch] of Object.entries(orchestration.PATCHES)) {
    const committed = wf(file);
    assert.deepEqual(patch(structuredClone(committed)), committed, file);
  }
});

// n8n expressions have no URL constructor: `new URL(...)` throws "URL is not a constructor". Workflow 22 once built the
// address of the content workflow that way; the HTTP node (continue on error) swallowed the error, so every generation
// failed at the content step with DELIVERY_STEP_FAILED while the Node-based tests passed.
test('22 builds the content workflow address without the URL constructor, from the instance that runs it', () => {
  const expression = wf('22_proposal_delivery.json').nodes.find(n => n.name === 'Run existing content').parameters.url;
  const evaluate = (expr, resumeUrl) => new Function('$execution', 'URL', `return (${expr.slice(3, -2)});`)({ resumeUrl }, undefined);
  assert.ok(expression.startsWith('={{') && expression.endsWith('}}'));
  for (const host of ['https://n8n.example.test', 'https://dhiya-gvhtdshje3f0ehht.swedencentral-01.azurewebsites.net', 'http://localhost:5678']) {
    assert.equal(evaluate(expression, `${host}/webhook-waiting/19490?signature=0ace03686ce5894824c03f159f8bc190b839de08b96c2dce90ca143c861190cc`),
      `${host}/webhook/olivesoft/v1/proposals/content`);
  }
  assert.doesNotMatch(expression, /\bnew URL\b|\bURL\(/);
  const former = "={{ new URL($execution.resumeUrl).origin + '/webhook/olivesoft/v1/proposals/content' }}";
  assert.throws(() => evaluate(former, 'https://n8n.example.test/webhook-waiting/1'), /not a constructor/);
});

test('no node expression in any export uses the URL constructor (Code nodes are checked separately)', () => {
  for (const file of fs.readdirSync(path.join(__dirname, '../workflows')).filter(f => f.endsWith('.json'))) {
    for (const n of wf(file).nodes.filter(n => !n.type.endsWith('.code') && !n.type.endsWith('.stickyNote'))) {
      assert.doesNotMatch(JSON.stringify(n.parameters ?? {}), /new URL\(/, `${file}: ${n.name}`);
    }
  }
});
