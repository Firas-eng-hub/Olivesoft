const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {build}=require('../scripts/tender_upload_workflow');
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const w=build(),node=name=>w.nodes.find(n=>n.name===name);
const run=(name,json,extra={})=>new AsyncFunction('$json','$input','$',node(name).parameters.jsCode).call(extra.context??{},json,{first:()=>({json,binary:extra.binary}),all:()=>[{json}]},extra.lookup??(()=>{throw Error('Unexpected lookup')}));
const meta={title:'Valid tender',organization:'Agency',summary:'',deadline:null};
const request={filename:'tender.txt',mime:'text/plain',size:10485760,sha256:'a'.repeat(64),meta};
test('upload graph validates metadata and exact limit without accepting object paths',async()=>{
 for(const size of [1,5*1024*1024,10485760])assert.equal((await run('Validate upload metadata',{body:{key:'upload-test-0001',request:{...request,size}}}))[0].json.valid,true);
 assert.equal((await run('Validate upload metadata',{body:{key:'upload-test-0001',request:{...request,size:10485761}}}))[0].json.http_status,413);
 assert.equal((await run('Validate upload metadata',{body:{key:'upload-test-0001',request:{...request,path:'arbitrary'}}}))[0].json.valid,false);
 assert.equal((await run('Validate upload ID',{body:{uploadId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',path:'arbitrary'}}))[0].json.valid,false);
});
test('completion verifies downloaded size, MIME and signature using persisted intent',async()=>{
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 for(const [bytes,filename,mime,valid] of [[Buffer.from('plain text'),'tender.txt','text/plain',true],[Buffer.from('%PDF-1.4 no ending'),'tender.pdf','application/pdf',false],[Buffer.from('MZ file'),'tender.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',false],[Buffer.from([255]),'tender.txt','text/plain',false]]){
  const result=await run('Verify uploaded file',{}, {context:{helpers:{getBinaryDataBuffer:async()=>bytes}},binary:{data:{mimeType:mime}},lookup:()=>({first:()=>({json:{intent:{id,request:{...request,filename,mime,size:bytes.length}}}})})});
  assert.equal(result[0].json.valid,valid,filename);
 }
});
test('signed upload URL stays pinned to the persisted private object',async()=>{
 const intent={id:'id',bucket:'olivesoft-tender-private',path:'intents/id/source',expires_at:'2026-12-01'};
 const lookup=()=>({first:()=>({json:{intent}})});
 for(const url of ['https://evil.test/upload','/object/upload/sign/another/source?token=x'])assert.equal((await run('Capability response',{url},{lookup}))[0].json.http_status,503);
 const result=await run('Capability response',{url:'/object/upload/sign/olivesoft-tender-private/intents/id/source?token=x'},{lookup});
 assert.equal(result[0].json.body.uploadId,'id');
});
test('upload export is reproducible, private, bounded and credential-free',()=>{
 assert.deepEqual(w,JSON.parse(fs.readFileSync('n8n/workflows/27_tender_uploads.json','utf8')));
 assert.equal(w.active,false);assert.equal(w.settings.saveDataSuccessExecution,'none');
 for(const n of w.nodes){assert.equal(n.credentials,undefined);if(n.parameters.jsCode)new AsyncFunction(n.parameters.jsCode);}
 const download=node('Download persisted object');assert.match(download.parameters.url,/\$json.intent.path/);
 assert.match(node('Verify persisted checksum').parameters.query,/digest/);
 assert.equal(node('Sign upload capability').parameters.jsonBody,'{}');
 assert.match(node('Find expired objects').parameters.query,/interval '3 hours'/);
});
