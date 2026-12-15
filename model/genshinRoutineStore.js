import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
export const digest=value=>crypto.createHash('sha256').update(String(value)).digest('hex')
export async function readJson(file) { try { return JSON.parse(await fs.readFile(file,'utf8')) } catch(e) { if(e.code==='ENOENT') return null; throw e } }
export async function saveJson(file,data) {
 await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700})
 const tmp=file+'.'+crypto.randomBytes(6).toString('hex')+'.tmp'
 const h=await fs.open(tmp,'wx',0o600)
 try { await h.writeFile(JSON.stringify(data)); await h.sync() } finally { await h.close() }
 await fs.rename(tmp,file)
}
export function routineStore(base=path.resolve('data/genshin-routine')) {
 return {
  async load(identity){ return readJson(path.join(base,'accounts',digest(identity)+'.json')) },
  async loadInvocation(identity,invocation){return readJson(path.join(base,'invocations',digest(identity),digest(invocation)+'.json'))},
  async save(identity,record){
   await saveJson(path.join(base,'accounts',digest(identity)+'.json'),record)
   for(const invocation of record.invocations||[])await saveJson(path.join(base,'invocations',digest(identity),digest(invocation)+'.json'),record)
  },
  async archive(identity,record){
   await saveJson(path.join(base,'history',digest(identity),record.day+'-'+digest(record.runId)+'.json'),record)
   for(const invocation of record.invocations||[])await saveJson(path.join(base,'invocations',digest(identity),digest(invocation)+'.json'),record)
  },
  async subscriptions(){ const data=await readJson(path.join(base,'subscriptions.json')); if(data && (data.version!==1 || !Array.isArray(data.items))) throw Error('invalid subscriptions'); return data?.items || [] },
  async saveSubscriptions(items){ await saveJson(path.join(base,'subscriptions.json'),{version:1,items}) }
 }
}
