// Workflow 22: a failed render must leave a readable reason in the delivery run, without headers or tokens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const workflow = JSON.parse(fs.readFileSync(path.join(__dirname, '../workflows/22_proposal_delivery.json'), 'utf8'));
const code = workflow.nodes.find((node) => node.name === 'Validate rendered artifact').parameters.jsCode;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const validate = (json) => new AsyncFunction('$json', '$', code).call({ helpers: {} }, json, () => ({ first: () => ({ json: {} }) }));

test('a renderer error keeps its status, code and a short message', async () => {
  const [out] = await validate({ statusCode: 422, body: { code: 'RENDER_FAILED', message: 'FONT_MISSING:Raleway-400.ttf' }, headers: { authorization: 'secret' } });
  assert.equal(out.json.valid, false);
  assert.deepEqual(out.json.metadata, { qa: { renderer: { status: 422, code: 'RENDER_FAILED', message: 'FONT_MISSING:Raleway-400.ttf' } } });
  assert.equal(JSON.stringify(out.json).includes('secret'), false);
});

test('a crashed renderer without a JSON body is reported as NO_RESPONSE and the message is capped', async () => {
  const [crash] = await validate({ statusCode: 500, body: 'A server error has occurred' });
  assert.deepEqual(crash.json.metadata.qa.renderer, { status: 500, code: 'NO_RESPONSE', message: '' });
  const [long] = await validate({ statusCode: 503, body: { code: 'RENDERER_LOAD_FAILED', message: 'x'.repeat(500) } });
  assert.equal(long.json.metadata.qa.renderer.message.length, 200);
});

test('an explicit QA failure from the renderer is still stored as the QA report', async () => {
  const qa = { status: 'failed', diagnostics: [] };
  const [out] = await validate({ statusCode: 200, body: { status: 'failed', files: [], qa_report: qa } });
  assert.deepEqual(out.json.metadata, { qa });
});
