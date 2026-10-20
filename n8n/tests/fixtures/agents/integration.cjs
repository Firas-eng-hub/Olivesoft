// Synthetic provider replies for the current cited-agent-v2 wire contract.
// Uses supplied excerpts and the writer's actual plan; never calls a provider.
const assert = require('node:assert/strict');
exports.strategy = catalog => {
  const claims = [...catalog.offerFacts, ...catalog.requirements].filter(x => x.sourceIds.length)
    .map(x => ({ text: x.text, sourceIds: x.sourceIds }));
  assert.ok(claims.length >= 3, 'Integration source needs three citable statements');
  return {
    positioning: claims[0], valuePoints: claims.slice(0, 3), context: [claims[0]], pillars: claims.slice(0, 2),
    method: ['Confirm scope with the buyer', 'Build the agreed implementation', 'Review acceptance with the team'].map(text => ({ text, sourceIds: [] })),
    phases: ['Discovery and design', 'Implementation and review'].map(text => ({ text, sourceIds: [] })),
    responses: [], team: [], references: [], risks: [],
    nextSteps: [{ text: 'Confirm scope and outstanding inputs with the buyer.', sourceIds: [] }],
    openQuestions: ['What supporting bidder evidence can be confirmed?'],
  };
};
exports.writing = input => {
  const shorten = (text, chars, words = 10) => {
    let s = text.split(/\s+/).slice(0, words).join(' ');
    if (s.length > chars) s = s.slice(0, chars).replace(/\s+\S*$/, '');
    return s;
  };
  return {
    coverTitle: input.offerTitle, coverSubtitle: 'Technical proposal for review', notes: {},
    slides: Object.fromEntries(input.plan.map(p => [p.section, {
      title: ({ executive: 'Our proposed focus', context: 'The buyer requirements', solution: 'Proposed response', methodology: 'Delivery approach', timeline: 'Indicative phases', responses: 'Requirements to confirm', closing: 'Next steps' })[p.section] || 'Review points',
      items: p.items.map(it => p.section === 'responses'
        ? { label: shorten(it.requirement, it.maxLabelChars, 7), response: shorten(it.draft, it.maxResponseChars) }
        : p.section === 'risks' ? { risk: shorten(it.risk, it.maxRiskChars), mitigation: shorten(it.mitigation, it.maxMitigationChars) }
          : shorten(it.draft, it.maxChars, Math.min(it.maxWords, 10))),
    }])),
  };
};
