// Compare documented HTTP methods/paths with their source of truth, and check local links.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const read = file => readFileSync(file, 'utf8');
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
}
const api = read('docs/api-reference.md'), architecture = read('docs/ARCHITECTURE.md');
const routes = walk('dashboard/app/api').filter(p => p.endsWith('/route.ts'));
const dashboard = routes.flatMap(p => {
  const route = '/' + p.slice('dashboard/app/'.length, -'/route.ts'.length);
  return [...read(p).matchAll(/export\s+(?:(?:async\s+)?function|const)\s+(GET|POST|DELETE|PUT|PATCH|HEAD|OPTIONS)\b/g)].map(m => `${m[1]} ${route}`);
});
const workflows = readdirSync('n8n/workflows').filter(p => p.endsWith('.json')).sort();
const webhook = workflows.flatMap(file => {
  assert.ok(architecture.includes(file.replace(/\.json$/, '')), `Architecture inventory missing ${file}`);
  const workflow = JSON.parse(read('n8n/workflows/' + file));
  return workflow.nodes.filter(n => n.type === 'n8n-nodes-base.webhook').map(n => `${n.parameters.httpMethod || 'GET'} /webhook/${n.parameters.path}`);
});
const documented = [...api.matchAll(/^\| ([A-Z, ]+) \| (\/(?:api|webhook)\/[^ |]+) \|/gm)]
  .flatMap(m => m[1].split(',').map(method => `${method.trim()} ${m[2]}`));
assert.deepEqual(documented.filter(p => p.includes(' /api/')).sort(), dashboard.sort(), 'Dashboard API method/path inventory differs from source');
assert.deepEqual(documented.filter(p => p.includes(' /webhook/')).sort(), webhook.sort(), 'n8n webhook method/path inventory differs from source');
let links = 0;
for (const file of ['README.md', 'docs/ARCHITECTURE.md', 'docs/api-reference.md', 'docs/test-report.md', 'docs/live-overview.md', 'docs/pipeline-rollout.md']) {
  for (const match of read(file).matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^[a-z]+:/i.test(target)) continue;
    assert.ok(existsSync(path.resolve(path.dirname(file), decodeURIComponent(target))), `${file}: broken local link ${target}`); links++;
  }
}
console.log(JSON.stringify({ passed: true, dashboardRouteFiles: routes.length, dashboardOperations: dashboard.length,
  webhookNodes: webhook.length, workflowExports: workflows.length, localLinks: links }, null, 2));
