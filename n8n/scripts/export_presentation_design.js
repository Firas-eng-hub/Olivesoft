// Sub-workflow only; not attached to content generation or the legacy renderer.
const fs=require('node:fs'),path=require('node:path');
const {loadPresentationTemplate}=require('./presentation-template-registry');
const template=loadPresentationTemplate('olivesoft-corporate','1.0.0');
const contract=fs.readFileSync(path.join(__dirname,'../contracts/presentation-design.js'),'utf8');
new Function(contract+'\nreturn validateDesignTemplate;')()(template);
const jsCode=contract+`
const envelope=$input.first().json;
if($input.all().length!==1 || envelope.schema_version!==1 || envelope.operation!=='resolve_design' || !Object.hasOwn(envelope,'job_id') || !Object.hasOwn(envelope,'lead_id') || !Array.isArray(envelope.warnings))throw Error('INVALID_DESIGN_ENVELOPE');
const result=resolvePresentationDesign(${JSON.stringify(template)},envelope.input);
return [{json:{schema_version:1,job_id:envelope.job_id,lead_id:envelope.lead_id,operation:envelope.operation,input:envelope.input,result,warnings:[...envelope.warnings,...result.warnings]}}];
`;
const workflow={name:'20_presentation_design',active:false,nodes:[
 {id:'85c86118-f3d8-41bd-840b-093027544dc1',name:'Receive design envelope',type:'n8n-nodes-base.executeWorkflowTrigger',typeVersion:1.1,position:[0,0],parameters:{inputSource:'passthrough'}},
 {id:'4a536f83-2a9d-42e8-85a4-0f667e1927b1',name:'Resolve versioned design specification',type:'n8n-nodes-base.code',typeVersion:2,position:[260,0],parameters:{mode:'runOnceForAllItems',jsCode}}
],connections:{'Receive design envelope':{main:[[{node:'Resolve versioned design specification',type:'main',index:0}]]}},settings:{executionOrder:'v1',timezone:'UTC',saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveManualExecutions:false,saveExecutionProgress:false},pinData:{}};
fs.writeFileSync(path.join(__dirname,'../workflows/20_presentation_design.json'),JSON.stringify(workflow,null,2)+'\n');

// Keep cloud canvas metadata reproducible after the Phase 7 import.
require('./group_proposal_workflows').groupFile(require('node:path').join(__dirname,'../workflows/20_presentation_design.json'));
