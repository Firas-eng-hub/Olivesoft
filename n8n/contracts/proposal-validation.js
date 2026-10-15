// Import-free source embedded verbatim into the n8n Code node by the exporter.
function validateProposalCommand(value) {
  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const keys = (v, allowed) => {
    if (!object(v) || Object.keys(v).some(k => !allowed.includes(k))) throw Error('Unexpected field');
  };
  const text = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max;
  const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  keys(value, ['operation', 'input']);
  const { operation, input } = value;
  if (!['create', 'get', 'list', 'queue', 'retry'].includes(operation)) throw Error('Invalid operation');
  if (operation === 'create') {
    keys(input, ['idempotencyKey', 'request']);
    const r = input.request;
    keys(r, ['schemaVersion','title','clientName','bidderName','language','desiredSlideCount','templateVersion','instructions','rfpArtifactId']);
    if (!text(input.idempotencyKey, 8, 200) || r.schemaVersion !== 1 ||
        !text(r.title, 1, 120) || !text(r.clientName, 1, 120) || !text(r.bidderName, 1, 120) ||
        !['en', 'fr'].includes(r.language) || !Number.isInteger(r.desiredSlideCount) ||
        r.desiredSlideCount < 1 || r.desiredSlideCount > 60 || !text(r.templateVersion, 1, 80) ||
        !text(r.instructions, 0, 4000) || r.rfpArtifactId !== null) throw Error('Invalid proposal request');
  } else if (operation === 'list') {
    keys(input, ['limit', 'offset']);
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100 ||
        !Number.isInteger(input.offset) || input.offset < 0 || input.offset > 100000) throw Error('Invalid pagination');
  } else {
    keys(input, operation === 'get' ? ['proposalId'] : ['proposalId', 'idempotencyKey']);
    if (!uuid(input.proposalId) || (operation !== 'get' && !text(input.idempotencyKey, 8, 200))) throw Error('Invalid proposal identity');
  }
  return value;
}
