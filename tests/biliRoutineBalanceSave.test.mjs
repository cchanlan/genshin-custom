import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'

test('Bilibili game UID balance snapshot persists in the isolated cache',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'bili-balance-save-'))
 const moduleUrl=pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../model/balanceApiClient.js')).href
 const code=`import {saveBalanceSnapshot} from ${JSON.stringify(moduleUrl)};const uid='534293677',owner='2606138772';const r={uid:Number(uid),completed:true,primary_store_snapshot_seen:true,queried_at:new Date().toISOString(),balances:{primogems:1,mora:975,intertwined_fate:0,acquaint_fate:0}};let rejected=false;try{await saveBalanceSnapshot(r,uid,owner)}catch{rejected=true}if(!rejected)throw Error('B UID accepted without channel');const v=await saveBalanceSnapshot(r,uid,owner,'bilibili_pc');console.log(JSON.stringify(v))`
 try{
  const run=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:root,encoding:'utf8'})
  assert.equal(run.status,0,run.stderr||run.stdout)
  const saved=JSON.parse(run.stdout.trim().split(/\r?\n/).at(-1))
  assert.equal(saved.uid,534293677);assert.equal(saved.owner,'2606138772');assert.equal(saved.channel,'bilibili_pc');assert.deepEqual(saved.balances,{primogems:1,mora:975,intertwined_fate:0,acquaint_fate:0})
  const disk=JSON.parse(await fs.readFile(path.join(root,'data/genshin-balance/cache/bili_pc-534293677.json'),'utf8'))
  assert.deepEqual(disk,saved)
 }finally{await fs.rm(root,{recursive:true,force:true})}
})
