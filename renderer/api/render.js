import { timingSafeEqual } from 'node:crypto';

const MAX_INPUT = 256 * 1024;
function authenticated(value, token) {
  const actual = Buffer.from((value ?? '').replace(/^Bearer /i, ''));
  const expected = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
// The renderer is loaded on demand so a missing bundled file answers with a readable code instead of a bare 500.
async function loadRenderer() {
  try { return { renderBundle: (await import('../service.js')).renderBundle }; }
  catch (error) { return { failure: String(error?.message ?? error).slice(0, 200) }; }
}
export function createHandler(load = loadRenderer) { return async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'GET') {
    const loaded = await load();
    return loaded.failure
      ? res.status(503).json({ code: 'RENDERER_LOAD_FAILED', failedStage: 'render', message: loaded.failure })
      : res.status(200).json({ status: 'ok' });
  }
  if (req.method !== 'POST') return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' });
  const token = process.env.OLIVESOFT_RENDERER_TOKEN;
  if (!token || token.length < 24) return res.status(503).json({ code: 'NOT_CONFIGURED' });
  if (!authenticated(req.headers.authorization, token)) return res.status(401).json({ code: 'UNAUTHORIZED' });
  try {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    if (Buffer.byteLength(raw) > MAX_INPUT) return res.status(413).json({ code: 'REQUEST_TOO_LARGE' });
    const loaded = await load();
    if (loaded.failure) return res.status(503).json({ code: 'RENDERER_LOAD_FAILED', failedStage: 'render', message: loaded.failure });
    const bundle = await loaded.renderBundle(JSON.parse(raw));
    return res.status(200).json(bundle);
  } catch (error) {
    console.error('Proposal rendering failed', String(error?.message ?? error).slice(0, 200));
    return res.status(422).json({ code: 'RENDER_FAILED', failedStage: 'render', message: String(error?.message ?? error).slice(0, 200) });
  }
}; }
export default createHandler();
