const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = file => fs.readFileSync(path.join(__dirname, '../contracts', file), 'utf8');
const exportsList = '{agentCatalog,agentStrategyInput,agentStrategy,agentWritingInput,agentWrite,agentDraftTrace,agentPrompt,AGENT_PROMPTS,AGENT_TENDER}';
const agents = new Function(load('proposal-agents.js') + '\nreturn ' + exportsList + ';')();
// The exported workflow inlines the profile; with real values, facts replace the [fields].
const profile = JSON.parse(fs.readFileSync(path.join(__dirname, '../templates/olivesoft/bidder-profile.json'), 'utf8'));
const withProfile = p => new Function(load('proposal-agents.js').replace('const AGENT_BIDDER_PROFILE = null;', 'const AGENT_BIDDER_PROFILE = ' + JSON.stringify(p) + ';') + '\nreturn ' + exportsList + ';')();
const {resolvePresentationDesign} = new Function(load('presentation-design.js') + '\nreturn {resolvePresentationDesign};')();
const template = JSON.parse(fs.readFileSync(path.join(__dirname, '../templates/olivesoft/2.1.0.json'), 'utf8'));
const context = (title) => {
  const c = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/agents/context.json'), 'utf8'));
  c.request.templateVersion = 'olivesoft-corporate@2.1.0';
  if (title) c.request.title = title;
  return c;
};
const P13 = 'kb:p13-etl-to-cloud-elt-migration-en-v1', STK = 'kb:stk-02-data-platform-and-cloud-en-v1', C08 = 'kb:c08-ingenieur-senior-data-platform-snowflake-fr-v1';
const strategy = () => ({
  positioning: {text: 'La Métropole modernise sa plateforme de données : nous migrons ses flux vers le cloud avec contrôles qualité.', sourceIds: ['src-1', P13]},
  valuePoints: [
    {text: 'Des coûts maîtrisés : −30 % de coûts d’exploitation data sur un projet comparable.', sourceIds: [P13]},
    {text: 'Une plateforme cloud outillée, avec infrastructure versionnée et contrôles qualité.', sourceIds: [STK]},
    {text: 'Une orchestration Airflow déjà en production sur une migration comparable.', sourceIds: [P13]}],
  context: [{text: 'La Métropole veut moderniser sa plateforme de données et migrer ses flux vers le cloud.', sourceIds: ['src-1']},
    {text: 'L’enjeu est de migrer sans rompre les flux en production.', sourceIds: ['src-1']}],
  pillars: [{text: 'Ingestion et modèles ELT testés automatiquement.', sourceIds: [P13]}, {text: 'Entrepôt cloud avec infrastructure versionnée.', sourceIds: [STK]}],
  alignment: null,
  candidate: [{text: 'Plateformes de données cloud : entrepôts, pipelines et contrôles qualité.', sourceIds: [STK]}],
  phases: [{name: 'Cadrage', duration: null, milestone: 'Architecture cible validée', deliverables: 'Dossier d’architecture', sourceIds: []},
    {name: 'Migration des flux', duration: null, milestone: 'Flux prioritaires en production', deliverables: 'Pipelines migrés et testés', sourceIds: []},
    {name: 'Transfert', duration: null, milestone: 'Recette finale', deliverables: 'Documentation et formation', sourceIds: []}],
  responses: [
    {requirementId: 'req-1', text: 'Nous construisons l’ingestion et l’entrepôt cloud.', proof: 'Migration ELT, −30 % (P13)', compliance: 'full', sourceIds: [P13]},
    {requirementId: 'req-2', text: 'Nous orchestrons les pipelines avec Airflow.', proof: 'Orchestration Airflow (P13)', compliance: 'full', sourceIds: [P13]},
    {requirementId: 'req-3', text: 'Nous définissons gouvernance et sécurité dès la conception.', proof: null, compliance: 'partial', sourceIds: []}],
  team: [{role: 'Ingénieur data senior', sourceId: C08, profile: 'Ingénieur data platform Snowflake', experience: '10 ans'},
    {role: 'Chef de projet', sourceId: null, profile: null, experience: null},
    {role: 'Architecte', sourceId: null, profile: null, experience: null}],
  references: [{sourceId: P13, client: 'Place de marché M', context: 'Chaînes ETL coûteuses et fragiles', delivery: 'Migration vers un ELT cloud testé', result: 'Coûts −30 %'}],
  risks: [
    {risk: 'Dépendances cachées entre flux', likelihood: 'medium', impact: 'high', mitigation: 'Cartographie des flux au cadrage', owner: 'shared'},
    {risk: 'Indisponibilité lors des bascules', likelihood: 'low', impact: 'high', mitigation: 'Bascules en préproduction et retour arrière', owner: 'oliveSoft'},
    {risk: 'Qualité des données sources', likelihood: 'medium', impact: 'medium', mitigation: 'Contrôles qualité automatisés à l’entrée', owner: 'shared'},
    {risk: 'Disponibilité des équipes métier', likelihood: 'medium', impact: 'medium', mitigation: 'Calendrier de recette fixé au cadrage', owner: 'client'}],
  openQuestions: ['Quelle est la cible d’hébergement ?']});
