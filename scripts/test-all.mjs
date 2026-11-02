// Local verification only. No hosted credentials or production workflow calls.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('bash scripts/test-all.sh [--db] [--browser] [--output DIRECTORY]\nDefaults: unit suites + typecheck. Optional checks require Docker/PostgreSQL image or Playwright/Chromium.');
  process.exit(0);
}
let output = path.join(root, '.test-evidence', new Date().toISOString().replace(/[:.]/g, '-'));
let db = false, browser = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--db') db = true;
  else if (args[i] === '--browser') browser = true;
  else if (args[i] === '--output' && args[i + 1]) output = path.resolve(args[++i]);
  else throw Error(`Unknown or incomplete argument: ${args[i]}`);
}
if (existsSync(path.join(output, 'results.json'))) throw Error('Choose a new output directory; existing evidence will not be overwritten.');
mkdirSync(path.join(output, 'artifacts'), { recursive: true });
// Keep tooling/proxy configuration, but never pass hosted application credentials to tests.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(OLIVESOFT_|TAVILY_|SERPAPI_|SUPABASE_|QDRANT_|GEMINI_|DEEPSEEK_|GLM_|PG(?:HOST|PORT|DATABASE|USER|PASSWORD|SERVICE)|DATABASE_URL)/.test(key)));
env.NEXT_TELEMETRY_DISABLED = '1';
env.OLIVESOFT_TEST_EVIDENCE_DIR = path.join(output, 'artifacts');
env.PHASE4_EVIDENCE_PATH = path.join(output, 'artifacts', 'content-evidence.json');
// All DB scripts use the selected machine's local daemon, never an inherited remote context.
for (const key of ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) delete env[key];
env.DOCKER_HOST = 'unix:///var/run/docker.sock';
const redactValues = Object.entries(process.env).filter(([key, value]) =>
  /(?:PASSWORD|TOKEN|SECRET|API_KEY)/i.test(key) && value.length >= 8).map(([,value]) => value);
