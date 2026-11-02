// Apply after the existing graph generators. Never publishes workflows.
const K=require('./claude_n8n_kit');
function patch(file,w){
 if(['07_job_runner.json','08_read_api.json','15_opportunity_api.json','25_opportunity_pipeline.json'].includes(file))
 w.settings={...w.settings,saveDataSuccessExecution:'none',saveDataErrorExecution:'none',saveManualExecutions:false,saveExecutionProgress:false};
 // Bounded failure diagnostics are kept in pipeline_errors/job.error, not entire request payloads.
 if(file==='15_opportunity_api.json'){
  for(const n of w.nodes){
   if(n.name==='Respond candidate conflict')n.parameters.options.responseCode=409;
   if(n.name==='Respond invalid review')n.parameters.options.responseCode=400;
   if(n.type==='n8n-nodes-base.respondToWebhook'&&typeof n.parameters.options?.responseCode==='string'&&n.parameters.options.responseCode.includes('JSON.stringify'))
     n.parameters.options.responseCode=n.parameters.responseBody?.includes('CANDIDATE_CONFLICT')?409:400;
  }
 }
 return w;
}
module.exports={patch};
if(require.main===module)for(const f of ['07_job_runner.json','08_read_api.json','15_opportunity_api.json','25_opportunity_pipeline.json'])K.save(f,patch(f,K.load(f)));
