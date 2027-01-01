// Authenticated, owner-scoped drafts. Never stored in the public Git repository.
const TABLE = "CREATE TABLE IF NOT EXISTS drafts (owner TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (owner,id))";
const kinds = ['notes','blog','photos','projects'];
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const str = (v,max) => typeof v === 'string' && v.length <= max;
export function validDraft(d) {
 return d && identifier(d.id) && kinds.includes(d.kind) &&
 (d.entryId===null || identifier(d.entryId)) &&
 (d.original===null || (typeof d.original==='object' && !Array.isArray(d.original) && d.original.id===d.entryId)) &&
 str(d.title,180) && str(d.summary,500) && str(d.body,180000) && str(d.tags,1600) &&
 Array.isArray(d.images) && d.images.length<=20 && d.images.every(v=>str(v,500)) &&
 typeof d.needsPhoto==='boolean' && (d.date===null || (str(d.date,64) && Number.isFinite(Date.parse(d.date))));
}
const unpack = row => ({...JSON.parse(row.payload),revision:row.revision,updatedAt:row.updated_at});
export async function handleDrafts(req,db,owner,json) {
 await db.prepare(TABLE).run(); // safe, idempotent migration for existing live databases
 if(req.method==='GET'){
  const {results=[]}=await db.prepare('SELECT payload,revision,updated_at FROM drafts WHERE owner=? ORDER BY updated_at DESC').bind(owner).all();
  return json({drafts:results.map(unpack)});
 }
 const raw=await req.text();
 if(raw.length>250000)return json({error:'草稿太長'},413);
 let input;try{input=JSON.parse(raw)}catch{return json({error:'Invalid JSON'},400)}
 if(!input || !Number.isSafeInteger(input.revision) || input.revision<0 || !identifier(input.id))return json({error:'Invalid draft revision'},400);
 const {id,revision}=input;
 if(input.action==='delete'){
  const result=await db.prepare('DELETE FROM drafts WHERE owner=? AND id=? AND revision=?').bind(owner,id,revision).run();
  if(!result.meta.changes)return json({error:'草稿已在其他裝置更新'},409);
  return json({ok:true});
 }
 if(input.action!=='save'||!validDraft(input.draft)||input.draft.id!==id)return json({error:'Invalid draft'},400);
 const d=input.draft;
 const clean={id,kind:d.kind,entryId:d.entryId,original:d.original,title:d.title,summary:d.summary,body:d.body,tags:d.tags,images:d.images,needsPhoto:d.needsPhoto,date:d.date};
 const now=Date.now();
 let result;
 if(revision===0){
  result=await db.prepare('INSERT INTO drafts (owner,id,payload,revision,updated_at) VALUES (?,?,?,1,?) ON CONFLICT(owner,id) DO NOTHING').bind(owner,id,JSON.stringify(clean),now).run();
 }else{
  result=await db.prepare('UPDATE drafts SET payload=?,revision=revision+1,updated_at=? WHERE owner=? AND id=? AND revision=?').bind(JSON.stringify(clean),now,owner,id,revision).run();
 }
 if(!result.meta.changes)return json({error:'草稿已在其他裝置更新，已保留本機版本'},409);
 return json({draft:{...clean,revision:revision+1,updatedAt:now}});
}
