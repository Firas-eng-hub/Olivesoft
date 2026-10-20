// Rebuilds the labelled retrieval benchmark of 11_rag_evaluation for the current knowledge base
// (slug document IDs such as p13-etl-to-cloud-elt-migration-en-v1). Idempotent: node n8n/scripts/rag_benchmark.js
const fs = require('fs');
const path = require('path');

// Each query paraphrases its target instead of copying the title. FR queries hit EN documents on purpose
// (cross-lingual). Negatives describe work OliveSoft does not do; they measure how scores separate.
const QUERIES = [
  ['P01', 'en', 'Real-time synchronisation between the HR system and payroll across several countries', 'p01-real-time-centralised-hris-en-v1'],
  ['P02', 'fr', 'Vision client 360 unifiée en consolidant ERP, e-commerce et marketing dans BigQuery', 'p02-unified-crm-and-customer-360-en-v1'],
  ['P03', 'en', 'Forecast product demand and optimise inventory with dashboards connected to the ERP', 'p03-ai-demand-forecasting-dashboards-en-v1'],
  ['P04', 'fr', "Chatbot d'aide au dépôt et détection de marques similaires pour une administration", 'p04-intelligent-trademark-registration-platform-en-v1'],
  ['P05', 'en', 'Event streaming between factories, warehouses and shops for fashion stock visibility', 'p05-fashion-supply-chain-visibility-en-v1'],
  ['P06', 'fr', "Intégration d'une boutique en ligne avec l'ERP et la logistique, commandes et retours omnicanal", 'p06-commerce-cloud-and-erp-integration-en-v1'],
  ['P07', 'en', 'Automated email journeys and audience segmentation for several clothing brands', 'p07-multi-brand-marketing-automation-en-v1'],
  ['P08', 'fr', 'Entrepôt de données pour le reporting réglementaire et le pilotage financier d\'une banque', 'p08-regulatory-reporting-data-warehouse-en-v1'],
  ['P09', 'en', 'Predict which telecom subscribers will cancel and monitor the model for drift', 'p09-customer-churn-prediction-en-v1'],
  ['P10', 'fr', "Détection d'anomalies sur les transactions de péage et classification d'images des voies", 'p10-toll-flow-anomaly-detection-en-v1'],
  ['P11', 'en', 'Customer service tickets with store stock lookup on Salesforce', 'p11-stock-and-customer-service-on-salesforce-en-v1'],
  ['P12', 'fr', 'Tableaux de bord de pilotage des opérations et alertes de seuil pour un énergéticien', 'p12-energy-operations-steering-en-v1'],
  ['P13', 'en', 'Replace legacy ETL jobs with a cloud ELT stack using dbt and data quality tests', 'p13-etl-to-cloud-elt-migration-en-v1'],
  ['P14', 'fr', "Automatisation du back-office d'un assureur : onboarding, relances et rapprochements", 'p14-back-office-workflow-automation-en-v1'],
  ['P15', 'en', 'Assistant for support agents answering from an indexed knowledge base with sources', 'p15-genai-customer-support-assistant-en-v1'],
  ['S01', 'fr', "Conception de flux d'intégration entre applications via API, ETL et streaming d'événements", 'stk-01-data-integration-and-api-en-v1'],
  ['S02', 'en', 'Build cloud warehouses and lakehouses with infrastructure as code and quality controls', 'stk-02-data-platform-and-cloud-en-v1'],
  ['S03', 'fr', 'Modélisation dimensionnelle et tableaux de bord KPI gouvernés pour les équipes finance', 'stk-03-business-intelligence-and-analytics-en-v1'],
  ['S04', 'en', 'Develop predictive models and generative AI systems and deploy them with monitoring', 'stk-04-ai-machine-learning-and-llm-en-v1'],
  ['S05', 'fr', 'Configurer et étendre les clouds Salesforce et les connecter aux systèmes voisins', 'stk-05-crm-and-salesforce-en-v1'],
  ['S06', 'en', 'Define the target enterprise architecture and governance and steer agile delivery', 'stk-06-delivery-management-and-architecture-en-v1'],
  ['C01', 'fr', 'Consultant senior MuleSoft, architecture API et ETL', 'c01-consultant-senior-integration-mulesoft-fr-v1'],
  ['C09', 'fr', 'Ingénieur data Databricks et Azure qui industrialise des pipelines', 'c09-data-engineer-databricks-and-azure-en-v1'],
  ['C11', 'en', 'Senior NLP engineer with a PhD building LLM and RAG systems', 'c11-ingenieur-ia-senior-nlp-et-rag-fr-v1'],
  ['C13', 'en', 'Computer vision engineer for image classification and anomaly detection', 'c13-ingenieur-vision-par-ordinateur-fr-v1'],
  ['C15', 'en', 'Senior Salesforce architect leading multi-cloud programmes and integration', 'c15-architecte-salesforce-senior-fr-v1'],
  ['C17', 'fr', 'Consultante Marketing Cloud : parcours clients et segmentation', 'c17-consultante-marketing-cloud-salesforce-fr-v1'],
  ['C19', 'fr', "Architecte d'entreprise : stratégie data et patterns d'intégration", 'c19-enterprise-architect-data-strategy-en-v1'],
  ['C20', 'en', 'Data and AI project manager running agile delivery', 'c20-cheffe-de-projet-data-et-ia-fr-v1'],
  ['N01', 'en', 'Cadastral surveying system on ArcGIS Enterprise servers', null],
  ['N02', 'fr', "Maintenance d'équipements médicaux et de dispositifs de santé", null],
  ['N03', 'en', 'Supply of RAID disk arrays and storage hardware', null],
  ['N04', 'fr', "Travaux d'aménagement d'une exposition muséale", null],
];

