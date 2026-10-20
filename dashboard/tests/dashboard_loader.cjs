// Loads dashboard TypeScript/TSX modules for node:test with the project's own compiler; `@/...` imports resolve to
// the dashboard root and can be replaced by mocks. Not a test file itself.
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(relative, mocks = {}) {
  const cache = new Map();
  const compile = (file) => {
    if (cache.has(file)) return cache.get(file).exports;
    const m = new Module(file, module);
    cache.set(file, m);
    m.filename = file;
    m.paths = Module._nodeModulePaths(path.dirname(file));
    m.require = (name) => {
      if (name in mocks) return mocks[name];
      if (name.startsWith('@/')) {
        const base = path.join(root, name.slice(2));
        const target = ['.ts', '.tsx', '/index.ts'].map((ext) => base + ext).find((f) => fs.existsSync(f));
        if (!target) throw Error('cannot resolve ' + name);
        return compile(target);
      }
      return require(require.resolve(name, { paths: [root] }));
    };
    const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    m._compile(out, file);
    return m.exports;
  };
  return compile(path.join(root, relative));
}
class UpstreamError extends Error { constructor(status) { super('internal detail'); this.status = status; } }
// Stand-in for lib/n8n-server.ts: configuration, team password and the n8n call are controlled by the test.
function n8nServer({ configured = true, authorized = true, request = async () => ({}) } = {}) {
  return { n8nConfig: () => configured ? { origin: 'https://n8n.example.test', apiKey: 'server-only-key', teamPassword: 'synthetic', asyncIntake: true } : null,
    authorized: () => authorized, n8nRequest: request, N8nRequestError: UpstreamError };
}
module.exports = { load, n8nServer, UpstreamError, root };
