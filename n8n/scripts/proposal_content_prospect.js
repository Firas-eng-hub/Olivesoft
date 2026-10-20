// A5: re-embeds n8n/contracts/proposal-agents.js (prospect:<n> sources for context/executive only) into the
// Code nodes of workflow 19 that carry it, keeping each node's own code after the contract.
// Idempotent: run `node n8n/scripts/proposal_content_prospect.js` and commit the regenerated export.
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const FILE = path.join(root, 'workflows', '19_proposal_content.json');
const CONTRACT = fs.readFileSync(path.join(root, 'contracts', 'proposal-agents.js'), 'utf8').replace(/\r\n/g, '\n');
const START = '// Import-free runtime contract embedded into workflow 19', END_ANCHOR = 'const AGENT_PROMPTS = {', END = '\n};\n';

function embed(code) {
  const at = code.indexOf(END_ANCHOR);
  if (!code.startsWith(START) || at < 0) return null;
  const end = code.indexOf(END, at);
  if (end < 0) throw Error('embedded contract without AGENT_PROMPTS end');
  return CONTRACT + code.slice(end + END.length);
}
function patch19(w) {
  let count = 0;
  for (const n of w.nodes) {
    const code = n.parameters?.jsCode;
    if (typeof code !== 'string') continue;
    const next = embed(code);
    if (next !== null) { n.parameters.jsCode = next; count++; }
  }
  if (count !== 5) throw Error('expected 5 Code nodes embedding proposal-agents.js, found ' + count);
  return w;
}
const load = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));
module.exports = { patch19, load, CONTRACT, FILE };
if (require.main === module) { fs.writeFileSync(FILE, JSON.stringify(patch19(load()), null, 2) + '\n'); console.log('patched 19'); }
