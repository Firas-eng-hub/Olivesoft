// A5: re-embeds n8n/contracts/proposal-agents.js (prospect:<n> sources for context/executive only) into the
// Code nodes of workflow 19 that carry it, keeping each node's own code after the contract.
// The OliveSoft profile (n8n/templates/olivesoft/bidder-profile.json) replaces the contract's null placeholder,
// and both agent prompts come from the contract, chosen per outline (classic or tender).
// Idempotent: run `node n8n/scripts/proposal_content_prospect.js` and commit the regenerated export.
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const FILE = path.join(root, 'workflows', '19_proposal_content.json');
const PROFILE_LINE = 'const AGENT_BIDDER_PROFILE = null;';
const PROFILE = JSON.parse(fs.readFileSync(path.join(root, 'templates', 'olivesoft', 'bidder-profile.json'), 'utf8'));
const SOURCE = fs.readFileSync(path.join(root, 'contracts', 'proposal-agents.js'), 'utf8').replace(/\r\n/g, '\n');
if (!SOURCE.includes(PROFILE_LINE)) throw Error('contract without the AGENT_BIDDER_PROFILE placeholder');
const CONTRACT = SOURCE.replace(PROFILE_LINE, 'const AGENT_BIDDER_PROFILE = ' + JSON.stringify(PROFILE) + ';');
const START = '// Import-free runtime contract embedded into workflow 19', END_ANCHOR = 'const AGENT_PROMPTS = {', END = '\n};\n';
// Node code after the contract: the handoffs hand each agent the prompt of the proposal's outline.
const TAILS = [
  ['strategyInput:JSON.stringify(agentStrategyInput(catalog)),', 'strategyInput:JSON.stringify(agentStrategyInput(catalog)),strategySystem:agentPrompt(catalog,\'strategy\'),'],
  ['writingSystem:AGENT_PROMPTS.writing', 'writingSystem:agentPrompt(p.catalog,\'writing\')'],
];
const STRATEGIST_SYSTEM = "={{ $('Prepare handoff').first().json.strategySystem }}";

function embed(code) {
  const at = code.indexOf(END_ANCHOR);
  if (!code.startsWith(START) || at < 0) return null;
  const end = code.indexOf(END, at);
  if (end < 0) throw Error('embedded contract without AGENT_PROMPTS end');
  let tail = code.slice(end + END.length);
  for (const [from, to] of TAILS) if (tail.includes(from) && !tail.includes(to)) tail = tail.replace(from, to);
  return CONTRACT + tail;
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
  const strategist = w.nodes.find(n => n.name === 'Proposal strategist');
  if (!strategist?.parameters?.options) throw Error('missing Proposal strategist');
  strategist.parameters.options.systemMessage = STRATEGIST_SYSTEM;
  if (!w.nodes.find(n => n.name === 'Prepare handoff').parameters.jsCode.includes('strategySystem:agentPrompt(')) throw Error('Prepare handoff does not hand over the strategy prompt');
  if (!w.nodes.find(n => n.name === 'Writer handoff').parameters.jsCode.includes("writingSystem:agentPrompt(")) throw Error('Writer handoff does not hand over the writing prompt');
  return w;
}
const load = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));
module.exports = { patch19, load, CONTRACT, FILE };
if (require.main === module) { fs.writeFileSync(FILE, JSON.stringify(patch19(load()), null, 2) + '\n'); console.log('patched 19'); }
