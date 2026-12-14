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

function routineCraft(crafted,stock,resin=200,reason='supplement',cores=10){
 const before={original_resin:resin,crystal_core:cores,mora:1000,condensed_resin:stock}
 const after={original_resin:resin-60*crafted,crystal_core:cores-crafted,mora:1000-100*crafted,condensed_resin:stock+crafted}
 return {...base,crafted,priorCount:0,stock,reason,craftPlanVersion:2,resinBefore:resin,
  craftResult:{uid:Number(uid),requestId:rid,count:crafted,status:'verified_success',completed:true,queried_at:base.queried_at,before,after}}
}

test('new batches require two or three crafts within the five-slot limit',()=>{
 const valid=r=>validCraftResult(r,uid,3,rid)
 assert.ok(valid(routineCraft(3,2,180)))
 assert.ok(valid(routineCraft(2,3,120)))
 assert.ok(valid(routineCraft(2,3,200)))
 assert.ok(valid(routineCraft(2,2,179,'resin_fallback')))
 assert.ok(valid(routineCraft(2,2,200,'material_fallback',2)))
 assert.ok(!valid(routineCraft(1,4)))
 assert.ok(!valid(routineCraft(3,3)))
 assert.ok(!valid(routineCraft(2,2,180,'resin_fallback')))
 assert.ok(!valid(routineCraft(2,2,180,'material_fallback')))
 const skipped={...base,craftPlanVersion:2,priorCount:0,reason:'stock_ready',stock:4}
 assert.ok(valid(skipped))
 assert.ok(!valid({...skipped,stock:3}))
 const one=routineCraft(1,2)
 assert.ok(!valid(one))
 assert.ok(valid({...one,craftPlanVersion:1}))
 delete one.craftPlanVersion
 assert.ok(valid(one))
 const bad=routineCraft(3,2);bad.craftResult.after.condensed_resin=4
 assert.ok(!valid(bad))
})
