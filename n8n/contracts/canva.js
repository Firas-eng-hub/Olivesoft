// Import-free adapter for future credential-bound n8n HTTP Request nodes.
// No network, tokens, browser authorization, persistence or implicit import.
function canvaAvailability(config = {}) {
  if (config.enabled !== true) return { state: 'unconfigured', canImport: false };
  if (config.authorized !== true) return { state: 'authorization_required', canImport: false };
  if (!Array.isArray(config.scopes) || !['design:content:write', 'design:meta:read'].every(s => config.scopes.includes(s))) {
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

function canvaVerifiedDesign(body, expectedDesignId, now = new Date().toISOString()) {
  const d = body?.design;
  if (!d || typeof expectedDesignId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(expectedDesignId) || d.id !== expectedDesignId) throw Error('CANVA_DESIGN_MISMATCH');
  let url;
  try { url = new URL(d.urls?.edit_url); } catch { throw Error('CANVA_INVALID_EDIT_URL'); }
  if (url.protocol !== 'https:' || url.hostname !== 'www.canva.com' || url.port || url.username || url.password || url.hash ||
      !/^\/(?:api\/)?design\//.test(url.pathname)) throw Error('CANVA_INVALID_EDIT_URL');
  if (!Number.isFinite(Date.parse(now))) throw Error('CANVA_INVALID_TIME');
  return { designId: d.id, editUrl: url.href, verifiedAt: now,
    warnings: ['Canva import may change fonts, layout and editability. Review representative pages against the PPTX.',
      'Canva edit links are temporary and account-specific. Refresh with Get design before reuse.'] };
}

function canvaRetryDecision({ operation, status, attempt, retryAfterSeconds = 2 }) {
  if (!['import', 'status', 'design'].includes(operation) || !Number.isInteger(attempt) || attempt < 1 || !Number.isInteger(status) || status < 0 || status > 599) throw Error('CANVA_INVALID_RETRY');
  if (status === 401 || status === 403) return { state: 'authorization_required', retry: false };
  // POST timeout/5xx may already have created a design. Never blindly repeat it.
  if (operation === 'import') return { state: status === 0 || status >= 500 ? 'outcome_unknown' : 'failed', retry: false };
  if (attempt >= 6) return { state: 'paused', retry: false };
  if (status === 0 || status === 429 || status >= 500 || status === 200) {
    const seconds = Number.isFinite(retryAfterSeconds) ? Math.max(2, Math.min(60, retryAfterSeconds)) : 2;
    return { state: 'pending', retry: true, delaySeconds: seconds };
  }
  return { state: 'failed', retry: false };
}

if (typeof module !== 'undefined') module.exports = { canvaAvailability, canvaRequest, canvaImportResult, canvaVerifiedDesign, canvaRetryDecision };
