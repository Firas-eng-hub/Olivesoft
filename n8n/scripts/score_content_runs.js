// Scores stored proposal-content results with agentQuality (n8n/contracts/proposal-agents.js).
// Input: a JSON file holding one run or an array of runs shaped {id?, client, language?, offerTerms?, result}
// (the projection query is in docs/proposal-generator/writing-quality.md).
// Usage: node n8n/scripts/score_content_runs.js runs.json [--json]
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../contracts/proposal-agents.js'),'utf8');
const {agentQuality}=new Function(source+'\nreturn {agentQuality};')();
const file=process.argv[2];
if(!file){console.error('usage: node n8n/scripts/score_content_runs.js runs.json [--json]');process.exit(2);}
const input=JSON.parse(fs.readFileSync(file,'utf8')),runs=Array.isArray(input)?input:input.runs??[input];
const scored=runs.map(r=>({id:r.id??null,client:r.client,...agentQuality(r.result,{language:r.language??'fr',clientName:r.client,corpus:(r.offerTerms??[]).join('\n')})}));
if(process.argv.includes('--json'))console.log(JSON.stringify(scored,null,1));
else for(const s of scored){
 const m=s.metrics;
 console.log(`${s.score}/100  ${s.id??''} ${s.client??''}`);
 console.log(`  degraded=${m.degraded} pending=${m.pendingResponses}/${m.responseRows} risk=${m.riskSlide} repetition=${m.repetition} (${m.repeatedPair}) buyerFocus=${m.buyerFocus} prospect=${m.usesProspect}`);
 console.log(`  anglicisms=[${m.anglicisms.join(', ')}] duplicateTitles=${m.duplicateTitles} genericTitles=${m.genericTitles} countMismatch=${m.countMismatch}`);
}
