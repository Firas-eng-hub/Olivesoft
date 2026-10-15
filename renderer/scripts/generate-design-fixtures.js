import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {renderDesign} from '../design.js';
const out=resolve(process.argv[2]??'../docs/proposal-generator/phase6');mkdirSync(out,{recursive:true});
const all=JSON.parse(readFileSync(new URL('../../n8n/tests/fixtures/design/all-families.input.json',import.meta.url)));
const content=JSON.parse(readFileSync(new URL('../../n8n/tests/fixtures/content/representative.proposal.json',import.meta.url)));
const representative=structuredClone(all);
representative.proposal.title='Bilingual service portal — synthetic RFP';
representative.proposal.id='synthetic-rfp-proposal';
representative.profiles=JSON.parse(readFileSync(new URL('../../n8n/tests/fixtures/company/separate-profiles.json',import.meta.url))).profiles;
representative.proposal.bidderName=representative.profiles.bidder.name;
representative.proposal.clientName=representative.profiles.client.name;
representative.slides=content.slides;
representative.sources=content.sources;
for(const [name,input] of [['all-families',all],['representative-rfp',representative]]) {
 const {bytes,spec,report}=await renderDesign(input);
 writeFileSync(resolve(out,name+'.qa.json'),JSON.stringify(report,null,2)+'\n');
 writeFileSync(resolve(out,name+'.spec.json'),JSON.stringify(spec,null,2)+'\n');
 if(!bytes)throw Error(name+': QA failed; inspect report');
 writeFileSync(resolve(out,name+'.pptx'),bytes);
 console.log(name,report.status,spec.slides.length,bytes.length);
}
