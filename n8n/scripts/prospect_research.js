// Agentic prospect research (A1-A3): rewrites the 02 export in place from n8n/contracts/prospect-research.js.
// Idempotent: run `node n8n/scripts/prospect_research.js` and commit the regenerated export.
// The export stays credential-free. On deploy, bind both Tavily tools to the Tavily Header Auth credential
// the removed "Search public organisation sources" node used, and keep the DeepSeek and Postgres bindings.
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const root = path.join(__dirname, '..');
const FILE = path.join(root, 'workflows', '02_prospect_research.json');
const CONTRACT = fs.readFileSync(path.join(root, 'contracts', 'prospect-research.js'), 'utf8').replace(/\r\n/g, '\n');
const ERROR_WORKFLOW = '3qyIiBfrSWIGE0PD';
const uid = seed => createHash('sha256').update('research:' + seed).digest('hex').slice(0, 32)
  .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
const REMOVED = ['Search public organisation sources', 'Build research context', 'Public evidence found?', 'No public evidence card', 'Prospect Parser'];
const find = (w, name) => { const n = w.nodes.find(x => x.name === name); if (!n) throw Error('missing node ' + name); return n; };
const upsert = (w, node) => {
  const i = w.nodes.findIndex(n => n.name === node.name);
  if (i < 0) w.nodes.push(node); else w.nodes[i] = { ...node, id: w.nodes[i].id ?? node.id };
};

const BRIEF = CONTRACT + `
const lead=$('Load Lead').first().json;
if(!lead?.id)throw Error('Lead not found');
return [{json:{lead_id:lead.id,brief:prBrief(lead)}}];`;
// The agent's error output reaches this node too: an agent failure becomes an empty card with a warning,
// never a fabricated one. Only database failures mark the lead failed.
const VALIDATE = CONTRACT + `
const leadId=$('Resolve Lead Id').first().json.lead_id;
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId))throw Error('Invalid lead ID');
const lead=$('Load Lead').first().json,item=$json??{};
const agentError=item.error?(typeof item.error==='string'?item.error:item.error.message??'agent error'):null;
const prospect=prValidate({leadId,lead,output:item.output,steps:item.intermediateSteps,agentError,now:new Date().toISOString()});
return [{json:{prospect_json:JSON.stringify(prospect),summary:{partial:prospect.partial,filled_fields:prospect.raw.research.filled_fields,tool_calls:prospect.raw.research.tool_calls,citations:prospect.raw.sources.length},warnings:prospect.warnings}}];`;
const ENVELOPE = `const v=$('Validate Prospect').first().json,row=$json??{};
return [{json:{schema_version:1,job_id:$('Resolve Lead Id').first().json.job_id,lead_id:$('Resolve Lead Id').first().json.lead_id,operation:'prospect_research',input:{},result:{stage:row.status??'unchanged',...v.summary},warnings:v.warnings??[]}}];`;

function tool(name, x, y, description, url, body, placeholder, extra = {}) {
  return {
    retryOnFail: true, maxTries: 3, waitBetweenTries: 1000,
    id: uid(name), name, type: 'n8n-nodes-base.httpRequestTool', typeVersion: 4.2, position: [x, y],
    parameters: {
      toolDescription: description, method: 'POST', url,
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
      sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify(' + body.replace('"{query}"', "$fromAI('query', 'Web search query, at most 200 characters', 'string')").replace('"{url}"', "$fromAI('url', 'One public https URL returned by search', 'string')") + ') }}',
      options: { timeout: 30000, redirect: { redirect: { followRedirects: false } } }, ...extra,
    },
  };
}

function patch02(w) {
  w.nodes = w.nodes.filter(n => !REMOVED.includes(n.name));
  for (const k of REMOVED) delete w.connections[k];
  upsert(w, { id: uid('brief'), name: 'Build research brief', type: 'n8n-nodes-base.code', typeVersion: 2, position: [672, 112], parameters: { jsCode: BRIEF } });
  const agent = find(w, 'Prospect Researcher');
  agent.position = [896, 112];
  agent.onError = 'continueErrorOutput';
  agent.parameters = {
    promptType: 'define', text: '={{ $json.brief }}', hasOutputParser: false,
    options: { systemMessage: PROMPT, maxIterations: 6, returnIntermediateSteps: true },
  };
  find(w, 'DeepSeek (agent)').position = [816, 336];
  upsert(w, tool('Tavily search', 976, 336,
    'Search the public web. Input: one query (start with the buyer name alone, max 200 characters). Returns up to 5 results with url, title and content.',
    'https://api.tavily.com/search',
    '{"query":"{query}","search_depth":"advanced","max_results":5,"include_answer":false,"include_raw_content":false}',
    { name: 'query', description: 'Web search query, at most 200 characters', type: 'string' }));
  upsert(w, tool('Tavily extract', 1136, 336,
    'Read the text of ONE public https URL returned by Tavily search. Output is cut to 8000 characters.',
    'https://api.tavily.com/extract',
    '{"urls":"{url}","extract_depth":"basic"}',
    { name: 'url', description: 'One https URL returned by Tavily search in this run', type: 'string' },
    { optimizeResponse: true, responseType: 'text', truncateResponse: true, maxLength: 8000 }));
  const validate = find(w, 'Validate Prospect');
  validate.parameters = { jsCode: VALIDATE };
  validate.position = [1120, 112];
  find(w, 'Insert Prospect').position = [1344, 112];
  const update = find(w, 'Update Lead Status (researched)');
  update.position = [1568, 112];
  // A refresh on a matched lead updates no row; the envelope is still returned.
  update.alwaysOutputData = true;
  const envelope = find(w, 'Return research envelope');
  envelope.parameters = { jsCode: ENVELOPE };
  envelope.position = [1792, 112];
  upsert(w, { id: uid('note'), name: 'Research agent contract', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [640, -260],
    parameters: { width: 640, height: 220, content: '## 02 prospect research (agentic)\nDeepSeek agent with two Tavily tools (search: advanced, 5 results; extract: one URL, 8 kB), at most 6 iterations. '
      + 'Validate Prospect keeps a claim only when its URL came from a tool call in this run, its excerpt is verbatim in that tool output and the page is about this buyer (n8n/contracts/prospect-research.js). '
      + 'Revenue is a sourced range or null. Bind both tools to the Tavily Header Auth credential. Generated by n8n/scripts/prospect_research.js.' } });
  w.connections['Load Lead'] = { main: [[{ node: 'Build research brief', type: 'main', index: 0 }]] };
  w.connections['Build research brief'] = { main: [[{ node: 'Prospect Researcher', type: 'main', index: 0 }]] };
  w.connections['Prospect Researcher'] = { main: [[{ node: 'Validate Prospect', type: 'main', index: 0 }], [{ node: 'Validate Prospect', type: 'main', index: 0 }]] };
  w.connections['Tavily search'] = { ai_tool: [[{ node: 'Prospect Researcher', type: 'ai_tool', index: 0 }]] };
  w.connections['Tavily extract'] = { ai_tool: [[{ node: 'Prospect Researcher', type: 'ai_tool', index: 0 }]] };
  w.settings = { ...w.settings, errorWorkflow: ERROR_WORKFLOW };
  return w;
}

const PROMPT = new Function(CONTRACT + '\nreturn PR_SYSTEM_PROMPT;')();
const load = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));
const save = w => fs.writeFileSync(FILE, JSON.stringify(w, null, 2) + '\n');
module.exports = { patch02, load, CONTRACT, FILE };
if (require.main === module) { save(patch02(load())); console.log('patched 02'); }
