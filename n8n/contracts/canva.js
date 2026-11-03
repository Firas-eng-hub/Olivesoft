// Import-free adapter for the credential-bound HTTP Request nodes of workflow 28_canva.
// No network, tokens, browser authorization, persistence or implicit import.
function canvaAvailability(config = {}) {
  if (config.enabled !== true) return { state: 'unconfigured', canImport: false };
  if (config.authorized !== true) return { state: 'authorization_required', canImport: false };
  if (!Array.isArray(config.scopes) || !['design:content:write', 'design:content:read', 'design:meta:read'].every(s => config.scopes.includes(s))) {
    return { state: 'missing_scopes', canImport: false };
  }
  return { state: 'available', canImport: true };
}

function canvaRequest(operation, input, config) {
  if (!canvaAvailability(config).canImport) throw Error('CANVA_NOT_AUTHORIZED');
  const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
  const base = 'https://api.canva.com/rest/v1/';
  if (operation === 'import') {
    // trustedArtifact must come from an owner-authorized, digest-checked private
    // artifact read, never a browser-provided object or public/signed URL.
    const { title, trustedArtifact: a } = input;
    if (typeof title !== 'string' || !title.trim() || Array.from(title).length > 50 ||
        !a || a.kind !== 'pptx' || a.verified !== true ||
        a.mimeType !== 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
        !Number.isSafeInteger(a.sizeBytes) || a.sizeBytes < 1 || a.sizeBytes > 26214400) throw Error('CANVA_INVALID_IMPORT');
    // The HTTP node supplies the existing private binary property, not JSON bytes.
    return { method: 'POST', url: base + 'imports', headers: {
      'Content-Type': 'application/octet-stream',
      'Import-Metadata': JSON.stringify({ title_base64: Buffer.from(title, 'utf8').toString('base64'), mime_type: a.mimeType }),
    }, body: 'private-pptx-binary', retryOnFail: false };
  }
  const value = operation === 'status' ? input.jobId : input.designId;
  if (!['status', 'design'].includes(operation) || !id(value)) throw Error('CANVA_INVALID_REQUEST');
  return { method: 'GET', url: base + (operation === 'status' ? 'imports/' : 'designs/') + encodeURIComponent(value) };
}

function canvaImportResult(body, expectedJobId) {
  const job = body?.job;
  if (!job || typeof job.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(job.id) ||
      (expectedJobId !== undefined && job.id !== expectedJobId)) throw Error('CANVA_INVALID_JOB');
  const common = { jobId: job.id, designs: [], warnings: [] };
  if (job.status === 'in_progress') return { ...common, state: 'importing' };
  if (job.status === 'failed') return { ...common, state: 'failed', code: 'CANVA_IMPORT_FAILED' };
  if (job.status !== 'success' || !Array.isArray(job.result?.designs) || job.result.designs.length === 0 || job.result.designs.length > 100) throw Error('CANVA_INVALID_RESULT');
  // IDs are candidates only. A successful Get design is required before exposing
  // an editable URL, including when an import splits into multiple designs.
  const ids = job.result.designs.map(d => d?.id);
  if (ids.some(v => typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(v)) || new Set(ids).size !== ids.length) throw Error('CANVA_INVALID_RESULT');
  return { ...common, state: 'verifying', designIds: ids };
}

