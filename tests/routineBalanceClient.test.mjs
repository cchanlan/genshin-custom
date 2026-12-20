import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { refreshRoutineBalance } from '../model/routineBalanceClient.js'
import { queryBalance } from '../model/balanceApiClient.js'
const args={uid:'100000001',owner:'7',userId:'42',ck:'ltuid=7;',eventKey:'routine:test:balance'}
const result=()=>({uid:args.uid,completed:true,primary_store_snapshot_seen:true,queried_at:new Date().toISOString(),balances:{primogems:120,mora:1234567,intertwined_fate:2,acquaint_fate:0}})
test('final read updates persistent normal-query cache; failed refresh preserves it',async()=>{
 const cwd=process.cwd(),tmp=await fs.mkdtemp(path.join(os.tmpdir(),'routine-balance-'));process.chdir(tmp)
 // balanceApiClient captures its cache root on import; use a fresh isolated module tree.
 try {
  const source=new URL('../model/',import.meta.url);await fs.cp(source,path.join(tmp,'model'),{recursive:true});await fs.writeFile('package.json','{"type":"module"}')
  const {fileURLToPath,pathToFileURL}=await import('node:url')
  const modules = await fs.access(path.resolve(cwd,'node_modules')).then(()=>path.resolve(cwd,'node_modules'),()=>path.resolve(cwd,'../../node_modules'))
  await fs.symlink(modules,path.join(tmp,'node_modules'),'dir')
  await fs.mkdir('plugins/xiaoyao-cvs-plugin/data/yaml',{recursive:true});await fs.writeFile('plugins/xiaoyao-cvs-plugin/data/yaml/42.yaml','"100000001":\n  stuid: "7"\n  stoken: test-token\n  mid: test-mid\n')
  const {refreshRoutineBalance:refresh}=await import(pathToFileURL(path.join(tmp,'model/routineBalanceClient.js')))
  const {queryBalance:query}=await import(pathToFileURL(path.join(tmp,'model/balanceApiClient.js')))
  const first=await refresh({...args,sessionTransport:async o=>{assert.equal(o.mode,'balance');assert.equal(await o.beforeConnect(),true);return result()}})
  assert.equal(first.completed,true);assert.equal((await query(args)).balances.mora,1234567)
  const file='data/genshin-balance/cache/100000001.json',saved=await fs.readFile(file,'utf8')
  const failed=await refresh({...args,sessionTransport:async()=>({...result(),uid:'199999999'})})
  assert.equal(failed.completed,false);assert.equal(await fs.readFile(file,'utf8'),saved)
 } finally {process.chdir(cwd);await fs.rm(tmp,{recursive:true})}
})
