const test = require('node:test');
const assert = require('node:assert/strict');
const { load, n8nServer, UpstreamError } = require('./dashboard_loader.cjs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const overview = load('lib/n8n-overview.ts');
const Panel = load('components/ProspectResearchPanel.tsx').default;
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const REPORT = 'https://www.cnfcpp.tn/rapport-2024';
const cite = (field, claim, excerpt, url = REPORT) => ({ url, title: 'Rapport annuel 2024', claim, excerpt, field, retrieved_at: '2026-10-20T08:00:00Z' });
// Fixtures shaped like the latest prospect row workflow 08 returns (to_jsonb of public.prospects, migration 025).
const complete = {
  org_name: 'CNFCPP', sector: 'Public vocational training', partial: false, retrieved_at: '2026-10-20T08:00:00Z', research: { tool_calls: 4, filled_fields: 5 },
  revenue_range: { min: 12500000, max: 12500000, currency: 'TND', year: 2024, basis: 'annual_budget', source_url: REPORT },
  evidence: [cite('sector', 'Public vocational training body', 'établissement public de formation professionnelle'),
    cite('revenue_estimate', 'Annual budget 2024', "Le budget annuel 2024 du CNFCPP s'élève à 12,5 millions de dinars"),
    cite('past_projects', 'Moodle rollout', 'le CNFCPP a déployé une plateforme e-learning Moodle', 'https://www.cnfcpp.tn/projets'),
    cite('partners', 'Telecom partner', 'avec le partenaire Tunisie Télécom pour la connectivité', 'https://www.cnfcpp.tn/projets'),
    cite('domain_needs', 'Digital skills plan', 'le plan 2025 vise la digitalisation des formations continues')],
  projects: [{ name: 'Moodle e-learning platform', year: 2023, description: 'E-learning rollout', source_urls: ['https://www.cnfcpp.tn/projets'] }],
  partners: [{ name: 'Tunisie Télécom', role: 'Connectivity partner', source_urls: ['https://www.cnfcpp.tn/projets'] }],
  needs: [{ need: 'Digitalise continuing training', source: 'public', source_urls: [REPORT] }, { need: 'LMS integration', source: 'tender' }],
  warnings: [],
};
const partial = { org_name: 'Agence publique K', sector: 'Public administration', partial: true, retrieved_at: '2026-10-20T08:00:00Z', research: { tool_calls: 3 },
  evidence: [cite('sector', 'Public agency', 'Agence publique K est un établissement public administratif', 'https://agence-k.example.fr/a-propos')],
  revenue_range: null, projects: [], partners: [], needs: [{ need: 'API management', source: 'tender' }],
  warnings: ['Revenue or annual budget unknown', 'No sourced past project', 'No sourced partner'] };
const zero = { org_name: 'Régie Inconnue', sector: null, partial: true, retrieved_at: '2026-10-20T08:00:00Z', research: { tool_calls: 2 }, evidence: [], revenue_range: null,
  projects: [], partners: [], needs: [], warnings: ['Search tools returned no public result', 'Sector unknown', 'Revenue or annual budget unknown'] };

test('prospect mapping keeps only cited facts and coherent sourced revenue', () => {
  const p = overview.mapProspect(complete);
  assert.equal(p.sector, 'Public vocational training');
  assert.deepEqual(p.revenue, { min: 12500000, max: 12500000, currency: 'TND', year: 2024, basis: 'annual_budget', sourceUrl: REPORT });
  assert.equal(p.citations.length, 5);
  assert.equal(p.projects[0].year, 2023);
  assert.deepEqual(p.needs.map((n) => n.source), ['public', 'tender']);
  assert.equal(p.partial, false);
  assert.equal(p.toolCalls, 4);
  // Uncited, insecure or incoherent data never reaches the panel.
  const dirty = overview.mapProspect({ ...complete,
    evidence: [...complete.evidence, cite('partners', 'Insecure', 'an insecure source must never be shown', 'http://insecure.example.org'), cite('partners', 'Short', 'short')],
    partners: [...complete.partners, { name: 'Invented Corp', source_urls: ['https://invented.example.org'] }, { name: 'Insecure partner', source_urls: ['http://insecure.example.org'] }],
    revenue_range: { ...complete.revenue_range, source_url: 'https://elsewhere.example.org' } });
  assert.deepEqual(dirty.partners.map((x) => x.name), ['Tunisie Télécom']);
  assert.equal(dirty.revenue, null);
  assert.equal(dirty.citations.length, 5);
  assert.equal(overview.mapProspect({ ...complete, revenue_range: { ...complete.revenue_range, min: 20, max: 10 } }).revenue, null);
  assert.equal(overview.mapProspect(null), null);
  assert.equal(overview.mapProspect({}), null);
});

test('lead mapping is backward compatible and adds prospect and draft', () => {
  const lead = overview.mapLead({ id: ID, title: 'Plateforme', status: 'matched', extracted: { requirements: ['A'] }, raw_payload: { organization: 'CNFCPP' }, prospect: complete,
    draft: { proposal_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', state: 'running', stage: 'content', language: 'fr' } });
  assert.equal(lead.prospect.sector, 'Public vocational training');
  assert.equal(lead.draft.state, 'running');
  assert.equal(lead.proposal, null);
  const legacy = overview.mapLead({ id: ID, title: 'Plateforme', status: 'matched', extracted: {}, raw_payload: {} });
  assert.equal(legacy.prospect, null);
  assert.equal(legacy.draft, null);
  const jobs = overview.mapJobsResponse({ items: [{ id: 'j1', lead_id: ID, operation: 'draft', state: 'completed' }, { id: 'j2', lead_id: ID, operation: 'research', state: 'queued' }, { id: 'j3', lead_id: ID, operation: 'weird', state: 'queued' }] });
  assert.deepEqual(jobs.map((j) => j.operation), ['draft', 'research', 'intake']);
});

const render = (prospect, extra = {}) => renderToStaticMarkup(React.createElement(Panel, { prospect, organization: 'Buyer', stage: 'matched', onRefresh: () => {}, ...extra }));
test('research panel renders complete, partial, zero-result and missing research explicitly', () => {
  const full = render(overview.mapProspect(complete));
  assert.match(full, /data-research-state="complete"/);
  assert.match(full, /Public vocational training/);
  assert.match(full, /12\.5M TND · annual budget 2024 <a class="research-cite" href="https:\/\/www\.cnfcpp\.tn\/rapport-2024"/);
  assert.match(full, /Moodle e-learning platform<\/strong> \(2023\)/);
  assert.match(full, /Tunisie Télécom/);
  assert.match(full, /from the tender/);
  assert.match(full, /4 tool calls · 5 citations/);
  assert.equal((full.match(/class="requirement-evidence"/g) ?? []).length, 5);
  assert.doesNotMatch(full, /Research warnings/);
  const part = render(overview.mapProspect(partial));
  assert.match(part, /data-research-state="partial"/);
  assert.match(part, /Partial research: 1 of 5 fields found/);
  assert.match(part, /Unknown: no published figure found/);
  assert.match(part, /None found in public sources/);
  assert.match(part, /Research warnings/);
  const none = render(overview.mapProspect(zero));
  assert.match(none, /data-research-state="empty"/);
  assert.match(none, /No organisation-specific public source was found\. Nothing below is inferred\./);
  assert.match(none, /Sector<\/dt><dd><span class="research-unknown">Unknown<\/span>/);
  assert.match(none, /Search tools returned no public result/);
  assert.match(render(null), /No public research is stored for this buyer yet/);
  assert.match(render(null, { stage: 'detected' }), /disabled=""/);
  assert.match(render(overview.mapProspect(partial), { refreshing: true }), /Research queued/);
  assert.doesNotMatch(render(overview.mapProspect(partial), { onRefresh: undefined }), /Refresh research/);
});

const researchRoute = (opts) => load('app/api/leads/[id]/research/route.ts', { '@/lib/n8n-server': n8nServer(opts) }).POST;
const params = (id = ID) => ({ params: Promise.resolve({ id }) });
const post = (key = 'refresh-click-0001') => new Request(`https://dashboard.example.test/api/leads/${ID}/research`, { method: 'POST', headers: { 'idempotency-key': key } });

test('Refresh research queues exactly one n8n action and returns 202', async () => {
  const calls = [];
  const response = await researchRoute({ request: async (origin, key, endpoint, init) => { calls.push({ key, endpoint, body: JSON.parse(init.body) }); return { job_id: 'job-1', status: 'queued', existing: false }; } })(post(), params());
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { jobId: 'job-1', status: 'queued', existing: false });
  assert.deepEqual(calls, [{ key: 'server-only-key', endpoint: 'olivesoft/v1/actions/research', body: { lead_id: ID, idempotency_key: 'refresh-click-0001' } }]);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('Refresh research fails closed and gives actionable errors', async () => {
  const never = async () => { throw Error('must not call n8n'); };
  assert.equal((await researchRoute({ configured: false, request: never })(post(), params())).status, 503);
  assert.equal((await researchRoute({ authorized: false, request: never })(post(), params())).status, 401);
  assert.equal((await researchRoute({ request: never })(post(), params('not-a-uuid'))).status, 400);
  assert.equal((await researchRoute({ request: never })(post('bad key!'), params())).status, 400);
  const conflict = await researchRoute({ request: async () => { throw new UpstreamError(409); } })(post(), params());
  assert.equal(conflict.status, 409);
  assert.match((await conflict.json()).error, /detected and queued/);
  const down = await researchRoute({ request: async () => { throw new UpstreamError(500); } })(post(), params());
  assert.equal(down.status, 502);
  assert.doesNotMatch(JSON.stringify(await down.json()), /internal detail/);
  assert.equal((await researchRoute({ request: async () => ({ unexpected: true }) })(post(), params())).status, 502);
});

test('draft retry and draft download use the draft, never the accepted proposal', async () => {
  const draftRoute = (request) => load('app/api/leads/[id]/draft/route.ts', { '@/lib/n8n-server': n8nServer({ request }) }).POST;
  let sent;
  const ok = await draftRoute(async (o, k, endpoint, init) => { sent = { endpoint, body: JSON.parse(init.body) }; return { job_id: 'job-2', status: 'queued' }; })(post('draft-retry-0001'), params());
  assert.equal(ok.status, 202);
  assert.equal(sent.endpoint, 'olivesoft/v1/actions/draft/retry');
  assert.equal((await draftRoute(async () => { throw new UpstreamError(409); })(post('draft-retry-0002'), params())).status, 409);
  const proxied = [];
  const proposalRoute = load('app/api/leads/[id]/proposal/route.ts', {
    '@/lib/n8n-server': n8nServer({ request: async () => ({ proposal: { state: 'failed' }, draft: { state: 'ready', proposal_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pdf_artifact_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } }) }),
    '@/lib/proposal-workflow-proxy': { proposalWorkflowProxy: async (req) => { proxied.push(req.url); return new Response('pdf', { status: 200 }); } },
  });
  const get = (q) => proposalRoute.GET(new Request(`https://dashboard.example.test/api/leads/${ID}/proposal?${q}`), params());
  assert.equal((await get('kind=pdf&variant=draft')).status, 200);
  assert.match(proxied[0], /proposalId=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb&artifactId=cccccccc/);
  assert.equal((await get('kind=pdf')).status, 404, 'accepted proposal not ready');
});
