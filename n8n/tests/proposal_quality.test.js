const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../contracts/proposal-agents.js'), 'utf8');
const {agentQuality, agentAnglicisms, agentTitleCount} = new Function(source + '\nreturn {agentQuality,agentAnglicisms,agentTitleCount};')();
const live = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/agents/live-run-crm.json'), 'utf8'));
const score = run => agentQuality(run.result, {language: run.language, clientName: run.client, corpus: run.offerTerms.join('\n')});

test('the degraded live run 7e72f645 scores low for the reasons seen in the deck', () => {
  const q = score(live());
  assert.ok(q.score < 30, String(q.score));
  assert.equal(q.metrics.pendingResponses, 7);
  assert.equal(q.metrics.riskSlide, false);
  assert.equal(q.metrics.duplicateTitles, 2);
  assert.equal(q.metrics.countMismatch, 2);
  assert.deepEqual(q.metrics.anglicisms, ['customer 360', 'journey', 'business', 'reporting']);
});

test('anglicisms used by the offer itself are allowed', () => {
  assert.deepEqual(agentAnglicisms('Un tableau de bord et du marketing automation.', 'marketing automation avancé'), []);
  assert.deepEqual(agentAnglicisms('Des dashboards et des journeys.', ''), ['journey', 'dashboard']);
});

test('title counts are read in French and English', () => {
  assert.equal(agentTitleCount('Quatre briques pour couvrir le besoin'), 4);
  assert.equal(agentTitleCount('Three risks, each mitigated'), 3);
  assert.equal(agentTitleCount('Une démarche du cadrage à la recette'), null);
  assert.equal(agentTitleCount('Chaque exigence et la preuve associée (2/2)'), null);
  assert.equal(agentTitleCount('Trois exigences couvertes (1/3)'), 3);
});

test('fixing the live deck problems raises the score', () => {
  const run = live(), s = run.result.slides;
  run.result.warnings = [];
  s.filter(x => x.purpose === 'appendix').forEach((x, i, all) => {
    x.title = `Exigences du musée couvertes (${i + 1}/${all.length})`;
    x.body = x.body.map((b, j) => j % 3 === 1 ? 'Segmentation et audiences livrées sur un projet comparable.' : b);
  });
  s.find(x => x.purpose === 'solution').title = 'Les briques qui centralisent vos données visiteurs';
  s.find(x => x.purpose === 'methodology').title = 'Une démarche du cadrage à la maintenance';
  s.find(x => x.purpose === 'executive').body[0] = 'Le Musée Exemple veut unifier ses contacts billetterie et mesurer ses campagnes.';
  s.splice(10, 0, {purpose: 'risk', title: 'Des risques suivis avec le musée', body: ['Sources hétérogènes', 'moyen / élevé', 'Cartographie au cadrage', 'Conjoint'], sourceIds: [], evidence: []});
  for (const x of s) x.body = x.body.map(b => b.replace(/Customer 360/g, 'Vue client unifiée').replace(/Journey Builder/g, 'parcours').replace(/Business Intelligence/g, 'Informatique décisionnelle').replace(/reporting/g, 'suivi'));
  const q = score(run);
  assert.ok(q.score >= 80, JSON.stringify(q));
});
