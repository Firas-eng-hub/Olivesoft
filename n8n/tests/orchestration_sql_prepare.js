// Prints PREPARE/DEALLOCATE statements for every Postgres query in the workflows that migrations 025-028 serve,
// for db/tests/run_claude_research_orchestration.sh. PREPARE plans each query against the migrated schema
// without running it, so a renamed column or function fails the database run.
const fs = require('node:fs'), path = require('node:path');
const FILES = ['02_prospect_research', '07_job_runner', '08_read_api', '09_actions', '15_opportunity_api', '17_rfp_ingestion',
  '24_accept_and_generate', '25_opportunity_pipeline', '26_simulated_feed'];
const lines = [];
let n = 0;
for (const f of FILES) {
  const file = path.join(__dirname, '../workflows', f + '.json');
  if (!fs.existsSync(file)) continue;
  for (const node of JSON.parse(fs.readFileSync(file, 'utf8')).nodes) {
    if (!node.type.endsWith('.postgres') || typeof node.parameters?.query !== 'string') continue;
    const query = node.parameters.query.trim().replace(/;\s*$/, '');
    if (query.includes('{{')) throw Error(`${f}/${node.name}: expressions belong in queryReplacement`);
    const name = 'q' + (++n);
    lines.push(`\\echo ${f} / ${node.name.replace(/[\\\n]/g, ' ')}`, `PREPARE ${name} AS ${query};`, `DEALLOCATE ${name};`);
  }
}
console.log(['\\set ON_ERROR_STOP on', 'BEGIN;', ...lines, 'ROLLBACK;'].join('\n'));
