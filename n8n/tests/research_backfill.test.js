const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildBackfill, COHORT_SQL } = require('../scripts/research_backfill');

test('backfill builder: one-off schedule, no webhook, credential-free, inactive and deterministic', () => {
  const w = buildBackfill('2026-10-21T02:00');
  assert.equal(w.name, 'oneoff_research_backfill_202610210200');
  assert.equal(w.active, false);
  assert.deepEqual(w.nodes.filter(n => /Trigger$|webhook/i.test(n.type)).map(n => n.type), ['n8n-nodes-base.scheduleTrigger']);
  assert.deepEqual(w.nodes.find(n => n.name === 'Run once').parameters.rule.interval, [{ field: 'cronExpression', expression: '0 2 21 10 *' }]);
  assert.equal(w.settings.timezone, 'Africa/Tunis');
  for (const n of w.nodes) assert.equal(n.credentials, undefined);
  assert.doesNotMatch(JSON.stringify(w), /tavily\.com|api-key|Bearer /i, 'no direct Tavily calls: 07 runs 02 per queued job');
  assert.deepEqual(buildBackfill('2026-10-21T02:00'), w);
  assert.throws(() => buildBackfill('tomorrow'), /--at must be/);
});

test('backfill queues Refresh research jobs for pipeline leads plus the top 20 by fit, with per-run keys', () => {
  const q = buildBackfill('2026-10-21T02:00').nodes.find(n => n.name === 'Queue research refresh').parameters.query;
  assert.ok(q.startsWith(COHORT_SQL));
  assert.match(q, /queue_pipeline_research\('team', 'backfill-202610210200-' \|\| c\.lead_id::text, c\.lead_id\)/);
  assert.match(COHORT_SQL, /WHERE in_pipeline OR fit_rank<=20/);
  assert.match(COHORT_SQL, /NOT l\.is_test/);
});

test('the fill-rate gate measures the same cohort and the agreed thresholds', () => {
  const gate = fs.readFileSync(path.join(__dirname, '../../db/tests/research_backfill_fill_rates.sql'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(gate.includes(COHORT_SQL), 'same cohort text');
  assert.match(gate, /sector_pct < 70 THEN RAISE EXCEPTION/);
  assert.match(gate, /cited_fact_pct < 60 THEN RAISE EXCEPTION/);
  assert.match(gate, /uncited_claims > 0 THEN RAISE EXCEPTION/);
  assert.match(gate, /revenue_pct < 30 THEN RAISE NOTICE/);
  assert.doesNotMatch(gate, /\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP)\b/i, 'read-only');
});
