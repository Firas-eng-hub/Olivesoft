// Import-free deterministic analysis service, embedded verbatim in n8n.
// Uploaded text is data only: no model, tools, network, eval or document-driven routing.
function validateRfpUpload(headers, bytes) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(headers['x-proposal-id'] || '') ||
      !/^[A-Za-z0-9_-]{8,120}$/.test(headers['idempotency-key'] || '')) throw Error('INVALID_IDENTITY');
  if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,115}\.txt$/i.test(headers['x-rfp-filename'] || '') ||
      !/^text\/plain(?:;\s*charset=utf-8)?$/i.test(headers['content-type'] || '')) throw Error('UNSUPPORTED_FILE');
  if (!bytes.length || bytes.length > 262144) throw Error('FILE_SIZE');
  const text = bytes.toString('utf8');
  // Round-trip rejects malformed UTF-8 rather than silently replacing bytes.
  if (!bytes.equals(Buffer.from(text, 'utf8')) || /[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(text) ||
      /^\s*(?:%PDF-|PK\x03\x04|<!doctype|<html|\{\\rtf)/i.test(text)) throw Error('INVALID_TEXT');
  if (!text.trim()) throw Error('EMPTY_TEXT');
  return { proposalId: headers['x-proposal-id'].toLowerCase(), key: headers['idempotency-key'],
    filename: headers['x-rfp-filename'], text };
}

function analyzeRfp(text, artifactId, retrievedAt) {
  if (typeof text !== 'string' || text.length > 262144 || !text.trim()) throw Error('INVALID_TEXT');
  const headingKinds = [
    ['objectives', /^(?:objectives?|goals?|purpose|objectifs?|objet)$/i],
    ['technical', /^(?:technical(?: requirements)?|exigences techniques|specifications techniques)$/i],
    ['requirements', /^(?:mandatory(?: requirements)?|requirements?|exigences(?: obligatoires)?|obligations)$/i],
    ['evaluationCriteria', /^(?:evaluation(?: criteria)?|award criteria|crit[eè]res (?:d['’ ]?[eé]valuation|d['’ ]?attribution))$/i],
    ['dates', /^(?:dates?|deadlines?|submission deadline|date limite|calendrier|[eé]ch[eé]ances?)$/i],
    ['deliverables', /^(?:deliverables?|livrables?)$/i],
    ['constraints', /^(?:constraints?|contraintes?|budget|commercial(?: requirements)?|administrative(?: requirements)?)$/i],
  ];
  const normalizeHeading = s => s.replace(/^\s*(?:#{1,6}\s*|\d+(?:\.\d+)*[.)]?\s+)/, '').replace(/:\s*$/, '').trim();
  const kindOf = s => headingKinds.find(([, re]) => re.test(normalizeHeading(s)))?.[0];
  const suspicious = /ignore.{0,40}(?:instructions?|previous|above)|system\s*(?:prompt|message|:)|developer\s*(?:message|:)|reveal.{0,40}(?:secret|token|password)|exfiltrat|https?:\/\/\S+.*(?:send|token)|(?:send|upload).{0,40}(?:secret|token|password)|ignor(?:ez|er).{0,40}instructions|<\/?(?:system|assistant|tool)>/i;
  const sources = [], requirements = [], facts = [], unclassifiedSourceIds = [], quarantinedSourceIds = [];
  const unknowns = [], warnings = ['Conservative section-based extraction; human review required. Unclassified text is retained.'];
  let section = 'Unlabelled', kind = null, page = 1, line = 0;
  const hasPages = text.includes('\f');
  const parts = text.split(/(\f)|\r\n|\n|\r/).filter(s => s !== undefined);
  if (parts.length > 4000) throw Error('TOO_MANY_LINES');
  for (const raw of parts) {
    if (raw === '\f') { page++; line = 0; continue; }
    line++;
    if (!raw.trim()) continue;
    if (raw.length > 4000) throw Error('LINE_TOO_LONG');
    const isSuspicious = suspicious.test(raw);
    const heading = !isSuspicious && kindOf(raw);
    if (heading) { kind = heading; section = raw.trim(); continue; }
    // Other explicit headings end the preceding recognized section.
    if (!isSuspicious && (/^\s*#{1,6}\s+/.test(raw) || /^\s*\d+(?:\.\d+)*[.)]?\s+[^:]{1,100}:\s*$/.test(raw))) {
      section = raw.trim(); kind = null; continue;
    }
    const id = `src-${sources.length + 1}`;
    sources.push({ id, url: null, documentId: artifactId, page: hasPages ? page : null,
      section, lineStart: line, lineEnd: line, excerpt: raw, retrievedAt });
    if (isSuspicious) { quarantinedSourceIds.push(id); continue; }
    let factKind = kind;
    const labelled = raw.match(/^\s*(?:[-*]\s*)?([^:]{1,60}):\s*(.+)$/);
    if (labelled && kindOf(labelled[1])) factKind = kindOf(labelled[1]);
    const mandatory = /\b(?:must|shall|mandatory|required|obligatoire|doit|doivent)\b/i.test(raw) ||
      (factKind === 'requirements' && /mandatory|obligatoire/i.test(labelled?.[1] ?? section));
    if (['technical', 'requirements'].includes(factKind) || mandatory) {
      requirements.push({ id: `req-${requirements.length + 1}`, text: raw, mandatory: mandatory ? true : /\b(?:optional|optionnel|facultatif)\b/i.test(raw) ? false : null,
        category: factKind === 'technical' ? 'technical' : /\b(?:price|budget|payment|prix|paiement)\b/i.test(raw) ? 'commercial' : /\b(?:submit|submission|certificat|soumission)\b/i.test(raw) ? 'administrative' : 'other', sourceIds: [id] });
    }
    if (['objectives','evaluationCriteria','dates','deliverables','constraints'].includes(factKind)) {
      facts.push({ kind: factKind, text: raw, sourceIds: [id] });
    } else if (!['technical','requirements'].includes(factKind) && !mandatory) unclassifiedSourceIds.push(id);
    if (/\b(?:TBD|TBC|unknown|not specified|to be confirmed|[aà] confirmer|non pr[eé]cis[eé])\b/i.test(raw)) unknowns.push(`Unresolved source fact: ${id}`);
  }
  const byKind = k => facts.filter(f => f.kind === k).map(f => f.text);
  // Normalize only a single explicitly labelled, valid ISO submission deadline.
  const deadlineFacts = facts.filter(f => f.kind === 'dates' && /submission deadline|date limite|^\s*deadline\s*:/i.test(f.text));
  const dates = deadlineFacts.flatMap(f => f.text.match(/\b\d{4}-\d{2}-\d{2}\b/g) || []);
  const unique = [...new Set(dates)];
  const date = unique.length === 1 && !deadlineFacts.some(f => /TBD|TBC|confirmer|unknown/i.test(f.text)) ? unique[0] : null;
  const deadline = date && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date ? date : null;
  if (!deadline) unknowns.push('Submission deadline is missing, ambiguous or not an explicit ISO date.');
  unknowns.push('Budget amount/currency is not normalized; confirm from source or with the user.');
  for (const k of ['objectives','evaluationCriteria','deliverables','constraints']) if (!byKind(k).length) unknowns.push(`${k} not explicitly identified.`);
  if (!requirements.length) unknowns.push('No requirements identified; review original document.');
  if (requirements.some(r => r.mandatory === null)) unknowns.push('Some requirement obligation levels are unspecified.');
  if (unclassifiedSourceIds.length) warnings.push('Unclassified source lines require human review.');
  if (quarantinedSourceIds.length) warnings.push('Potential embedded instructions quarantined for human review.');
  return { schemaVersion: 1, sourceArtifactId: artifactId, method: 'conservative-sections-v1',
    requirements, objectives: byKind('objectives'), evaluationCriteria: byKind('evaluationCriteria'),
    dates: byKind('dates'), deliverables: byKind('deliverables'), constraints: byKind('constraints'),
    deadline, budget: null, sources, facts, unknowns, warnings, unclassifiedSourceIds, quarantinedSourceIds,
    responseMapping: requirements.map(r => ({ requirementId: r.id, sourceIds: r.sourceIds,
      status: 'Requires User Input', response: null, slideIds: [], note: 'Response not assessed in Phase 2.' })) };
}
