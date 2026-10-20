// Minimal local executor for exported n8n graphs, for mock end-to-end tests. It runs Code and IF nodes for real
// and hands Postgres, Execute Workflow and HTTP nodes to test-supplied mocks. It is not n8n: depth-first order,
// "run once for all items" Code nodes, one item per SQL call, and expressions evaluated as plain JavaScript.
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function createRun(workflow, mocks = {}) {
  const nodes = new Map(workflow.nodes.map(n => [n.name, n]));
  const outputs = new Map(), calls = [];
  const execution = { id: mocks.executionId ?? 'exec-test-1', resumeUrl: 'https://n8n.example.test/webhook-waiting/exec-test-1' };
  const now = { toISO: () => '2026-10-20T10:00:00.000Z' };
  const ref = name => ({
    first: () => { const out = outputs.get(name); if (!out) throw Error(`node ${name} has not run`); return out.flat()[0] ?? { json: {} }; },
    all: () => (outputs.get(name) ?? []).flat(),
    get isExecuted() { return outputs.has(name); },
  });
  const $ = name => { if (!nodes.has(name)) throw Error('unknown node ' + name); return ref(name); };
  const evaluate = (value, item, input) => {
    if (typeof value !== 'string' || !value.startsWith('=')) return value;
    const body = value.slice(1);
    const parts = body.split(/(\{\{[\s\S]*?\}\})/g).filter(p => p !== '');
    // n8n expressions have no URL constructor ('URL is not a constructor'); shadow it so a graph that relies on it fails here too.
    const run = expr => new Function('$json', '$', '$execution', '$now', '$input', 'URL', `return (${expr});`)(item?.json ?? {}, $, execution, now, { first: () => input[0], all: () => input }, undefined);
    if (parts.length === 1 && /^\{\{[\s\S]*\}\}$/.test(parts[0])) return run(parts[0].slice(2, -2));
    return parts.map(p => /^\{\{[\s\S]*\}\}$/.test(p) ? String(run(p.slice(2, -2))) : p).join('');
  };
  async function exec(node, input) {
    const t = node.type.split('.').pop();
    if (t === 'code') {
      const fn = new AsyncFunction('$json', '$input', '$', '$execution', '$now', node.parameters.jsCode);
      const helpers = { prepareBinaryData: async (bytes, fileName, mimeType) => ({ fileName, mimeType, data: Buffer.from(bytes).toString('base64') }),
        getBinaryDataBuffer: async (i, key) => Buffer.from(input[i].binary[key].data, 'base64') };
      return [await fn.call({ helpers }, input[0]?.json ?? {}, { first: () => input[0], all: () => input }, $, execution, now)];
    }
    if (t === 'if') {
      const out = [[], []];
      for (const item of input) {
        const c = node.parameters.conditions;
        const results = c.conditions.map(cond => {
          const left = evaluate(cond.leftValue, item, input), right = evaluate(cond.rightValue, item, input);
          if (cond.operator.type === 'boolean') return left === true;
          if (cond.operator.operation === 'equals') return left === right;
          throw Error('unsupported IF operator ' + JSON.stringify(cond.operator));
        });
        out[(c.combinator === 'or' ? results.some(Boolean) : results.every(Boolean)) ? 0 : 1].push(item);
      }
      return out;
    }
    if (t === 'switch') {
      const out = Array.from({ length: node.parameters.numberOutputs }, () => []);
      for (const item of input) { const i = evaluate(node.parameters.output, item, input); if (Number.isInteger(i) && out[i]) out[i].push(item); }
      return out;
    }
    if (t === 'extractFromFile' || t === 'compression') {
      // File nodes are n8n's own code; tests supply what they would output (items with json and binary).
      calls.push({ kind: 'file', node: node.name, items: input });
      if (!mocks.file) throw Error('no file mock for ' + node.name);
      return [await mocks.file({ node: node.name, items: input })];
    }
    if (t === 'postgres' || t === 'executeWorkflow' || t === 'httpRequest') {
      const out = [];
      const list = t === 'executeWorkflow' ? [input] : input.map(i => [i]);
      for (const items of list) {
        const call = t === 'postgres'
          ? { kind: 'sql', node: node.name, query: node.parameters.query, value: evaluate(node.parameters.options?.queryReplacement, items[0], input) }
          : t === 'executeWorkflow' ? { kind: 'workflow', node: node.name, workflowId: node.parameters.workflowId.value, items: items.map(i => i.json) }
          : { kind: 'http', node: node.name, url: evaluate(node.parameters.url, items[0], input), body: evaluate(node.parameters.jsonBody ?? node.parameters.body, items[0], input) };
        calls.push(call);
        const handler = mocks[call.kind];
        if (!handler) throw Error(`no ${call.kind} mock for ${node.name}`);
        const rows = await handler(call);
        out.push(...[].concat(rows ?? []).map(json => ({ json })));
      }
      return [out];
    }
    if (t === 'respondToWebhook') {
      const item = input[0];
      calls.push({ kind: 'respond', node: node.name, status: Number(evaluate(node.parameters.options?.responseCode ?? 200, item, input)), body: JSON.parse(evaluate(node.parameters.responseBody, item, input)) });
      return [input];
    }
    if (t === 'webhook' || t === 'executeWorkflowTrigger' || t === 'scheduleTrigger') return [input];
    throw Error('unsupported node type ' + node.type);
  }
  async function visit(name, input) {
    const node = nodes.get(name);
    let out;
    try { out = await exec(node, input); }
    catch (e) {
      if (node.onError === 'continueErrorOutput') out = [[], [{ json: { error: { message: e.message } } }]];
      else if (node.onError === 'continueRegularOutput') out = [[{ json: { error: { message: e.message } } }]];
      else throw e;
    }
    if (node.alwaysOutputData && !out.flat().length) out = [[{ json: {} }]];
    outputs.set(name, out);
    const conn = workflow.connections[name]?.main ?? [];
    for (let i = 0; i < conn.length; i++) {
      if (!out[i]?.length) continue;
      for (const target of conn[i] ?? []) await visit(target.node, out[i]);
    }
  }
  return {
    calls, outputs,
    async start(trigger, json, binary) { await visit(trigger, [binary ? { json, binary } : { json }]); return this; },
    output: name => (outputs.get(name) ?? []).flat().map(i => i.json),
    ran: name => outputs.has(name),
  };
}
module.exports = { createRun };