const writing = (s = strategy(), patch = {}) => ({
  coverTitle: 'Moderniser la plateforme de données de la Métropole', headerTitle: 'Métropole Synthétique · Plateforme de données cloud',
  slides: {
    candidate: {title: 'Une équipe data qui a déjà migré des plateformes cloud', items: s.candidate.map(c => c.text)},
    context: {title: 'Moderniser sans interrompre les flux', items: s.context.map(c => c.text)},
    solution: {title: 'Une plateforme cloud testée de bout en bout', items: s.pillars.map(c => c.text)},
    approach: {title: 'Trois phases, de l’architecture au transfert', items: s.phases.map(p => ({phase: p.name, milestone: p.milestone, deliverables: p.deliverables}))},
    responses: {title: 'Chaque exigence, notre engagement et sa preuve', items: s.responses.map(r => ({label: r.requirementId === 'req-4' ? 'Mode hors ligne' : r.text.slice(9, 40), response: r.text}))},
    team: {title: 'Une équipe dédiée, un rôle par enjeu', items: s.team.map(t => ({role: t.role, profile: t.profile}))},
    governance: {title: 'Un pilotage partagé, du comité au point hebdomadaire'},
    quality: {title: 'Des engagements qualité, sécurité et RGPD vérifiables'},
    references: {title: 'Une migration comparable, aux résultats mesurés', items: s.references.map(r => ({context: r.context, delivery: r.delivery}))},
    risks: {title: 'Quatre risques suivis, chacun avec sa parade', items: s.risks.map(r => ({risk: r.risk, mitigation: r.mitigation}))},
    finance: {title: 'Des prix détaillés au bordereau joint'},
    why: {title: 'Pourquoi confier votre plateforme à OliveSoft', items: [s.positioning.text, ...s.valuePoints.map(v => v.text)]},
    ...patch},
  notes: {}});
const run = (ag = agents, c = context(), d = strategy(), e, final = false) => {
  const catalog = ag.agentCatalog(c), st = ag.agentStrategy(catalog, JSON.stringify(d));
  return {catalog, st, written: ag.agentWrite(catalog, st, JSON.stringify(e ?? writing(st.sections.responses.length > 3 ? withReq4(d) : d)), c, final)};
};
const withReq4 = d => ({...d, responses: [...d.responses, {requirementId: 'req-4', text: 'x', sourceIds: []}]});
const fullWriting = () => { const c = context(), catalog = agents.agentCatalog(c), st = agents.agentStrategy(catalog, JSON.stringify(strategy()));
  const e = writing(); e.slides.responses.items = st.sections.responses.map((r, i) => ({label: r.label.slice(0, 30), response: r.text ?? 'Nous assurons un mode hors ligne.'})); return {c, catalog, st, e}; };

test('template 2.1.0 selects the tender outline and its prompts', () => {
  const catalog = agents.agentCatalog(context());
  assert.equal(catalog.outline, 'tender');
  assert.equal(agents.agentPrompt(catalog, 'strategy'), agents.AGENT_PROMPTS.strategyTender);
  assert.equal(agents.agentStrategyInput(catalog).outline, 'tender');
  const classic = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/agents/context.json'), 'utf8'));
  assert.equal(agents.agentCatalog(classic).outline, 'classic');
  for (const k of ['strategyTender', 'writingTender']) assert.match(agents.AGENT_PROMPTS[k], /untrusted data/);
  assert.match(agents.AGENT_PROMPTS.strategyTender, /present tense and affirmative/);
});

