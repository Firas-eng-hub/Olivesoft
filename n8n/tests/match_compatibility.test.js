const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const w=JSON.parse(fs.readFileSync(path.join(__dirname,'../workflows/05_requirement_matching.json')));
const run=(name,args)=>new Function(...Object.keys(args),w.nodes.find(n=>n.name===name).parameters.jsCode)(...Object.values(args));
test('k10 matching considers ten supported-family candidates, persists at most five, and retains quoted evidence',()=>{
 const req={schema_version:1,lead_id:'test-lead',context:{requirement_id:'R-01',label:'SQL delivery',mandatory:false},input:{top_k:10}};
 const documents=Array.from({length:10},(_,i)=>({document_id:'d'+i,asset_type:'cv',excerpt:i===9?'A verbatim quote about SQL delivery.':'A different document excerpt for context.',source_bucket:'olivesoft-knowledge',source_path:'cv/1/d.pdf',score:.9-i*.01}));
 const contexts=run('Build assessment context',{$:()=>({all:()=>[{json:req}]}),$input:{all:()=>[{json:{context:req.context,result:{documents}}}]}});
 assert.equal(contexts[0].json.documents.length,10);
 const lookup=name=>({all:()=>name==='Build Requirement Queries'?[{json:req}]:contexts,first:()=>({json:req})});
 const answer={choices:[{message:{content:JSON.stringify({status:'supported',selected_document_ids:documents.map(d=>d.document_id),quote:documents[9].excerpt,note:'Test evidence'})}}]};
 const matrix=JSON.parse(run('Validate and assemble matrix',{$:lookup,$input:{all:()=>[{json:answer}]}})[0].json.matrix_json).matrix[0];
 assert.equal(matrix.status,'supported');assert.equal(matrix.documents.length,5);assert.equal(matrix.selected_document_ids.length,5);
 assert.ok(matrix.documents.some(d=>d.document_id==='d9'));assert.equal(matrix.quote,documents[9].excerpt);
});
test('client/tool retrieval does not violate the existing three-family persistence contract',()=>{
 const req={context:{requirement_id:'R-01'},input:{top_k:5}};
 const result=run('Build assessment context',{$:()=>({all:()=>[{json:req}]}),$input:{all:()=>[{json:{context:req.context,result:{documents:[{asset_type:'client'},{asset_type:'tool'},{asset_type:'project'}]}}}]}})[0].json;
 assert.deepEqual(result.documents,[{asset_type:'project'}]);assert.ok(result.warnings.includes('MATCH_ASSET_TYPES_DEFERRED'));
});