// n8n Code nodes have no URL or URLSearchParams global (probed live 2026-11-03: "URL is not defined"),
// so links are parsed with a pattern. Throws like `new URL` does, and returns the URL fields the checks read.
// Accepts only https://host[/path][?query]: no credentials, port, fragment, backslash, whitespace or control characters.
function canvaUrl(value) {
  const m = typeof value === 'string' && value.length <= 2048 &&
    /^https:\/\/([A-Za-z0-9.-]+)(\/[^\s?#\\]*)?(\?[^\s#\\]*)?$/.exec(value);
  if (!m) throw Error('INVALID_URL');
  return { protocol: 'https:', hostname: m[1].toLowerCase(), port: '', username: '', password: '', hash: '', pathname: m[2] ?? '', href: value };
}

// Canva reports design times as Unix seconds. Anything else is treated as unknown.
function canvaTimestamp(value) {
  return Number.isSafeInteger(value) && value >= 0 && value < 4102444800 ? value : null;
}

// Did the design change in Canva after the last import or sync? `baseline` is the design's own
// updated_at recorded then. Without a baseline nothing can be claimed, so changed is false.
function canvaRemoteChange(body, expectedDesignId, baseline) {
  const d = body?.design;
  if (!d || typeof expectedDesignId !== 'string' || d.id !== expectedDesignId) throw Error('CANVA_DESIGN_MISMATCH');
  const remote = canvaTimestamp(d.updated_at);
  if (remote === null) throw Error('CANVA_INVALID_RESULT');
  const known = canvaTimestamp(baseline) !== null;
  return { remoteUpdatedAt: remote, known, changed: known && remote > baseline };
}

function canvaVerifiedDesign(body, expectedDesignId, now = new Date().toISOString()) {
  const d = body?.design;
  if (!d || typeof expectedDesignId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(expectedDesignId) || d.id !== expectedDesignId) throw Error('CANVA_DESIGN_MISMATCH');
  let url;
  try { url = canvaUrl(d.urls?.edit_url); } catch { throw Error('CANVA_INVALID_EDIT_URL'); }
  if (url.protocol !== 'https:' || url.hostname !== 'www.canva.com' || url.port || url.username || url.password || url.hash ||
      !/^\/(?:api\/)?design\//.test(url.pathname)) throw Error('CANVA_INVALID_EDIT_URL');
  if (!Number.isFinite(Date.parse(now))) throw Error('CANVA_INVALID_TIME');
  return { designId: d.id, editUrl: url.href, verifiedAt: now, remoteUpdatedAt: canvaTimestamp(d.updated_at),
    warnings: ['Canva import may change fonts, layout and editability. Review representative pages against the PPTX.',
      'Canva edit links are temporary and account-specific. Refresh with Get design before reuse.'] };
}

function canvaExportRequest(designId, format, config) {
  if (!canvaAvailability(config).canImport) throw Error('CANVA_NOT_AUTHORIZED');
  if (typeof designId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(designId) || !['pptx', 'pdf'].includes(format)) throw Error('CANVA_INVALID_REQUEST');
  // Whole design at default quality: the export replaces the current PPTX/PDF pair.
  return { method: 'POST', url: 'https://api.canva.com/rest/v1/exports', headers: { 'Content-Type': 'application/json' },
    body: { design_id: designId, format: { type: format } }, retryOnFail: false };
}

function canvaExportResult(body, expectedJobId) {
  const job = body?.job;
  if (!job || typeof job.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(job.id) ||
      (expectedJobId !== undefined && job.id !== expectedJobId)) throw Error('CANVA_INVALID_JOB');
  if (job.status === 'in_progress') return { jobId: job.id, state: 'exporting' };
  if (job.status === 'failed') return { jobId: job.id, state: 'failed', code: 'CANVA_EXPORT_FAILED' };
  if (job.status !== 'success' || !Array.isArray(job.urls)) throw Error('CANVA_INVALID_RESULT');
  // PPTX and PDF must arrive as one file; per-page URLs cannot become one current artifact.
  if (job.urls.length !== 1) return { jobId: job.id, state: 'failed', code: 'CANVA_EXPORT_SPLIT' };
  let url;
  try { url = canvaUrl(job.urls[0]); } catch { throw Error('CANVA_INVALID_DOWNLOAD_URL'); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !(url.hostname === 'canva.com' || url.hostname.endsWith('.canva.com'))) throw Error('CANVA_INVALID_DOWNLOAD_URL');
  // Download URLs expire after 24 hours; fetch immediately, never persist them.
  return { jobId: job.id, state: 'downloadable', downloadUrl: url.href };
}

// Code nodes have no crypto import: plain SHA-256 over a Buffer/Uint8Array, hex output.
function canvaSha256(bytes) {
  const k = [], h = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
  for (let n = 2, found = 0; found < 64; n++) {
    let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) k[found++] = (Math.cbrt(n) % 1) * 4294967296 | 0;
  }
  const length = bytes.length, words = new Uint32Array(((length + 9 + 63) >> 6) << 4);
  for (let i = 0; i < length; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  words[length >> 2] |= 0x80 << (24 - (length % 4) * 8);
  words[words.length - 1] = length * 8; words[words.length - 2] = Math.floor(length / 536870912);
  const w = new Uint32Array(64), r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < words.length; off += 16) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? words[off + i] :
      (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10)) + w[i - 7] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 16];
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i] | 0;
      const t2 = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c)) | 0;
      hh = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
    }
    h[0] = h[0] + a | 0; h[1] = h[1] + b | 0; h[2] = h[2] + c | 0; h[3] = h[3] + d | 0;
    h[4] = h[4] + e | 0; h[5] = h[5] + f | 0; h[6] = h[6] + g | 0; h[7] = h[7] + hh | 0;
  }
  return h.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

// Bytes downloaded from Canva become a private artifact only with the right signature and size.
function canvaCheckedFile(bytes, kind) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length < 5 || bytes.length > 26214400) throw Error('CANVA_INVALID_FILE');
  const signature = kind === 'pptx' ? bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
    : kind === 'pdf' && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]) === '%PDF-';
  if (!signature) throw Error('CANVA_INVALID_FILE');
  return { kind, sizeBytes: bytes.length, sha256: canvaSha256(bytes),
    mimeType: kind === 'pptx' ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/pdf' };
}

function canvaRetryDecision({ operation, status, attempt, retryAfterSeconds = 2 }) {
  if (!['import', 'export', 'status', 'export_status', 'design'].includes(operation) || !Number.isInteger(attempt) || attempt < 1 || !Number.isInteger(status) || status < 0 || status > 599) throw Error('CANVA_INVALID_RETRY');
  if (status === 401 || status === 403) return { state: 'authorization_required', retry: false };
  // POST timeout/5xx may already have created a design or export job. Never blindly repeat it.
  if (operation === 'import' || operation === 'export') return { state: status === 0 || status >= 500 ? 'outcome_unknown' : 'failed', retry: false };
  if (attempt >= 6) return { state: 'paused', retry: false };
  if (status === 0 || status === 429 || status >= 500 || status === 200) {
    const seconds = Number.isFinite(retryAfterSeconds) ? Math.max(2, Math.min(60, retryAfterSeconds)) : 2;
    return { state: 'pending', retry: true, delaySeconds: seconds };
  }
  return { state: 'failed', retry: false };
}

if (typeof module !== 'undefined') module.exports = { canvaAvailability, canvaRequest, canvaImportResult, canvaVerifiedDesign, canvaTimestamp, canvaRemoteChange, canvaExportRequest, canvaExportResult, canvaSha256, canvaCheckedFile, canvaRetryDecision };
