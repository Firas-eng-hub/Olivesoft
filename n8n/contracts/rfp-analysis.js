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
  const suspicious = /ignore.{0,40}(?:instructions?|previous|above)|system\s*(?:prompt|message|:)|developer\s*(?:message|:)|reveal.{0,40}(?:secret|token|password)|exfiltrat|https?:\/\/\S{1,200}.{0,100}(?:send|token)|(?:send|upload).{0,40}(?:secret|token|password)|ignor(?:ez|er).{0,40}instructions|<\/?(?:system|assistant|tool)>/i;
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

// ---------- Tender file intake (17 POST /tenders/file, H1) ----------
// A PDF, DOCX or TXT tender (<= 10 MB) becomes an intake lead. Extension, MIME type and file signature must agree;
// image-only PDFs are refused with OCR_REQUIRED. The file text is data only, never instructions.
const TENDER_FILE_MAX = 10 * 1024 * 1024;
const TENDER_FILE_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};
function tenderFileKind(filename, contentType, bytes) {
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(String(filename ?? '')) ?? [])[1]?.toLowerCase();
  const mime = String(contentType ?? '').split(';')[0].trim().toLowerCase();
  if (!TENDER_FILE_TYPES[ext] || TENDER_FILE_TYPES[ext] !== mime) throw Error('UNSUPPORTED_FILE');
  if (!bytes.length || bytes.length > TENDER_FILE_MAX) throw Error('FILE_SIZE');
  const head = bytes.subarray(0, 8).toString('latin1'), tail = bytes.subarray(Math.max(0, bytes.length - 2048)).toString('latin1');
  if (ext === 'pdf' && (!head.startsWith('%PDF-') || !tail.includes('%%EOF'))) throw Error('INVALID_FILE');
  if (ext === 'docx') {
    // A DOCX is a ZIP whose entry names are stored in clear: it must hold the Word body and the content types.
    const names = bytes.toString('latin1');
    if (!head.startsWith('PK\x03\x04') || !names.includes('word/document.xml') || !names.includes('[Content_Types].xml')) throw Error('INVALID_FILE');
  }
  if (ext === 'txt') {
    const text = bytes.toString('utf8');
    if (!bytes.equals(Buffer.from(text, 'utf8')) || /\x00/.test(text) || /^\s*(?:%PDF-|PK\x03\x04)/.test(text)) throw Error('INVALID_FILE');
  }
  return ext;
}
// Metadata travels as base64url JSON in x-tender-meta (header-safe for accents). Limits match queue_tender_intake.
function validateTenderFile(headers, bytes) {
  const key = String(headers['idempotency-key'] ?? '');
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(key)) throw Error('INVALID_METADATA');
  const filename = String(headers['x-tender-filename'] ?? '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,115}\.(?:pdf|docx|txt)$/i.test(filename)) throw Error('UNSUPPORTED_FILE');
  const kind = tenderFileKind(filename, headers['content-type'], bytes);
  let meta;
  try { meta = JSON.parse(Buffer.from(String(headers['x-tender-meta'] ?? ''), 'base64url').toString('utf8')); } catch { throw Error('INVALID_METADATA'); }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw Error('INVALID_METADATA');
  const title = String(meta.title ?? '').trim(), organization = String(meta.organization ?? '').trim();
  const summary = String(meta.summary ?? '').trim(), deadline = String(meta.deadline ?? '').trim();
  if (title.length < 4 || title.length > 100 || organization.length < 2 || organization.length > 80 || summary.length > 700 ||
      (deadline && !(/^\d{4}-\d{2}-\d{2}$/.test(deadline) && new Date(deadline + 'T00:00:00Z').toISOString().slice(0, 10) === deadline))) throw Error('INVALID_METADATA');
  return { kind, key, filename, meta: { title, organization, summary, deadline: deadline || null } };
}
// Text extracted by n8n (Extract From File for PDF, word/document.xml for DOCX). Too few letters means a scan.
function assessTenderText(kind, text, pages) {
  const clean = String(text ?? '').replace(/\u0000/g, '').replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  const letters = (clean.match(/\p{L}/gu) ?? []).length;
  if (kind === 'pdf' && letters < Math.max(200, 40 * Math.max(1, Number(pages) || 1))) throw Error('OCR_REQUIRED');
  if (letters < 40) throw Error('EMPTY_TEXT');
  return clean.slice(0, 400000);
}
// Same quote rule as the scan (14): a requirement is kept only when its quote is verbatim in the file text.
function validateTenderExtraction(text, meta, answer, file) {
  let out = {};
  try { out = JSON.parse(String(answer ?? '{}')) ?? {}; } catch { out = {}; }
  const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase(), body = norm(text);
  const KINDS = ['skill', 'technology', 'deliverable', 'certification', 'staffing', 'reference', 'other'], seen = new Set();
  const requirements = (Array.isArray(out.requirements) ? out.requirements : []).flatMap(r => {
    if (!r || typeof r !== 'object') return [];
    const label = String(r.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 300), quote = String(r.quote ?? '').replace(/\s+/g, ' ').trim();
    if (label.length < 4 || quote.length < 4 || quote.length > 500 || !body.includes(norm(quote)) || seen.has(norm(label))) return [];
    seen.add(norm(label));
    return [{ label, quote, mandatory: r.mandatory === true, kind: KINDS.includes(r.kind) ? r.kind : 'other' }];
  }).slice(0, 15);
  const date = String(out.deadline ?? '').slice(0, 10);
  const deadline = meta.deadline ?? (/^\d{4}-\d{2}-\d{2}$/.test(date) && String(text).includes(date) ? date : null);
  const summary = (meta.summary.length >= 12 ? meta.summary : String(text).replace(/\s+/g, ' ').trim().slice(0, 600)).slice(0, 700);
  const warnings = [];
  if ((out.requirements?.length ?? 0) > requirements.length) warnings.push('Requirements without a verbatim quote were dropped');
  if (!meta.deadline && !deadline) warnings.push('No submission deadline found');
  if (out.it_relevant === false) warnings.push('The model judged this tender not IT-related; review before matching');
  if (!requirements.length) return { ok: false, code: 'MISSING_REQUIREMENTS', warnings };
  return { ok: true, warnings, input: { title: meta.title, organization: meta.organization, summary, requirements, deadline, source: 'manual',
    language: /^[a-z]{2}$/.test(String(out.language ?? '')) ? out.language : null,
    source_file: { name: file.filename, kind: file.kind, bytes: file.bytes, sha256: file.sha256 },
    extraction_evidence: requirements.map(r => ({ quote: r.quote, source_file: file.filename })) } };
}
// end of rfp-analysis contract
