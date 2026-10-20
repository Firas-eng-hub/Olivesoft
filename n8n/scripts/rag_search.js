// Pure request/response contract; embedded verbatim in workflow 04 by export_codex_knowledge.js.
const ASSET_TYPES = ['cv', 'project', 'stack', 'client', 'tool'];
function validateSearch(e) {
  const input = e.input ?? {}, query = String(input.query ?? '').trim();
  const top_k = Number(input.top_k ?? 5), asset_type = input.asset_type ?? null;
  const strategy = input.strategy ?? 'dense';
  if (query.length < 4 || query.length > 1000 || ![5, 10].includes(top_k) ||
      asset_type !== null && !ASSET_TYPES.includes(asset_type) || !['dense', 'balanced', 'hybrid'].includes(strategy)) {
    throw Error('Invalid RAG search input');
  }
  // Keep the historical default envelope byte-for-byte compatible in its input fields.
  return {schema_version: 1, job_id: e.job_id ?? null, lead_id: e.lead_id ?? null, operation: 'rag_search',
    context: e.context ?? null, input: {query, top_k, asset_type, ...(input.strategy === undefined ? {} : {strategy})}, result: null, warnings: []};
}
function keywordsFor(query) {
  const words = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const stop = new Set(['the', 'and', 'for', 'with', 'les', 'des', 'une', 'dans', 'pour', 'avec', 'sur', 'aux', 'de', 'du', 'la', 'le', 'en']);
  const terms = [];
  for (let n = 1; n <= 3; n++) for (let i = 0; i + n <= words.length; i++) {
    if (!stop.has(words[i]) && words.slice(i, i+n).some(w => w.length >= 2)) terms.push(words.slice(i, i+n).join(' '));
  }
  return [...new Set(terms)].slice(0, 96);
}
function searchRequest(input, vector) {
  if (!Array.isArray(vector) || vector.length !== 768 || vector.some(v => !Number.isFinite(v))) throw Error('Invalid query embedding');
  const must = [{key: 'source', match: {value: 'supabase_storage'}}];
  if (input.asset_type) must.push({key: 'asset_type', match: {value: input.asset_type}});
  const base = {query: vector, filter: {must}, limit: input.top_k * 3, with_payload: true};
  if (input.strategy === 'balanced' && !input.asset_type) {
    // Batch queries use the same cosine space. Quotas are applied after document deduplication.
    return {suffix: '/batch', body: {searches: ASSET_TYPES.map(type => ({...base,
      filter: {must: [...must, {key: 'asset_type', match: {value: type}}]}}))}};
  }
  if (input.strategy === 'hybrid') {
    const keywords = keywordsFor(input.query);
    if (keywords.length) return {suffix: '', body: {
      prefetch: [{query: vector, filter: {must}, limit: 20},
        {query: vector, filter: {must: [...must, {key: 'keywords_norm', match: {any: keywords}}]}, limit: 20}],
      query: {fusion: 'rrf'}, limit: input.top_k * 3, with_payload: true,
    }};
  }
  return {suffix: '', body: base};
}
function searchResults(envelope, response) {
  const result = response.result;
  if (!result || response.status && response.status !== 'ok') throw Error('Invalid Qdrant search response');
  const points = Array.isArray(result) ? result.flatMap(r => r.points ?? []) : result.points ?? [];
  const docs = new Map();
  for (const point of points) {
    const p = point.payload ?? {}, score = Number(point.score);
    if (p.source !== 'supabase_storage' || !p.document_id || !p.source_bucket || !p.source_path ||
        !ASSET_TYPES.includes(p.asset_type) || !Number.isFinite(score) ||
        envelope.input.asset_type && p.asset_type !== envelope.input.asset_type) continue;
    const id = p.asset_type + ':' + p.document_id, previous = docs.get(id);
    if (!previous || score > previous.score) docs.set(id, {document_id: p.document_id, asset_type: p.asset_type,
      title: p.title ?? p.document_id, source_bucket: p.source_bucket, source_path: p.source_path,
      section: p.sections?.[0] ?? null, excerpt: String(p.text ?? '').slice(0, 1000), score});
  }
  const ranked = [...docs.values()].sort((a,b) => b.score-a.score || String(a.document_id).localeCompare(String(b.document_id)));
  let documents = ranked.slice(0, envelope.input.top_k);
  if (envelope.input.strategy === 'balanced' && !envelope.input.asset_type) {
    const quota = envelope.input.top_k / ASSET_TYPES.length, chosen = new Set();
    for (const type of ASSET_TYPES) for (const d of ranked.filter(d => d.asset_type === type).slice(0, quota)) chosen.add(d);
    for (const d of ranked) if (chosen.size < envelope.input.top_k) chosen.add(d);
    documents = [...chosen].sort((a,b) => b.score-a.score);
  }
  const warnings = documents.length ? [] : ['No indexed document matched the filters'];
  if (envelope.input.strategy === 'hybrid' && !keywordsFor(envelope.input.query).length) warnings.push('HYBRID_EMPTY_KEYWORDS_DENSE_FALLBACK');
  return {...envelope, result: {documents}, warnings};
}
module.exports = {ASSET_TYPES, validateSearch, keywordsFor, searchRequest, searchResults};
