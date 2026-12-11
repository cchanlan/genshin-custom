import { isLoginUserId } from '../model/gameCredentials.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { validLocalLegendResult } from '../model/localLegend.js'
import { localLegendCatalog } from '../model/localLegendCatalog.js'
import { createGameOperationQueue } from '../model/gameOperationQueue.js'
import { pruneEntries } from '../model/boundedMap.js'
const source=(await fs.readFile(new URL('../model/localLegendClient.js',import.meta.url),'utf8')).replace(/^import .*$/gm,'').replace(/export /g,'')
const args={uid:'100000001',owner:'7',userId:'42',ck:'ltuid=7;'}
const make=(age=0)=>({owner:'7',uid:100000001,completed:true,legend_snapshot_seen:true,queried_at:new Date(Date.now()-age).toISOString(),legends:localLegendCatalog.map(b=>({id:b.id,medals:[{completed:true,claimed:false},{completed:false,claimed:false},null]}))})
async function harness(fn){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'legend-cache-')),cwd=process.cwd(),symbol=Symbol.for('genshin.local-legends.runtime.v1')
 process.chdir(dir);delete globalThis[symbol]
 const calls=[],queue=createGameOperationQueue({maxWaitMs:1000});let reply=()=>make(),credential=true
 const inputs={isLoginUserId,fs,path,crypto,validLocalLegendResult,pruneEntries,readGameCredentials:async()=>credential?{stuid:'7',stoken:'fake',mid:'fake'}:null,getBalanceConfig:()=>({apiUrl:'https://example.invalid'}),runGameOperation:queue.run,findGameOperation:queue.find,runBalanceSession:async o=>{calls.push(o);return reply(o)}}
 const load=()=>new Function(...Object.keys(inputs),source+'\nreturn {queryLocalLegends,saveLocalLegendSnapshot}')( ...Object.values(inputs))
 const file=path.join(dir,'data/genshin-local-legends/cache/7-100000001.json')
 try{await fn({run:load().queryLocalLegends,reload:()=>{delete globalThis[symbol];return load().queryLocalLegends},save:load().saveLocalLegendSnapshot,calls,file,setReply:f=>reply=f,noCredentials:()=>credential=false,setConfig:f=>inputs.getBalanceConfig=f,setQueue:f=>inputs.runGameOperation=f})}
 finally{process.chdir(cwd);delete globalThis[symbol];await fs.rm(dir,{recursive:true})}
}
test('真实文件缓存持久化且重载无需再次登录',()=>harness(async h=>{
 let warnings=0;const r=await h.run({...args,onStart:()=>warnings++});assert.equal(r.completed,true);assert.equal(h.calls.length,1)
 h.noCredentials();const next=await h.reload()(args);assert.equal(next.cached,true);assert.equal(h.calls.length,1);assert.equal(warnings,1)
 assert.equal((await fs.readFile(h.file,'utf8')).includes('stoken'),false)
}))
test('明确刷新替换缓存；更新失败保留原始字节',()=>harness(async h=>{
 await h.save(make(86400000),args.uid,args.owner);const r=await h.run({...args,forceRefresh:true});assert.equal(r.cached,undefined)
 const original=await fs.readFile(h.file,'utf8');h.setReply(()=>({completed:false,message:'测试失败'}))
 const failed=await h.run({...args,forceRefresh:true});assert.equal(failed.stale,true);assert.equal(await fs.readFile(h.file,'utf8'),original)
}))
test('缓存也拒绝错Cookie归属和已切换账号',()=>harness(async h=>{
 await h.save(make(),args.uid,args.owner)
 assert.equal((await h.run({...args,ck:'ltuid=8;'})).completed,false)
 assert.equal((await h.run({...args,canContinue:async()=>false})).completed,false);assert.equal(h.calls.length,0)
}))
test('同账号同时查询合并为一次登录',()=>harness(async h=>{
 let release;const ready=new Promise(r=>release=r);h.setReply(async()=>{await ready;return make()})
 const a=h.run(args),b=h.run(args);await new Promise(r=>setTimeout(r,30));release();const out=await Promise.all([a,b])
 assert.ok(out.every(r=>r.completed));assert.equal(h.calls.length,1)
}))

test('配置损坏时保留缓存并给出可操作提示',()=>harness(async h=>{
 await h.save(make(86400000),args.uid,args.owner);h.setConfig(()=>{throw Error('invalid yaml')})
 const r=await h.reload()({...args,forceRefresh:true});assert.equal(r.stale,true);assert.match(r.message,/配置无法读取/);assert.equal(h.calls.length,0)
}))
for(const reason of ['游戏操作队列已满','等待游戏操作超时'])test(reason+'时返回旧缓存且不登录',()=>harness(async h=>{
 await h.save(make(86400000),args.uid,args.owner);h.setQueue(async()=>({completed:false,status:'not_sent',message:reason}))
 const r=await h.reload()({...args,forceRefresh:true});assert.equal(r.stale,true);assert.match(r.message,new RegExp(reason));assert.equal(h.calls.length,0)
}))
test('账号状态检查抛错时返回明确失败而不泄露缓存',()=>harness(async h=>{
 await h.save(make(),args.uid,args.owner)
 const r=await h.run({...args,canContinue:async()=>{throw Error('identity unavailable')}});assert.equal(r.completed,false);assert.match(r.message,/无法核实/);assert.equal(h.calls.length,0)
}))
test('断网和错误账号响应都不覆盖旧缓存',()=>harness(async h=>{
 await h.save(make(86400000),args.uid,args.owner);const saved=await fs.readFile(h.file,'utf8')
 h.setReply(()=>{throw Error('offline')});assert.equal((await h.run({...args,forceRefresh:true})).stale,true)
 h.setReply(()=>({...make(),uid:199999999}));assert.equal((await h.reload()({...args,forceRefresh:true})).stale,true)
 assert.equal(await fs.readFile(h.file,'utf8'),saved)
}))
