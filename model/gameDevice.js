import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
const defaultRoot=fileURLToPath(new URL('../../../data/genshin-game-devices/',import.meta.url))
const pending=new Map()
export function validGameDevice(value){return typeof value==='string' && /^[a-f0-9]{32}$/.test(value)}
export async function getGameDevice({game,owner,uid,root=defaultRoot}){
 owner=String(owner);uid=String(uid)
 if(!['gs','sr'].includes(game)||!/^\d{1,20}$/.test(owner)||!/^[1-35]\d{8}$/.test(uid))throw Error('invalid game device identity')
 const identity=game+':'+owner+':'+uid,key=crypto.createHash('sha256').update(identity).digest('hex')
 const target=path.resolve(root,key+'.json')
 if(pending.has(target))return pending.get(target)
 const job=loadOrCreate();pending.set(target,job)
 try{return await job}finally{if(pending.get(target)===job)pending.delete(target)}
 async function read(){const r=JSON.parse(await fs.readFile(target,'utf8'));if(r.version!==1||r.identity!==identity||!validGameDevice(r.device))throw Error('stored game device is invalid; refusing to replace it');return r.device}
 async function loadOrCreate(){
  try{return await read()}catch(e){if(e.code!=='ENOENT')throw e}
  await fs.mkdir(path.dirname(target),{recursive:true,mode:0o700})
  const tmp=target+'.'+crypto.randomBytes(8).toString('hex')+'.tmp',device=crypto.randomBytes(16).toString('hex')
  const file=await fs.open(tmp,'wx',0o600)
  try{await file.writeFile(JSON.stringify({version:1,identity,device,createdAt:new Date().toISOString()}));await file.sync()}finally{await file.close()}
  try{await fs.link(tmp,target)}catch(e){if(e.code!=='EEXIST')throw e}finally{await fs.unlink(tmp)}
  return read()
 }
}
