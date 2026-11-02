// Fixture-only browser checks. Two task-owned local servers; no hosted env values.
import { spawn } from 'node:child_process';
import { mkdirSync, createWriteStream } from 'node:fs';
import path from 'node:path';
const artifacts = process.env.OLIVESOFT_TEST_EVIDENCE_DIR || path.resolve('.test-evidence');
mkdirSync(artifacts, { recursive: true });
const env = { ...process.env, OLIVESOFT_UPLOAD_TEAM_PASSWORD: 'synthetic-password',
  OLIVESOFT_N8N_UPLOAD_URL: 'https://n8n.example.invalid/webhook/olivesoft/v1/knowledge/upload',
  OLIVESOFT_N8N_UPLOAD_API_KEY: 'synthetic-webhook-key', OLIVESOFT_N8N_ASYNC_INTAKE: '1',
  OLIVESOFT_N8N_PROPOSAL_FOUNDATION: '1', OLIVESOFT_N8N_RFP_INGESTION: '1',
  OLIVESOFT_N8N_PROPOSAL_DELIVERY: '1', OLIVESOFT_N8N_PROPOSAL_REVIEW: '1' };
const servers = [];
const streams = [];
let failed = false;
try {
  for (const port of [3107, 3108]) {
    const log = createWriteStream(path.join(artifacts, `server-${port}.log`)); streams.push(log);
    const child = spawn('node', ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
      cwd: 'dashboard', env: { ...env, OLIVESOFT_N8N_PROPOSAL_DELIVERY: port === 3107 ? '1' : '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.on('error', error => { console.error(error.message); failed = true; });
    child.stdout.pipe(log); child.stderr.pipe(log); servers.push(child);
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      if (child.exitCode !== null || failed) throw Error(`Local server ${port} could not start; inspect its artifact log.`);
      try { const r = await fetch(`http://127.0.0.1:${port}/api/knowledge/status`, { signal: AbortSignal.timeout(1000) }); if (r.ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (!ready) throw Error(`Local server ${port} was not ready within 30 seconds.`);
  }
  const available = ['live-only', 'opportunity-pipeline', 'proposal-workspace'];
  const selected = process.argv.slice(2);
  if (selected.some(name => !available.includes(name))) throw Error('Unknown browser suite.');
  for (const file of selected.length ? selected : available) {
    const code = await new Promise((resolve, reject) => {
      const child = spawn('node', [`dashboard/tests/${file}.browser.cjs`], { env: { ...env, BASE_URL: 'http://127.0.0.1:3107' }, stdio: 'inherit' });
      child.on('error', reject); child.on('exit', code => resolve(code));
    });
    console.log(`${file}: ${code === 0 ? 'PASS' : 'FAIL'}`); if (code !== 0) failed = true;
  }
} finally {
  await Promise.all(servers.map(child => new Promise(resolve => {
    if (child.exitCode !== null) return resolve();
    child.once('exit', resolve); child.kill('SIGTERM');
  })));
  for (const stream of streams) stream.end();
}
process.exitCode = failed ? 1 : 0;