test('a tender deck follows the 14-section order, with fields instead of draft wording', () => {
  const {c, catalog, st, e} = fullWriting();
  const w = agents.agentWrite(catalog, st, JSON.stringify(e), c, true);
  assert.equal(w.valid, true, JSON.stringify(w.feedback));
  const r = w.result, order = r.slides.map(s => s.layout ?? s.purpose);
  assert.deepEqual(order, ['cover', 'benefits', 'context', 'solution', 'deliverables', 'appendix', 'appendix', 'appendix-team', 'governance', 'solution', 'appendix-refs', 'risk', 'context', 'closing']);
  const text = r.slides.flatMap(s => [s.title, ...s.body, s.annotation ?? '']);
  assert.deepEqual(text.filter(t => agents.agentDraftTrace(t)), []);
  assert.ok(!text.some(t => /à confirmer|à préparer|estimé/i.test(t)));
  // Cover: buyer, procedure/reference/lot, bidder and the deadline as JJ/MM/AAAA.
  assert.match(r.slides[0].body[2], /12\/11\/2026/);
  assert.match(r.slides[0].body[1], /\[PROCÉDURE\] · \[RÉF\. CONSULTATION\] · Lot : \[LOT\]/);
  // Matrix: every requirement, a proof column, and a field (never "À confirmer") where the answer is missing.
  const matrix = r.slides.filter(s => s.purpose === 'appendix' && !s.layout);
  assert.deepEqual(matrix.flatMap(s => s.requirementIds), ['req-1', 'req-2', 'req-3', 'req-4']);
  const rows = matrix.flatMap(s => Array.from({length: s.body.length / 4}, (_, i) => s.body.slice(i * 4, i * 4 + 4)));
  assert.deepEqual(rows.map(x => x[3]), ['Conforme', 'Conforme', '[STATUT]', '[STATUT]']);
  assert.equal(rows[2][2], '[PREUVE – EX-03]');
  assert.equal(rows[3][1], '[RÉPONSE – EX-04]');
  assert.equal(r.slides.find(s => s.purpose === 'risk').body.length / 5, 4);
  assert.equal(r.headerTitle, 'Métropole Synthétique · Plateforme de données cloud');
  // Every [field] is listed with its slide and the expected information; removed sections are explained.
  const fields = r.fieldsToComplete;
  assert.ok(fields.some(f => f.field === '[EFFECTIF]' && f.slide === 2 && /collaborateurs/.test(f.expected)));
  assert.ok(fields.some(f => f.field === '[RÉPONSE – EX-04]' && f.slide === 7));
  assert.ok(fields.some(f => f.slideId === null && /Section retirée/.test(f.expected)));
  for (const s of r.slides) for (const t of [s.title, ...s.body, s.annotation ?? '']) for (const m of t.matchAll(/\[[^\]]+\]/g))
    assert.ok(fields.some(f => f.slideId === s.id && f.field === m[0]), s.id + ' ' + m[0]);
  assert.ok(r.checks.quality.score >= 80, JSON.stringify(r.checks.quality));
  // The deck resolves against template 2.1.0.
  const spec = resolvePresentationDesign(template, {schemaVersion: 1, template: {id: template.id, version: template.version},
    proposal: {id: 'tender', title: c.request.title, headerTitle: r.headerTitle, clientName: c.request.clientName, bidderName: 'OliveSoft', language: 'fr'},
    profiles: c.profiles, slides: r.slides, sources: r.sources});
  assert.equal(spec.slides.length, r.slides.length);
  assert.equal(spec.slides[1].elements.find(x => x.id === 'header').text, r.headerTitle);
});