const sanitize = input => {
  let value = String(input).replace(/\x1b\[[0-9;]*m/g, '').replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/g, '$1[REDACTED]@');
  for (const secret of redactValues) value = value.split(secret).join('[REDACTED]');
  return value;
};
const hash = value => createHash('sha256').update(value).digest('hex');
const git = (...args) => spawnSync('git', args, { encoding: 'utf8' }).stdout?.trim() ?? '';
function sources() {
  const files = git('ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0').filter(p =>
    p && !p.startsWith('docs/test-evidence/') && !p.includes('node_modules/') && !p.includes('/.next/') &&
    !p.endsWith('.tsbuildinfo') && /\.(?:[cm]?js|tsx?|json|sql|sh|py|txt|pdf|pptx|png|svg|ttf)$/.test(p) && existsSync(p));
  return Object.fromEntries([...new Set(files)].sort().map(p => [p, hash(readFileSync(p))]));
}
const sourceHashes = sources();
const report = {
  startedAt: new Date().toISOString(), sourceCommit: git('rev-parse', 'HEAD'),
  workingTreeStatus: git('status', '--short'), trackedDiffSha256: hash(git('diff', 'HEAD', '--binary')),
  sourceManifestSha256: hash(JSON.stringify(sourceHashes)),
  versions: { node: process.version, npm: spawnSync('npm', ['--version'], { env, encoding: 'utf8' }).stdout?.trim(), platform: `${process.platform}/${process.arch}` },
  scope: 'Local only; exported n8n graphs, disposable PostgreSQL, synthetic browser fixtures; no real AI/Auth/Storage calls.',
  requested: { db, browser }, suites: [],
};
writeFileSync(path.join(output, 'source-files.json'), JSON.stringify(sourceHashes, null, 2) + '\n');
function save() { writeFileSync(path.join(output, 'results.json'), sanitize(JSON.stringify(report, null, 2)) + '\n'); }
function blocked(name, reason) {
  report.suites.push({ name, status: 'blocked', reason }); console.log(`${name}: BLOCKED (${reason})`); save();
}
function run(name, command, args = [], cwd = root) {
  const startedAt = new Date().toISOString();
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const log = sanitize((result.stdout ?? '') + (result.stderr ?? '') + (result.error ? `\n${result.error.message}\n` : ''));
  const logFile = `${name}.log`;
  writeFileSync(path.join(output, logFile), log);
  const counts = Object.fromEntries([...log.matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/gm)].map(m => [m[1], Number(m[2])]));
  report.suites.push({ name, command: [command, ...args].join(' '), cwd: path.relative(root, cwd) || '.', startedAt,
    finishedAt: new Date().toISOString(), exitCode: result.status, signal: result.signal,
    status: result.error?.code === 'ENOENT' ? 'blocked' : result.status === 0 ? 'passed' : 'failed',
    ...(Object.keys(counts).length ? { counts } : {}), log: logFile });
  console.log(`${name}: ${report.suites.at(-1).status.toUpperCase()}${Object.keys(counts).length ? ` (${counts.pass}/${counts.tests})` : ''}`);
  save(); return result.status === 0;
}
const files = (dir, suffix) => readdirSync(dir).filter(f => f.endsWith(suffix)).sort().map(f => path.join(dir, f));
run('n8n', 'node', ['--test', '--experimental-test-isolation=none', '--test-reporter=tap', ...files('n8n/tests', '.test.js')]);
run('renderer', 'npm', ['test', '--prefix', 'renderer']);
run('dashboard', 'node', ['--test', '--experimental-test-isolation=none', '--test-reporter=tap', ...files('dashboard/tests', '.test.cjs')]);
run('typecheck', 'npm', ['run', 'typecheck', '--prefix', 'dashboard']);
run('documentation', 'node', ['scripts/check-docs.mjs']);
if (db) {
  const ready = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { env, encoding: 'utf8' });
  const image = spawnSync('docker', ['image', 'inspect', 'postgres:16-alpine', '--format', '{{.Id}}'], { env, encoding: 'utf8' });
  if (ready.status !== 0 || image.status !== 0) blocked('database', 'Local Docker daemon and pre-pulled postgres:16-alpine required (docker pull postgres:16-alpine).');
  else {
    report.versions.docker = ready.stdout.trim(); report.versions.postgresImage = image.stdout.trim();
    for (const file of files('db/tests', '.sh').filter(f => path.basename(f).startsWith('run_'))) run(path.basename(file, '.sh'), 'bash', [file]);
  }
}
if (browser) {
  if (!run('browser-tooling', 'node', ['-e', "const p=require(process.env.PLAYWRIGHT_MODULE||'playwright'); console.log('Playwright '+require(require.resolve((process.env.PLAYWRIGHT_MODULE||'playwright')+'/package.json')).version); (async()=>{const b=await p.chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});console.log(await b.version());await b.close()})().catch(e=>{console.error(e.message);process.exitCode=1})"])) {
    report.suites.at(-1).status = 'blocked'; blocked('browser', 'Install optional Playwright and Chromium; see test-report.md.');
  } else if (run('browser-build', 'npm', ['run', 'build', '--prefix', 'dashboard'])) {
    run('browser', 'node', ['scripts/test-browser.mjs'], root);
  } else blocked('browser', 'Local dashboard build failed.');
}
report.finishedAt = new Date().toISOString();
report.sourceFilesUnchangedDuringRun = JSON.stringify(sourceHashes) === JSON.stringify(sources());
if (!report.sourceFilesUnchangedDuringRun) blocked('source-identity', 'Tested source files changed during verification; rerun before relying on results.');
save();
console.log(`Evidence: ${path.relative(root, output) || output}`);
process.exitCode = report.suites.some(s => s.status !== 'passed') ? 1 : 0;
