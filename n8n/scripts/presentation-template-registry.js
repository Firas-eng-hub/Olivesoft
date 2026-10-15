// Development-only filesystem adapter. Runtime Code nodes receive a pinned template.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'../templates');
function loadPresentationTemplate(id,version) {
 const registry=JSON.parse(fs.readFileSync(path.join(root,'registry.json'),'utf8'));
 if(registry.schemaVersion!==1 || new Set(registry.templates.map(t=>t.id+'@'+t.version)).size!==registry.templates.length)throw Error('INVALID_TEMPLATE_REGISTRY');
 const entry=registry.templates.find(t=>t.id===id && t.version===version);
 if(!entry || !/^[a-z0-9-]+\/\d+\.\d+\.\d+\.json$/.test(entry.path))throw Error('TEMPLATE_VERSION_NOT_FOUND');
 const bytes=fs.readFileSync(path.join(root,entry.path));
 if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('TEMPLATE_HASH_MISMATCH');
 const t=JSON.parse(bytes);
 if(t.id!==id || t.version!==version)throw Error('TEMPLATE_VERSION_MISMATCH');
 return t;
}
module.exports={loadPresentationTemplate};
