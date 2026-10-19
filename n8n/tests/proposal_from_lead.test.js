const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../contracts/rfp-analysis.js'),'utf8');
const {validateRfpUpload,analyzeRfp} = new Function(source+'\nreturn {validateRfpUpload,analyzeRfp};')();
// Same layout as proposal_private.offer_rfp_text() in db/migrations/017_proposal_from_lead.sql.
const offer = ['# Plateforme de monitoring Grand Genève',
  '## Objectives', 'Le présent marché a pour objet la mise en place d’une plateforme de données.',
  '## Mandatory requirements', '- Le soumissionnaire doit fournir un planning de livraison.', '- Ce mandat se déroulera entre décembre 2026 et septembre 2028.',
  '## Technical requirements', '- Un mode hors ligne est souhaité.',
  '## Dates', 'Submission deadline: 2026-11-12',
  '## Source', 'Notice: https://ted.europa.eu/en/notice/-/detail/667446-2026'].join('\n');
test('lead-derived offer text passes the RFP upload contract and parses into requirements',()=>{
  const headers={'x-proposal-id':'11111111-1111-4111-8111-111111111111','idempotency-key':'lead-rfp-11111111','x-rfp-filename':'offer-11111111-1111-4111-8111-111111111111.txt','content-type':'text/plain; charset=utf-8'};
  const upload=validateRfpUpload(headers,Buffer.from(offer));
  const a=analyzeRfp(upload.text,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2026-10-19T00:00:00.000Z');
  assert.equal(a.requirements.filter(r=>r.mandatory===true).length,2);
  assert.equal(a.requirements.find(r=>r.text.includes('hors ligne')).category,'technical');
  assert.equal(a.deadline,'2026-11-12');
  assert.equal(a.objectives.length,1);
  assert.deepEqual(a.quarantinedSourceIds,[]);
});