const BUILD = `// Labelled benchmark over the current knowledge base. expected=null marks a query that should find nothing relevant.
const q=${JSON.stringify(QUERIES)};
return q.map(([id,language,query,expected])=>({json:{schema_version:1,job_id:null,lead_id:null,operation:'rag_search',context:{query_id:id,language,expected_document_id:expected},input:{query,top_k:5,asset_type:null},result:null,warnings:[]}}));`;

const SCORE = String.raw`// hit@1, hit@5 and MRR over labelled queries, plus the top-score gap between labelled and negative queries.
const rows=$input.all().map(i=>i.json);if(rows.length!==${QUERIES.length})throw Error('Incomplete labelled benchmark');
const results=rows.map(r=>{const docs=r.result?.documents??[];const ids=docs.map(d=>String(d.document_id));const expected=r.context?.expected_document_id??null;const rank=expected?ids.indexOf(expected)+1:0;
 return {query_id:r.context?.query_id,language:r.context?.language,expected_document_id:expected,returned_document_ids:ids,rank,hit_at_1:rank===1,hit_at_5:rank>0,top_score:Number(docs[0]?.score??0)};});
const pos=results.filter(r=>r.expected_document_id),neg=results.filter(r=>!r.expected_document_id);
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0,round=x=>Math.round(x*1000)/1000,med=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[s.length>>1]:0;};
const by=l=>{const p=pos.filter(r=>r.language===l);return {queries:p.length,hit_at_1:round(mean(p.map(r=>+r.hit_at_1))),hit_at_5:round(mean(p.map(r=>+r.hit_at_5)))};};
const hits=pos.filter(r=>r.hit_at_5).length,hit_at_5=round(hits/pos.length);
const metrics={labelled_queries:pos.length,negative_queries:neg.length,hits,hit_at_1:round(mean(pos.map(r=>+r.hit_at_1))),hit_at_5,mrr:round(mean(pos.map(r=>r.rank?1/r.rank:0))),
 by_language:{en:by('en'),fr:by('fr')},median_top_score_labelled:round(med(pos.map(r=>r.top_score))),max_top_score_negative:round(Math.max(0,...neg.map(r=>r.top_score))),
 misses:pos.filter(r=>!r.hit_at_5).map(r=>r.query_id)};
const gate=metrics.hit_at_5>=0.9&&metrics.hit_at_1>=0.7;
return [{json:{schema_version:1,job_id:null,lead_id:null,operation:'rag_evaluation',input:{labelled_queries:pos.length,execution_id:$execution.id},
 result:{...metrics,gate_passed:gate,queries:results},warnings:gate?[]:['RAG_GATE_FAILED']}}];`;

const CONTRACT = 'Manual retrieval benchmark over the live knowledge base (slug document IDs). 29 labelled queries (EN and FR, '
  + 'FR queries against EN documents on purpose) and 4 queries that should find nothing. Gate: hit@5 >= 0.9 and hit@1 >= 0.7. '
  + 'Also reports MRR, results by language, and the top-score gap between labelled and negative queries. '
  + 'Generated by n8n/scripts/rag_benchmark.js; rerun it after the knowledge base changes.';

const file = path.join(__dirname, '../workflows/11_rag_evaluation.json');
const raw = fs.readFileSync(file, 'utf8');
const w = JSON.parse(raw);
const node = name => { const n = w.nodes.find(x => x.name === name); if (!n) throw Error('missing node ' + name); return n; };
node('Build labelled FR EN queries').parameters.jsCode = BUILD;
const score = w.nodes.find(x => x.name === 'Score hit at five' || x.name === 'Score retrieval');
score.name = 'Score retrieval';
score.parameters.jsCode = SCORE;
for (const c of Object.values(w.connections)) for (const out of c.main ?? []) for (const link of out ?? []) if (link.node === 'Score hit at five') link.node = 'Score retrieval';
if (w.connections['Score hit at five']) { w.connections['Score retrieval'] = w.connections['Score hit at five']; delete w.connections['Score hit at five']; }
node('Return benchmark envelope').parameters.jsCode = "const e=$('Score retrieval').first().json;return [{json:{...e,result:{...e.result,evaluation_run_id:$json.id}}}];";
node('Persist benchmark metrics').parameters.query = "WITH p AS (SELECT $1::jsonb j) INSERT INTO public.rag_evaluation_runs(execution_id,labelled_queries,hits,hit_at_5,results) SELECT j->'input'->>'execution_id',(j->'result'->>'labelled_queries')::integer,(j->'result'->>'hits')::integer,(j->'result'->>'hit_at_5')::numeric,jsonb_build_object('metrics',(j->'result')-'queries','queries',j->'result'->'queries') FROM p RETURNING id;";
node('Evaluation contract').parameters.content = CONTRACT;
const nl = raw.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(file, JSON.stringify(w, null, 2).replace(/\n/g, nl) + (raw.endsWith('\n') ? nl : ''));
