// Development-only canvas metadata. No runtime or credential changes.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
function groupWorkflow(wf){
 const nodes=new Map(wf.nodes.map(n=>[n.name,n])),incoming=new Map(),outgoing=new Map(),models=new Map();
 for(const [source,types] of Object.entries(wf.connections))for(const [kind,ports] of Object.entries(types))for(const port of ports)for(const e of port){
  if(kind==='main'){outgoing.set(source,[...(outgoing.get(source)??[]),e.node]);incoming.set(e.node,[...(incoming.get(e.node)??[]),source]);}
  if(kind==='ai_languageModel')models.set(e.node,[...(models.get(e.node)??[]),source]);
 }
 const eligible=name=>{const n=nodes.get(name);return n&&!/webhook$|executeWorkflowTrigger$|stickyNote$|lmChat/.test(n.type);};
 const used=new Set(),groups=[];
 for(const n of wf.nodes){
  if(!eligible(n.name)||used.has(n.name))continue;
  const parents=incoming.get(n.name)??[];
  if(parents.length===1&&eligible(parents[0])&&(outgoing.get(parents[0])??[]).length===1&&!used.has(parents[0]))continue;
  const names=[n.name];let last=n.name;
  while((outgoing.get(last)??[]).length===1){const next=outgoing.get(last)[0];if(!eligible(next)||used.has(next)||(incoming.get(next)??[]).length!==1||names.includes(next))break;names.push(next);last=next;}
  if(names.length<2)continue;
  const members=[...names,...names.flatMap(name=>models.get(name)??[])];members.forEach(name=>used.add(name));
  const label=n.name==='Verify Supabase user'?'Verify individual identity':n.name==='Format result'?'Return persisted result':n.name==='Neutral profiles'?'Prepare company context':n.name;
  const hex=createHash('sha256').update(wf.name+':'+members.join('|')).digest('hex').slice(0,32);
  groups.push({id:hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5'),name:label,description:`${names[0]} through ${names.at(-1)}; preserves the existing authenticated workflow behavior.`.slice(0,145),nodeIds:members.map(name=>nodes.get(name).id)});
 }
 return {...wf,nodeGroups:groups};
}
function groupFile(file){const wf=groupWorkflow(JSON.parse(fs.readFileSync(file)));fs.writeFileSync(file,JSON.stringify(wf,null,2)+'\n');return wf;}
module.exports={groupWorkflow,groupFile};
if(require.main===module){const root=path.join(__dirname,'../workflows');for(const file of fs.readdirSync(root).filter(n=>/^\d\d_.*\.json$/.test(n)&&Number(n.slice(0,2))>=16&&Number(n.slice(0,2))<=22))groupFile(path.join(root,file));}