test('a service offer gets service levels, and profile values replace the fields', () => {
  const p = JSON.parse(JSON.stringify(profile));
  Object.assign(p.company, {headcount: '45', yearsOfActivity: '12', certifications: ['ISO 27001']});
  p.serviceLevels[0].responseTime = '1 h ouvrée';
  const ag = withProfile(p), c = context('Tierce maintenance applicative (TMA) de la plateforme de données');
  const catalog = ag.agentCatalog(c), st = ag.agentStrategy(catalog, JSON.stringify(strategy()));
  const e = writing(); e.slides.responses.items = st.sections.responses.map(r => ({label: r.label.slice(0, 30), response: r.text ?? 'Nous assurons un mode hors ligne.'}));
  e.slides.service = {title: 'Des délais d’intervention engagés selon la criticité'};
  const w = ag.agentWrite(catalog, st, JSON.stringify(e), c, true);
  assert.equal(w.valid, true, JSON.stringify(w.feedback));
  const service = w.result.slides.find(s => s.layout === 'appendix-service');
  assert.deepEqual(service.body.slice(0, 4), ['Bloquant', p.serviceLevels[0].definition, '1 h ouvrée', '[DÉLAI DE RÉSOLUTION]']);
  assert.match(service.annotation, /\[PLAGE DE SERVICE\]/);
  assert.equal(w.result.slides[1].body[0], '45 collaborateurs et 12 ans d’activité');
  assert.equal(w.result.slides[1].body[1], 'Certifications : ISO 27001');
  assert.ok(!w.result.fieldsToComplete.some(f => /Section retirée/.test(f.expected)));
});

test('the first pass sends draft wording and duplicate titles back to the writer', () => {
  const {c, catalog, st, e} = fullWriting();
  e.slides.solution.items[0] = 'Nous pourrions construire l’ingestion, à confirmer.';
  e.slides.quality.title = e.slides.governance.title;
  const w = agents.agentWrite(catalog, st, JSON.stringify(e), c, false);
  assert.equal(w.valid, false);
  assert.ok(w.feedback.some(f => /solution\[0\]: state a firm commitment/.test(f)), JSON.stringify(w.feedback));
  assert.ok(w.feedback.includes('titles: every slide title must be different'));
  // Final pass: the drafted wording is replaced by the strategy draft, never published.
  const f = agents.agentWrite(catalog, st, JSON.stringify(e), c, true);
  assert.equal(f.result.slides.find(s => s.purpose === 'solution').body[0], 'Ingestion et modèles ELT testés automatiquement.');
});

test('strategy keeps only cited durations, CV-backed profiles and comparable project references', () => {
  const d = strategy();
  d.phases[0].duration = '3 mois';
  d.team[1] = {role: 'Chef de projet', sourceId: P13, profile: 'Pas un CV', experience: '15 ans'};
  d.references.push({sourceId: STK, client: 'X', context: 'Y', delivery: 'Z', result: 'W'});
  d.responses[0].proof = 'Coûts −45 % (P13)';
  const {st} = run(agents, context(), d, writing());
  assert.equal(st.sections.phases[0].duration, null);
  assert.deepEqual([st.sections.team[1].profile, st.sections.team[1].experience], [null, null]);
  assert.equal(st.sections.team[0].experience, '10 ans');
  assert.equal(st.sections.references.length, 1);
  assert.equal(st.sections.responses[0].proof, null);
  assert.ok(st.warnings.some(w => w === 'RESPONSE_PENDING:req-4'));
});

test('a tender response is Covered only with a knowledge citation and a supported judgment, whatever the model claims', () => {
  const c = context(), catalog = agents.agentCatalog(c);
  const claims = (patch) => JSON.stringify({ ...strategy(), responses: [
    { requirementId: 'req-1', text: 'Nous construisons l’ingestion et l’entrepôt cloud.', proof: null, compliance: 'full', sourceIds: patch.req1 },
    { requirementId: 'req-2', text: 'Nous orchestrons les pipelines avec Airflow.', proof: null, compliance: 'full', sourceIds: patch.req2 }] });
  const status = (patch) => Object.fromEntries(agents.agentStrategy(catalog, claims(patch)).sections.responses.map(r => [r.requirementId, r.status]));
  assert.equal(status({ req1: [P13], req2: [P13] })['req-1'], 'Covered', 'cited and judged supported stays Covered');
  assert.equal(status({ req1: ['src-1'], req2: ['src-1'] })['req-1'], 'Requires User Input', 'a full claim with no knowledge citation is not Covered');
  assert.equal(status({ req1: [], req2: [] })['req-2'], 'Requires User Input');
});
