import test from 'node:test'
import assert from 'node:assert/strict'
import {validCraftResult} from '../model/resinCraft.js'
const uid='102515702',rid='a'.repeat(64)
const base={uid:Number(uid),requestId:rid,count:3,status:'routine_ready',completed:true,crafted:0,priorCount:3,stock:0,reason:'history_ready',day:'2026-12-07',queried_at:'2026-12-07T08:00:00Z'}
test('skip is explicit and bounded; a normal craft cannot be called skipped',()=>{
 assert.equal(validCraftResult(base,uid,3,rid),true)
 for(const change of [{crafted:-1},{crafted:4},{priorCount:0},{reason:'guess'},{completed:false},{count:2},{uid:102515703},{requestId:'b'.repeat(64)}])assert.equal(validCraftResult({...base,...change},uid,3,rid),false,JSON.stringify(change))
})
test('supplement needs exact nested proof for the amount actually consumed',()=>{
 const value={...base,crafted:1,priorCount:2,stock:0,reason:'supplement',craftResult:{uid:Number(uid),requestId:rid,count:1,status:'verified_success',completed:true,queried_at:base.queried_at,before:{original_resin:200,crystal_core:10,mora:1000,condensed_resin:0},after:{original_resin:140,crystal_core:9,mora:900,condensed_resin:1}}}
 assert.equal(validCraftResult(value,uid,3,rid),true)
 for(const v of [{...value,crafted:2},{...value,craftResult:{...value.craftResult,count:3}},{...value,craftResult:{...value.craftResult,status:'routine_ready'}},{...value,craftResult:{...value.craftResult,after:{...value.craftResult.after,original_resin:20}}}])assert.equal(validCraftResult(v,uid,3,rid),false)
})

test('two-item fallback requires the actual resin tier and exact consumption proof',()=>{
 const value={...base,crafted:2,reason:'resin_fallback',priorCount:0,resinBefore:179,craftResult:{uid:Number(uid),requestId:rid,count:2,status:'verified_success',completed:true,queried_at:base.queried_at,before:{original_resin:179,crystal_core:10,mora:1000,condensed_resin:0},after:{original_resin:59,crystal_core:8,mora:800,condensed_resin:2}}}
 assert.ok(validCraftResult(value,uid,3,rid))
 for(const change of [{resinBefore:119},{resinBefore:180},{resinBefore:121},{crafted:1},{priorCount:1},{stock:1},{reason:'supplement'},{craftResult:undefined}])assert.equal(validCraftResult({...value,...change},uid,3,rid),false)
})
