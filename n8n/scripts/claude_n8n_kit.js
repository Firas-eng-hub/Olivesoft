// Shared helpers for the research/orchestration/intake generators (prospect_research.js, orchestration_workflows.js,
// intake_workflows.js). Every patch is a pure function of a workflow object, so running a generator twice is a no-op.
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const ROOT = path.join(__dirname, '..');
const WORKFLOWS = path.join(ROOT, 'workflows');
const ERROR_WORKFLOW = '3qyIiBfrSWIGE0PD';
// Live workflow IDs (docs/proposal-generator/workflow-ids.json).
const IDS = { research: 'qcN9uUV2kKWmfsO7', matching: '9RXlfrAqDJlMfke0', legacyProposal: 'WZmKWIoyOeqKEdbn', jobRunner: 'zmS9cdIWyLRBg3zb',
  rfp: 'ZTWLq7L4KEivVa0B', content: 'Yg1Afj2FQsICaJ01', delivery: 'THlIjhYIJAdwVSZ8', accept: 'XSTtG2HuhwsrXG1V', intake: 'HLRFqAAfEMRXhFbw' };
// The fixed workspace actor token 24 always sent to 17 and 22 (migration 016); internal calls keep it.
const WORKSPACE_BEARER = 'Bearer workspace-accept-flow-0000000001';

const uuid = seed => createHash('sha256').update('claude:' + seed).digest('hex').slice(0, 32)
  .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
const load = file => JSON.parse(fs.readFileSync(path.join(WORKFLOWS, file), 'utf8'));
const save = (file, w) => fs.writeFileSync(path.join(WORKFLOWS, file), JSON.stringify(w, null, 2) + '\n');
const find = (w, name) => { const n = w.nodes.find(x => x.name === name); if (!n) throw Error(`missing node ${name} in ${w.name}`); return n; };
const has = (w, name) => w.nodes.some(x => x.name === name);
// Insert or replace a node by name; an existing node keeps its id so live node identities stay stable.
function upsert(w, node) {
  const i = w.nodes.findIndex(n => n.name === node.name);
  if (i < 0) { w.nodes.push(node); return node; }
  const merged = { ...node, id: w.nodes[i].id ?? node.id };
  w.nodes[i] = merged;
  return merged;
}
function remove(w, ...names) {
  w.nodes = w.nodes.filter(n => !names.includes(n.name));
  for (const k of names) delete w.connections[k];
  for (const out of Object.values(w.connections)) for (const kind of Object.values(out)) for (let i = 0; i < kind.length; i++)
    kind[i] = (kind[i] ?? []).filter(c => !names.includes(c.node));
}
// connect(w, 'A', ['B'], ['C']) sets A's main outputs 0 and 1.
function connect(w, from, ...outputs) {
  w.connections[from] = { ...(w.connections[from] ?? {}), main: outputs.map(list => (Array.isArray(list) ? list : [list]).map(node => ({ node, type: 'main', index: 0 }))) };
}
const code = (name, jsCode, position, extra = {}) => ({ id: uuid(name), name, type: 'n8n-nodes-base.code', typeVersion: 2, position, parameters: { jsCode }, ...extra });
const sql = (name, query, replacement, position, extra = {}) => ({ id: uuid(name), name, type: 'n8n-nodes-base.postgres', typeVersion: 2.5, position,
  parameters: { operation: 'executeQuery', query, options: replacement ? { queryReplacement: replacement } : {} }, ...extra });
const gate = (name, expression, position) => ({ id: uuid(name), name, type: 'n8n-nodes-base.if', typeVersion: 2.2, position, parameters: {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    conditions: [{ id: uuid(name + ':condition').replace(/-/g, ''), leftValue: expression, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {} } });
const callWorkflow = (name, workflowId, position, extra = {}) => ({ id: uuid(name), name, type: 'n8n-nodes-base.executeWorkflow', typeVersion: 1.2, position,
  parameters: { workflowId: { __rl: true, mode: 'id', value: workflowId }, workflowInputs: { mappingMode: 'defineBelow', value: {} }, options: { waitForSubWorkflow: true } }, ...extra });
const webhook = (name, pathName, position) => ({ id: uuid(name), name, type: 'n8n-nodes-base.webhook', typeVersion: 2, position,
  parameters: { httpMethod: 'POST', path: pathName, responseMode: 'responseNode', authentication: 'headerAuth', options: {} }, webhookId: uuid(name + ':webhook') });
const respond = (name, body, status, position) => ({ id: uuid(name), name, type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1, position,
  parameters: { respondWith: 'json', responseBody: body, options: { responseCode: status } } });

// Internal entry for a webhook workflow (D4): an Execute Workflow Trigger builds the same request item the webhook
// gives, so validation, identity, persistence and error codes are unchanged. Internal calls return
// {statusCode, body} (the shape of an HTTP full response) instead of reaching Respond to Webhook.
function internalEntry(w, { validate, build, position }) {
  const [x, y] = position;
  upsert(w, { id: uuid(w.name + ':internal trigger'), name: 'Called by workflow', type: 'n8n-nodes-base.executeWorkflowTrigger', typeVersion: 1.1, position: [x, y], parameters: { inputSource: 'passthrough' } });
  upsert(w, code('Internal request', build, [x + 220, y]));
  connect(w, 'Called by workflow', 'Internal request');
  connect(w, 'Internal request', validate);
  const fmt = find(w, 'Format result'), [fx, fy] = find(w, 'Respond').position;
  upsert(w, gate('Internal call?', "={{ $('Internal request').isExecuted }}", [fmt.position[0] + 110, fmt.position[1] + 200]));
  upsert(w, code('Internal response', 'return [{json:{statusCode:$json.http_status,body:$json.body}}];', [fx, fy + 200]));
  connect(w, 'Format result', 'Internal call?');
  connect(w, 'Internal call?', 'Internal response', 'Respond');
  return w;
}
const withErrorWorkflow = w => { w.settings = { ...w.settings, errorWorkflow: ERROR_WORKFLOW }; return w; };
// Replace once, then recognise the already-patched text so a rerun is a no-op.
function swap(text, from, to, done = to) {
  if (text.includes(done)) return text;
  if (!text.includes(from)) throw Error('anchor not found: ' + from.slice(0, 80));
  return text.replace(from, () => to);
}

module.exports = { ROOT, WORKFLOWS, ERROR_WORKFLOW, IDS, WORKSPACE_BEARER, uuid, load, save, find, has, upsert, remove, connect,
  code, sql, gate, callWorkflow, webhook, respond, internalEntry, withErrorWorkflow, swap };
